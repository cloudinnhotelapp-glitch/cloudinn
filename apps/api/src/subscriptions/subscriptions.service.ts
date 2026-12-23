// Super Admin subscription management (owner request 2026-12-04): the subscription dashboard and list, one business's
// subscription and payment history, recording a payment with the subscription it pays for (new or renewal), suspending
// and reactivating a subscription, and the payment receipt. Business Admins and Managers also read their own business's
// history (ownHistory, readOwnReceipt): those take the business ID from the business session only, never from the client.
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  SUBSCRIPTION_ENDING_NOTIFY_DAYS,
  SUBSCRIPTION_EXPIRY_WARNING_DAYS,
  daysBetween,
  nextDay,
  subscriptionRenewalOf,
  subscriptionStateOf,
  subscriptionToday,
  type BusinessSubscriptionDetail,
  type BusinessSubscriptionRow,
  type CreateSubscriptionResult,
  type OwnSubscriptionHistory,
  type Paginated,
  type SubscriptionCurrency,
  type SubscriptionPaymentView,
  type SubscriptionPeriod,
  type SubscriptionPlan,
  type SubscriptionState,
  type SubscriptionSummary,
  type SubscriptionsEndingSoon,
  type SubscriptionView,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { LIVE_BUSINESS } from '../common/database/archive.js';
import { toPage } from '../common/http/pagination.js';
import type { PrivateFile } from '../common/http/private-file.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { compressUpload, DOCUMENT_WEBP } from '../common/files/webp.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResellerMoneyService } from '../resellers/reseller-money.service.js';
import { ReferralProgramService } from '../referrals/referral-program.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import type { CreateSubscriptionDto, ListSubscriptionsQueryDto, SuspendSubscriptionDto, UpdateSubscriptionDto } from './dto/subscription.dto.js';
import { dateOnly, SubscriptionAccessService, toDbDate } from './subscription-access.service.js';

// The invoice of a payment that is not cancelled (at most one; owner request 2026-12-09).
const LIVE_INVOICE = { where: { status: { not: 'CANCELLED' } }, select: { id: true, invoiceNumber: true }, take: 1 } as const satisfies Prisma.SubscriptionPayment$invoicesArgs;

// The latest rupee payment of a subscription that was not refunded, with its invoice: the row's invoice action.
function latestInvoiceablePayment(payments: readonly { id: string; currency: SubscriptionCurrency; paymentDate: Date; createdAt: Date; refundedAt: Date | null; invoices: { id: string; invoiceNumber: string }[] }[]): BusinessSubscriptionRow['latestPayment'] {
  const latest = payments
    .filter((p) => p.currency === 'INR' && !p.refundedAt)
    .sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime() || b.createdAt.getTime() - a.createdAt.getTime())[0];
  return latest ? { id: latest.id, invoice: latest.invoices[0] ?? null } : null;
}

// What one business row needs from the database.
// Business names in English order (a collator is much faster than localeCompare on long lists).
const BY_NAME = new Intl.Collator('en');

const ROW_SELECT = {
  id: true,
  name: true,
  status: true,
  subscriptions: {
    select: {
      id: true,
      plan: true,
      termYears: true,
      status: true,
      startDate: true,
      endDate: true,
      payments: { select: { id: true, amount: true, currency: true, paymentDate: true, createdAt: true, refundedAt: true, invoices: LIVE_INVOICE } },
    },
  },
} as const;
type BusinessRowData = Prisma.BusinessGetPayload<{ select: typeof ROW_SELECT }>;
type SubscriptionRowData = BusinessRowData['subscriptions'][number];

// Statuses that hold a period: two of these may not overlap for one business.
const HOLDING_STATUSES = ['ACTIVE', 'PENDING'] as const;

// Adds amounts per currency (in cents, so no rounding error) and returns them as fixed two-decimal strings.
function sumByCurrency(payments: readonly { amount: { toString(): string }; currency: SubscriptionCurrency }[]): { currency: SubscriptionCurrency; amount: string }[] {
  const cents = new Map<SubscriptionCurrency, number>();
  for (const payment of payments) cents.set(payment.currency, (cents.get(payment.currency) ?? 0) + Math.round(Number(payment.amount.toString()) * 100));
  return [...cents.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, value]) => ({ currency, amount: (value / 100).toFixed(2) }));
}

// A date some days after another (YYYY-MM-DD).
function addDays(date: string, days: number): string {
  const day = toDbDate(date);
  day.setUTCDate(day.getUTCDate() + days);
  return dateOnly(day);
}

