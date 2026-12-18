// Business referrals (owner request 2026-12-07). A coupon holder submits a business on the public form, or a signed-in
// reseller from the reseller app; the coupon is checked (and locked, so its usage limit holds), duplicates are refused,
// and the referral waits for the Super Admin's review. A referral never creates a hotel account or gives access to
// CloudMyHotel: the Super Admin creates the business with the existing console flow, then links the approved referral to it,
// which fixes the attribution (reseller, coupon, and a copy of the commission rules) for good.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isLocationQuote, locationQuote, type LocationQuote, type Paginated, type ResellerApplicationDetail, type ResellerApplicationRow, type ResellerLocation, type ResellerOwnReferral, type ResellerPricingPeriod, type ResellerQuote } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { money } from './reseller-ledger.js';
import { notifyReseller, notifySuperAdmins } from './reseller-notifications.js';
import { commissionRuleOf, ResellerCouponsService } from './reseller-coupons.service.js';
import { LocationSubscriptionsService, lockBusiness } from './location-subscriptions.service.js';
import type { ApproveReferralDto } from './reseller-management.dto.js';
import type { ApplicationListQueryDto, LinkBusinessDto, RejectApplicationDto, ReviewApplicationDto, SubmitApplicationDto } from './resellers.dto.js';
import { SubscriptionPricingService } from './subscription-pricing.service.js';

const ROW_INCLUDE = {
  reseller: { select: { id: true, name: true } },
  referral: { select: { business: { select: { id: true, name: true } }, _count: { select: { commissions: true } } } },
} satisfies Prisma.ResellerApplicationInclude;

type Row = Prisma.ResellerApplicationGetPayload<{ include: typeof ROW_INCLUDE }>;

export type Submitter = { kind: 'public'; meta: Pick<AuditEntry, 'ipAddress' | 'userAgent'> } | { kind: 'reseller'; resellerId: string; meta: Pick<AuditEntry, 'ipAddress' | 'userAgent'> };

const DUPLICATE = 'This business has already been registered. A business can be referred only once.';

