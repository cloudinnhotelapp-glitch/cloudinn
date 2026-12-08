// Decides whether a business may use CloudInn today (owner request 2026-12-04). Called by BusinessSessionGuard on every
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

// Database client or open transaction.
type Db = Pick<Prisma.TransactionClient, 'businessSubscription'>;

// Service answering "may this business be used today?".
@Injectable()
export class SubscriptionAccessService {
  constructor(private readonly prisma: PrismaService) {}

  // Fast check for every request: one indexed query for an Active subscription that covers today.
  async hasAccess(businessId: string, now: Date = new Date()): Promise<boolean> {
    const today = toDbDate(subscriptionToday(now));
    const found = await this.prisma.businessSubscription.findFirst({
      where: { businessId, status: 'ACTIVE', startDate: { lte: today }, endDate: { gte: today } },
      select: { id: true },
    });
    return found !== null;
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
  async accessFor(businessId: string, businessSuspended = false, now: Date = new Date()): Promise<SubscriptionAccess> {
    await this.expireLapsed(businessId, now);
    const rows = await this.prisma.businessSubscription.findMany({
      where: { businessId },
      select: { id: true, status: true, startDate: true, endDate: true },
    });
    const periods: SubscriptionPeriod[] = rows.map((row) => ({ id: row.id, status: row.status, startDate: dateOnly(row.startDate), endDate: dateOnly(row.endDate) }));
    const today = subscriptionToday(now);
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
  async assertAccess(businessId: string, now: Date = new Date()): Promise<void> {
    if (await this.hasAccess(businessId, now)) return;
    const access = await this.accessFor(businessId, false, now);
    if (access.access) return;
    throw new ForbiddenException({ message: access.message, code: SUBSCRIPTION_INACTIVE_CODE, state: access.state });
  }
}
