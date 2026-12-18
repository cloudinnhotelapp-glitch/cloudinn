// Reseller login, session check, logout, and password change (owner request 2026-12-07). The same rules as the Super
// Admin sign-in: Argon2id hashes, lockout after repeated wrong passwords, hashed session tokens, idle and absolute
// timeouts, and a forced change of the temporary password. Reseller sessions live in their own table and cookie, so a
// reseller can never use the console or the business app.
import { BadRequestException, ForbiddenException, Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import type { ResellerProfile } from '@hms/shared';
import type { Reseller } from '../../generated/prisma/client.js';
import { AuditLogService } from '../../audit-logs/audit-log.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ClientMeta } from '../../common/http/client-meta.js';
import type { ResellerAuthContext } from '../../auth/auth-context.js';
import { GENERIC_LOGIN_ERROR, LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from '../../auth/auth.constants.js';
import { createDummyHash, hashPassword, verifyPassword } from '../../auth/password/argon2id.js';
import { checkPasswordPolicy } from '../../auth/password/password-policy.js';
import { SessionSettingsService } from '../../auth/session/session-settings.service.js';
import { generateSessionToken, hashSessionToken } from '../../auth/session/session-tokens.js';

export interface ResellerSessionResult {
  profile: ResellerProfile;
  sessionToken: string;
}

@Injectable()
export class ResellerAuthService implements OnModuleInit {
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionSettingsService,
    private readonly audit: AuditLogService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await createDummyHash();
  }

  // Signs in with a username or email and the password.
  async login(login: string, password: string, meta: ClientMeta): Promise<ResellerSessionResult> {
    const key = login.trim().toLowerCase();
    const reseller = await this.prisma.reseller.findFirst({ where: { ...(key.includes('@') ? { email: key } : { username: key }), deletedAt: null } });
    if (!reseller) {
      await verifyPassword(this.dummyHash, password);
      await this.audit.recordSafely({ actorType: 'SYSTEM', action: 'reseller.login.failed', metadata: { login: key.slice(0, 254), reason: 'unknown_account' }, ...meta });
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    const passwordOk = await verifyPassword(reseller.passwordHash, password);
    const now = new Date();
    if (reseller.lockedUntil && reseller.lockedUntil > now) {
      await this.auditFailure(reseller, 'locked', meta);
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    if (!passwordOk) {
      await this.recordFailedPassword(reseller, meta);
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    if (reseller.status !== 'ACTIVE') {
      await this.auditFailure(reseller, 'account_disabled', meta);
      throw new ForbiddenException('This reseller account is disabled. Please contact CloudMyHotel.');
    }
    const sessionToken = generateSessionToken();
    await this.prisma.$transaction(async (tx) => {
      await tx.reseller.update({ where: { id: reseller.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now } });
      const session = await tx.resellerSession.create({ data: { resellerId: reseller.id, tokenHash: hashSessionToken(sessionToken), expiresAt: this.sessions.newExpiry(now), ...meta } });
      await this.audit.record({ actorType: 'RESELLER', resellerId: reseller.id, action: 'reseller.login.succeeded', entityType: 'ResellerSession', entityId: session.id, ...meta }, tx);
    });
    return { profile: toResellerProfile(reseller), sessionToken };
  }

  // The reseller for a session token, or null when the session is missing, expired, revoked, or the account is disabled.
  async authenticate(sessionToken: string): Promise<ResellerAuthContext | null> {
    const session = await this.prisma.resellerSession.findUnique({ where: { tokenHash: hashSessionToken(sessionToken) }, include: { reseller: true } });
    const now = new Date();
    if (!session || !this.sessions.isUsable(session, now) || session.reseller.status !== 'ACTIVE') return null;
    if (this.sessions.shouldRefreshLastSeen(session.lastSeenAt, now)) {
      await this.prisma.resellerSession.update({ where: { id: session.id }, data: { lastSeenAt: now } });
    }
    const { reseller } = session;
    return { sessionId: session.id, resellerId: reseller.id, email: reseller.email, name: reseller.name, username: reseller.username, mustChangePassword: reseller.mustChangePassword, sessionToken };
  }

  async profile(auth: ResellerAuthContext): Promise<ResellerProfile> {
    return toResellerProfile(await this.prisma.reseller.findUniqueOrThrow({ where: { id: auth.resellerId } }));
  }

  async logout(auth: ResellerAuthContext, meta: ClientMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.resellerSession.updateMany({ where: { id: auth.sessionId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'logout' } });
      await this.audit.record({ actorType: 'RESELLER', resellerId: auth.resellerId, action: 'reseller.logout', entityType: 'ResellerSession', entityId: auth.sessionId, ...meta }, tx);
    });
  }

  // Changes the password after checking the current one, ends every session, and starts a fresh one.
  async changePassword(auth: ResellerAuthContext, currentPassword: string, newPassword: string, meta: ClientMeta): Promise<ResellerSessionResult> {
    const reseller = await this.prisma.reseller.findUniqueOrThrow({ where: { id: auth.resellerId } });
    if (!(await verifyPassword(reseller.passwordHash, currentPassword))) throw new BadRequestException('Current password is incorrect.');
    const problems = checkPasswordPolicy(newPassword, { email: reseller.email, name: reseller.name });
    if (newPassword === currentPassword) problems.push('must be different from the current password');
    if (problems.length > 0) throw new BadRequestException(problems.map((problem) => `New password ${problem}.`));
    const passwordHash = await hashPassword(newPassword);
    const sessionToken = generateSessionToken();
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.reseller.update({ where: { id: reseller.id }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: now } });
      await tx.resellerSession.updateMany({ where: { resellerId: reseller.id, revokedAt: null }, data: { revokedAt: now, revokedReason: 'password_changed' } });
      await tx.resellerSession.create({ data: { resellerId: reseller.id, tokenHash: hashSessionToken(sessionToken), expiresAt: this.sessions.newExpiry(now), ...meta } });
      await this.audit.record({ actorType: 'RESELLER', resellerId: reseller.id, action: 'reseller.password.changed', entityType: 'Reseller', entityId: reseller.id, ...meta }, tx);
      return result;
    });
    return { profile: toResellerProfile(updated), sessionToken };
  }

  private async recordFailedPassword(reseller: Reseller, meta: ClientMeta): Promise<void> {
    const updated = await this.prisma.reseller.update({ where: { id: reseller.id }, data: { failedLoginCount: { increment: 1 } } });
    if (updated.failedLoginCount >= MAX_FAILED_LOGINS) {
      await this.prisma.reseller.update({ where: { id: reseller.id }, data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60_000) } });
      await this.auditFailure(reseller, 'wrong_password_account_locked', meta);
      return;
    }
    await this.auditFailure(reseller, 'wrong_password', meta);
  }

  private auditFailure(reseller: Reseller, reason: string, meta: ClientMeta): Promise<void> {
    return this.audit.recordSafely({ actorType: 'RESELLER', resellerId: reseller.id, action: 'reseller.login.failed', entityType: 'Reseller', entityId: reseller.id, metadata: { reason }, ...meta });
  }
}

export function toResellerProfile(reseller: Reseller): ResellerProfile {
  return {
    id: reseller.id,
    name: reseller.name,
    email: reseller.email,
    phone: reseller.phone,
    username: reseller.username,
    address: reseller.address,
    payoutDetails: reseller.payoutDetails,
    type: reseller.type,
    // Never forced (owner decision 2026-12-07): the Super Admin sets the password and changing it is optional.
    mustChangePassword: false,
  };
}