@Injectable()
export class ResellerApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly coupons: ResellerCouponsService,
    private readonly pricing: SubscriptionPricingService,
    private readonly locationSubscriptions: LocationSubscriptionsService,
  ) {}

  // Saves a referral as Pending Review after checking the coupon and duplicates.
  async submit(dto: SubmitApplicationDto, by: Submitter): Promise<{ id: string; status: 'PENDING_REVIEW' }> {
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const coupon = await this.coupons.lockUsable(tx, dto.couponCode);
        // A coupon with an owner identifies that reseller (owner request 2026-12-11): another reseller cannot use it, and a
        // referral from the public form is attributed to the owner.
        if (coupon.resellerId && by.kind === 'reseller' && by.resellerId !== coupon.resellerId) throw new BadRequestException(['This coupon belongs to another reseller.']);
        const resellerId = by.kind === 'reseller' ? by.resellerId : coupon.resellerId;
        if (resellerId) await assertCanAddBusiness(tx, resellerId);
        const names = dto.locations.map((location) => location.name.trim().toLowerCase());
        if (new Set(names).size !== names.length) throw new BadRequestException(['Each location needs a different name.']);
        // Serialises submissions for one email and for one business name, so two at once cannot both pass the duplicate check.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reseller-application:${dto.email}`}::text, 0))::text AS locked`;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reseller-application-name:${dto.businessName.toLowerCase()}`}::text, 0))::text AS locked`;
        // A duplicate: the same email, or the same business name with the same phone number (digits only) or the same city
        // (city only when given; the form no longer asks for it, owner request 2026-12-07), or a CloudMyHotel business with this email.
        const city = dto.city ?? '';
        const phoneDigits = dto.phone.replace(/[^0-9]/g, '');
        const [open] = await tx.$queryRaw<{ count: number }[]>`
          SELECT count(*)::int AS count FROM "reseller_applications"
          WHERE "status" <> 'REJECTED'
            AND ("email" = ${dto.email}
              OR (lower("businessName") = lower(${dto.businessName})
                AND (regexp_replace("phone", '[^0-9]', '', 'g') = ${phoneDigits} OR (${city} <> '' AND lower("city") = lower(${city})))))`;
        const duplicate =
          open!.count > 0 ||
          (await tx.business.count({ where: { contactEmail: { equals: dto.email, mode: 'insensitive' } } })) > 0;
        if (duplicate) throw new ConflictException(DUPLICATE);
        // Price per location (owner request 2026-12-11): locations × the price in force for the chosen duration, plus GST from
        // the billing settings, worked out again here; it must match the total the form showed.
        const quote = await this.quoteFor(tx, dto.plan ?? null, dto.locations.length, commissionRuleOf(coupon));
        const locations: ResellerLocation[] = dto.locations.map((location) => ({ name: location.name, rooms: location.rooms ?? 0 }));
        const roomCounts = dto.locations.map((location) => location.rooms).filter((rooms): rooms is number => typeof rooms === 'number');
        const totalRooms = roomCounts.length === dto.locations.length ? roomCounts.reduce((sum, rooms) => sum + rooms, 0) : null;
        if (Number(quote.total) !== Number(dto.quotedAmount)) throw new ConflictException('The price has changed since the total was shown. Check the new total and send the business again.');
        const created = await tx.resellerApplication.create({
          data: {
            couponId: coupon.id,
            couponCode: coupon.code,
            resellerId,
            source: by.kind === 'reseller' ? 'RESELLER_APP' : 'PUBLIC_FORM',
            businessName: dto.businessName,
            contactName: dto.contactName,
            email: dto.email,
            phone: dto.phone,
            country: dto.country ?? '',
            city: dto.city ?? '',
            address: dto.address,
            remarks: dto.remarks ?? null,
            locations: locations as unknown as Prisma.InputJsonValue,
            totalRooms,
            quote: quote as unknown as Prisma.InputJsonValue,
          },
        });
        await this.audit.record(
          {
            ...(by.kind === 'reseller' ? { actorType: 'RESELLER' as const, resellerId: by.resellerId } : { actorType: 'SYSTEM' as const }),
            ...by.meta,
            action: 'reseller_application.submitted',
            entityType: 'ResellerApplication',
            entityId: created.id,
            metadata: { couponCode: coupon.code, businessName: dto.businessName, source: created.source, locations: dto.locations.length, plan: quote.plan, amount: `${quote.currency} ${quote.total}` },
          },
          tx,
        );
        await notifySuperAdmins(tx, { title: 'New business referral', body: `${dto.businessName} (${dto.locations.length} location${dto.locations.length === 1 ? '' : 's'}, ${quote.currency} ${quote.total}) was referred with coupon ${coupon.code}.`, link: `/super-admin/resellers/applications/${created.id}` }, by.kind === 'reseller' ? by.resellerId : null);
        if (resellerId) await notifyReseller(tx, resellerId, { title: 'Referral submitted', body: `${dto.businessName} was submitted and is waiting for review.`, link: '/reseller/referrals' });
        return created.id;
      });
      return { id, status: 'PENDING_REVIEW' };
    } catch (error) {
      // The partial unique index on open referrals' emails, when two submissions race past the check.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException(DUPLICATE);
      throw error;
    }
  }

  async list(query: ApplicationListQueryDto): Promise<Paginated<ResellerApplicationRow>> {
    const where = this.where(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerApplication.findMany({ where, include: ROW_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.resellerApplication.count({ where }),
    ]);
    return toPage(rows.map(rowView), total, query);
  }

  async detail(applicationId: string): Promise<ResellerApplicationDetail> {
    const row = await this.prisma.resellerApplication.findUnique({
      where: { id: applicationId },
      include: {
        ...ROW_INCLUDE,
        coupon: { select: { id: true, name: true, code: true, status: true } },
        reviewedBy: { select: { name: true } },
        createdReseller: { select: { id: true, name: true, username: true } },
        referral: { select: { id: true, commissionType: true, commissionValue: true, fixedCurrency: true, commissionBasis: true, renewalCommissionValue: true, createdAt: true, business: { select: { id: true, name: true } }, _count: { select: { commissions: true } } } },
      },
    });
    if (!row) throw new NotFoundException('Referral not found.');
    const history = await this.prisma.auditLog.findMany({
      where: { entityType: 'ResellerApplication', entityId: row.id },
      include: { superAdmin: { select: { name: true } }, reseller: { select: { name: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return {
      ...rowView(row),
      address: row.address,
      locations: locationsOf(row.locations),
      remarks: row.remarks,
      internalRemarks: row.internalRemarks,
      rejectionReason: row.rejectionReason,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewedBy: row.reviewedBy?.name ?? null,
      coupon: row.coupon,
      createdReseller: row.createdReseller,
      referral: row.referral
        ? { id: row.referral.id, commissionType: row.referral.commissionType, commissionValue: money(row.referral.commissionValue), fixedCurrency: row.referral.fixedCurrency, commissionBasis: row.referral.commissionBasis, renewalCommissionValue: row.referral.renewalCommissionValue ? money(row.referral.renewalCommissionValue) : null, linkedAt: row.referral.createdAt.toISOString(), commissions: row.referral._count.commissions }
        : null,
      history: history.map((entry) => ({
        at: entry.createdAt.toISOString(),
        action: entry.action,
        by: entry.superAdmin?.name ?? entry.reseller?.name ?? (entry.actorType === 'SYSTEM' ? 'Public form' : null),
        details: historyDetails(entry.metadata),
      })),
    };
  }

  // Approves a referral (owner request 2026-12-11). When the reseller is known (sent from the reseller app, or with a
  // coupon that belongs to a reseller), approval creates the CloudMyHotel business and its locations, links the referral (the
  // attribution is fixed for good), and gives each location a Pending subscription at today's price: nothing can be used
  // until each location's payment is recorded. A public referral with no reseller yet is only approved; the Super Admin
  // creates the reseller account and links the business as before.
  async approve(applicationId: string, dto: ApproveReferralDto, actor: SuperAdminActor): Promise<ResellerApplicationDetail> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const row = await this.lockPending(tx, applicationId);
        await tx.resellerApplication.update({ where: { id: row.id }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null, ...(dto.internalRemarks !== undefined ? { internalRemarks: dto.internalRemarks } : {}) } });
        await this.audit.record({ ...actor, action: 'reseller_application.approved', entityType: 'ResellerApplication', entityId: row.id, metadata: dto.internalRemarks ? { remarks: dto.internalRemarks } : {} }, tx);
        if (!row.resellerId) return;
        const reseller = await tx.reseller.findFirst({ where: { id: row.resellerId, deletedAt: null }, select: { id: true } });
        if (!reseller) throw new ConflictException('The reseller of this referral was deleted. Reject the referral instead.');
        if ((await tx.business.count({ where: { contactEmail: { equals: row.email, mode: 'insensitive' }, archivedAt: null } })) > 0) throw new ConflictException(DUPLICATE);
        const coupon = await tx.resellerCoupon.findUniqueOrThrow({ where: { id: row.couponId } });
        const saved = quoteOf(row.quote);
        const settings = await this.pricing.settings(tx);
        const plan: ResellerPricingPeriod = isLocationQuote(saved) ? saved.plan : settings.defaultPlan;
        const currency = isLocationQuote(saved) ? saved.currency : settings.currency;
        const business = await tx.business.create({ data: { name: row.businessName, contactEmail: row.email, contactPhone: row.phone, address: row.address } });
        await this.audit.record({ ...actor, action: 'business.created', businessId: business.id, entityType: 'Business', entityId: business.id, metadata: { name: business.name, fromReferral: row.id } }, tx);
        await lockBusiness(tx, business.id);
        const names = locationsOf(row.locations).map((location) => location.name);
        const locationIds = await createLocations(tx, this.audit, business.id, names.length > 0 ? names : [row.businessName], dto, actor);
        const referral = await tx.resellerReferral.create({
          data: {
            applicationId: row.id,
            resellerId: reseller.id,
            couponId: coupon.id,
            businessId: business.id,
            commissionType: coupon.commissionType,
            commissionValue: coupon.commissionValue,
            fixedCurrency: coupon.fixedCurrency,
            commissionBasis: coupon.commissionBasis,
            renewalCommissionValue: coupon.commissionBasis === 'EVERY_PAYMENT' ? coupon.renewalCommissionValue : null,
            linkedBySuperAdminId: actor.superAdminId ?? null,
          },
        });
        for (const locationId of locationIds) await this.locationSubscriptions.createPending(tx, { businessId: business.id, locationId, plan, currency }, actor);
        await this.audit.record({ ...actor, businessId: business.id, action: 'reseller_application.linked', entityType: 'ResellerApplication', entityId: row.id, metadata: { referralId: referral.id, business: business.name, resellerId: reseller.id, locations: locationIds.length, plan } }, tx);
        await notifyReseller(tx, reseller.id, { title: 'Referral approved', body: `${row.businessName} was approved with ${locationIds.length} location${locationIds.length === 1 ? '' : 's'}. Each location starts once its subscription is paid; you earn commission per paid location.`, link: '/reseller/referrals' });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This business or referral is already linked.');
      throw error;
    }
    return this.detail(applicationId);
  }

  // The quote for some locations at the price in force for a duration (the billing settings' default when none is given).
  async quoteFor(tx: Prisma.TransactionClient, plan: ResellerPricingPeriod | null, count: number, rule: ReturnType<typeof commissionRuleOf> | null): Promise<LocationQuote> {
    const settings = await this.pricing.settings(tx);
    const chosen = plan ?? settings.defaultPlan;
    const price = await this.pricing.priceOn(tx, settings.currency, chosen);
    if (!price) throw new ConflictException('Pricing has not been set up yet, so a business cannot be registered. Please contact CloudMyHotel.');
    return locationQuote({ id: price.id, currency: price.currency, plan: chosen, pricePerLocation: money(price.pricePerLocation) }, count, settings, rule);
  }

  async reject(applicationId: string, dto: RejectApplicationDto, actor: SuperAdminActor): Promise<ResellerApplicationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, applicationId);
      await tx.resellerApplication.update({ where: { id: row.id }, data: { status: 'REJECTED', rejectionReason: dto.reason, reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null, ...(dto.internalRemarks !== undefined ? { internalRemarks: dto.internalRemarks } : {}) } });
      await this.audit.record({ ...actor, action: 'reseller_application.rejected', entityType: 'ResellerApplication', entityId: row.id, metadata: { reason: dto.reason, ...(dto.internalRemarks ? { remarks: dto.internalRemarks } : {}) } }, tx);
      if (row.resellerId) await notifyReseller(tx, row.resellerId, { title: 'Referral rejected', body: `${row.businessName} was rejected: ${dto.reason}`, link: '/reseller/referrals' });
    });
    return this.detail(applicationId);
  }

  // Saves the internal remarks (any status).
  async remarks(applicationId: string, dto: ReviewApplicationDto, actor: SuperAdminActor): Promise<ResellerApplicationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.resellerApplication.findUnique({ where: { id: applicationId } });
      if (!row) throw new NotFoundException('Referral not found.');
      await tx.resellerApplication.update({ where: { id: row.id }, data: { internalRemarks: dto.internalRemarks ?? null } });
      await this.audit.record({ ...actor, action: 'reseller_application.remarks_saved', entityType: 'ResellerApplication', entityId: row.id, metadata: { remarks: dto.internalRemarks ?? null } }, tx);
    });
    return this.detail(applicationId);
  }

  // Links an approved referral to the CloudMyHotel business it became; copies the coupon's commission rules for good.
  async link(applicationId: string, dto: LinkBusinessDto, actor: SuperAdminActor): Promise<ResellerApplicationDetail> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_applications" WHERE "id" = ${applicationId}::uuid FOR UPDATE`;
        if (!locked) throw new NotFoundException('Referral not found.');
        const row = await tx.resellerApplication.findUniqueOrThrow({ where: { id: applicationId }, include: { coupon: true, referral: true } });
        if (row.status !== 'APPROVED') throw new ConflictException('Only an approved referral can be linked to a business.');
        if (row.referral) throw new ConflictException('This referral is already linked to a business.');
        const resellerId = row.resellerId ?? dto.resellerId;
        if (!resellerId) throw new BadRequestException(['Create the reseller account for this referral (or choose the reseller) before linking it.']);
        if (row.resellerId && dto.resellerId && dto.resellerId !== row.resellerId) throw new BadRequestException(['This referral already belongs to another reseller.']);
        if (!(await tx.reseller.findFirst({ where: { id: resellerId, deletedAt: null } }))) throw new NotFoundException('Reseller not found.');
        const business = await tx.business.findFirst({ where: { id: dto.businessId, archivedAt: null }, select: { id: true, name: true } });
        if (!business) throw new NotFoundException('Business not found.');
        if (await tx.resellerReferral.findUnique({ where: { businessId: business.id } })) throw new ConflictException('This business is already linked to another referral.');
        const referral = await tx.resellerReferral.create({
          data: {
            applicationId: row.id,
            resellerId,
            couponId: row.couponId,
            businessId: business.id,
            commissionType: row.coupon.commissionType,
            commissionValue: row.coupon.commissionValue,
            fixedCurrency: row.coupon.fixedCurrency,
            commissionBasis: row.coupon.commissionBasis,
            renewalCommissionValue: row.coupon.commissionBasis === 'EVERY_PAYMENT' ? row.coupon.renewalCommissionValue : null,
            linkedBySuperAdminId: actor.superAdminId ?? null,
          },
        });
        if (!row.resellerId) await tx.resellerApplication.update({ where: { id: row.id }, data: { resellerId } });
        await this.audit.record(
          { ...actor, businessId: business.id, action: 'reseller_application.linked', entityType: 'ResellerApplication', entityId: row.id, metadata: { referralId: referral.id, business: business.name, resellerId, commissionType: referral.commissionType, commissionValue: money(referral.commissionValue), fixedCurrency: referral.fixedCurrency, commissionBasis: referral.commissionBasis, renewalCommissionValue: referral.renewalCommissionValue ? money(referral.renewalCommissionValue) : null } },
          tx,
        );
        await notifyReseller(tx, resellerId, { title: 'Business is live on CloudMyHotel', body: `${row.businessName} is now a CloudMyHotel business. You earn a commission on its subscription payments.`, link: '/reseller/referrals' });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This business or referral is already linked.');
      throw error;
    }
    return this.detail(applicationId);
  }

  // Deletes a referral (owner request 2026-12-07), e.g. a test entry or one sent by mistake. Refused once commission was
  // earned under its link: commissions and the wallet ledger point at the link (refund the payment to cancel or reverse
  // them instead). A link without commission is removed with it, and a reseller account created from it is kept (only its
  // "created from" reference is cleared). The row is removed; the audit log keeps a copy of what was deleted.
  async remove(applicationId: string, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_applications" WHERE "id" = ${applicationId}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Referral not found.');
      const row = await tx.resellerApplication.findUniqueOrThrow({ where: { id: applicationId }, include: { createdReseller: { select: { id: true, name: true } } } });
      // Locked like unlink, so a payment being recorded at the same moment either finishes first (and is counted) or finds no link.
      const [link] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_referrals" WHERE "applicationId" = ${applicationId}::uuid FOR UPDATE`;
      const referral = link ? await tx.resellerReferral.findUniqueOrThrow({ where: { id: link.id }, include: { business: { select: { id: true, name: true } } } }) : null;
      if (referral) {
        const commissions = await tx.resellerCommission.count({ where: { referralId: referral.id } });
        if (commissions > 0) {
          throw new ConflictException(
            `${row.businessName} has ${commissions === 1 ? 'a commission' : `${commissions} commissions`} under its link to ${referral.business.name}, so it cannot be deleted (the reseller's wallet history depends on it). Refund the subscription payment to cancel or reverse a commission.`,
          );
        }
        await tx.resellerReferral.delete({ where: { id: referral.id } });
      }
      if (row.createdReseller) await tx.reseller.update({ where: { id: row.createdReseller.id }, data: { sourceApplicationId: null } });
      await tx.resellerApplication.delete({ where: { id: row.id } });
      await this.audit.record(
        {
          ...actor,
          ...(referral ? { businessId: referral.business.id } : {}),
          action: 'reseller_application.deleted',
          entityType: 'ResellerApplication',
          entityId: row.id,
          metadata: {
            businessName: row.businessName,
            contactName: row.contactName,
            email: row.email,
            phone: row.phone,
            couponCode: row.couponCode,
            status: row.status,
            source: row.source,
            resellerId: row.resellerId,
            createdAt: row.createdAt.toISOString(),
            ...(referral ? { unlinkedBusiness: referral.business.name, referralId: referral.id } : {}),
            ...(row.createdReseller ? { resellerAccountKept: row.createdReseller.name } : {}),
            ...(row.totalRooms !== null ? { totalRooms: row.totalRooms } : {}),
          },
        },
        tx,
      );
      if (row.resellerId) await notifyReseller(tx, row.resellerId, { title: 'Referral removed', body: `${row.businessName} was removed from your referrals by the CloudMyHotel team.`, link: '/reseller/referrals' });
    });
  }

  // Removes the link between an approved referral and a business (owner request 2026-12-07, e.g. linked to the wrong
  // business). Allowed only while the business has no commission record under this link: the wallet ledger and commission
  // history point at the link, so once commission exists the link is kept (refund the payment to cancel or reverse it).
  // The referral goes back to "approved, not linked" and can be linked again. If the reseller was chosen when linking (a
  // public referral whose account was not created from it), that choice is cleared too.
  async unlink(applicationId: string, actor: SuperAdminActor): Promise<ResellerApplicationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_applications" WHERE "id" = ${applicationId}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Referral not found.');
      const row = await tx.resellerApplication.findUniqueOrThrow({ where: { id: applicationId }, include: { createdReseller: { select: { id: true } } } });
      // Locked, so a subscription payment being recorded at the same moment either finishes first (and its commission is
      // counted below) or waits and then finds no link.
      const [link] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_referrals" WHERE "applicationId" = ${applicationId}::uuid FOR UPDATE`;
      if (!link) throw new ConflictException('This referral is not linked to a business.');
      const referral = await tx.resellerReferral.findUniqueOrThrow({ where: { id: link.id }, include: { business: { select: { id: true, name: true } } } });
      const commissions = await tx.resellerCommission.count({ where: { referralId: referral.id } });
      if (commissions > 0) {
        throw new ConflictException(
          `${referral.business.name} already has ${commissions === 1 ? 'a commission' : `${commissions} commissions`} under this link, so it cannot be unlinked (the reseller's wallet history depends on it). Refund the subscription payment to cancel or reverse a commission.`,
        );
      }
      await tx.resellerReferral.delete({ where: { id: referral.id } });
      const chosenAtLink = row.source === 'PUBLIC_FORM' && !row.createdReseller && row.resellerId !== null;
      if (chosenAtLink) await tx.resellerApplication.update({ where: { id: row.id }, data: { resellerId: null } });
      await this.audit.record(
        { ...actor, businessId: referral.business.id, action: 'reseller_application.unlinked', entityType: 'ResellerApplication', entityId: row.id, metadata: { referralId: referral.id, business: referral.business.name, resellerId: referral.resellerId, resellerCleared: chosenAtLink } },
        tx,
      );
      if (!chosenAtLink) await notifyReseller(tx, referral.resellerId, { title: 'Business unlinked', body: `${row.businessName} is no longer linked to a CloudMyHotel business, so its payments do not earn commission until it is linked again.`, link: '/reseller/referrals' });
    });
    return this.detail(applicationId);
  }

  // A reseller's own referrals (never internal remarks).
  async own(resellerId: string, query: ApplicationListQueryDto): Promise<Paginated<ResellerOwnReferral>> {
    const where: Prisma.ResellerApplicationWhereInput = { AND: [{ resellerId }, this.where(query)] };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerApplication.findMany({ where, include: { referral: { select: { id: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.resellerApplication.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        businessName: row.businessName,
        contactName: row.contactName,
        email: row.email,
        phone: row.phone,
        country: row.country,
        city: row.city,
        couponCode: row.couponCode,
        status: row.status,
        rejectionReason: row.rejectionReason,
        locations: locationsOf(row.locations),
        totalRooms: row.totalRooms,
        quote: quoteOf(row.quote),
        linked: row.referral !== null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      query,
    );
  }

  private where(query: ApplicationListQueryDto): Prisma.ResellerApplicationWhereInput {
    const search = query.search?.trim();
    return {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { businessName: { contains: search, mode: 'insensitive' } },
              { contactName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search.toLowerCase() } },
              { phone: { contains: search } },
              { couponCode: { contains: search.toUpperCase() } },
            ],
          }
        : {}),
    };
  }

  private async lockPending(tx: Prisma.TransactionClient, applicationId: string) {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_applications" WHERE "id" = ${applicationId}::uuid FOR UPDATE`;
    if (!locked) throw new NotFoundException('Referral not found.');
    const row = await tx.resellerApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (row.status !== 'PENDING_REVIEW') throw new ConflictException(`This referral was already ${row.status === 'APPROVED' ? 'approved' : 'rejected'}.`);
    return row;
  }
}

