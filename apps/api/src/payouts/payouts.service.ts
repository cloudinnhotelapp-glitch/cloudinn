// Payouts of the active location (owner request 2026-11-27): money paid out for an expense, recorded by business Admins.
// GST is worked out here (amount × rate / 100, half up) so the stored total always equals amount + GST. Delete archives
// a payout (it leaves the list and its totals and moves to the Archived list, where an Admin can delete it permanently).
// Every change is audited.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { DeletionCheck, DeletionResult, PayoutList, PayoutOption, PayoutOptions, PayoutView } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { ARCHIVED_NOTE } from '../common/database/archive.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PayoutDto, PayoutListQueryDto } from './dto/payouts.dto.js';

// At most this many payouts are listed (newest first); the totals cover all matching payouts.
const LIMIT = 500;

// A payout row with the names shown in the list.
const WITH_NAMES = {
  expenseType: { select: { id: true, name: true } },
  payee: { select: { id: true, name: true } },
  createdBy: { select: { name: true } },
} as const;
type PayoutRow = Prisma.PayoutGetPayload<{ include: typeof WITH_NAMES }>;

// GST and total of an amount (half up to 2 decimals, like the rest of billing).
export function payoutAmounts(amount: string, withGst: boolean, gstRatePercent: string | undefined) {
  const base = new Prisma.Decimal(amount).toDecimalPlaces(2);
  const rate = withGst ? new Prisma.Decimal(gstRatePercent ?? '0').toDecimalPlaces(2) : new Prisma.Decimal(0);
  const gstAmount = base.times(rate).dividedBy(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return { amount: base, gstRatePercent: rate, gstAmount, total: base.plus(gstAmount) };
}

@Injectable()
export class PayoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Expense types, payees, the default GST %, currency, and today, for the form.
  async options(scope: PropertyScope): Promise<PayoutOptions> {
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { taxRatePercent: true, currencyCode: true, timezone: true } });
    const pick = { select: { id: true, name: true }, orderBy: { name: 'asc' as const } };
    const [expenseTypes, payees] = await Promise.all([
      this.prisma.expenseType.findMany({ where: { ...scope, isActive: true }, ...pick }),
      this.prisma.payee.findMany({ where: { ...scope, isActive: true }, ...pick }),
    ]);
    return { expenseTypes, payees, taxRatePercent: location.taxRatePercent.toFixed(2), currencyCode: location.currencyCode, today: todayInTimeZone(location.timezone) };
  }

  // Adds an expense type ("+" next to Expense).
  addExpenseType(scope: PropertyScope, name: string, actor: AuditActor): Promise<PayoutOption> {
    return this.addOption(scope, 'expense', name, actor);
  }

  // Adds a payee ("+" next to Paid To).
  addPayee(scope: PropertyScope, name: string, actor: AuditActor): Promise<PayoutOption> {
    return this.addOption(scope, 'payee', name, actor);
  }

  // Lists the location's current payouts with the filters, newest first, with totals of every matching payout.
  async list(scope: PropertyScope, query: PayoutListQueryDto): Promise<PayoutList> {
    if (query.from && query.to && query.from > query.to) throw new BadRequestException(['The From date must not be after the To date.']);
    const where: Prisma.PayoutWhereInput = {
      ...scope,
      archivedAt: null,
      ...(query.from || query.to ? { payoutDate: { ...(query.from ? { gte: dateOnly(query.from) } : {}), ...(query.to ? { lte: dateOnly(query.to) } : {}) } } : {}),
      ...(query.expenseTypeId ? { expenseTypeId: query.expenseTypeId } : {}),
      ...(query.payeeId ? { payeeId: query.payeeId } : {}),
      ...(query.method ? { method: query.method } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { mobile: { contains: query.search } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { payee: { name: { contains: query.search, mode: 'insensitive' } } },
              { expenseType: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, sums, location] = await Promise.all([
      this.prisma.payout.findMany({ where, include: WITH_NAMES, orderBy: [{ payoutDate: 'desc' }, { createdAt: 'desc' }], take: LIMIT + 1 }),
      this.prisma.payout.aggregate({ where, _sum: { amount: true, gstAmount: true, total: true }, _count: true }),
      this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { currencyCode: true } }),
    ]);
    const zero = new Prisma.Decimal(0);
    return {
      items: rows.slice(0, LIMIT).map(toView),
      totals: {
        amount: (sums._sum.amount ?? zero).toFixed(2),
        gstAmount: (sums._sum.gstAmount ?? zero).toFixed(2),
        total: (sums._sum.total ?? zero).toFixed(2),
        count: sums._count,
      },
      currencyCode: location.currencyCode,
      truncated: rows.length > LIMIT,
    };
  }

  // One current payout.
  async get(scope: PropertyScope, id: string): Promise<PayoutView> {
    return toView(await this.findOrThrow(scope, id));
  }

  // Records a payout.
  async create(scope: PropertyScope, dto: PayoutDto, actor: AuditActor): Promise<PayoutView> {
    const data = await this.fields(scope, dto);
    const payout = await this.prisma.$transaction(async (tx) => {
      const created = await tx.payout.create({ data: { ...scope, ...data, createdByUserId: actor.businessUserId! }, include: WITH_NAMES });
      await this.audit.record({ ...actor, ...scope, action: 'payout.created', entityType: 'Payout', entityId: created.id, metadata: { total: created.total.toFixed(2), method: created.method } }, tx);
      return created;
    });
    return toView(payout);
  }

  // Changes a payout (all its values).
  async update(scope: PropertyScope, id: string, dto: PayoutDto, actor: AuditActor): Promise<PayoutView> {
    const existing = await this.findOrThrow(scope, id);
    const data = await this.fields(scope, dto);
    const payout = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.payout.update({ where: { id }, data: { ...data, updatedByUserId: actor.businessUserId! }, include: WITH_NAMES });
      await this.audit.record(
        { ...actor, ...scope, action: 'payout.updated', entityType: 'Payout', entityId: id, metadata: { total: { from: existing.total.toFixed(2), to: updated.total.toFixed(2) } } },
        tx,
      );
      return updated;
    });
    return toView(payout);
  }

  // Says what Delete does to a payout (always archive).
  async deletionCheck(scope: PropertyScope, id: string): Promise<DeletionCheck> {
    await this.findOrThrow(scope, id);
    return { action: 'ARCHIVE', summary: `The payout will be archived: it leaves the payout list and its totals. ${ARCHIVED_NOTE}`, blockers: [], linked: [] };
  }

  // Deletes a payout by archiving it.
  async remove(scope: PropertyScope, id: string, actor: AuditActor): Promise<DeletionResult> {
    const existing = await this.findOrThrow(scope, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.payout.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.audit.record({ ...actor, ...scope, action: 'payout.archived', entityType: 'Payout', entityId: id, metadata: { total: existing.total.toFixed(2) } }, tx);
    });
    return { outcome: 'ARCHIVED', message: `The expense paid to ${existing.name} was moved to the Archived list.` };
  }

  // Checks the values and works out GST and the total.
  private async fields(scope: PropertyScope, dto: PayoutDto) {
    const problems: string[] = [];
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { timezone: true } });
    if (dto.payoutDate > todayInTimeZone(location.timezone)) problems.push('The payout date cannot be in the future.');
    if (new Prisma.Decimal(dto.amount).lte(0)) problems.push('Amount: enter an amount above 0.');
    const [expenseType, payee] = await Promise.all([
      this.prisma.expenseType.count({ where: { ...scope, id: dto.expenseTypeId, isActive: true } }),
      this.prisma.payee.count({ where: { ...scope, id: dto.payeeId, isActive: true } }),
    ]);
    if (!expenseType) problems.push('Choose an expense of this location.');
    if (!payee) problems.push('Choose who was paid (Paid To) from this location’s list.');
    if (problems.length > 0) throw new BadRequestException(problems);
    const amounts = payoutAmounts(dto.amount, dto.withGst, dto.gstRatePercent);
    return {
      payoutDate: dateOnly(dto.payoutDate),
      name: dto.name,
      mobile: dto.mobile ?? null,
      expenseTypeId: dto.expenseTypeId,
      payeeId: dto.payeeId,
      description: dto.description ?? null,
      withGst: dto.withGst,
      method: dto.method,
      ...amounts,
    };
  }

  // Adds an expense type or a payee; the same name twice is refused.
  private async addOption(scope: PropertyScope, kind: 'expense' | 'payee', name: string, actor: AuditActor): Promise<PayoutOption> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created =
          kind === 'expense'
            ? await tx.expenseType.create({ data: { ...scope, name }, select: { id: true, name: true } })
            : await tx.payee.create({ data: { ...scope, name }, select: { id: true, name: true } });
        await this.audit.record({ ...actor, ...scope, action: kind === 'expense' ? 'expense_type.created' : 'payee.created', entityType: kind === 'expense' ? 'ExpenseType' : 'Payee', entityId: created.id, metadata: { name } }, tx);
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(kind === 'expense' ? `The expense "${name}" already exists.` : `"${name}" is already in the Paid To list.`);
      throw error;
    }
  }

  // Loads a current payout of the location, or 404 (archived payouts and other locations' payouts count as missing).
  private async findOrThrow(scope: PropertyScope, id: string): Promise<PayoutRow> {
    const payout = await this.prisma.payout.findFirst({ where: { id, ...scope, archivedAt: null }, include: WITH_NAMES });
    if (!payout) throw new NotFoundException('Expense not found.');
    return payout;
  }
}

// Converts a row into the API shape.
function toView(row: PayoutRow): PayoutView {
  return {
    id: row.id,
    payoutDate: formatDateOnly(row.payoutDate),
    name: row.name,
    mobile: row.mobile,
    expenseType: row.expenseType,
    payee: row.payee,
    description: row.description,
    withGst: row.withGst,
    gstRatePercent: row.gstRatePercent.toFixed(2),
    amount: row.amount.toFixed(2),
    gstAmount: row.gstAmount.toFixed(2),
    total: row.total.toFixed(2),
    method: row.method,
    createdBy: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
  };
}