// The stored rows as the periods the state rule reads.
function periodsOf(rows: readonly SubscriptionRowData[]): (SubscriptionPeriod & { row: SubscriptionRowData })[] {
  return rows.map((row) => ({ id: row.id, status: row.status, startDate: dateOnly(row.startDate), endDate: dateOnly(row.endDate), row }));
}

// Where a business stands, and whether its current subscription runs out within the warning days (30 unless the list's
// Upcoming Expiry window says otherwise) with nothing after it.
function standingOf(business: BusinessRowData, today: string, warningDays: number = SUBSCRIPTION_EXPIRY_WARNING_DAYS) {
  const periods = periodsOf(business.subscriptions);
  const { state, current, previousEndDate } = subscriptionStateOf(periods, today, business.status === 'SUSPENDED');
  // The same rule as the renewal notice the business sees.
  const expiringSoon = subscriptionRenewalOf(periods, state, current, today, warningDays).renewalDue;
  return { state, current, previousEndDate, expiringSoon };
}

// The term stored for a plan (owner request 2026-12-11: subscriptions for 1 year or more): a Yearly plan keeps its whole
// years (1 when none is given); any other plan may not have one.
function storedTerm(plan: SubscriptionPlan, termYears: number | null | undefined): number | null {
  if (plan === 'YEARLY') return termYears ?? 1;
  if (termYears !== null && termYears !== undefined) throw new BadRequestException(['The number of years is only for the Yearly plan.']);
  return null;
}

