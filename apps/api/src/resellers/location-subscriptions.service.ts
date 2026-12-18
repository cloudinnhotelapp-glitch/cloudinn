// Location subscriptions (owner request 2026-12-11: each location has its own subscription, price, dates, and payment).
//
// - A location subscription is created Pending, priced from Subscription Pricing (the renewal price when the location
//   already had one), with the GST from the billing settings; it keeps that price, GST, and total for good.
// - Only a recorded payment of its full total (or a reseller package unit) makes it Active; until then the location
//   cannot be used. Each location gets its own payment, so commission is per paid location and a refund touches one.
// - Older business-wide subscriptions (no location) keep covering every location of their business.
// All changes run with the business row locked (the same lock as SubscriptionsService), so periods never overlap.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  locationPrice,
  subscriptionPlanEndDate,
  subscriptionToday,
  sumMoney,
  type BusinessLocationSubscriptions,
  type LocationSubscriptionView,
  type RecordLocationPaymentResult,
  type ResellerPricingPeriod,
  type SubscriptionCurrency,
} from '@hms/shared';
import { Prisma, type BusinessSubscription } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import { money, type Tx } from './reseller-ledger.js';
import type { CreateLocationSubscriptionDto, RecordLocationPaymentDto } from './reseller-management.dto.js';
import { ResellerMoneyService } from './reseller-money.service.js';
import { SubscriptionPricingService } from './subscription-pricing.service.js';

type Actor = Pick<AuditEntry, 'actorType' | 'superAdminId' | 'resellerId' | 'ipAddress' | 'userAgent'>;

const HOLDING = ['ACTIVE', 'PENDING'] as const;

