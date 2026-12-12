// Reseller coupons (owner request 2026-12-07): the Super Admin creates, edits, deactivates, and views the usage of
// coupons; the public form and the reseller app check a code before a referral is accepted. Each coupon carries its own
// commission rules; referrals copy them when linked to a business, so editing a coupon never changes earlier referrals.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { subscriptionToday, type Paginated, type ResellerCouponCheck, type ResellerCouponView } from '@hms/shared';
import { Prisma, type ResellerCoupon } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import { money, type Tx } from './reseller-ledger.js';
import type { CouponListQueryDto, SaveCouponDto } from './resellers.dto.js';

@Injectable()
export class ResellerCouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async list(query: CouponListQueryDto): Promise<Paginated<ResellerCouponView>> {
    const search = query.search?.trim();
    const where: Prisma.ResellerCouponWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { code: { contains: search.toUpperCase() } }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerCoupon.findMany({ where, include: OWNER, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.resellerCoupon.count({ where }),
    ]);
    const usage = await this.usage(rows.map((r) => r.id));
    return toPage(rows.map((row) => couponView(row, usage.get(row.id))), total, query);
  }

  async detail(couponId: string): Promise<ResellerCouponView> {
    const coupon = await this.prisma.resellerCoupon.findUnique({ where: { id: couponId }, include: OWNER });
    if (!coupon) throw new NotFoundException('Coupon not found.');
    return couponView(coupon, (await this.usage([coupon.id])).get(coupon.id));
  }

  async create(dto: SaveCouponDto, actor: SuperAdminActor): Promise<ResellerCouponView> {
    const data = checkRules(dto);
    const created = await this.prisma.$transaction(async (tx) => {
      if (await tx.resellerCoupon.findUnique({ where: { code: dto.code } })) throw new ConflictException('A coupon with this code already exists.');
      await assertOwner(tx, dto.resellerId ?? null);
      const row = await tx.resellerCoupon.create({ data: { ...data, resellerId: dto.resellerId ?? null, createdBySuperAdminId: actor.superAdminId ?? null } });
      await this.audit.record({ ...actor, action: 'reseller_coupon.created', entityType: 'ResellerCoupon', entityId: row.id, metadata: auditRules(row) }, tx);
      return row;
    });
    return this.detail(created.id);
  }

  // Edits a coupon. Referrals already linked keep the rules they copied.
  async update(couponId: string, dto: SaveCouponDto, actor: SuperAdminActor): Promise<ResellerCouponView> {
    const data = checkRules(dto);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.resellerCoupon.findUnique({ where: { id: couponId } });
      if (!current) throw new NotFoundException('Coupon not found.');
      if (dto.code !== current.code) {
        if (await tx.resellerCoupon.findUnique({ where: { code: dto.code } })) throw new ConflictException('A coupon with this code already exists.');
        // Referrals keep the code they were made with; the code can change only while no referral used it.
        if ((await tx.resellerApplication.count({ where: { couponId } })) > 0) throw new ConflictException('The code cannot be changed after businesses were referred with it. Create a new coupon instead.');
      }
      // The owner identifies the reseller on every referral made with the coupon, so it is fixed once the coupon was used.
      const owner = dto.resellerId === undefined ? current.resellerId : dto.resellerId;
      if (owner !== current.resellerId) {
        if ((await tx.resellerApplication.count({ where: { couponId } })) > 0) throw new ConflictException('The reseller of a coupon cannot be changed after businesses were referred with it. Create a new coupon instead.');
        await assertOwner(tx, owner);
      }
      const row = await tx.resellerCoupon.update({ where: { id: couponId }, data: { ...data, resellerId: owner } });
      await this.audit.record({ ...actor, action: current.status !== row.status ? `reseller_coupon.${row.status === 'ACTIVE' ? 'activated' : 'deactivated'}` : 'reseller_coupon.updated', entityType: 'ResellerCoupon', entityId: row.id, metadata: { before: auditRules(current), after: auditRules(row) } }, tx);
    });
    return this.detail(couponId);
  }

  // Whether a code can be used now, and its commission rule when it can (shown on the referral form with the quoted price,
  // owner request 2026-12-07).
  async check(code: string): Promise<ResellerCouponCheck> {
    const coupon = await this.prisma.resellerCoupon.findUnique({ where: { code: code.trim().toUpperCase() }, include: OWNER });
    const reason = coupon ? await usableReason(this.prisma, coupon) : 'This coupon code is not valid.';
    return { valid: reason === null, reason, name: reason === null ? coupon!.name : null, commission: reason === null ? commissionRuleOf(coupon!) : null };
  }

  // Loads and locks a coupon for a new referral, refusing codes that cannot be used now.
  async lockUsable(tx: Tx, code: string): Promise<CouponWithOwner> {
    const normalized = code.trim().toUpperCase();
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_coupons" WHERE "code" = ${normalized} FOR UPDATE`;
    const coupon = locked ? await tx.resellerCoupon.findUniqueOrThrow({ where: { id: locked.id }, include: OWNER }) : null;
    const reason = coupon ? await usableReason(tx, coupon) : 'This coupon code is not valid.';
    if (reason) throw new BadRequestException([reason]);
    return coupon!;
  }

  private async usage(couponIds: string[]): Promise<Map<string, ResellerCouponView['usage']>> {
    const [byStatus, linked] = await Promise.all([
      this.prisma.resellerApplication.groupBy({ by: ['couponId', 'status'], where: { couponId: { in: couponIds } }, _count: { _all: true } }),
      this.prisma.resellerReferral.groupBy({ by: ['couponId'], where: { couponId: { in: couponIds } }, _count: { _all: true } }),
    ]);
    const map = new Map<string, ResellerCouponView['usage']>(couponIds.map((id) => [id, { referrals: 0, approved: 0, businesses: 0 }]));
    for (const row of byStatus) {
      const usage = map.get(row.couponId)!;
      if (row.status !== 'REJECTED') usage.referrals += row._count._all;
      if (row.status === 'APPROVED') usage.approved += row._count._all;
    }
    for (const row of linked) map.get(row.couponId)!.businesses = row._count._all;
    return map;
  }
}

