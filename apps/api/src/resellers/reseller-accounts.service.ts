// Reseller login accounts (owner request 2026-12-07). Only the Super Admin creates them, and only from an approved
// application, with a password the Super Admin chooses (owner decision 2026-12-07: no temporary password and no forced
// change at first sign-in; the reseller may change it later). Disabling an account or setting a new password ends its sessions.
// Deleting (owner request 2026-12-07) marks the account deleted; see remove().
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Paginated, ResellerAccountDetail, ResellerAccountRow, ResellerProfile } from '@hms/shared';
import { Prisma, type Reseller } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { hashPassword } from '../auth/password/argon2id.js';
import { checkPasswordPolicy } from '../auth/password/password-policy.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { toResellerProfile } from './auth/reseller-auth.service.js';
import { walletView } from './reseller-ledger.js';
import { notifyReseller } from './reseller-notifications.js';
import type { AccountListQueryDto, CreateResellerAccountDto, SetResellerPasswordDto, UpdateOwnProfileDto, UpdateResellerAccountDto } from './resellers.dto.js';

// Checks the Super Admin's chosen password against the password policy.
function checkChosenPassword(password: string, context: { email: string; name: string }): void {
  const problems = checkPasswordPolicy(password, context);
  if (problems.length > 0) throw new BadRequestException(problems.map((problem) => `Password ${problem}.`));
}

@Injectable()
export class ResellerAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async list(query: AccountListQueryDto): Promise<Paginated<ResellerAccountRow>> {
    const search = query.search?.trim();
    const where: Prisma.ResellerWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { email: { contains: search.toLowerCase() } }, { username: { contains: search.toLowerCase() } }, { phone: { contains: search } }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.reseller.findMany({ where, include: { _count: { select: COUNTS } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.reseller.count({ where }),
    ]);
    return toPage(rows.map((row) => rowView(row, row._count)), total, query);
  }

  async detail(resellerId: string): Promise<ResellerAccountDetail> {
    const row = await this.prisma.reseller.findFirst({ where: { id: resellerId, deletedAt: null }, include: { _count: { select: COUNTS }, wallets: { orderBy: { currency: 'asc' } } } });
    if (!row) throw new NotFoundException('Reseller not found.');
    return { ...rowView(row, row._count), address: row.address, payoutDetails: row.payoutDetails, mustChangePassword: false, wallets: row.wallets.map(walletView) };
  }

  // Creates the login account from an approved application, with the password the Super Admin chose.
  async createFromApplication(applicationId: string, dto: CreateResellerAccountDto, actor: SuperAdminActor): Promise<ResellerAccountDetail> {
    checkChosenPassword(dto.password, { email: dto.email, name: dto.name });
    const passwordHash = await hashPassword(dto.password);
    let resellerId: string;
    try {
      resellerId = await this.prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_applications" WHERE "id" = ${applicationId}::uuid FOR UPDATE`;
        if (!locked) throw new NotFoundException('Referral not found.');
        const application = await tx.resellerApplication.findUniqueOrThrow({ where: { id: applicationId }, include: { createdReseller: true } });
        if (application.status !== 'APPROVED') throw new ConflictException('Approve the application before creating the reseller account.');
        if (application.createdReseller) throw new ConflictException('A reseller account was already created from this application.');
        if (application.resellerId) throw new ConflictException('This referral was submitted by an existing reseller, who already has an account.');
        await this.assertFree(tx, dto.email, dto.username);
        const created = await tx.reseller.create({
          data: { name: dto.name, email: dto.email, phone: dto.phone ?? null, username: dto.username, passwordHash, status: dto.status, type: dto.type ?? 'BULK', mustChangePassword: false, sourceApplicationId: application.id, createdBySuperAdminId: actor.superAdminId ?? null },
        });
        // The application becomes the reseller's first referral.
        await tx.resellerApplication.update({ where: { id: application.id }, data: { resellerId: created.id } });
        await this.audit.record({ ...actor, action: 'reseller.created', entityType: 'Reseller', entityId: created.id, metadata: { username: created.username, email: created.email, status: created.status, type: created.type, applicationId: application.id } }, tx);
        await this.audit.record({ ...actor, action: 'reseller_application.account_created', entityType: 'ResellerApplication', entityId: application.id, metadata: { username: created.username } }, tx);
        await notifyReseller(tx, created.id, { title: 'Welcome to CloudMyHotel', body: 'Your reseller account was created. Sign in with the username and password the CloudMyHotel team gave you.', link: '/reseller/dashboard' });
        return created.id;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This email or username is already used by another reseller.');
      throw error;
    }
    return this.detail(resellerId);
  }

