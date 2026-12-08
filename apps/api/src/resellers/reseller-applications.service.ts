// Business referrals (owner request 2026-12-07). A coupon holder submits a business on the public form, or a signed-in
// reseller from the reseller app; the coupon is checked (and locked, so its usage limit holds), duplicates are refused,
// and the referral waits for the Super Admin's review. A referral never creates a hotel account or gives access to
// CloudInn: the Super Admin creates the business with the existing console flow, then links the approved referral to it,
// which fixes the attribution (reseller, coupon, and a copy of the commission rules) for good.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { resellerQuote, resellerTotalRooms, type Paginated, type ResellerApplicationDetail, type ResellerApplicationRow, type ResellerLocation, type ResellerOwnReferral, type ResellerQuote } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { money } from './reseller-ledger.js';
import { notifyReseller, notifySuperAdmins } from './reseller-notifications.js';
import { commissionRuleOf, ResellerCouponsService } from './reseller-coupons.service.js';
import { ResellerPricingService } from './reseller-pricing.service.js';
import type { ApplicationListQueryDto, LinkBusinessDto, RejectApplicationDto, ReviewApplicationDto, SubmitApplicationDto } from './resellers.dto.js';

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
    private readonly pricing: ResellerPricingService,
  ) {}

  // Saves a referral as Pending Review after checking the coupon and duplicates.
  async submit(dto: SubmitApplicationDto, by: Submitter): Promise<{ id: string; status: 'PENDING_REVIEW' }> {
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const coupon = await this.coupons.lockUsable(tx, dto.couponCode);
        // Serialises submissions for one email and for one business name, so two at once cannot both pass the duplicate check.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reseller-application:${dto.email}`}::text, 0))::text AS locked`;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reseller-application-name:${dto.businessName.toLowerCase()}`}::text, 0))::text AS locked`;
        // A duplicate: the same email, or the same business name with the same phone number (digits only) or the same city
        // (city only when given; the form no longer asks for it, owner request 2026-12-07), or a CloudInn business with this email.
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
        // The price for all locations' rooms and the reseller's commission, worked out again here; it must match what the form
        // showed (owner request 2026-12-07: the total and the commission are shown before a business can be sent).
        const pricing = await this.pricing.get(tx);
        if (!pricing) throw new ConflictException('Pricing has not been set up yet, so a business cannot be registered. Please contact CloudInn.');
        const locations: ResellerLocation[] = dto.locations.map((location) => ({ name: location.name, rooms: location.rooms }));
        const totalRooms = resellerTotalRooms(locations);
        const quote = resellerQuote(pricing, locations, commissionRuleOf(coupon));
        if (Number(quote.amount) !== Number(dto.quotedAmount)) throw new ConflictException('The price has changed since the total was shown. Check the new total and send the business again.');
        const created = await tx.resellerApplication.create({
          data: {
            couponId: coupon.id,
            couponCode: coupon.code,
            resellerId: by.kind === 'reseller' ? by.resellerId : null,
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
            metadata: { couponCode: coupon.code, businessName: dto.businessName, source: created.source, totalRooms, amount: `${quote.currency} ${quote.amount}` },
          },
          tx,
        );
        await notifySuperAdmins(tx, { title: 'New business referral', body: `${dto.businessName} (${totalRooms} room${totalRooms === 1 ? '' : 's'}, ${quote.currency} ${quote.amount}) was referred with coupon ${coupon.code}.`, link: `/super-admin/resellers/applications/${created.id}` }, by.kind === 'reseller' ? by.resellerId : null);
        if (by.kind === 'reseller') await notifyReseller(tx, by.resellerId, { title: 'Referral submitted', body: `${dto.businessName} was submitted and is waiting for review.`, link: '/reseller/referrals' });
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
        referral: { select: { id: true, commissionType: true, commissionValue: true, fixedCurrency: true, commissionBasis: true, createdAt: true, business: { select: { id: true, name: true } }, _count: { select: { commissions: true } } } },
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
        ? { id: row.referral.id, commissionType: row.referral.commissionType, commissionValue: money(row.referral.commissionValue), fixedCurrency: row.referral.fixedCurrency, commissionBasis: row.referral.commissionBasis, linkedAt: row.referral.createdAt.toISOString(), commissions: row.referral._count.commissions }
        : null,
      history: history.map((entry) => ({
        at: entry.createdAt.toISOString(),
        action: entry.action,
        by: entry.superAdmin?.name ?? entry.reseller?.name ?? (entry.actorType === 'SYSTEM' ? 'Public form' : null),
        details: historyDetails(entry.metadata),
      })),
    };
  }

  async approve(applicationId: string, dto: ReviewApplicationDto, actor: SuperAdminActor): Promise<ResellerApplicationDetail> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, applicationId);
      await tx.resellerApplication.update({ where: { id: row.id }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null, ...(dto.internalRemarks !== undefined ? { internalRemarks: dto.internalRemarks } : {}) } });
      await this.audit.record({ ...actor, action: 'reseller_application.approved', entityType: 'ResellerApplication', entityId: row.id, metadata: dto.internalRemarks ? { remarks: dto.internalRemarks } : {} }, tx);
      if (row.resellerId) await notifyReseller(tx, row.resellerId, { title: 'Referral approved', body: `${row.businessName} was approved.`, link: '/reseller/referrals' });
    });
    return this.detail(applicationId);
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

  // Links an approved referral to the CloudInn business it became; copies the coupon's commission rules for good.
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
            linkedBySuperAdminId: actor.superAdminId ?? null,
          },
        });
        if (!row.resellerId) await tx.resellerApplication.update({ where: { id: row.id }, data: { resellerId } });
        await this.audit.record(
          { ...actor, businessId: business.id, action: 'reseller_application.linked', entityType: 'ResellerApplication', entityId: row.id, metadata: { referralId: referral.id, business: business.name, resellerId, commissionType: referral.commissionType, commissionValue: money(referral.commissionValue), fixedCurrency: referral.fixedCurrency, commissionBasis: referral.commissionBasis } },
          tx,
        );
        await notifyReseller(tx, resellerId, { title: 'Business is live on CloudInn', body: `${row.businessName} is now a CloudInn business. You earn a commission on its subscription payments.`, link: '/reseller/referrals' });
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
      if (row.resellerId) await notifyReseller(tx, row.resellerId, { title: 'Referral removed', body: `${row.businessName} was removed from your referrals by the CloudInn team.`, link: '/reseller/referrals' });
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
      if (!chosenAtLink) await notifyReseller(tx, referral.resellerId, { title: 'Business unlinked', body: `${row.businessName} is no longer linked to a CloudInn business, so its payments do not earn commission until it is linked again.`, link: '/reseller/referrals' });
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