// The owner (with what decides whether the coupon can be used).
const OWNER = { reseller: { select: { id: true, name: true, status: true, deletedAt: true } } } satisfies Prisma.ResellerCouponInclude;
export type CouponWithOwner = Prisma.ResellerCouponGetPayload<{ include: typeof OWNER }>;

// The owner must be a reseller account that is not deleted.
async function assertOwner(tx: Tx, resellerId: string | null): Promise<void> {
  if (resellerId && !(await tx.reseller.findFirst({ where: { id: resellerId, deletedAt: null }, select: { id: true } }))) throw new NotFoundException('Reseller not found.');
}

export function commissionRuleOf(coupon: ResellerCoupon) {
  return { commissionType: coupon.commissionType, commissionValue: money(coupon.commissionValue), fixedCurrency: coupon.fixedCurrency, commissionBasis: coupon.commissionBasis, renewalCommissionValue: coupon.renewalCommissionValue ? money(coupon.renewalCommissionValue) : null };
}

// Why a coupon cannot be used today, or null when it can.
async function usableReason(db: Pick<Tx, 'resellerApplication'>, coupon: CouponWithOwner): Promise<string | null> {
  const today = subscriptionToday();
  if (coupon.status !== 'ACTIVE') return 'This coupon is no longer active.';
  // A coupon identifies its reseller; it cannot be used while that reseller's account is disabled or deleted.
  if (coupon.reseller && (coupon.reseller.status !== 'ACTIVE' || coupon.reseller.deletedAt)) return 'This coupon is no longer active.';
  if (dateOnly(coupon.startDate) > today) return `This coupon can be used from ${dateOnly(coupon.startDate)}.`;
  if (coupon.expiryDate && dateOnly(coupon.expiryDate) < today) return 'This coupon has expired.';
  if (coupon.maxUsage !== null) {
    const used = await db.resellerApplication.count({ where: { couponId: coupon.id, status: { not: 'REJECTED' } } });
    if (used >= coupon.maxUsage) return 'This coupon has reached its usage limit.';
  }
  return null;
}

// Checks the commission rules and returns the columns to save.
function checkRules(dto: SaveCouponDto) {
  const problems: string[] = [];
  const value = new Prisma.Decimal(dto.commissionValue);
  if (value.lte(0)) problems.push('The commission value must be greater than zero.');
  if (dto.commissionType === 'PERCENTAGE' && value.gt(100)) problems.push('A percentage commission cannot be more than 100%.');
  if (dto.commissionType === 'FIXED' && !dto.fixedCurrency) problems.push('Choose the currency of the fixed commission.');
  // The renewal value (owner request 2026-12-10: 10% on yearly renewals) applies only when renewals earn commission.
  const renewal = dto.commissionBasis === 'EVERY_PAYMENT' && dto.renewalCommissionValue != null ? new Prisma.Decimal(dto.renewalCommissionValue) : null;
  if (renewal && renewal.lt(0)) problems.push('The renewal commission cannot be negative.');
  if (renewal && dto.commissionType === 'PERCENTAGE' && renewal.gt(100)) problems.push('A percentage renewal commission cannot be more than 100%.');
  if (dto.expiryDate && dto.expiryDate < dto.startDate) problems.push('The expiry date must be on or after the start date.');
  if (problems.length > 0) throw new BadRequestException(problems);
  return {
    name: dto.name,
    code: dto.code,
    description: dto.description ?? null,
    commissionType: dto.commissionType,
    commissionValue: value,
    fixedCurrency: dto.commissionType === 'FIXED' ? dto.fixedCurrency! : null,
    commissionBasis: dto.commissionBasis,
    renewalCommissionValue: renewal,
    startDate: toDbDate(dto.startDate),
    expiryDate: dto.expiryDate ? toDbDate(dto.expiryDate) : null,
    maxUsage: dto.maxUsage ?? null,
    status: dto.status,
  };
}

function auditRules(row: ResellerCoupon) {
  return { code: row.code, commissionType: row.commissionType, commissionValue: money(row.commissionValue), fixedCurrency: row.fixedCurrency, commissionBasis: row.commissionBasis, renewalCommissionValue: row.renewalCommissionValue ? money(row.renewalCommissionValue) : null, startDate: dateOnly(row.startDate), expiryDate: row.expiryDate ? dateOnly(row.expiryDate) : null, maxUsage: row.maxUsage, status: row.status };
}

export function couponView(row: CouponWithOwner, usage: ResellerCouponView['usage'] = { referrals: 0, approved: 0, businesses: 0 }): ResellerCouponView {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    description: row.description,
    commissionType: row.commissionType,
    commissionValue: money(row.commissionValue),
    fixedCurrency: row.fixedCurrency,
    commissionBasis: row.commissionBasis,
    renewalCommissionValue: row.renewalCommissionValue ? money(row.renewalCommissionValue) : null,
    startDate: dateOnly(row.startDate),
    expiryDate: row.expiryDate ? dateOnly(row.expiryDate) : null,
    maxUsage: row.maxUsage,
    status: row.status,
    usage,
    reseller: row.reseller ? { id: row.reseller.id, name: row.reseller.name } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
