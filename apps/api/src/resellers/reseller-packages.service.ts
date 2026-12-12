// Reseller packages (owner request 2026-12-11): prepaid location units, kept apart from commissions.
//
// - The Super Admin defines packages (units, price, duration of each location's subscription, validity) and assigns one
//   to a reseller when it is bought (the payment is recorded with it; the package's terms are copied, so later edits to
//   the package change nothing).
// - One unit activates one unpaid location of a business the reseller referred, with no further payment. The
//   purchase row is locked while a unit is used and allocatedUnits can never pass units (CHECK), so units are never
//   over-allocated; a location's periods never overlap, so the same period is never paid twice.
// - A unit earns no commission unless the package says so; then a payment of the unit's value is recorded for the
//   location (marked as a package payment, so revenue is not counted twice) and earns commission like any payment.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  subscriptionPlanEndDate,
  subscriptionToday,
  type AllocatableLocation,
  type ResellerPackagePurchaseView,
  type ResellerPackageView,
  type ResellerPricingPeriod,
} from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import { LocationSubscriptionsService, lockBusiness } from './location-subscriptions.service.js';
import { money, type Tx } from './reseller-ledger.js';
import type { AllocatePackageUnitDto, AssignResellerPackageDto, CancelPackagePurchaseDto, SaveResellerPackageDto } from './reseller-management.dto.js';
import { ResellerMoneyService } from './reseller-money.service.js';
import { notifyReseller } from './reseller-notifications.js';

export type Allocator = { kind: 'super-admin'; actor: SuperAdminActor } | { kind: 'reseller'; resellerId: string; meta: Pick<AuditEntry, 'ipAddress' | 'userAgent'> };

const PURCHASE_INCLUDE = {
  package: { select: { id: true, name: true } },
  reseller: { select: { id: true, name: true } },
  allocations: {
    include: { business: { select: { id: true, name: true } }, location: { select: { id: true, name: true } }, subscription: { select: { startDate: true, endDate: true } } },
    orderBy: { createdAt: 'desc' },
  },
} satisfies Prisma.ResellerPackagePurchaseInclude;

type PurchaseRow = Prisma.ResellerPackagePurchaseGetPayload<{ include: typeof PURCHASE_INCLUDE }>;

function addDays(date: string, days: number): string {
  const day = toDbDate(date);
  day.setUTCDate(day.getUTCDate() + days);
  return dateOnly(day);
}