  async update(resellerId: string, dto: UpdateResellerAccountDto, actor: SuperAdminActor): Promise<ResellerAccountDetail> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.reseller.findFirst({ where: { id: resellerId, deletedAt: null } });
        if (!current) throw new NotFoundException('Reseller not found.');
        if (dto.email !== current.email) await this.assertFree(tx, dto.email, null);
        const type = dto.type ?? current.type;
        // A Single business reseller refers one business; one who already has several open referrals cannot become Single.
        if (type === 'SINGLE' && current.type !== 'SINGLE') {
          const open = await tx.resellerApplication.count({ where: { resellerId, status: { not: 'REJECTED' } } });
          if (open > 1) throw new ConflictException(`This reseller already has ${open} business referrals, so they cannot be made a Single business reseller.`);
        }
        const updated = await tx.reseller.update({ where: { id: resellerId }, data: { name: dto.name, email: dto.email, phone: dto.phone ?? null, status: dto.status, type } });
        // A disabled account is signed out everywhere.
        if (updated.status === 'DISABLED') await tx.resellerSession.updateMany({ where: { resellerId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'account_disabled' } });
        const changed = (['name', 'email', 'phone', 'status', 'type'] as const).filter((key) => current[key] !== updated[key]);
        await this.audit.record({ ...actor, action: current.status !== updated.status ? `reseller.${updated.status === 'ACTIVE' ? 'enabled' : 'disabled'}` : 'reseller.updated', entityType: 'Reseller', entityId: resellerId, metadata: { changedFields: changed } }, tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This email is already used by another reseller.');
      throw error;
    }
    return this.detail(resellerId);
  }

  // Sets a new password chosen by the Super Admin; every session of the reseller ends.
  async resetPassword(resellerId: string, dto: SetResellerPasswordDto, actor: SuperAdminActor): Promise<ResellerAccountDetail> {
    const found = await this.prisma.reseller.findFirst({ where: { id: resellerId, deletedAt: null }, select: { email: true, name: true } });
    if (!found) throw new NotFoundException('Reseller not found.');
    checkChosenPassword(dto.password, found);
    const passwordHash = await hashPassword(dto.password);
    await this.prisma.$transaction(async (tx) => {
      await tx.reseller.update({ where: { id: resellerId }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null } });
      await tx.resellerSession.updateMany({ where: { resellerId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'password_reset' } });
      await this.audit.record({ ...actor, action: 'reseller.password_reset', entityType: 'Reseller', entityId: resellerId }, tx);
    });
    return this.detail(resellerId);
  }

  // Deletes a reseller account (owner request 2026-12-07), e.g. one created by mistake. Allowed only while the reseller has
  // no linked business, commission, wallet entry, or withdrawal: a linked business keeps earning commission for its
  // reseller, and money history must stay attached to its account (disable the account instead). The row cannot be removed
  // because the append-only audit log points at it, so it is marked deleted: hidden everywhere, signed out, unable to sign
  // in, its email and username released for a new account, and its referrals released (the Super Admin may create a new
  // account from the referral it was made from, or choose another reseller when linking). The audit keeps the details.
  async remove(resellerId: string, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "resellers" WHERE "id" = ${resellerId}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
      if (!locked) throw new NotFoundException('Reseller not found.');
      const row = await tx.reseller.findUniqueOrThrow({ where: { id: resellerId }, include: { _count: { select: COUNTS } } });
      const blockers = [
        row._count.referrals > 0 ? `${row._count.referrals} linked business${row._count.referrals === 1 ? '' : 'es'}` : null,
        row._count.commissions > 0 ? `${row._count.commissions} commission${row._count.commissions === 1 ? '' : 's'}` : null,
        row._count.transactions > 0 ? 'wallet entries' : null,
        row._count.withdrawals > 0 ? `${row._count.withdrawals} withdrawal${row._count.withdrawals === 1 ? '' : 's'}` : null,
      ].filter((item): item is string => item !== null);
      if (blockers.length > 0) throw new ConflictException(`${row.name} has ${blockers.join(', ')}, so the account cannot be deleted (the money history stays attached to it). Disable the account instead.`);
      const tag = `deleted.${row.id.replace(/-/g, '').slice(-12)}.`;
      const released = await tx.resellerApplication.updateMany({ where: { resellerId }, data: { resellerId: null } });
      await tx.reseller.update({
        where: { id: resellerId },
        data: { deletedAt: new Date(), status: 'DISABLED', email: `${tag}${row.email}`.slice(0, 254), username: `${tag}${row.username}`.slice(0, 60), sourceApplicationId: null, failedLoginCount: 0, lockedUntil: null },
      });
      await tx.resellerSession.updateMany({ where: { resellerId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'account_deleted' } });
      await this.audit.record(
        {
          ...actor,
          action: 'reseller.deleted',
          entityType: 'Reseller',
          entityId: resellerId,
          metadata: { name: row.name, email: row.email, username: row.username, phone: row.phone, status: row.status, sourceApplicationId: row.sourceApplicationId, referralsReleased: released.count },
        },
        tx,
      );
    });
  }

  // The reseller's own changes: phone, address, and payout details only.
  async updateOwn(resellerId: string, dto: UpdateOwnProfileDto, meta: { ipAddress: string | null; userAgent: string | null }): Promise<ResellerProfile> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.reseller.update({ where: { id: resellerId }, data: { phone: dto.phone ?? null, address: dto.address ?? null, payoutDetails: dto.payoutDetails ?? null } });
      await this.audit.record({ actorType: 'RESELLER', resellerId, ...meta, action: 'reseller.profile_updated', entityType: 'Reseller', entityId: resellerId, metadata: { changedFields: Object.keys(dto) } }, tx);
      return row;
    });
    return toResellerProfile(updated);
  }

  private async assertFree(tx: Prisma.TransactionClient, email: string, username: string | null): Promise<void> {
    if (await tx.reseller.findUnique({ where: { email } })) throw new ConflictException('This email is already used by another reseller.');
    if (username && (await tx.reseller.findUnique({ where: { username } }))) throw new ConflictException('This username is already taken.');
  }
}

// What a row needs: referrals made, and what would stop the account being deleted.
const COUNTS = { applications: true, referrals: true, commissions: true, transactions: true, withdrawals: true } as const;
type Counts = { applications: number; referrals: number; commissions: number; transactions: number; withdrawals: number };

function rowView(row: Reseller, counts: Counts): ResellerAccountRow {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    username: row.username,
    status: row.status,
    type: row.type,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    referrals: counts.applications,
    canDelete: counts.referrals + counts.commissions + counts.transactions + counts.withdrawals === 0,
    createdAt: row.createdAt.toISOString(),
  };
}
