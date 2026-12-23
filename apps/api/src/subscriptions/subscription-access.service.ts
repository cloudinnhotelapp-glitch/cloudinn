// Decides whether a business may use CloudMyHotel today (owner request 2026-12-04). Called by BusinessSessionGuard on every
// business-user and Staff request, so the rule holds for direct API calls too; dates come from the server's clock (UTC),
// never from the browser.
import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  SUBSCRIPTION_BLOCKED_MESSAGES,
  SUBSCRIPTION_INACTIVE_CODE,
  subscriptionRenewalOf,
  subscriptionStateOf,
  subscriptionToday,
  type SubscriptionAccess,
  type SubscriptionPeriod,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// Turns a stored DATE (midnight UTC) into YYYY-MM-DD.
export function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

// A YYYY-MM-DD date as the Date Prisma stores in a DATE column.
export function toDbDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

// The subscriptions that decide a location's access (owner request 2026-12-11): its own, and the business-wide ones (all
// older rows have no location and keep covering every location). With no location, every subscription of the business.
export function coverageOf(businessId: string, locationId: string | null = null): Prisma.BusinessSubscriptionWhereInput {
  return locationId ? { businessId, OR: [{ locationId: null }, { locationId }] } : { businessId };
}

// Database client or open transaction.
type Db = Pick<Prisma.TransactionClient, 'businessSubscription'>;

// Service answering "may this business be used today?".
@Injectable()
export class SubscriptionAccessService {
  constructor(private readonly prisma: PrismaService) {}

  // Fast check for every request: one indexed query for an Active subscription that covers today.
  async hasAccess(businessId: string, now: Date = new Date(), locationId: string | null = null): Promise<boolean> {
    const today = toDbDate(subscriptionToday(now));
    const found = await this.prisma.businessSubscription.findFirst({
      where: { ...coverageOf(businessId, locationId), status: 'ACTIVE', startDate: { lte: today }, endDate: { gte: today } },
      select: { id: true },
    });
    return found !== null || (await this.demoEnd(businessId, now)) !== null;
  }

  // The end of a running 1-Day Demo (owner request 2026-12-11), or null: a demo business is used without a subscription (so
  // no subscription or revenue is ever recorded for it) until its demo ends.
  private async demoEnd(businessId: string, now: Date): Promise<Date | null> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { demoExpiresAt: true } });
    return business?.demoExpiresAt && business.demoExpiresAt > now ? business.demoExpiresAt : null;
  }

  // Marks Active subscriptions whose end date has passed as Expired (for one business, or all), so nobody has to change
  // the status by hand. Returns how many changed.
  async expireLapsed(businessId?: string, now: Date = new Date(), db: Db = this.prisma): Promise<number> {
    const result = await db.businessSubscription.updateMany({
      where: { ...(businessId ? { businessId } : {}), status: 'ACTIVE', endDate: { lt: toDbDate(subscriptionToday(now)) } },
      data: { status: 'EXPIRED' },
    });
    return result.count;
  }

  // The full answer for the session ("me") and the blocked page.
  // For a location: its own subscriptions and the business-wide ones; with no location, the whole business.
  async accessFor(businessId: string, businessSuspended = false, now: Date = new Date(), locationId: string | null = null): Promise<SubscriptionAccess> {
    const demoEnd = businessSuspended ? null : await this.demoEnd(businessId, now);
    if (demoEnd) {
      return { access: true, state: 'ACTIVE', message: null, startDate: subscriptionToday(now), endDate: dateOnly(demoEnd), previousEndDate: null, daysLeft: null, renewalDue: false };
    }
    const today = subscriptionToday(now);
    const load = () =>
      this.prisma.businessSubscription.findMany({ where: coverageOf(businessId, locationId), select: { id: true, status: true, startDate: true, endDate: true } });
    let rows = await load();
    // Writes only when an Active row has really lapsed (not on every "me" call), then reads the rows again.
    if (rows.some((row) => row.status === 'ACTIVE' && dateOnly(row.endDate) < today) && (await this.expireLapsed(businessId, now)) > 0) rows = await load();
    const periods: SubscriptionPeriod[] = rows.map((row) => ({ id: row.id, status: row.status, startDate: dateOnly(row.startDate), endDate: dateOnly(row.endDate) }));
    const { state, current, previousEndDate } = subscriptionStateOf(periods, today, businessSuspended);
    return {
      access: state === 'ACTIVE',
      state,
      message: state === 'ACTIVE' ? null : SUBSCRIPTION_BLOCKED_MESSAGES[state],
      startDate: current?.startDate ?? null,
      endDate: current?.endDate ?? null,
      previousEndDate,
      ...subscriptionRenewalOf(periods, state, current, today),
    };
  }

  // Refuses the request with the reason and a code the web app recognises (it then opens the subscription page).
  async assertAccess(businessId: string, locationId: string | null = null, now: Date = new Date()): Promise<void> {
    if (await this.hasAccess(businessId, now, locationId)) return;
    const access = await this.accessFor(businessId, false, now, locationId);
    if (access.access) return;
    throw new ForbiddenException({ message: access.message, code: SUBSCRIPTION_INACTIVE_CODE, state: access.state });
  }
}
