// CloudMyHotel app rating (owner request 2026-12-11: a popup every month from the 15th, "How's your experience? 😔😐🙂😍
// Anything we can improve? (Optional)", also from the account menu).
// - Prompt: an Admin, Manager, or Receptionist whose account is at least 7 days old is asked once per hotel month, from
//   the 15th (the active location's date, else India time) until they answer or dismiss it.
// - Submit: a rating 1–4, an optional experience text, and an optional suggestion, from the popup (which also closes it for the month) or the menu (any
//   time, at most one rating a minute per user).
// - Super Admin: totals, the months, and the latest ratings with business and user names.
import { ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { APP_FEEDBACK_PROMPT_DAY, APP_FEEDBACK_RATINGS, BUSINESS_ROLES, type AppFeedbackOverview, type AppFeedbackPrompt, type AppFeedbackUnseen, type AppFeedbackRating, type AppFeedbackSource } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { todayInTimeZone } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';

// A new account is not asked in its first week.
const NEW_ACCOUNT_MS = 7 * 86_400_000;
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export interface SubmitFeedbackInput {
  rating: AppFeedbackRating;
  experience?: string | null;
  comment?: string | null;
  source: AppFeedbackSource;
}

@Injectable()
export class AppFeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Deletes a rating from the Super Admin's list and its totals (owner request 2026-12-21).
  async remove(id: string, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.appFeedback.findUnique({ where: { id }, select: { businessId: true, rating: true, period: true } });
      const { count } = await tx.appFeedback.deleteMany({ where: { id } });
      if (!row || count === 0) throw new NotFoundException('Rating not found.');
      await this.audit.record({ ...actor, action: 'app_feedback.deleted', businessId: row.businessId, entityType: 'AppFeedback', entityId: id, metadata: { rating: row.rating, period: row.period } }, tx);
    });
  }

  // Whether to show the popup now, and the hotel month it is for.
  async prompt(auth: BusinessAuthContext, now = new Date()): Promise<AppFeedbackPrompt> {
    const today = await this.hotelToday(auth, now);
    const period = today.slice(0, 7);
    if (!isBusinessRole(auth.role) || Number(today.slice(8, 10)) < APP_FEEDBACK_PROMPT_DAY) return { show: false, period };
    const [user, done] = await Promise.all([
      this.prisma.businessUser.findUnique({ where: { id: auth.userId }, select: { createdAt: true } }),
      this.prisma.appFeedbackPrompt.findUnique({ where: { businessUserId_period: { businessUserId: auth.userId, period } }, select: { outcome: true } }),
    ]);
    const settledIn = Boolean(user && now.getTime() - user.createdAt.getTime() >= NEW_ACCOUNT_MS);
    return { show: settledIn && !done, period };
  }

  // "Not now": the popup does not come back this month.
  async dismiss(auth: BusinessAuthContext): Promise<AppFeedbackPrompt> {
    this.assertBusinessRole(auth);
    const period = (await this.hotelToday(auth)).slice(0, 7);
    await this.prisma.appFeedbackPrompt.upsert({
      where: { businessUserId_period: { businessUserId: auth.userId, period } },
      create: { businessUserId: auth.userId, period, outcome: 'DISMISSED' },
      update: {},
    });
    return { show: false, period };
  }

  // Saves a rating; from the popup it also closes the popup for the month (one popup rating a month).
  async submit(auth: BusinessAuthContext, input: SubmitFeedbackInput): Promise<{ id: string }> {
    this.assertBusinessRole(auth);
    const period = (await this.hotelToday(auth)).slice(0, 7);
    const recent = await this.prisma.appFeedback.findFirst({ where: { businessUserId: auth.userId, createdAt: { gt: new Date(Date.now() - 60_000) } }, select: { id: true } });
    if (recent) throw new HttpException('Thank you, your rating was just saved. Please wait a minute before rating again.', HttpStatus.TOO_MANY_REQUESTS);
    return this.prisma.$transaction(async (tx) => {
      if (input.source === 'MONTHLY_POPUP') {
        const existing = await tx.appFeedbackPrompt.findUnique({ where: { businessUserId_period: { businessUserId: auth.userId, period } }, select: { outcome: true } });
        if (existing?.outcome === 'ANSWERED') throw new ConflictException('You have already rated CloudMyHotel this month. Thank you!');
        await tx.appFeedbackPrompt.upsert({
          where: { businessUserId_period: { businessUserId: auth.userId, period } },
          create: { businessUserId: auth.userId, period, outcome: 'ANSWERED' },
          update: { outcome: 'ANSWERED' },
        });
      }
      const row = await tx.appFeedback.create({
        data: { businessId: auth.businessId, businessUserId: auth.userId, role: auth.role, rating: input.rating, experience: input.experience?.trim() || null, comment: input.comment?.trim() || null, source: input.source, period },
        select: { id: true },
      });
      return row;
    });
  }

  // The Super Admin's view: one month ("YYYY-MM") or all time, optionally one rating.
  async overview(filter: { period?: string; rating?: AppFeedbackRating }): Promise<AppFeedbackOverview> {
    const where = filter.period ? { period: filter.period } : {};
    const [grouped, months, items] = await Promise.all([
      this.prisma.appFeedback.groupBy({ by: ['rating'], where, _count: { _all: true } }),
      this.prisma.appFeedback.groupBy({ by: ['period'], _count: { _all: true }, _avg: { rating: true }, orderBy: { period: 'desc' }, take: 24 }),
      this.prisma.appFeedback.findMany({
        where: { ...where, ...(filter.rating ? { rating: filter.rating } : {}) },
        include: { business: { select: { id: true, name: true } }, businessUser: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
    ]);
    const withComment = await this.prisma.appFeedback.count({ where: { ...where, OR: [{ comment: { not: null } }, { experience: { not: null } }] } });
    const byRating = Object.fromEntries(APP_FEEDBACK_RATINGS.map((r) => [r, grouped.find((g) => g.rating === r)?._count._all ?? 0])) as Record<AppFeedbackRating, number>;
    const count = APP_FEEDBACK_RATINGS.reduce((sum, r) => sum + byRating[r], 0);
    const average = count === 0 ? null : round(APP_FEEDBACK_RATINGS.reduce((sum, r) => sum + r * byRating[r], 0) / count);
    return {
      summary: { count, average, byRating, withComment },
      months: months.map((m) => ({ period: m.period, count: m._count._all, average: round(m._avg.rating ?? 0) })),
      items: items.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        rating: row.rating as AppFeedbackRating,
        experience: row.experience,
        comment: row.comment,
        source: row.source,
        period: row.period,
        business: row.business,
        user: row.businessUser ? { name: row.businessUser.name } : null,
        role: row.role,
      })),
    };
  }

  // Ratings newer than this Super Admin's last visit to App Feedback (all of them before the first visit).
  async unseen(superAdminId: string): Promise<AppFeedbackUnseen> {
    const admin = await this.prisma.superAdmin.findUnique({ where: { id: superAdminId }, select: { appFeedbackSeenAt: true } });
    const count = await this.prisma.appFeedback.count({ where: admin?.appFeedbackSeenAt ? { createdAt: { gt: admin.appFeedbackSeenAt } } : {} });
    return { count };
  }

  // Opening App Feedback marks every rating as seen by this Super Admin.
  async markSeen(superAdminId: string): Promise<AppFeedbackUnseen> {
    await this.prisma.superAdmin.update({ where: { id: superAdminId }, data: { appFeedbackSeenAt: new Date() } });
    return { count: 0 };
  }

  // Today at the user's active location (or India time when none is chosen).
  private async hotelToday(auth: BusinessAuthContext, now = new Date()): Promise<string> {
    const location = auth.activeLocationId
      ? await this.prisma.location.findFirst({ where: { id: auth.activeLocationId, businessId: auth.businessId }, select: { timezone: true } })
      : null;
    return todayInTimeZone(location?.timezone ?? DEFAULT_TIMEZONE, now);
  }

  private assertBusinessRole(auth: BusinessAuthContext) {
    if (!isBusinessRole(auth.role)) throw new ForbiddenException('Only Admins, Managers, and Receptionists rate CloudMyHotel.');
  }
}

function isBusinessRole(role: string): boolean {
  return (BUSINESS_ROLES as readonly string[]).includes(role);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
