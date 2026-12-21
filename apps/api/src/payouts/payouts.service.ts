// Payouts of the active location (owner request 2026-11-27): money paid out for an expense, recorded by business Admins.
// GST is worked out here (amount × rate / 100, half up) so the stored total always equals amount + GST. Delete archives
// a payout (it leaves the list and its totals and moves to the Archived list, where an Admin can delete it permanently).
// Every change is audited. Each new payout needs its bill (JPG, PNG, or PDF; owner request 2026-12-21), kept in the private
// file storage: stored under a new random key first, then saved with the payout; a replaced bill's file is removed after
// that. A bank transfer or UPI payment names the hotel's bank account or GPay number it was paid from.
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { accountKindFor, paymentAccountNumberProblem, type DeletionCheck, type DeletionResult, type PaymentAccount, type PayoutList, type PayoutOption, type PayoutOptions, type PayoutView } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { ARCHIVED_NOTE } from '../common/database/archive.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import { compressUpload, DOCUMENT_WEBP } from '../common/files/webp.js';
import type { PrivateFile } from '../common/http/private-file.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PaymentAccountDto, PayoutDto, PayoutListQueryDto } from './dto/payouts.dto.js';

// At most this many payouts are listed (newest first); the totals cover all matching payouts.
const LIMIT = 500;

const ACCOUNT_SELECT = { id: true, kind: true, name: true, number: true } as const;