// Service for the Super Admin subscription screens.
@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly access: SubscriptionAccessService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly resellerMoney: ResellerMoneyService,
    private readonly referrals: ReferralProgramService,
  ) {}

  // Every live business with its subscriptions (or only the given ones), after lapsed ones are marked Expired.
  private async loadBusinesses(onlyIds?: string[], sorted = true): Promise<BusinessRowData[]> {
    await this.access.expireLapsed();
    if (onlyIds && onlyIds.length === 0) return [];
    // A search reads only the matching businesses (2026-12-23: with ~96,000 businesses in the test database, reading
    // all of them for one name took over 5 seconds).
    const only = onlyIds ? { id: { in: onlyIds } } : {};
    // Four flat reads joined here (found 2026-12-18 with ~80,000 businesses in the test database): one nested query sends
    // a parameter per business and fails past the database's limit of 32,767, and nested reads in batches were too slow.
    const [businesses, subscriptions, payments, invoices] = await Promise.all([
      this.prisma.business.findMany({ where: { ...LIVE_BUSINESS, ...only }, select: { id: true, name: true, status: true } }),
      this.prisma.businessSubscription.findMany({ where: { business: { ...LIVE_BUSINESS, ...only } }, select: { businessId: true, ...ROW_SELECT.subscriptions.select, payments: false } }),
      this.prisma.subscriptionPayment.findMany({
        where: { subscription: { business: { ...LIVE_BUSINESS, ...only } } },
        select: { subscriptionId: true, id: true, amount: true, currency: true, paymentDate: true, createdAt: true, refundedAt: true },
      }),
      this.prisma.businessInvoice.findMany({ where: { ...LIVE_INVOICE.where, paymentId: { not: null }, ...(onlyIds ? { businessId: { in: onlyIds } } : {}) }, select: { ...LIVE_INVOICE.select, paymentId: true } }),
    ]);
    const invoiceOf = new Map<string, { id: string; invoiceNumber: string }>();
    for (const { paymentId, ...invoice } of invoices) if (paymentId && !invoiceOf.has(paymentId)) invoiceOf.set(paymentId, invoice);
    const paymentsOf = new Map<string, BusinessRowData['subscriptions'][number]['payments']>();
    for (const { subscriptionId, ...payment } of payments) {
      const invoice = invoiceOf.get(payment.id);
      const list = paymentsOf.get(subscriptionId) ?? [];
      list.push({ ...payment, invoices: invoice ? [invoice] : [] });
      paymentsOf.set(subscriptionId, list);
    }
    const subscriptionsOf = new Map<string, BusinessRowData['subscriptions']>();
    for (const { businessId, ...subscription } of subscriptions) {
      const list = subscriptionsOf.get(businessId) ?? [];
      list.push({ ...subscription, payments: paymentsOf.get(subscription.id) ?? [] });
      subscriptionsOf.set(businessId, list);
    }
    const rows: BusinessRowData[] = businesses.map((business) => ({ ...business, subscriptions: subscriptionsOf.get(business.id) ?? [] }));
    return sorted ? rows.sort((x, y) => BY_NAME.compare(x.name, y.name) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)) : rows;
  }

  // Active subscriptions ending within SUBSCRIPTION_ENDING_NOTIFY_DAYS with no renewal recorded, soonest first (the bell).
  async endingSoon(): Promise<SubscriptionsEndingSoon> {
    const today = subscriptionToday();
    await this.access.expireLapsed();
    // Only the businesses with an Active subscription ending in the window are looked at (not every business).
    const candidates = await this.prisma.businessSubscription.findMany({
      where: { status: 'ACTIVE', endDate: { gte: toDbDate(today), lte: toDbDate(addDays(today, SUBSCRIPTION_ENDING_NOTIFY_DAYS)) }, business: LIVE_BUSINESS },
      select: { businessId: true },
      distinct: ['businessId'],
    });
    if (candidates.length === 0) return { days: SUBSCRIPTION_ENDING_NOTIFY_DAYS, today, items: [] };
    const businesses = await this.prisma.business.findMany({ where: { id: { in: candidates.map((c) => c.businessId) }, ...LIVE_BUSINESS }, select: ROW_SELECT });
    const items = businesses
      .map((business) => ({ business, standing: standingOf(business, today) }))
      .filter(({ standing }) => standing.expiringSoon && standing.current !== null)
      .map(({ business, standing }) => ({ businessId: business.id, businessName: business.name, plan: standing.current!.row.plan, termYears: standing.current!.row.termYears, endDate: standing.current!.endDate, daysLeft: daysBetween(today, standing.current!.endDate) }))
      .filter((item) => item.daysLeft <= SUBSCRIPTION_ENDING_NOTIFY_DAYS)
      .sort((a, b) => a.daysLeft - b.daysLeft || a.businessName.localeCompare(b.businessName));
    return { days: SUBSCRIPTION_ENDING_NOTIFY_DAYS, today, items };
  }

  // The summary cards.
  async summary(): Promise<SubscriptionSummary> {
    const today = subscriptionToday();
    const businesses = await this.loadBusinesses(undefined, false);
    const count = (state: SubscriptionState) => businesses.filter((b) => standingOf(b, today).state === state).length;
    const payments = await this.prisma.subscriptionPayment.findMany({ select: { amount: true, currency: true } });
    return {
      totalBusinesses: businesses.length,
      active: count('ACTIVE'),
      expired: count('EXPIRED'),
      expiringSoon: businesses.filter((b) => standingOf(b, today).expiringSoon).length,
      suspended: count('SUSPENDED'),
      noSubscription: count('NONE'),
      received: sumByCurrency(payments),
      today,
    };
  }

  // One page of the subscription list, filtered and searched (by business name, or the business ID or its beginning).
  // Upcoming Expiry looks the chosen number of days ahead (30 by default) and lists the soonest end first; Expired lists the
  // most recently ended first, so the Super Admin can follow up on renewals (owner request 2026-12-11).
  async list(query: ListSubscriptionsQueryDto): Promise<Paginated<BusinessSubscriptionRow>> {
    const today = subscriptionToday();
    const filter = query.filter ?? 'ALL';
    const within = query.within ?? SUBSCRIPTION_EXPIRY_WARNING_DAYS;
    const search = query.search?.toLowerCase() ?? '';
    const toRow = (business: BusinessRowData): BusinessSubscriptionRow => {
        const { state, current, expiringSoon } = standingOf(business, today, filter === 'EXPIRING' ? within : SUBSCRIPTION_EXPIRY_WARNING_DAYS);
        const row = current?.row ?? null;
        return {
          businessId: business.id,
          businessName: business.name,
          businessStatus: business.status,
          state,
          expiringSoon,
          plan: row?.plan ?? null,
          termYears: row?.termYears ?? null,
          startDate: current?.startDate ?? null,
          endDate: current?.endDate ?? null,
          daysLeft: current ? daysBetween(today, current.endDate) : null,
          paid: row ? sumByCurrency(row.payments) : [],
          latestPayment: row ? latestInvoiceablePayment(row.payments) : null,
        };
    };
    // All businesses, no search (the page as it opens): one page is read and sorted in the database, not every business
    // (2026-12-23: ~97,000 businesses took seconds). The ICU English collation gives the same order as BY_NAME.
    if (filter === 'ALL' && !search) {
      const page = await this.namePage(query.page, query.pageSize);
      if (page) {
        const loaded = new Map((await this.loadBusinesses(page.ids)).map((business) => [business.id, business]));
        const items = page.ids.flatMap((id) => (loaded.has(id) ? [toRow(loaded.get(id)!)] : []));
        return toPage(items, page.total, query);
      }
    }
    const rows = (await this.loadBusinesses(search ? await this.matchingBusinessIds(search) : undefined))
      .filter((b) => !search || b.name.toLowerCase().includes(search) || b.id.startsWith(search))
      .map(toRow)
      .filter((row) => filter === 'ALL' || (filter === 'EXPIRING' ? row.expiringSoon : row.state === filter));
    if (filter === 'EXPIRING') rows.sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || a.businessName.localeCompare(b.businessName));
    if (filter === 'EXPIRED') rows.sort((a, b) => (b.daysLeft ?? 0) - (a.daysLeft ?? 0) || a.businessName.localeCompare(b.businessName));
    const start = (query.page - 1) * query.pageSize;
    return toPage(rows.slice(start, start + query.pageSize), rows.length, query);
  }

  // One page of live businesses by name, and how many there are; null if the database lacks the ICU collation (the list
  // then sorts in the app as before).
  private async namePage(page: number, pageSize: number): Promise<{ ids: string[]; total: number } | null> {
    try {
      const [rows, total] = await Promise.all([
        this.prisma.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "businesses" WHERE "archivedAt" IS NULL
          ORDER BY "name" COLLATE "en-x-icu", "id" LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
        this.prisma.business.count({ where: LIVE_BUSINESS }),
      ]);
      return { ids: rows.map((row) => row.id), total };
    } catch (error) {
      this.logger.warn(`Subscription list falls back to sorting in the app: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  // Live businesses whose name contains the search, or whose ID begins with it (the same rule as the list filter below).
  private async matchingBusinessIds(search: string): Promise<string[]> {
    const like = search.replace(/[\\%_]/g, (c) => `\\${c}`);
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "businesses"
      WHERE "archivedAt" IS NULL AND (LOWER("name") LIKE '%' || ${like} || '%' OR "id"::text LIKE ${like} || '%')`;
    return rows.map((row) => row.id);
  }

  // One business's subscription page: its details, where it stands, and every subscription and payment.
  async detail(businessId: string): Promise<BusinessSubscriptionDetail> {
    await this.access.expireLapsed(businessId);
    const business = await this.prisma.business.findFirst({ where: { id: businessId, ...LIVE_BUSINESS }, select: { ...ROW_SELECT, contactEmail: true, contactPhone: true } });
    if (!business) throw new NotFoundException('Business not found.');
    const today = subscriptionToday();
    const { state, current, previousEndDate, expiringSoon } = standingOf(business, today);
    const [contact, subscriptions, payments] = await Promise.all([
      this.prisma.businessUser.findFirst({ where: { businessId, role: 'ADMIN', archivedAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { name: true } }),
      this.prisma.businessSubscription.findMany({
        where: { businessId },
        include: { createdBy: { select: { name: true } }, payments: { select: { amount: true, currency: true } } },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.subscriptionPayment.findMany({ where: { businessId }, include: { recordedBy: { select: { name: true } }, invoices: LIVE_INVOICE }, orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }] }),
    ]);
    // A renewal starts the day after the latest period that still runs (so no paid day is lost), or today.
    const runningEnds = subscriptions.filter((s) => s.status !== 'EXPIRED' && dateOnly(s.endDate) >= today).map((s) => dateOnly(s.endDate)).sort();
    const lastRunning = runningEnds[runningEnds.length - 1];
    return {
      business: { id: business.id, name: business.name, status: business.status, contactEmail: business.contactEmail, contactPhone: business.contactPhone, contactPerson: contact?.name ?? null },
      state,
      expiringSoon,
      currentSubscriptionId: current?.id ?? null,
      previousEndDate,
      suggestedStartDate: lastRunning ? nextDay(lastRunning) : today,
      today,
      subscriptions: subscriptions.map(
        (s): SubscriptionView => ({
          id: s.id,
          plan: s.plan,
          termYears: s.termYears,
          startDate: dateOnly(s.startDate),
          endDate: dateOnly(s.endDate),
          status: s.status,
          renewalOfId: s.renewalOfId,
          suspendedAt: s.suspendedAt?.toISOString() ?? null,
          suspensionReason: s.suspensionReason,
          createdByName: s.createdBy?.name ?? null,
          addedBy: s.addedBy,
          createdAt: s.createdAt.toISOString(),
          paid: sumByCurrency(s.payments),
        }),
      ),
      payments: payments.map(
        (p): SubscriptionPaymentView => ({
          id: p.id,
          subscriptionId: p.subscriptionId,
          amount: p.amount.toFixed(2),
          currency: p.currency,
          paymentDate: dateOnly(p.paymentDate),
          method: p.method,
          referenceNumber: p.referenceNumber,
          notes: p.notes,
          receipt: p.receiptStorageKey && p.receiptFileName && p.receiptContentType && p.receiptSizeBytes ? { fileName: p.receiptFileName, contentType: p.receiptContentType, sizeBytes: p.receiptSizeBytes } : null,
          recordedByName: p.recordedBy?.name ?? null,
          receivedBy: p.receivedBy,
          refundedAt: p.refundedAt?.toISOString() ?? null,
          refundReason: p.refundReason,
          createdAt: p.createdAt.toISOString(),
          invoice: p.invoices[0] ?? null,
        }),
      ),
    };
  }

  // Records the payment and the subscription it pays for, in one transaction. A renewal is a new subscription linked to the
  // business's latest earlier one; earlier subscriptions and payments are never changed.
  async create(businessId: string, dto: CreateSubscriptionDto, actor: SuperAdminActor): Promise<CreateSubscriptionResult> {
    const { payment, subscription } = dto;
    const today = subscriptionToday();
    const problems: string[] = [];
    if (subscription.endDate < subscription.startDate) problems.push('The end date must be on or after the start date.');
    if (Number(payment.amount) <= 0) problems.push('The payment amount must be greater than zero.');
    // A day of leeway, because the business may be a day ahead of the server's UTC date.
    if (payment.paymentDate > addDays(today, 1)) problems.push('The payment date cannot be in the future.');
    if (subscription.status === 'EXPIRED' && subscription.endDate >= today) problems.push('Only a subscription whose end date has passed can be saved as Expired.');
    if (problems.length > 0) throw new BadRequestException(problems);
    const termYears = storedTerm(subscription.plan, subscription.termYears);

    const result = await this.prisma.$transaction(async (tx) => {
      // The business row is locked, so two saves at once cannot create overlapping periods.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "businesses" WHERE "id" = ${businessId}::uuid AND "archivedAt" IS NULL FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundException('Business not found.');
      await this.access.expireLapsed(businessId, new Date(), tx);
      const start = toDbDate(subscription.startDate);
      const end = toDbDate(subscription.endDate);
      if ((HOLDING_STATUSES as readonly string[]).includes(subscription.status)) {
        const overlap = await tx.businessSubscription.findFirst({
          // Business-wide periods are compared with business-wide ones; location subscriptions have their own (owner request 2026-12-11).
          where: { businessId, locationId: null, status: { in: [...HOLDING_STATUSES] }, startDate: { lte: end }, endDate: { gte: start } },
          select: { startDate: true, endDate: true },
        });
        if (overlap) {
          throw new ConflictException(
            `These dates overlap the subscription from ${dateOnly(overlap.startDate)} to ${dateOnly(overlap.endDate)}. To extend it, start the renewal on ${nextDay(dateOnly(overlap.endDate))}.`,
          );
        }
      }
      const previous = await tx.businessSubscription.findFirst({ where: { businessId, locationId: null, startDate: { lt: start } }, orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }], select: { id: true } });
      const created = await tx.businessSubscription.create({
        data: {
          businessId,
          plan: subscription.plan,
          termYears,
          startDate: start,
          endDate: end,
          status: subscription.status === 'ACTIVE' && subscription.endDate < today ? 'EXPIRED' : subscription.status,
          renewalOfId: previous?.id ?? null,
          suspendedAt: subscription.status === 'SUSPENDED' ? new Date() : null,
          createdBySuperAdminId: actor.superAdminId ?? null,
          addedBy: subscription.addedBy,
        },
      });
      const paid = await tx.subscriptionPayment.create({
        data: {
          businessId,
          subscriptionId: created.id,
          amount: payment.amount,
          currency: payment.currency,
          paymentDate: toDbDate(payment.paymentDate),
          method: payment.method,
          referenceNumber: payment.referenceNumber ?? null,
          notes: payment.notes ?? null,
          recordedBySuperAdminId: actor.superAdminId ?? null,
          receivedBy: payment.receivedBy,
        },
      });
      await this.audit.record(
        {
          ...actor,
          businessId,
          action: previous ? 'subscription.renewed' : 'subscription.created',
          entityType: 'BusinessSubscription',
          entityId: created.id,
          metadata: { plan: created.plan, termYears, startDate: subscription.startDate, endDate: subscription.endDate, status: created.status, renewalOfId: previous?.id ?? null, addedBy: subscription.addedBy },
        },
        tx,
      );
      await this.audit.record(
        {
          ...actor,
          businessId,
          action: 'subscription_payment.recorded',
          entityType: 'SubscriptionPayment',
          entityId: paid.id,
          metadata: { subscriptionId: created.id, amount: payment.amount, currency: payment.currency, method: payment.method, paymentDate: payment.paymentDate, receivedBy: payment.receivedBy },
        },
        tx,
      );
      // A business referred by a reseller earns the reseller a commission (Pending until the Super Admin approves it).
      await this.resellerMoney.onPaymentRecorded(tx, paid, actor);
      // A referred business: its first eligible payment gets the joining offer and earns the referrer cashback (owner
      // request 2026-12-12). Only a subscription that gives access (Active or Pending) counts.
      if (created.status === 'ACTIVE' || created.status === 'PENDING') {
        await this.referrals.onPaymentRecorded(tx, { payment: paid, subscription: { id: created.id, plan: created.plan, startDate: subscription.startDate, endDate: subscription.endDate, locationId: null } }, actor);
      }
      return { subscriptionId: created.id, paymentId: paid.id };
    });
    return { ...result, detail: await this.detail(businessId) };
  }

  // Edits a subscription's plan and dates (owner request 2026-12-06). An Active subscription whose new end date has passed
  // becomes Expired at once (the business is blocked), and an Expired one whose new end date is today or later becomes
  // Active again; Pending and Suspended stay as they are. The new dates may not overlap another Active or Pending
  // subscription of the business. Payments are not changed.
  async update(subscriptionId: string, dto: UpdateSubscriptionDto, actor: SuperAdminActor): Promise<BusinessSubscriptionDetail> {
    if (dto.endDate < dto.startDate) throw new BadRequestException(['The end date must be on or after the start date.']);
    const termYears = storedTerm(dto.plan, dto.termYears);
    const found = await this.findLive(subscriptionId);
    const today = subscriptionToday();
    await this.prisma.$transaction(async (tx) => {
      // The business row is locked, so two saves at once cannot create overlapping periods.
      await tx.$queryRaw`SELECT "id" FROM "businesses" WHERE "id" = ${found.businessId}::uuid FOR UPDATE`;
      const status = found.status === 'ACTIVE' || found.status === 'EXPIRED' ? (dto.endDate < today ? 'EXPIRED' : 'ACTIVE') : found.status;
      const start = toDbDate(dto.startDate);
      const end = toDbDate(dto.endDate);
      if ((HOLDING_STATUSES as readonly string[]).includes(status)) {
        const overlap = await tx.businessSubscription.findFirst({
          where: { businessId: found.businessId, locationId: found.locationId, id: { not: found.id }, status: { in: [...HOLDING_STATUSES] }, startDate: { lte: end }, endDate: { gte: start } },
          select: { startDate: true, endDate: true },
        });
        if (overlap) throw new ConflictException(`These dates overlap the subscription from ${dateOnly(overlap.startDate)} to ${dateOnly(overlap.endDate)}.`);
      }
      const changed = await tx.businessSubscription.updateMany({
        where: { id: found.id, status: found.status, updatedAt: found.updatedAt },
        data: { plan: dto.plan, termYears, startDate: start, endDate: end, status },
      });
      if (changed.count !== 1) throw new ConflictException('The subscription has just changed. Please reload and try again.');
      await this.audit.record(
        {
          ...actor,
          businessId: found.businessId,
          action: 'subscription.updated',
          entityType: 'BusinessSubscription',
          entityId: found.id,
          metadata: {
            before: { plan: found.plan, termYears: found.termYears, startDate: dateOnly(found.startDate), endDate: dateOnly(found.endDate), status: found.status },
            after: { plan: dto.plan, termYears, startDate: dto.startDate, endDate: dto.endDate, status },
          },
        },
        tx,
      );
    });
    return this.detail(found.businessId);
  }

  // Suspends an Active or Pending subscription: the business is blocked at once (the next request is refused).
  async suspend(subscriptionId: string, dto: SuspendSubscriptionDto, actor: SuperAdminActor): Promise<BusinessSubscriptionDetail> {
    const found = await this.findLive(subscriptionId);
    if (found.status !== 'ACTIVE' && found.status !== 'PENDING') throw new ConflictException('Only an Active or Pending subscription can be suspended.');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.businessSubscription.updateMany({
        where: { id: found.id, status: found.status },
        data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: dto.reason ?? null },
      });
      if (changed.count !== 1) throw new ConflictException('The subscription has just changed. Please reload and try again.');
      await this.audit.record(
        { ...actor, businessId: found.businessId, action: 'subscription.suspended', entityType: 'BusinessSubscription', entityId: found.id, metadata: { previousStatus: found.status, reason: dto.reason ?? null } },
        tx,
      );
    });
    return this.detail(found.businessId);
  }

  // Reactivates a suspended subscription (Expired at once if its end date has passed meanwhile).
  async reactivate(subscriptionId: string, actor: SuperAdminActor): Promise<BusinessSubscriptionDetail> {
    const found = await this.findLive(subscriptionId);
    if (found.status !== 'SUSPENDED') throw new ConflictException('Only a suspended subscription can be reactivated.');
    const today = subscriptionToday();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "businesses" WHERE "id" = ${found.businessId}::uuid FOR UPDATE`;
      const overlap = await tx.businessSubscription.findFirst({
        where: { businessId: found.businessId, locationId: found.locationId, id: { not: found.id }, status: { in: [...HOLDING_STATUSES] }, startDate: { lte: found.endDate }, endDate: { gte: found.startDate } },
        select: { startDate: true, endDate: true },
      });
      if (overlap) throw new ConflictException(`It overlaps the subscription from ${dateOnly(overlap.startDate)} to ${dateOnly(overlap.endDate)}, so it cannot be reactivated.`);
      const status = dateOnly(found.endDate) < today ? 'EXPIRED' : 'ACTIVE';
      const changed = await tx.businessSubscription.updateMany({ where: { id: found.id, status: 'SUSPENDED' }, data: { status, suspendedAt: null, suspensionReason: null } });
      if (changed.count !== 1) throw new ConflictException('The subscription has just changed. Please reload and try again.');
      await this.audit.record({ ...actor, businessId: found.businessId, action: 'subscription.reactivated', entityType: 'BusinessSubscription', entityId: found.id, metadata: { status } }, tx);
    });
    return this.detail(found.businessId);
  }

  // Stores the receipt (JPG, PNG, or PDF, up to 5 MB) of a payment that has none yet.
  async uploadReceipt(paymentId: string, file: UploadedFileInput | undefined, actor: SuperAdminActor): Promise<SubscriptionPaymentView['receipt']> {
    const payment = await this.findPayment(paymentId);
    if (payment.receiptStorageKey) throw new ConflictException('This payment already has a receipt.');
    const checkedType = verifyUploadedFile(file);
    // Pictures are kept as compressed WebP (owner request 2026-12-08); PDFs as they are.
    const { content, contentType, fileName } = await compressUpload(file!.buffer, checkedType, displayFileName(file!.originalname), DOCUMENT_WEBP);
    const storageKey = `subscription-receipts/${payment.businessId}/${randomUUID()}`;
    await this.storage.put(storageKey, content);
    try {
      await this.prisma.$transaction(async (tx) => {
        const changed = await tx.subscriptionPayment.updateMany({
          where: { id: payment.id, receiptStorageKey: null },
          data: { receiptStorageKey: storageKey, receiptFileName: fileName, receiptContentType: contentType, receiptSizeBytes: content.length },
        });
        if (changed.count !== 1) throw new ConflictException('This payment already has a receipt.');
        await this.audit.record(
          { ...actor, businessId: payment.businessId, action: 'subscription_payment.receipt_uploaded', entityType: 'SubscriptionPayment', entityId: payment.id, metadata: { contentType, sizeBytes: content.length } },
          tx,
        );
      });
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored receipt after a failed upload.'));
      throw error;
    }
    return { fileName, contentType, sizeBytes: content.length };
  }

  // A payment's receipt file for viewing.
  // The business's own subscription transactions (owner request 2026-12-04), read-only. The Super Admin's internal notes,
  // suspension reasons, and account names are left out.
  async ownHistory(businessId: string): Promise<OwnSubscriptionHistory> {
    await this.access.expireLapsed(businessId);
    const business = await this.prisma.business.findFirst({ where: { id: businessId, ...LIVE_BUSINESS }, select: ROW_SELECT });
    if (!business) throw new NotFoundException('Business not found.');
    const today = subscriptionToday();
    const { expiringSoon } = standingOf(business, today);
    const [subscription, subscriptions, payments] = await Promise.all([
      this.access.accessFor(businessId, business.status === 'SUSPENDED'),
      this.prisma.businessSubscription.findMany({ where: { businessId }, include: { payments: { select: { amount: true, currency: true } } }, orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }] }),
      this.prisma.subscriptionPayment.findMany({ where: { businessId }, orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }] }),
    ]);
    return {
      businessName: business.name,
      subscription,
      expiringSoon,
      totalPaid: sumByCurrency(payments),
      subscriptions: subscriptions.map((s) => ({ id: s.id, plan: s.plan, termYears: s.termYears, startDate: dateOnly(s.startDate), endDate: dateOnly(s.endDate), status: s.status, renewal: s.renewalOfId !== null, paid: sumByCurrency(s.payments) })),
      payments: payments.map((p) => ({
        id: p.id,
        subscriptionId: p.subscriptionId,
        amount: p.amount.toFixed(2),
        currency: p.currency,
        paymentDate: dateOnly(p.paymentDate),
        method: p.method,
        referenceNumber: p.referenceNumber,
        receivedBy: p.receivedBy,
        receipt: p.receiptStorageKey && p.receiptFileName && p.receiptContentType && p.receiptSizeBytes ? { fileName: p.receiptFileName, contentType: p.receiptContentType, sizeBytes: p.receiptSizeBytes } : null,
      })),
    };
  }

  // The receipt of one of the business's own payments; another business's payment is a 404.
  async readOwnReceipt(businessId: string, paymentId: string): Promise<PrivateFile> {
    const owned = await this.prisma.subscriptionPayment.findFirst({ where: { id: paymentId, businessId, business: LIVE_BUSINESS }, select: { id: true } });
    if (!owned) throw new NotFoundException('Payment not found.');
    return this.readReceipt(paymentId);
  }

  async readReceipt(paymentId: string): Promise<PrivateFile> {
    const payment = await this.findPayment(paymentId);
    if (!payment.receiptStorageKey || !payment.receiptFileName || !payment.receiptContentType) throw new NotFoundException('This payment has no receipt.');
    const content = await this.storage.read(payment.receiptStorageKey);
    if (!content) {
      this.logger.warn(`The stored receipt of subscription payment ${payment.id} is missing.`);
      throw new NotFoundException('The receipt file is no longer available.');
    }
    return { fileName: payment.receiptFileName, contentType: payment.receiptContentType, content };
  }

  // Marks a payment refunded (owner request 2026-12-07). The payment itself stays in the history; the reseller commission
  // it earned is cancelled (if still pending) or reversed out of the wallet (if already credited), in the same transaction.
  // A business-wide subscription is not changed (suspend it separately if access should stop); a location subscription is
  // suspended, because its access stands on that payment.
  async refundPayment(paymentId: string, reason: string, actor: SuperAdminActor): Promise<BusinessSubscriptionDetail> {
    const found = await this.findPayment(paymentId);
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.subscriptionPayment.updateMany({ where: { id: found.id, refundedAt: null }, data: { refundedAt: new Date(), refundReason: reason, refundedBySuperAdminId: actor.superAdminId ?? null } });
      if (changed.count !== 1) throw new ConflictException('This payment was already refunded.');
      await this.resellerMoney.onPaymentRefunded(tx, found.id, reason, actor);
      // The referral this payment made successful is cancelled, and its cashback cancelled or reversed (owner request 2026-12-12).
      await this.referrals.onPaymentRefunded(tx, found.id, reason, actor);
      // A location subscription stands on its own payment (owner request 2026-12-11): refunding it suspends that location.
      const paidFor = await tx.businessSubscription.findUnique({ where: { id: found.subscriptionId }, select: { id: true, locationId: true, status: true } });
      if (paidFor?.locationId && paidFor.status === 'ACTIVE') {
        await tx.businessSubscription.update({ where: { id: paidFor.id }, data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: `Payment refunded: ${reason}`.slice(0, 500) } });
        await this.audit.record({ ...actor, businessId: found.businessId, locationId: paidFor.locationId, action: 'subscription.suspended', entityType: 'BusinessSubscription', entityId: paidFor.id, metadata: { reason: 'payment_refunded', paymentId: found.id } }, tx);
      }
      await this.audit.record(
        { ...actor, businessId: found.businessId, action: 'subscription_payment.refunded', entityType: 'SubscriptionPayment', entityId: found.id, metadata: { amount: found.amount.toFixed(2), currency: found.currency, reason } },
        tx,
      );
    });
    return this.detail(found.businessId);
  }

  // A subscription of a live business, or a 404.
  private async findLive(subscriptionId: string) {
    const found = await this.prisma.businessSubscription.findFirst({ where: { id: subscriptionId, business: LIVE_BUSINESS } });
    if (!found) throw new NotFoundException('Subscription not found.');
    return found;
  }

  // A payment of a live business, or a 404.
  private async findPayment(paymentId: string) {
    const found = await this.prisma.subscriptionPayment.findFirst({ where: { id: paymentId, business: LIVE_BUSINESS } });
    if (!found) throw new NotFoundException('Payment not found.');
    return found;
  }
}