const VIEW_INCLUDE = {
  location: { select: { name: true } },
  payments: { select: { id: true, amount: true, currency: true, paymentDate: true, referenceNumber: true, refundedAt: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
  packageAllocation: { select: { purchaseId: true, purchase: { select: { name: true } } } },
} satisfies Prisma.BusinessSubscriptionInclude;

type ViewRow = Prisma.BusinessSubscriptionGetPayload<{ include: typeof VIEW_INCLUDE }>;

function nextDay(date: string): string {
  const day = toDbDate(date);
  day.setUTCDate(day.getUTCDate() + 1);
  return dateOnly(day);
}

function addDays(date: string, days: number): string {
  const day = toDbDate(date);
  day.setUTCDate(day.getUTCDate() + days);
  return dateOnly(day);
}

// Locks a live business for the rest of the transaction.
export async function lockBusiness(tx: Tx, businessId: string): Promise<void> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "businesses" WHERE "id" = ${businessId}::uuid AND "archivedAt" IS NULL FOR UPDATE`;
  if (locked.length === 0) throw new NotFoundException('Business not found.');
}

@Injectable()
export class LocationSubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly pricing: SubscriptionPricingService,
    private readonly money: ResellerMoneyService,
  ) {}

  // Creates a location's next subscription as Pending (the business row must be locked by the caller). It starts the day
  // after the location's latest running period, or today; a location that already had a subscription pays the renewal
  // price. Refused while the location already has one waiting for payment.
  async createPending(tx: Tx, input: { businessId: string; locationId: string; plan: ResellerPricingPeriod; currency?: SubscriptionCurrency }, actor: Actor): Promise<BusinessSubscription> {
    const { businessId, locationId, plan } = input;
    const location = await tx.location.findFirst({ where: { id: locationId, businessId }, select: { id: true, name: true } });
    if (!location) throw new NotFoundException('Location not found.');
    const today = subscriptionToday();
    await tx.businessSubscription.updateMany({ where: { locationId, status: 'ACTIVE', endDate: { lt: toDbDate(today) } }, data: { status: 'EXPIRED' } });
    const waiting = await tx.businessSubscription.findFirst({ where: { locationId, status: 'PENDING' }, select: { id: true } });
    if (waiting) throw new ConflictException(`${location.name} already has a subscription waiting for payment.`);
    const settings = await this.pricing.settings(tx);
    const currency = input.currency ?? settings.currency;
    const price = await this.pricing.priceOn(tx, currency, plan, today);
    if (!price) throw new ConflictException(`No ${currency} price per location is set for this duration yet. Add it under Subscription Pricing.`);
    const earlier = await tx.businessSubscription.findFirst({ where: { locationId, status: { in: ['ACTIVE', 'EXPIRED', 'SUSPENDED'] } }, orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }] });
    const running = await tx.businessSubscription.findFirst({ where: { locationId, status: 'ACTIVE', endDate: { gte: toDbDate(today) } }, orderBy: { endDate: 'desc' } });
    const start = running ? nextDay(dateOnly(running.endDate)) : today;
    const end = subscriptionPlanEndDate(plan, start)!;
    const base = earlier ? price.renewalPricePerLocation : price.pricePerLocation;
    const priced = locationPrice(money(base), settings.taxMode, settings.taxPercent);
    const created = await tx.businessSubscription.create({
      data: {
        businessId,
        locationId,
        plan,
        startDate: toDbDate(start),
        endDate: toDbDate(end),
        status: 'PENDING',
        renewalOfId: earlier?.id ?? null,
        createdBySuperAdminId: actor.superAdminId ?? null,
        priceId: price.id,
        currency,
        amount: priced.amount,
        taxMode: settings.taxMode,
        taxPercent: settings.taxMode === 'NONE' ? '0' : settings.taxPercent,
        taxAmount: priced.taxAmount,
        totalAmount: priced.total,
      },
    });
    await this.audit.record(
      { ...actor, businessId, locationId, action: earlier ? 'subscription.renewal_created' : 'subscription.created', entityType: 'BusinessSubscription', entityId: created.id, metadata: { plan, startDate: start, endDate: end, status: 'PENDING', currency, amount: priced.amount, taxAmount: priced.taxAmount, total: priced.total, priceId: price.id, renewal: !!earlier } },
      tx,
    );
    return created;
  }

  // Makes a Pending location subscription Active from today (or its later start), keeping its length.
  async activate(tx: Tx, subscription: BusinessSubscription): Promise<BusinessSubscription> {
    const today = subscriptionToday();
    const start = dateOnly(subscription.startDate) < today ? today : dateOnly(subscription.startDate);
    const end = subscriptionPlanEndDate(subscription.plan, start) ?? dateOnly(subscription.endDate);
    const clash = await tx.businessSubscription.findFirst({
      where: { locationId: subscription.locationId, id: { not: subscription.id }, status: { in: [...HOLDING] }, startDate: { lte: toDbDate(end) }, endDate: { gte: toDbDate(start) } },
      select: { startDate: true, endDate: true },
    });
    if (clash) throw new ConflictException(`This location already has a subscription from ${dateOnly(clash.startDate)} to ${dateOnly(clash.endDate)}.`);
    const changed = await tx.businessSubscription.updateMany({ where: { id: subscription.id, status: 'PENDING' }, data: { status: 'ACTIVE', startDate: toDbDate(start), endDate: toDbDate(end) } });
    if (changed.count !== 1) throw new ConflictException('This subscription is no longer waiting for payment.');
    return tx.businessSubscription.findUniqueOrThrow({ where: { id: subscription.id } });
  }

  // Records the payment of Pending location subscriptions of one business: one payment per location, of that location's
  // own total (worked out on the server, never sent by the browser). Each location becomes Active, and the referring
  // reseller earns commission per paid location.
  async recordPayment(businessId: string, dto: RecordLocationPaymentDto, actor: SuperAdminActor): Promise<RecordLocationPaymentResult> {
    const ids = [...new Set(dto.subscriptionIds)];
    if (ids.length !== dto.subscriptionIds.length) throw new BadRequestException(['A location is listed twice.']);
    if (dto.paymentDate > addDays(subscriptionToday(), 1)) throw new BadRequestException(['The payment date cannot be in the future.']);
    return this.prisma.$transaction(async (tx) => {
      await lockBusiness(tx, businessId);
      const rows = await tx.businessSubscription.findMany({ where: { id: { in: ids }, businessId }, include: { location: { select: { name: true } }, payments: { where: { refundedAt: null }, select: { id: true } } } });
      if (rows.length !== ids.length) throw new NotFoundException('Subscription not found.');
      const currencies = new Set(rows.map((row) => row.currency));
      for (const row of rows) {
        if (!row.locationId || !row.totalAmount || !row.currency) throw new BadRequestException(['Only location subscriptions are paid here.']);
        if (row.status !== 'PENDING' || row.payments.length > 0) throw new ConflictException(`${row.location?.name ?? 'This location'} is not waiting for payment.`);
      }
      if (currencies.size !== 1) throw new BadRequestException(['Locations priced in different currencies are paid separately.']);
      const paymentIds: string[] = [];
      for (const row of rows) {
        const active = await this.activate(tx, row);
        const paid = await tx.subscriptionPayment.create({
          data: {
            businessId,
            subscriptionId: row.id,
            amount: row.totalAmount!,
            currency: row.currency!,
            paymentDate: toDbDate(dto.paymentDate),
            method: dto.method,
            referenceNumber: dto.referenceNumber ?? null,
            notes: dto.notes ?? null,
            recordedBySuperAdminId: actor.superAdminId ?? null,
            receivedBy: dto.receivedBy,
          },
        });
        paymentIds.push(paid.id);
        await this.audit.record({ ...actor, businessId, locationId: row.locationId, action: 'subscription_payment.recorded', entityType: 'SubscriptionPayment', entityId: paid.id, metadata: { subscriptionId: row.id, location: row.location?.name ?? null, amount: money(row.totalAmount), currency: row.currency, method: dto.method, paymentDate: dto.paymentDate, receivedBy: dto.receivedBy } }, tx);
        await this.audit.record({ ...actor, businessId, locationId: row.locationId, action: 'subscription.activated', entityType: 'BusinessSubscription', entityId: row.id, metadata: { startDate: dateOnly(active.startDate), endDate: dateOnly(active.endDate), paymentId: paid.id } }, tx);
        // Commission on the amount before GST (GST is not CloudMyHotel's revenue); the payment keeps the full total.
        await this.money.onPaymentRecorded(tx, { id: paid.id, businessId, amount: row.amount!, currency: row.currency!, locationId: row.locationId }, actor);
      }
      return { paymentIds, currency: rows[0]!.currency!, total: sumMoney(rows.map((row) => money(row.totalAmount))) };
    });
  }

  // Creates a location's next subscription (new or renewal) as Pending, for the Super Admin.
  async createForLocation(businessId: string, dto: CreateLocationSubscriptionDto, actor: SuperAdminActor): Promise<BusinessLocationSubscriptions> {
    await this.prisma.$transaction(async (tx) => {
      await lockBusiness(tx, businessId);
      await this.createPending(tx, { businessId, locationId: dto.locationId, plan: dto.plan }, actor);
    });
    return this.forBusiness(businessId);
  }

  // Each location of a business with its current and earlier location subscriptions.
  async forBusiness(businessId: string): Promise<BusinessLocationSubscriptions> {
    const business = await this.prisma.business.findFirst({ where: { id: businessId, archivedAt: null }, select: { id: true, resellerReferral: { select: { id: true, resellerId: true, reseller: { select: { name: true } }, coupon: { select: { code: true } } } } } });
    if (!business) throw new NotFoundException('Business not found.');
    const today = subscriptionToday();
    const [locations, rows, businessWide] = await Promise.all([
      this.prisma.location.findMany({ where: { businessId }, select: { id: true, name: true, code: true, status: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
      this.prisma.businessSubscription.findMany({ where: { businessId, locationId: { not: null } }, include: VIEW_INCLUDE, orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }] }),
      this.prisma.businessSubscription.findMany({ where: { businessId, locationId: null }, select: { status: true, startDate: true, endDate: true } }),
    ]);
    const wideActive = businessWide.some((row) => row.status === 'ACTIVE' && dateOnly(row.startDate) <= today && dateOnly(row.endDate) >= today);
    return {
      businessId,
      hasBusinessWide: businessWide.length > 0,
      referral: business.resellerReferral ? { id: business.resellerReferral.id, resellerId: business.resellerReferral.resellerId, resellerName: business.resellerReferral.reseller.name, couponCode: business.resellerReferral.coupon.code } : null,
      locations: locations.map((location) => {
        const history = rows.filter((row) => row.locationId === location.id).map(viewOf);
        const covering = history.find((row) => row.status === 'ACTIVE' && row.startDate <= today && row.endDate >= today);
        const current = covering ?? history.find((row) => row.status === 'PENDING') ?? history[0] ?? null;
        return { id: location.id, name: location.name, code: location.code, status: location.status, access: wideActive || !!covering, current, history };
      }),
    };
  }
}

export function viewOf(row: ViewRow): LocationSubscriptionView {
  const payment = row.payments[0] ?? null;
  const livePayment = row.payments.find((p) => !p.refundedAt);
  return {
    id: row.id,
    locationId: row.locationId!,
    locationName: row.location?.name ?? '',
    plan: row.plan,
    startDate: dateOnly(row.startDate),
    endDate: dateOnly(row.endDate),
    status: row.status,
    currency: row.currency,
    amount: row.amount ? money(row.amount) : null,
    taxMode: row.taxMode,
    taxPercent: row.taxPercent ? money(row.taxPercent) : null,
    taxAmount: row.taxAmount ? money(row.taxAmount) : null,
    totalAmount: row.totalAmount ? money(row.totalAmount) : null,
    paid: !!livePayment || !!row.packageAllocation,
    renewal: row.renewalOfId !== null,
    payment: payment ? { id: payment.id, amount: money(payment.amount), currency: payment.currency, paymentDate: dateOnly(payment.paymentDate), referenceNumber: payment.referenceNumber, refundedAt: payment.refundedAt?.toISOString() ?? null } : null,
    package: row.packageAllocation ? { purchaseId: row.packageAllocation.purchaseId, name: row.packageAllocation.purchase.name } : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export { VIEW_INCLUDE as LOCATION_SUBSCRIPTION_INCLUDE };