@Injectable()
export class ResellerPackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly locationSubscriptions: LocationSubscriptionsService,
    private readonly money: ResellerMoneyService,
  ) {}

  // ───────────── Packages ─────────────

  async packages(): Promise<ResellerPackageView[]> {
    const rows = await this.prisma.resellerPackage.findMany({ include: { _count: { select: { purchases: true } } }, orderBy: [{ status: 'asc' }, { units: 'asc' }, { createdAt: 'desc' }] });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      units: row.units,
      price: money(row.price),
      currency: row.currency,
      plan: row.plan as ResellerPricingPeriod,
      validityDays: row.validityDays,
      commissionEnabled: row.commissionEnabled,
      description: row.description,
      status: row.status,
      purchases: row._count.purchases,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async savePackage(id: string | null, dto: SaveResellerPackageDto, actor: SuperAdminActor): Promise<ResellerPackageView[]> {
    const data = { name: dto.name, units: dto.units, price: dto.price, currency: dto.currency, plan: dto.plan, validityDays: dto.validityDays, commissionEnabled: dto.commissionEnabled, description: dto.description ?? null, status: dto.status };
    await this.prisma.$transaction(async (tx) => {
      if (id) {
        const current = await tx.resellerPackage.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Package not found.');
        await tx.resellerPackage.update({ where: { id }, data });
        await this.audit.record({ ...actor, action: 'reseller_package.updated', entityType: 'ResellerPackage', entityId: id, metadata: { ...data, price: money(new Prisma.Decimal(dto.price)) } }, tx);
      } else {
        const created = await tx.resellerPackage.create({ data: { ...data, createdBySuperAdminId: actor.superAdminId ?? null } });
        await this.audit.record({ ...actor, action: 'reseller_package.created', entityType: 'ResellerPackage', entityId: created.id, metadata: { ...data, price: money(created.price) } }, tx);
      }
    });
    return this.packages();
  }

  // ───────────── Purchases ─────────────

  async purchases(resellerId?: string): Promise<ResellerPackagePurchaseView[]> {
    const rows = await this.prisma.resellerPackagePurchase.findMany({ where: resellerId ? { resellerId } : {}, include: PURCHASE_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 500 });
    return rows.map(purchaseView);
  }

  // Assigns a package to a reseller when they buy it (the Super Admin records the payment with it).
  async assign(dto: AssignResellerPackageDto, actor: SuperAdminActor): Promise<ResellerPackagePurchaseView> {
    if (dto.purchaseDate > addDays(subscriptionToday(), 1)) throw new BadRequestException(['The purchase date cannot be in the future.']);
    const id = await this.prisma.$transaction(async (tx) => {
      const pack = await tx.resellerPackage.findUnique({ where: { id: dto.packageId } });
      if (!pack) throw new NotFoundException('Package not found.');
      if (pack.status !== 'ACTIVE') throw new ConflictException('This package is archived. Activate it before assigning it.');
      const reseller = await tx.reseller.findFirst({ where: { id: dto.resellerId, deletedAt: null }, select: { id: true, name: true } });
      if (!reseller) throw new NotFoundException('Reseller not found.');
      const created = await tx.resellerPackagePurchase.create({
        data: {
          packageId: pack.id,
          resellerId: reseller.id,
          name: pack.name,
          units: pack.units,
          price: pack.price,
          currency: pack.currency,
          plan: pack.plan,
          commissionEnabled: pack.commissionEnabled,
          purchaseDate: toDbDate(dto.purchaseDate),
          expiresOn: toDbDate(addDays(dto.purchaseDate, pack.validityDays - 1)),
          paymentMethod: dto.paymentMethod,
          paymentReference: dto.paymentReference ?? null,
          notes: dto.notes ?? null,
          createdBySuperAdminId: actor.superAdminId ?? null,
        },
      });
      await this.audit.record({ ...actor, action: 'reseller_package.assigned', entityType: 'ResellerPackagePurchase', entityId: created.id, metadata: { packageId: pack.id, resellerId: reseller.id, units: pack.units, price: money(pack.price), currency: pack.currency, paymentMethod: dto.paymentMethod, paymentReference: dto.paymentReference ?? null } }, tx);
      await notifyReseller(tx, reseller.id, { title: 'Package added', body: `${pack.name}: ${pack.units} location unit${pack.units === 1 ? '' : 's'} usable until ${dateOnly(created.expiresOn)}.`, link: '/reseller/packages' });
      return created.id;
    });
    return this.purchase(id);
  }

  // Stops further use of a purchase's units; locations already activated keep their subscriptions.
  async cancel(purchaseId: string, dto: CancelPackagePurchaseDto, actor: SuperAdminActor): Promise<ResellerPackagePurchaseView> {
    await this.prisma.$transaction(async (tx) => {
      const purchase = await lockPurchase(tx, purchaseId);
      if (purchase.status === 'CANCELLED') throw new ConflictException('This package was already cancelled.');
      await tx.resellerPackagePurchase.update({ where: { id: purchaseId }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason } });
      await this.audit.record({ ...actor, action: 'reseller_package.cancelled', entityType: 'ResellerPackagePurchase', entityId: purchaseId, metadata: { reason: dto.reason, allocatedUnits: purchase.allocatedUnits, units: purchase.units } }, tx);
      await notifyReseller(tx, purchase.resellerId, { title: 'Package cancelled', body: `${purchase.name} was cancelled: ${dto.reason}. Locations already activated keep their subscriptions.`, link: '/reseller/packages' });
    });
    return this.purchase(purchaseId);
  }

  // Locations of the reseller's referred businesses that a unit can activate: not covered by a paid subscription today.
  async allocatable(resellerId: string): Promise<AllocatableLocation[]> {
    const today = toDbDate(subscriptionToday());
    const rows = await this.prisma.location.findMany({
      where: {
        business: { archivedAt: null, resellerReferral: { resellerId } },
        NOT: { subscriptions: { some: { status: 'ACTIVE', endDate: { gte: today } } } },
      },
      select: { id: true, name: true, business: { select: { id: true, name: true, subscriptions: { where: { locationId: null, status: 'ACTIVE', startDate: { lte: today }, endDate: { gte: today } }, select: { id: true } } } }, subscriptions: { where: { status: 'PENDING' }, select: { id: true } } },
      orderBy: [{ business: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows
      .filter((row) => row.business.subscriptions.length === 0)
      .map((row) => ({ businessId: row.business.id, businessName: row.business.name, locationId: row.id, locationName: row.name, pendingSubscriptionId: row.subscriptions[0]?.id ?? null }));
  }

  // Uses one unit of a purchase for an unpaid location: its waiting subscription (or a new one) becomes Active, without a
  // payment.
  async allocate(dto: AllocatePackageUnitDto, by: Allocator): Promise<ResellerPackagePurchaseView> {
    const actor: Pick<AuditEntry, 'actorType' | 'superAdminId' | 'resellerId' | 'ipAddress' | 'userAgent'> = by.kind === 'super-admin' ? by.actor : { actorType: 'RESELLER', resellerId: by.resellerId, ...by.meta };
    try {
      await this.prisma.$transaction(async (tx) => {
        const purchase = await lockPurchase(tx, dto.purchaseId);
        // A reseller uses only their own units (the same 404 for another reseller's purchase).
        if (by.kind === 'reseller' && purchase.resellerId !== by.resellerId) throw new NotFoundException('Package not found.');
        const today = subscriptionToday();
        if (purchase.status !== 'ACTIVE') throw new ConflictException('This package was cancelled.');
        if (dateOnly(purchase.expiresOn) < today) throw new ConflictException(`This package expired on ${dateOnly(purchase.expiresOn)}.`);
        if (purchase.allocatedUnits >= purchase.units) throw new ConflictException('All units of this package are used.');
        const location = await tx.location.findUnique({ where: { id: dto.locationId }, select: { id: true, name: true, businessId: true, business: { select: { name: true, archivedAt: true, resellerReferral: { select: { resellerId: true } } } } } });
        if (!location || location.business.archivedAt || location.business.resellerReferral?.resellerId !== purchase.resellerId) throw new NotFoundException('Location not found in a business referred by this reseller.');
        await lockBusiness(tx, location.businessId);
        const unitValue = purchase.price.div(purchase.units).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const prepaid = { plan: purchase.plan, priceId: null, currency: purchase.currency, amount: unitValue, taxMode: 'NONE' as const, taxPercent: new Prisma.Decimal(0), taxAmount: new Prisma.Decimal(0), totalAmount: unitValue };
        const waiting = await tx.businessSubscription.findFirst({ where: { locationId: location.id, status: 'PENDING' }, include: { payments: { where: { refundedAt: null }, select: { id: true } } } });
        if (waiting && waiting.payments.length > 0) throw new ConflictException(`${location.name} is already paid.`);
        let subscriptionId: string;
        if (waiting) {
          // The waiting subscription is now paid from the package: its terms become the package's.
          const end = subscriptionPlanEndDate(purchase.plan, dateOnly(waiting.startDate))!;
          const repriced = await tx.businessSubscription.update({ where: { id: waiting.id }, data: { ...prepaid, endDate: toDbDate(end) } });
          subscriptionId = (await this.locationSubscriptions.activate(tx, repriced)).id;
        } else {
          await tx.businessSubscription.updateMany({ where: { locationId: location.id, status: 'ACTIVE', endDate: { lt: toDbDate(today) } }, data: { status: 'EXPIRED' } });
          // One unit per unpaid location: a location already paid (now or for a later period), or covered by the business's
          // older business-wide subscription, is refused, so a unit is never spent twice on the same location.
          const running = await tx.businessSubscription.findFirst({ where: { locationId: location.id, status: 'ACTIVE', endDate: { gte: toDbDate(today) } }, orderBy: { endDate: 'desc' } });
          if (running) throw new ConflictException(`${location.name} is already paid until ${dateOnly(running.endDate)}.`);
          const wide = await tx.businessSubscription.findFirst({ where: { businessId: location.businessId, locationId: null, status: 'ACTIVE', startDate: { lte: toDbDate(today) }, endDate: { gte: toDbDate(today) } }, select: { id: true } });
          if (wide) throw new ConflictException(`${location.name} is covered by the business subscription.`);
          const start = today;
          const earlier = await tx.businessSubscription.findFirst({ where: { locationId: location.id }, orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }], select: { id: true } });
          const created = await tx.businessSubscription.create({ data: { ...prepaid, businessId: location.businessId, locationId: location.id, startDate: toDbDate(start), endDate: toDbDate(subscriptionPlanEndDate(purchase.plan, start)!), status: 'PENDING', renewalOfId: earlier?.id ?? null, createdBySuperAdminId: by.kind === 'super-admin' ? (by.actor.superAdminId ?? null) : null } });
          subscriptionId = (await this.locationSubscriptions.activate(tx, created)).id;
        }
        const allocation = await tx.resellerPackageAllocation.create({
          data: { purchaseId: purchase.id, resellerId: purchase.resellerId, businessId: location.businessId, locationId: location.id, subscriptionId, allocatedBySuperAdminId: by.kind === 'super-admin' ? (by.actor.superAdminId ?? null) : null, allocatedByResellerId: by.kind === 'reseller' ? by.resellerId : null },
        });
        await tx.resellerPackagePurchase.update({ where: { id: purchase.id }, data: { allocatedUnits: { increment: 1 } } });
        await this.audit.record({ ...actor, businessId: location.businessId, locationId: location.id, action: 'reseller_package.unit_allocated', entityType: 'ResellerPackageAllocation', entityId: allocation.id, metadata: { purchaseId: purchase.id, subscriptionId, location: location.name, unitValue: money(unitValue), currency: purchase.currency } }, tx);
        if (purchase.commissionEnabled) {
          const paid = await tx.subscriptionPayment.create({
            data: { businessId: location.businessId, subscriptionId, amount: unitValue, currency: purchase.currency, paymentDate: toDbDate(today), method: purchase.paymentMethod, referenceNumber: purchase.paymentReference, notes: `Package unit: ${purchase.name}`, packagePurchaseId: purchase.id, recordedBySuperAdminId: by.kind === 'super-admin' ? (by.actor.superAdminId ?? null) : null, receivedBy: 'Reseller package' },
          });
          await this.money.onPaymentRecorded(tx, { id: paid.id, businessId: location.businessId, amount: unitValue, currency: purchase.currency, locationId: location.id }, { ...actor, superAdminId: by.kind === 'super-admin' ? by.actor.superAdminId : null });
        }
        await notifyReseller(tx, purchase.resellerId, { title: 'Location activated', body: `${location.business.name} – ${location.name} was activated with a unit of ${purchase.name}.`, link: '/reseller/packages' });
      });
    } catch (error) {
      // The CHECK on allocatedUnits ≤ units, or one allocation per subscription.
      if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2002' || error.code === 'P2004')) throw new ConflictException('This unit could not be used. Refresh and try again.');
      throw error;
    }
    return this.purchase(dto.purchaseId);
  }

  async purchase(id: string): Promise<ResellerPackagePurchaseView> {
    const row = await this.prisma.resellerPackagePurchase.findUnique({ where: { id }, include: PURCHASE_INCLUDE });
    if (!row) throw new NotFoundException('Package not found.');
    return purchaseView(row);
  }
}

async function lockPurchase(tx: Tx, id: string) {
  const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_package_purchases" WHERE "id" = ${id}::uuid FOR UPDATE`;
  if (!locked) throw new NotFoundException('Package not found.');
  return tx.resellerPackagePurchase.findUniqueOrThrow({ where: { id } });
}

function purchaseView(row: PurchaseRow): ResellerPackagePurchaseView {
  const today = subscriptionToday();
  return {
    id: row.id,
    package: row.package,
    reseller: row.reseller,
    units: row.units,
    allocatedUnits: row.allocatedUnits,
    remainingUnits: row.units - row.allocatedUnits,
    price: money(row.price),
    currency: row.currency,
    plan: row.plan,
    commissionEnabled: row.commissionEnabled,
    purchaseDate: dateOnly(row.purchaseDate),
    expiresOn: dateOnly(row.expiresOn),
    usable: row.status === 'ACTIVE' && dateOnly(row.expiresOn) >= today && row.allocatedUnits < row.units,
    paymentMethod: row.paymentMethod,
    paymentReference: row.paymentReference,
    notes: row.notes,
    status: row.status,
    cancelReason: row.cancelReason,
    allocations: row.allocations.map((a) => ({ id: a.id, business: a.business, location: a.location, subscriptionId: a.subscriptionId, startDate: dateOnly(a.subscription.startDate), endDate: dateOnly(a.subscription.endDate), createdAt: a.createdAt.toISOString() })),
    createdAt: row.createdAt.toISOString(),
  };
}
