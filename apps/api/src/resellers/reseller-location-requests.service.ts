// Add Location requests (owner request 2026-12-11). A reseller asks for more locations for a business they already
// referred; the Super Admin approves or rejects it. Approval adds the locations to the same business under the same
// referral (no new referral; the original attribution stays) and gives each a Pending subscription, unusable until paid.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isLocationQuote, type LocationQuote, type ResellerLocationRequestRow } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { LocationSubscriptionsService, lockBusiness } from './location-subscriptions.service.js';
import { createLocations, ResellerApplicationsService } from './reseller-applications.service.js';
import type { ApproveReferralDto, RejectLocationRequestDto, SubmitLocationRequestDto } from './reseller-management.dto.js';
import { notifyReseller, notifySuperAdmins } from './reseller-notifications.js';

const INCLUDE = {
  business: { select: { id: true, name: true } },
  reseller: { select: { id: true, name: true } },
} satisfies Prisma.ResellerLocationRequestInclude;

type Row = Prisma.ResellerLocationRequestGetPayload<{ include: typeof INCLUDE }>;

const OPEN_DUPLICATE = 'This business already has an Add Location request waiting for review.';

@Injectable()
export class ResellerLocationRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly applications: ResellerApplicationsService,
    private readonly locationSubscriptions: LocationSubscriptionsService,
  ) {}

  // A reseller asks to add locations to one of their own referred businesses.
  async submit(resellerId: string, businessId: string, dto: SubmitLocationRequestDto, meta: Pick<AuditEntry, 'ipAddress' | 'userAgent'>): Promise<ResellerLocationRequestRow> {
    const names = dto.locations.map((location) => location.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) throw new BadRequestException(['Each location needs a different name.']);
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        // Only the reseller's own referred business (same 404 for another reseller's, so nothing leaks).
        const referral = await tx.resellerReferral.findFirst({ where: { businessId, resellerId, business: { archivedAt: null } }, include: { business: { select: { name: true, locations: { select: { name: true } } } } } });
        if (!referral) throw new NotFoundException('Business not found.');
        const taken = new Set(referral.business.locations.map((location) => location.name.toLowerCase()));
        const clash = dto.locations.find((location) => taken.has(location.name.trim().toLowerCase()));
        if (clash) throw new BadRequestException([`${referral.business.name} already has a location named ${clash.name}.`]);
        const quote = await this.applications.quoteFor(tx, dto.plan, dto.locations.length, { commissionType: referral.commissionType, commissionValue: referral.commissionValue.toFixed(2), fixedCurrency: referral.fixedCurrency, commissionBasis: referral.commissionBasis, renewalCommissionValue: referral.renewalCommissionValue?.toFixed(2) ?? null });
        if (Number(quote.total) !== Number(dto.quotedTotal)) throw new ConflictException('The price has changed since the total was shown. Check the new total and send the request again.');
        const created = await tx.resellerLocationRequest.create({
          data: { referralId: referral.id, resellerId, businessId, locations: dto.locations.map((location) => ({ name: location.name })) as Prisma.InputJsonValue, plan: dto.plan, quote: quote as unknown as Prisma.InputJsonValue, remarks: dto.remarks ?? null },
        });
        await this.audit.record({ actorType: 'RESELLER', resellerId, ...meta, businessId, action: 'reseller_location_request.submitted', entityType: 'ResellerLocationRequest', entityId: created.id, metadata: { locations: dto.locations.map((l) => l.name), plan: dto.plan, total: `${quote.currency} ${quote.total}` } }, tx);
        await notifySuperAdmins(tx, { title: 'Add Location request', body: `${referral.business.name}: ${dto.locations.length} new location${dto.locations.length === 1 ? '' : 's'} (${quote.currency} ${quote.total}) requested.`, link: '/super-admin/resellers/applications?tab=locations' }, resellerId);
        await notifyReseller(tx, resellerId, { title: 'Add Location request sent', body: `Your request for ${referral.business.name} is waiting for review.`, link: '/reseller/referrals' });
        return created.id;
      });
      return this.get(id);
    } catch (error) {
      // The partial unique index on one open request per business, when two requests race past each other.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException(OPEN_DUPLICATE);
      throw error;
    }
  }

  async list(status?: string, resellerId?: string): Promise<ResellerLocationRequestRow[]> {
    const rows = await this.prisma.resellerLocationRequest.findMany({
      where: { ...(status ? { status: status as Row['status'] } : {}), ...(resellerId ? { resellerId } : {}) },
      include: INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return rows.map(view);
  }

  async get(id: string): Promise<ResellerLocationRequestRow> {
    const row = await this.prisma.resellerLocationRequest.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException('Request not found.');
    return view(row);
  }

  // Adds the locations to the business with Pending subscriptions at the price in force today (the same referral).
  async approve(id: string, dto: ApproveReferralDto, actor: SuperAdminActor): Promise<ResellerLocationRequestRow> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, id);
      await lockBusiness(tx, row.businessId);
      const quote = row.quote as unknown as LocationQuote;
      const names = (row.locations as { name: string }[]).map((location) => location.name);
      const locationIds = await createLocations(tx, this.audit, row.businessId, names, dto, actor);
      for (const locationId of locationIds) await this.locationSubscriptions.createPending(tx, { businessId: row.businessId, locationId, plan: row.plan as LocationQuote['plan'], currency: isLocationQuote(quote) ? quote.currency : undefined }, actor);
      await tx.resellerLocationRequest.update({ where: { id }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null } });
      await this.audit.record({ ...actor, businessId: row.businessId, action: 'reseller_location_request.approved', entityType: 'ResellerLocationRequest', entityId: id, metadata: { locations: names, referralId: row.referralId, ...(dto.internalRemarks ? { remarks: dto.internalRemarks } : {}) } }, tx);
      await notifyReseller(tx, row.resellerId, { title: 'Locations approved', body: `${names.length} new location${names.length === 1 ? ' was' : 's were'} added. Each starts once its subscription is paid.`, link: '/reseller/referrals' });
    });
    return this.get(id);
  }

  async reject(id: string, dto: RejectLocationRequestDto, actor: SuperAdminActor): Promise<ResellerLocationRequestRow> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, id);
      await tx.resellerLocationRequest.update({ where: { id }, data: { status: 'REJECTED', rejectionReason: dto.reason, reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null } });
      await this.audit.record({ ...actor, businessId: row.businessId, action: 'reseller_location_request.rejected', entityType: 'ResellerLocationRequest', entityId: id, metadata: { reason: dto.reason } }, tx);
      await notifyReseller(tx, row.resellerId, { title: 'Add Location request rejected', body: `Your request was rejected: ${dto.reason}`, link: '/reseller/referrals' });
    });
    return this.get(id);
  }

  private async lockPending(tx: Prisma.TransactionClient, id: string) {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_location_requests" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!locked) throw new NotFoundException('Request not found.');
    const row = await tx.resellerLocationRequest.findUniqueOrThrow({ where: { id } });
    if (row.status !== 'PENDING_REVIEW') throw new ConflictException(`This request was already ${row.status === 'APPROVED' ? 'approved' : 'rejected'}.`);
    return row;
  }
}

function view(row: Row): ResellerLocationRequestRow {
  return {
    id: row.id,
    referralId: row.referralId,
    business: row.business,
    reseller: row.reseller,
    locations: row.locations as { name: string }[],
    plan: row.plan,
    quote: row.quote as unknown as LocationQuote,
    remarks: row.remarks,
    status: row.status,
    rejectionReason: row.rejectionReason,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
