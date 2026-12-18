// Partner expenses (owner request 2026-12-09 "Partner-wise expense management in Super Admin"): records CloudMyHotel's own
// business costs with the partner who paid each one, and works out per partner what they paid and what subscription
// payments they received. Every change is audited; deleting keeps the row (deletedAt).
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { subscriptionToday, type CurrencyAmount, type PartnerExpenseList, type PartnerExpenseRow, type PartnerSummary, type PartnerSummaryRow, type SubscriptionCurrency } from '@hms/shared';
import type { PartnerExpense, Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { pageArgs } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import type { PartnerExpenseDto, PartnerExpenseListQueryDto, PartnerPeriodQueryDto } from './partner-expenses.dto.js';

type ExpenseWithRecorder = PartnerExpense & { recordedBy: { name: string } | null };

// One spelling of a name: trimmed, single spaces.
export function tidyName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

// The key two spellings of one partner share: tidy and lowercase ("tini", " Tini " and "TINI" are one partner).
export function partnerKey(name: string): string {
  return tidyName(name).toLowerCase();
}

// Cents per currency → sorted two-decimal amounts (whole cents, so no rounding error).
function toAmounts(cents: Map<SubscriptionCurrency, number>): CurrencyAmount[] {
  return [...cents.entries()]
    .filter(([, value]) => value !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, value]) => ({ currency, amount: (value / 100).toFixed(2) }));
}

// An amount as whole cents.
function cents(amount: { toString(): string } | null | undefined): number {
  return amount ? Math.round(Number(amount.toString()) * 100) : 0;
}

// The date filter of a period (both ends included).
function period(query: { from?: string; to?: string }): { gte?: Date; lte?: Date } | undefined {
  if (!query.from && !query.to) return undefined;
  return { ...(query.from ? { gte: toDbDate(query.from) } : {}), ...(query.to ? { lte: toDbDate(query.to) } : {}) };
}

// Refuses a period that ends before it starts.
function checkPeriod(query: { from?: string; to?: string }): void {
  if (query.from && query.to && query.to < query.from) throw new BadRequestException('The end date must be on or after the start date.');
}