// A Single business reseller refers one business (owner request 2026-12-11); more locations are added to it instead.
export async function assertCanAddBusiness(tx: Prisma.TransactionClient, resellerId: string): Promise<void> {
  const reseller = await tx.reseller.findUnique({ where: { id: resellerId }, select: { type: true } });
  if (reseller?.type !== 'SINGLE') return;
  // Serialises this reseller's submissions, so two at once cannot both pass.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reseller-single:${resellerId}`}::text, 0))::text AS locked`;
  const open = await tx.resellerApplication.count({ where: { resellerId, status: { not: 'REJECTED' } } });
  if (open > 0) throw new ConflictException('A Single business reseller can refer one business. Add more locations to your business instead, or ask CloudMyHotel to make you a Bulk reseller.');
}

// Creates locations for a business with codes made from their names (unique in the business), as the console would.
export async function createLocations(tx: Prisma.TransactionClient, audit: AuditLogService, businessId: string, names: string[], dto: Pick<ApproveReferralDto, 'timezone' | 'currencyCode'>, actor: SuperAdminActor): Promise<string[]> {
  const existing = await tx.location.findMany({ where: { businessId }, select: { name: true, code: true } });
  const usedNames = new Set(existing.map((l) => l.name.toLowerCase()));
  const usedCodes = new Set(existing.map((l) => l.code));
  const ids: string[] = [];
  for (const raw of names) {
    let name = raw.trim().slice(0, 160);
    for (let n = 2; usedNames.has(name.toLowerCase()); n++) name = `${raw.trim().slice(0, 150)} ${n}`;
    usedNames.add(name.toLowerCase());
    const stem = (name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LOC').padEnd(2, '0');
    let code = stem;
    for (let n = 2; usedCodes.has(code); n++) code = `${stem.slice(0, 12 - String(n).length)}${n}`;
    usedCodes.add(code);
    const created = await tx.location.create({ data: { businessId, name, code, timezone: dto.timezone ?? 'Asia/Kolkata', currencyCode: dto.currencyCode ?? 'INR', taxRatePercent: 0 } });
    await audit.record({ ...actor, action: 'location.created', businessId, locationId: created.id, entityType: 'Location', entityId: created.id, metadata: { name: created.name, code: created.code } }, tx);
    ids.push(created.id);
  }
  return ids;
}

function rowView(row: Row): ResellerApplicationRow {
  return {
    id: row.id,
    businessName: row.businessName,
    contactName: row.contactName,
    email: row.email,
    phone: row.phone,
    country: row.country,
    city: row.city,
    couponCode: row.couponCode,
    source: row.source,
    status: row.status,
    reseller: row.reseller,
    totalRooms: row.totalRooms,
    quote: quoteOf(row.quote),
    business: row.referral?.business ?? null,
    canDelete: (row.referral?._count.commissions ?? 0) === 0,
    createdAt: row.createdAt.toISOString(),
  };
}

// The saved locations and quote (JSON written only by submit above).
function locationsOf(value: Prisma.JsonValue): ResellerLocation[] {
  return Array.isArray(value) ? (value as unknown as ResellerLocation[]) : [];
}

function quoteOf(value: Prisma.JsonValue): ResellerQuote | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as unknown as ResellerQuote) : null;
}

// A short readable line from an audit entry's details.
function historyDetails(metadata: Prisma.JsonValue): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const m = metadata as Record<string, unknown>;
  const parts = [
    typeof m.reason === 'string' ? `Reason: ${m.reason}` : null,
    typeof m.remarks === 'string' ? `Remarks: ${m.remarks}` : null,
    typeof m.business === 'string' ? `Business: ${m.business}` : null,
    typeof m.username === 'string' ? `Username: ${m.username}` : null,
    typeof m.couponCode === 'string' ? `Coupon: ${m.couponCode}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