// A payout row with the names shown in the list.
const WITH_NAMES = {
  expenseType: { select: { id: true, name: true } },
  payee: { select: { id: true, name: true } },
  account: { select: ACCOUNT_SELECT },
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
  private readonly logger = new Logger(PayoutsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // Expense types, payees, the default GST %, currency, and today, for the form.
  async options(scope: PropertyScope): Promise<PayoutOptions> {
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { taxRatePercent: true, currencyCode: true, timezone: true } });
    const pick = { select: { id: true, name: true }, orderBy: { name: 'asc' as const } };
    const [expenseTypes, payees, accounts] = await Promise.all([
      this.prisma.expenseType.findMany({ where: { ...scope, isActive: true }, ...pick }),
      this.prisma.payee.findMany({ where: { ...scope, isActive: true }, ...pick }),
      this.prisma.paymentAccount.findMany({ where: { ...scope, isActive: true }, select: ACCOUNT_SELECT, orderBy: { name: 'asc' } }),
    ]);
    return { expenseTypes, payees, accounts, taxRatePercent: location.taxRatePercent.toFixed(2), currencyCode: location.currencyCode, today: todayInTimeZone(location.timezone) };
  }

  // Adds an expense type ("+" next to Expense).
  addExpenseType(scope: PropertyScope, name: string, actor: AuditActor): Promise<PayoutOption> {
    return this.addOption(scope, 'expense', name, actor);
  }

  // Adds a payee ("+" next to Paid To).
  addPayee(scope: PropertyScope, name: string, actor: AuditActor): Promise<PayoutOption> {
    return this.addOption(scope, 'payee', name, actor);
  }

  // Adds a bank account or GPay number of the hotel ("+" next to Paid From). The audit entry keeps only the last 4 characters.
  async addAccount(scope: PropertyScope, dto: PaymentAccountDto, actor: AuditActor): Promise<PaymentAccount> {
    const problem = paymentAccountNumberProblem(dto.kind, dto.number);
    if (problem) throw new BadRequestException([problem]);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.paymentAccount.create({ data: { ...scope, kind: dto.kind, name: dto.name, number: dto.number }, select: ACCOUNT_SELECT });
        await this.audit.record({ ...actor, ...scope, action: 'payment_account.created', entityType: 'PaymentAccount', entityId: created.id, metadata: { kind: dto.kind, name: dto.name, numberEnding: dto.number.slice(-4) } }, tx);
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(dto.kind === 'BANK' ? 'This bank account is already in the list.' : 'This GPay number is already in the list.');
      throw error;
    }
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

  // The bill of a payout, for viewing.
  async readBill(scope: PropertyScope, id: string): Promise<PrivateFile> {
    const payout = await this.findOrThrow(scope, id);
    if (!payout.billStorageKey) throw new NotFoundException('No bill was uploaded for this expense.');
    const content = await this.storage.read(payout.billStorageKey);
    if (!content) {
      this.logger.warn(`The stored bill of payout ${id} is missing.`);
      throw new NotFoundException('The file of this bill is no longer available.');
    }
    return { fileName: payout.billFileName!, contentType: payout.billContentType!, content };
  }

  // Records a payout with its bill (required).
  async create(scope: PropertyScope, dto: PayoutDto, bill: UploadedFileInput | undefined, actor: AuditActor): Promise<PayoutView> {
    const data = await this.fields(scope, dto);
    if (!bill) throw new BadRequestException(['Upload the bill (JPG, PNG, or PDF).']);
    const payout = await this.withBill(scope, bill, (file) => this.prisma.$transaction(async (tx) => {
      const created = await tx.payout.create({ data: { ...scope, ...data, ...file, createdByUserId: actor.businessUserId! }, include: WITH_NAMES });
      await this.audit.record({ ...actor, ...scope, action: 'payout.created', entityType: 'Payout', entityId: created.id, metadata: { total: created.total.toFixed(2), method: created.method } }, tx);
      return created;
    }));
    return toView(payout);
  }

  // Changes a payout (all its values); a new bill replaces the saved one. Expenses from before bills were required can be
  // saved without one.
  async update(scope: PropertyScope, id: string, dto: PayoutDto, bill: UploadedFileInput | undefined, actor: AuditActor): Promise<PayoutView> {
    const existing = await this.findOrThrow(scope, id);
    const data = await this.fields(scope, dto);
    const payout = await this.withBill(scope, bill, (file) => this.prisma.$transaction(async (tx) => {
      const updated = await tx.payout.update({ where: { id }, data: { ...data, ...file, updatedByUserId: actor.businessUserId! }, include: WITH_NAMES });
      await this.audit.record(
        { ...actor, ...scope, action: 'payout.updated', entityType: 'Payout', entityId: id, metadata: { total: { from: existing.total.toFixed(2), to: updated.total.toFixed(2) }, ...(file.billStorageKey ? { billReplaced: true } : {}) } },
        tx,
      );
      return updated;
    }));
    if (bill && existing.billStorageKey) await this.storage.delete(existing.billStorageKey).catch(() => this.logger.warn(`Could not remove the replaced bill of payout ${id}.`));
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

  // Checks and stores the bill (if any), then saves with its details; the file is removed again when saving fails.
  private async withBill<T>(scope: PropertyScope, bill: UploadedFileInput | undefined, save: (file: { billStorageKey?: string; billFileName?: string; billContentType?: string; billSizeBytes?: number; billSha256?: string }) => Promise<T>): Promise<T> {
    if (!bill) return save({});
    const checkedType = verifyUploadedFile(bill);
    const { content, contentType, fileName } = await compressUpload(bill.buffer, checkedType, displayFileName(bill.originalname), DOCUMENT_WEBP);
    const billStorageKey = `payout-bills/${scope.businessId}/${randomUUID()}`;
    await this.storage.put(billStorageKey, content);
    try {
      return await save({ billStorageKey, billFileName: fileName, billContentType: contentType, billSizeBytes: content.length, billSha256: createHash('sha256').update(content).digest('hex') });
    } catch (error) {
      await this.storage.delete(billStorageKey).catch(() => this.logger.warn('Could not remove a stored bill after a failed save.'));
      throw error;
    }
  }

  // Checks the values and works out GST and the total.
  private async fields(scope: PropertyScope, dto: PayoutDto) {
    const problems: string[] = [];
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { timezone: true } });
    if (dto.payoutDate > todayInTimeZone(location.timezone)) problems.push('The payout date cannot be in the future.');
    if (new Prisma.Decimal(dto.amount).lte(0)) problems.push('Amount: enter an amount above 0.');
    const accountKind = accountKindFor(dto.method);
    const [expenseType, payee, account] = await Promise.all([
      this.prisma.expenseType.count({ where: { ...scope, id: dto.expenseTypeId, isActive: true } }),
      this.prisma.payee.count({ where: { ...scope, id: dto.payeeId, isActive: true } }),
      accountKind && dto.accountId ? this.prisma.paymentAccount.count({ where: { ...scope, id: dto.accountId, kind: accountKind, isActive: true } }) : 0,
    ]);
    if (!expenseType) problems.push('Choose an expense of this location.');
    if (!payee) problems.push('Choose who was paid (Paid To) from this location’s list.');
    if (accountKind && !account) problems.push(accountKind === 'BANK' ? 'Choose the bank account it was paid from.' : 'Choose the GPay number it was paid from.');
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
      accountId: accountKind ? dto.accountId! : null,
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
    account: row.account,
    bill: row.billStorageKey ? { fileName: row.billFileName!, contentType: row.billContentType!, sizeBytes: row.billSizeBytes! } : null,
    createdBy: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
  };
}