@Injectable()
export class PartnerExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Expenses, newest first, filtered by period, partner, and a search; with the totals of all matching expenses.
  async list(query: PartnerExpenseListQueryDto): Promise<PartnerExpenseList> {
    checkPeriod(query);
    const dates = period(query);
    const where: Prisma.PartnerExpenseWhereInput = {
      deletedAt: null,
      ...(dates ? { expenseDate: dates } : {}),
      ...(query.partner ? { paidBy: { equals: tidyName(query.partner), mode: 'insensitive' } } : {}),
      ...(query.search
        ? { OR: (['description', 'referenceNumber', 'notes'] as const).map((key) => ({ [key]: { contains: query.search!, mode: 'insensitive' as const } })) }
        : {}),
    };
    const [rows, total, sums] = await this.prisma.$transaction([
      this.prisma.partnerExpense.findMany({
        where,
        include: { recordedBy: { select: { name: true } } },
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.partnerExpense.count({ where }),
      this.prisma.partnerExpense.groupBy({ by: ['currency'], where, _sum: { amount: true }, orderBy: { currency: 'asc' } }),
    ]);
    const totals = new Map<SubscriptionCurrency, number>();
    for (const sum of sums) totals.set(sum.currency, cents(sum._sum?.amount));
    return { items: rows.map(rowView), total, page: query.page, pageSize: query.pageSize, totals: toAmounts(totals) };
  }

  // Per partner, for the period: expenses paid, subscription payments received (refunds left out), and received − paid.
  async summary(query: PartnerPeriodQueryDto): Promise<PartnerSummary> {
    checkPeriod(query);
    const dates = period(query);
    const [expenses, payments] = await this.prisma.$transaction([
      this.prisma.partnerExpense.groupBy({
        by: ['paidBy', 'currency'],
        where: { deletedAt: null, ...(dates ? { expenseDate: dates } : {}) },
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: [{ paidBy: 'asc' }, { currency: 'asc' }],
      }),
      this.prisma.subscriptionPayment.groupBy({
        by: ['receivedBy', 'currency'],
        where: { refundedAt: null, ...(dates ? { paymentDate: dates } : {}) },
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: [{ receivedBy: 'asc' }, { currency: 'asc' }],
      }),
    ]);

    interface Partner {
      spellings: Map<string, number>;
      paid: Map<SubscriptionCurrency, number>;
      received: Map<SubscriptionCurrency, number>;
      expenseCount: number;
      paymentCount: number;
    }
    const partners = new Map<string, Partner>();
    const partnerFor = (name: string, rows: number): Partner => {
      const key = partnerKey(name);
      let partner = partners.get(key);
      if (!partner) {
        partner = { spellings: new Map(), paid: new Map(), received: new Map(), expenseCount: 0, paymentCount: 0 };
        partners.set(key, partner);
      }
      const spelling = tidyName(name);
      partner.spellings.set(spelling, (partner.spellings.get(spelling) ?? 0) + rows);
      return partner;
    };
    const add = (map: Map<SubscriptionCurrency, number>, currency: SubscriptionCurrency, value: number) => map.set(currency, (map.get(currency) ?? 0) + value);

    const totalExpenses = new Map<SubscriptionCurrency, number>();
    const totalReceived = new Map<SubscriptionCurrency, number>();
    const unassigned = new Map<SubscriptionCurrency, number>();
    for (const row of expenses) {
      const count = typeof row._count === 'object' && row._count ? (row._count._all ?? 0) : 0;
      const partner = partnerFor(row.paidBy, count);
      add(partner.paid, row.currency, cents(row._sum?.amount));
      add(totalExpenses, row.currency, cents(row._sum?.amount));
      partner.expenseCount += count;
    }
    for (const row of payments) {
      const count = typeof row._count === 'object' && row._count ? (row._count._all ?? 0) : 0;
      add(totalReceived, row.currency, cents(row._sum?.amount));
      if (!row.receivedBy || !row.receivedBy.trim()) {
        add(unassigned, row.currency, cents(row._sum?.amount));
        continue;
      }
      const partner = partnerFor(row.receivedBy, count);
      add(partner.received, row.currency, cents(row._sum?.amount));
      partner.paymentCount += count;
    }

    const rows: PartnerSummaryRow[] = [...partners.values()].map((partner) => {
      // The spelling used most often names the partner (ties: alphabetical).
      const name = [...partner.spellings.entries()].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]![0];
      const balance = new Map<SubscriptionCurrency, number>(partner.received);
      for (const [currency, value] of partner.paid) add(balance, currency, -value);
      return {
        partner: name,
        expensesPaid: toAmounts(partner.paid),
        expenseCount: partner.expenseCount,
        paymentsReceived: toAmounts(partner.received),
        paymentCount: partner.paymentCount,
        balance: toAmounts(balance),
      };
    });
    rows.sort((a, b) => a.partner.localeCompare(b.partner));
    return { partners: rows, totalExpenses: toAmounts(totalExpenses), totalReceived: toAmounts(totalReceived), receivedUnassigned: toAmounts(unassigned) };
  }

  // Every partner name in use (expenses, payments received, subscriptions added), for the form's suggestions and the filter.
  async partnerNames(): Promise<string[]> {
    const [expenses, payments, subscriptions] = await this.prisma.$transaction([
      this.prisma.partnerExpense.findMany({ where: { deletedAt: null }, distinct: ['paidBy'], select: { paidBy: true } }),
      this.prisma.subscriptionPayment.findMany({ where: { receivedBy: { not: null } }, distinct: ['receivedBy'], select: { receivedBy: true } }),
      this.prisma.businessSubscription.findMany({ where: { addedBy: { not: null } }, distinct: ['addedBy'], select: { addedBy: true } }),
    ]);
    const names = new Map<string, string>();
    for (const name of [...expenses.map((e) => e.paidBy), ...payments.map((p) => p.receivedBy), ...subscriptions.map((s) => s.addedBy)]) {
      if (name && name.trim() && !names.has(partnerKey(name))) names.set(partnerKey(name), tidyName(name));
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }

  // Records an expense, with an audit entry.
  async create(dto: PartnerExpenseDto, actor: SuperAdminActor): Promise<PartnerExpenseRow> {
    const data = this.checked(dto);
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.partnerExpense.create({ data: { ...data, recordedBySuperAdminId: actor.superAdminId }, include: { recordedBy: { select: { name: true } } } });
      await this.audit.record(
        { ...actor, action: 'partner_expense.created', entityType: 'PartnerExpense', entityId: row.id, metadata: { ...auditValues(row) } },
        tx,
      );
      return row;
    });
    return rowView(created);
  }

  // Changes an expense, with an audit entry of what changed.
  async update(id: string, dto: PartnerExpenseDto, actor: SuperAdminActor): Promise<PartnerExpenseRow> {
    const existing = await this.prisma.partnerExpense.findFirst({ where: { id, deletedAt: null }, include: { recordedBy: { select: { name: true } } } });
    if (!existing) throw new NotFoundException('Expense not found.');
    const data = this.checked(dto);
    const before = auditValues(existing);
    const after = auditValues({ ...existing, ...data, amount: data.amount });
    const changed = (Object.keys(after) as (keyof typeof after)[]).filter((key) => before[key] !== after[key]);
    if (changed.length === 0) return rowView(existing);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.partnerExpense.update({ where: { id }, data, include: { recordedBy: { select: { name: true } } } });
      await this.audit.record(
        {
          ...actor,
          action: 'partner_expense.updated',
          entityType: 'PartnerExpense',
          entityId: id,
          metadata: { changedFields: changed, before: Object.fromEntries(changed.map((key) => [key, before[key]])), after: Object.fromEntries(changed.map((key) => [key, after[key]])) },
        },
        tx,
      );
      return row;
    });
    return rowView(updated);
  }

  // Deletes an expense from the lists and totals (the row is kept, marked deleted), with an audit entry.
  async remove(id: string, actor: SuperAdminActor): Promise<{ deleted: true }> {
    const existing = await this.prisma.partnerExpense.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundException('Expense not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.partnerExpense.update({ where: { id }, data: { deletedAt: new Date(), deletedBySuperAdminId: actor.superAdminId } });
      await this.audit.record({ ...actor, action: 'partner_expense.deleted', entityType: 'PartnerExpense', entityId: id, metadata: { ...auditValues(existing) } }, tx);
    });
    return { deleted: true };
  }

  // Checks the values the DTO cannot (amount above zero, date not in the future) and returns the row data.
  private checked(dto: PartnerExpenseDto) {
    const problems: string[] = [];
    if (Number(dto.amount) <= 0) problems.push('The amount must be greater than zero.');
    // A day of leeway, because the partner may be a day ahead of the server's UTC date.
    const tomorrow = toDbDate(subscriptionToday());
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    if (dto.expenseDate > dateOnly(tomorrow)) problems.push('The expense date cannot be in the future.');
    if (problems.length > 0) throw new BadRequestException(problems);
    return {
      expenseDate: toDbDate(dto.expenseDate),
      // The column is kept from the first version; there is no category to choose (owner request 2026-12-09).
      category: 'OTHER' as const,
      description: dto.description,
      amount: dto.amount,
      currency: dto.currency,
      paidBy: tidyName(dto.paidBy),
      method: dto.method,
      referenceNumber: dto.referenceNumber ?? null,
      notes: dto.notes ?? null,
    };
  }
}

// The values kept in the audit trail (amounts as two-decimal strings, dates as YYYY-MM-DD).
function auditValues(row: Pick<PartnerExpense, 'description' | 'currency' | 'paidBy' | 'method' | 'referenceNumber' | 'notes' | 'expenseDate'> & { amount: { toString(): string } }) {
  return {
    expenseDate: dateOnly(row.expenseDate),
    description: row.description,
    amount: (cents(row.amount) / 100).toFixed(2),
    currency: row.currency,
    paidBy: row.paidBy,
    method: row.method,
    referenceNumber: row.referenceNumber,
    notes: row.notes,
  };
}

// Converts a row into the API shape.
function rowView(row: ExpenseWithRecorder): PartnerExpenseRow {
  return {
    id: row.id,
    expenseDate: dateOnly(row.expenseDate),
    description: row.description,
    amount: row.amount.toFixed(2),
    currency: row.currency,
    paidBy: row.paidBy,
    method: row.method,
    referenceNumber: row.referenceNumber,
    notes: row.notes,
    recordedByName: row.recordedBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
