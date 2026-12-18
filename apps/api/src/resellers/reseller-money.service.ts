// Reseller commissions, wallets, and withdrawals (owner request 2026-12-07).
//
// Commission: made only from a subscription payment the Super Admin recorded on the server (CloudMyHotel's payment
// confirmation; there is no online gateway), inside the same database transaction, for a business linked to a referral.
// The rules come from the copy kept on the referral: fixed or percentage, on the first or on every payment. At most one
// commission per payment (unique key). A commission starts Pending; the Super Admin's approval credits it to the wallet.
// A refunded payment cancels its pending commission or reverses a credited one.
//
// Wallets: one per reseller and currency (never combined). Every change goes through reseller-ledger.ts with the wallet
// row locked. A withdrawal request holds the amount at once, so several requests can never exceed the balance.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  RESELLER_PAYOUT_METHOD_LABELS,
  resellerCommissionAmount,
  type Paginated,
  type ResellerCommissionRow,
  type ResellerTransactionRow,
  type ResellerWalletView,
  type ResellerWithdrawalRow,
} from '@hms/shared';
import { Prisma, type ResellerWithdrawal, type SubscriptionCurrency } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { dateOnly } from '../subscriptions/subscription-access.service.js';
import { lockWallet, money, post, TRANSACTION_INCLUDE, transactionView, walletView, type Tx } from './reseller-ledger.js';
import { notifyReseller, notifySuperAdmins } from './reseller-notifications.js';
import type { CommissionListQueryDto, ManualAdjustmentDto, MarkCommissionPaidDto, PayWithdrawalDto, RejectWithdrawalDto, RequestWithdrawalDto, TransactionListQueryDto, WithdrawalListQueryDto } from './resellers.dto.js';

// The payment fields a commission needs.
export interface RecordedPayment {
  id: string;
  businessId: string;
  amount: Prisma.Decimal;
  currency: SubscriptionCurrency;
  /** The location the payment is for (owner request 2026-12-11: commission per paid location); null for business-wide. */
  locationId?: string | null;
}

type Actor = Pick<AuditEntry, 'actorType' | 'superAdminId' | 'ipAddress' | 'userAgent'>;

const COMMISSION_INCLUDE = {
  reseller: { select: { id: true, name: true } },
  business: { select: { id: true, name: true } },
  subscriptionPayment: { select: { id: true, referenceNumber: true, paymentDate: true } },
  location: { select: { id: true, name: true } },
  paidBy: { select: { name: true } },
} satisfies Prisma.ResellerCommissionInclude;

const WITHDRAWAL_INCLUDE = { reseller: { select: { id: true, name: true } } } satisfies Prisma.ResellerWithdrawalInclude;

const fmt = (amount: Prisma.Decimal | string, currency: string) => `${currency} ${new Prisma.Decimal(amount).toFixed(2)}`;

@Injectable()
export class ResellerMoneyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // ───────────── Commissions ─────────────

  // Called by SubscriptionsService inside the transaction that records the payment.
  async onPaymentRecorded(tx: Tx, payment: RecordedPayment, actor: Actor): Promise<void> {
    // FOR SHARE: waits for an unlink of this business in progress (which then leaves nothing to find), and keeps the link
    // from being removed until this payment's commission is saved.
    const [link] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_referrals" WHERE "businessId" = ${payment.businessId}::uuid FOR SHARE`;
    if (!link) return;
    const referral = await tx.resellerReferral.findUniqueOrThrow({ where: { id: link.id }, include: { business: { select: { name: true } } } });
    // The first successful payment earns commissionValue; later payments are renewals (owner request 2026-12-10: 20% the
    // first time, 10% on yearly renewals), which earn the renewal value, or nothing on a first-payment-only rule. A payment
    // that was refunded (commission cancelled or reversed) does not count as the first.
    // Per location (owner request 2026-12-11): a location's first paid subscription earns the first-payment value, its later
    // ones the renewal value. Business-wide payments (older subscriptions) count over the whole referral, as before.
    const locationId = payment.locationId ?? null;
    const earned = await tx.resellerCommission.count({ where: { referralId: referral.id, status: { in: ['PENDING', 'APPROVED', 'PAID'] }, ...(locationId ? { locationId } : {}) } });
    const renewal = earned > 0;
    if (renewal && referral.commissionBasis === 'FIRST_PAYMENT') return;
    const value = renewal ? (referral.renewalCommissionValue ?? referral.commissionValue) : referral.commissionValue;
    const amount = new Prisma.Decimal(resellerCommissionAmount(referral.commissionType, value.toFixed(2), payment.amount.toFixed(2)));
    if (amount.lte(0)) return;
    const currency = referral.commissionType === 'FIXED' ? referral.fixedCurrency! : payment.currency;
    const commission = await tx.resellerCommission.create({
      data: {
        resellerId: referral.resellerId,
        referralId: referral.id,
        businessId: payment.businessId,
        subscriptionPaymentId: payment.id,
        locationId,
        paymentAmount: payment.amount,
        paymentCurrency: payment.currency,
        commissionType: referral.commissionType,
        commissionValue: value,
        renewal,
        amount,
        currency,
      },
    });
    const place = locationId ? await tx.location.findUnique({ where: { id: locationId }, select: { name: true } }) : null;
    const whose = place ? `${referral.business.name} (${place.name})` : referral.business.name;
    const wallet = await lockWallet(tx, referral.resellerId, currency);
    await post(tx, wallet, { type: 'COMMISSION_PENDING', pending: amount, commissionId: commission.id, description: `${renewal ? 'Renewal commission' : 'Commission'} on ${whose}'s subscription payment (${fmt(payment.amount, payment.currency)}), waiting for approval.`, superAdminId: actor.superAdminId });
    await this.audit.record({ ...actor, businessId: payment.businessId, action: 'reseller_commission.created', entityType: 'ResellerCommission', entityId: commission.id, metadata: { resellerId: referral.resellerId, paymentId: payment.id, locationId, amount: amount.toFixed(2), currency, renewal } }, tx);
    await notifyReseller(tx, referral.resellerId, { title: 'Commission earned', body: `${fmt(amount, currency)} on ${whose}'s subscription payment is waiting for approval.`, link: '/reseller/wallet' });
  }

  // Called by SubscriptionsService inside the transaction that marks the payment refunded.
  async onPaymentRefunded(tx: Tx, paymentId: string, reason: string, actor: Actor): Promise<void> {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_commissions" WHERE "subscriptionPaymentId" = ${paymentId}::uuid FOR UPDATE`;
    if (!locked) return;
    const commission = await tx.resellerCommission.findUniqueOrThrow({ where: { id: locked.id }, include: { business: { select: { name: true } } } });
    if (commission.status === 'CANCELLED' || commission.status === 'REVERSED') return;
    const wallet = await lockWallet(tx, commission.resellerId, commission.currency);
    const wasPending = commission.status === 'PENDING';
    await tx.resellerCommission.update({ where: { id: commission.id }, data: { status: wasPending ? 'CANCELLED' : 'REVERSED', cancelledAt: new Date(), cancelReason: reason } });
    await post(
      tx,
      wallet,
      wasPending
        ? { type: 'COMMISSION_CANCELLED', pending: commission.amount.neg(), commissionId: commission.id, description: `Commission cancelled: ${commission.business.name}'s payment was refunded (${reason}).`, superAdminId: actor.superAdminId }
        : { type: 'COMMISSION_REVERSED', available: commission.amount.neg(), earned: commission.amount.neg(), commissionId: commission.id, description: `Commission reversed: ${commission.business.name}'s payment was refunded (${reason}).`, superAdminId: actor.superAdminId },
    );
    await this.audit.record({ ...actor, businessId: commission.businessId, action: wasPending ? 'reseller_commission.cancelled' : 'reseller_commission.reversed', entityType: 'ResellerCommission', entityId: commission.id, metadata: { amount: money(commission.amount), currency: commission.currency, reason } }, tx);
    await notifyReseller(tx, commission.resellerId, { title: wasPending ? 'Commission cancelled' : 'Commission reversed', body: `${fmt(commission.amount, commission.currency)} on ${commission.business.name}: the subscription payment was refunded.`, link: '/reseller/transactions' });
  }

  async commissions(query: CommissionListQueryDto, resellerId?: string): Promise<Paginated<ResellerCommissionRow>> {
    const search = query.search?.trim();
    const where: Prisma.ResellerCommissionWhereInput = {
      ...(resellerId ? { resellerId } : query.resellerId ? { resellerId: query.resellerId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
      ...(search ? { OR: [{ business: { name: { contains: search, mode: 'insensitive' } } }, ...(resellerId ? [] : [{ reseller: { name: { contains: search, mode: 'insensitive' as const } } }])] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerCommission.findMany({ where, include: COMMISSION_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.resellerCommission.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        reseller: row.reseller,
        business: row.business,
        paymentId: row.subscriptionPayment.id,
        paymentReference: row.subscriptionPayment.referenceNumber,
        paymentDate: dateOnly(row.subscriptionPayment.paymentDate),
        paymentAmount: money(row.paymentAmount),
        paymentCurrency: row.paymentCurrency,
        commissionType: row.commissionType,
        commissionValue: money(row.commissionValue),
        renewal: row.renewal,
        amount: money(row.amount),
        currency: row.currency,
        status: row.status,
        cancelReason: row.cancelReason,
        location: row.location,
        payout: row.paidAt && row.payoutMethod ? { paidAt: row.paidAt.toISOString(), method: row.payoutMethod, reference: row.payoutReference, notes: row.payoutNotes, paidByName: row.paidBy?.name ?? null } : null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      query,
    );
  }

  // Credits a pending commission to the reseller's wallet.
  async approveCommission(commissionId: string, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_commissions" WHERE "id" = ${commissionId}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Commission not found.');
      const commission = await tx.resellerCommission.findUniqueOrThrow({ where: { id: commissionId }, include: { business: { select: { name: true } }, subscriptionPayment: { select: { refundedAt: true } } } });
      if (commission.status !== 'PENDING') throw new ConflictException('Only a pending commission can be approved.');
      if (commission.subscriptionPayment.refundedAt) throw new ConflictException('The subscription payment was refunded.');
      const wallet = await lockWallet(tx, commission.resellerId, commission.currency);
      await tx.resellerCommission.update({ where: { id: commission.id }, data: { status: 'APPROVED', approvedAt: new Date(), approvedBySuperAdminId: actor.superAdminId ?? null } });
      await post(tx, wallet, { type: 'COMMISSION_CREDITED', available: commission.amount, pending: commission.amount.neg(), earned: commission.amount, commissionId: commission.id, description: `Commission credited for ${commission.business.name}.`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, businessId: commission.businessId, action: 'reseller_commission.approved', entityType: 'ResellerCommission', entityId: commission.id, metadata: { amount: money(commission.amount), currency: commission.currency } }, tx);
      await notifyReseller(tx, commission.resellerId, { title: 'Commission credited', body: `${fmt(commission.amount, commission.currency)} for ${commission.business.name} was added to your wallet.`, link: '/reseller/wallet' });
    });
  }

  // Records that an approved commission was paid out to the reseller (owner request 2026-12-11: Mark as paid, with the
  // payout details). The amount leaves the wallet's available balance and counts as paid out; refused while that money
  // is held by a withdrawal request (pay the withdrawal instead), and for a refunded payment.
  async markCommissionPaid(commissionId: string, dto: MarkCommissionPaidDto, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_commissions" WHERE "id" = ${commissionId}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Commission not found.');
      const commission = await tx.resellerCommission.findUniqueOrThrow({ where: { id: commissionId }, include: { business: { select: { name: true } }, subscriptionPayment: { select: { refundedAt: true } } } });
      if (commission.status === 'PAID') throw new ConflictException('This commission was already paid.');
      if (commission.status !== 'APPROVED') throw new ConflictException('Approve the commission before marking it paid.');
      if (commission.subscriptionPayment.refundedAt) throw new ConflictException('The subscription payment was refunded.');
      const wallet = await lockWallet(tx, commission.resellerId, commission.currency);
      if (wallet.available.lt(commission.amount)) throw new ConflictException(`The reseller's available ${commission.currency} balance (${money(wallet.available)}) is less than this commission, because a withdrawal request holds part of it. Pay the withdrawal request instead.`);
      await tx.resellerCommission.update({ where: { id: commission.id }, data: { status: 'PAID', paidAt: new Date(), paidBySuperAdminId: actor.superAdminId ?? null, payoutMethod: dto.method, payoutReference: dto.reference, payoutNotes: dto.notes ?? null } });
      await post(tx, wallet, { type: 'COMMISSION_PAID', available: commission.amount.neg(), withdrawn: commission.amount, commissionId: commission.id, description: `Commission for ${commission.business.name} paid by ${RESELLER_PAYOUT_METHOD_LABELS[dto.method]} (ref. ${dto.reference}).`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, businessId: commission.businessId, action: 'reseller_commission.paid', entityType: 'ResellerCommission', entityId: commission.id, metadata: { amount: money(commission.amount), currency: commission.currency, method: dto.method, reference: dto.reference } }, tx);
      await notifyReseller(tx, commission.resellerId, { title: 'Commission paid', body: `${fmt(commission.amount, commission.currency)} for ${commission.business.name} was paid to you (ref. ${dto.reference}).`, link: '/reseller/transactions' });
    });
  }

  // ───────────── Wallets and ledger ─────────────

  async wallets(resellerId: string): Promise<ResellerWalletView[]> {
    const rows = await this.prisma.resellerWallet.findMany({ where: { resellerId }, orderBy: { currency: 'asc' } });
    return rows.map(walletView);
  }

  // Every reseller's wallets (console).
  async allWallets(query: WithdrawalListQueryDto): Promise<Paginated<ResellerWalletView & { reseller: { id: string; name: string } }>> {
    const search = query.search?.trim();
    const where: Prisma.ResellerWalletWhereInput = search ? { reseller: { name: { contains: search, mode: 'insensitive' } } } : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerWallet.findMany({ where, include: { reseller: { select: { id: true, name: true } } }, orderBy: [{ reseller: { name: 'asc' } }, { currency: 'asc' }], ...pageArgs(query) }),
      this.prisma.resellerWallet.count({ where }),
    ]);
    return toPage(rows.map((row) => ({ ...walletView(row), reseller: row.reseller })), total, query);
  }

  // A correction by the Super Admin, with its reason; resellers can never change balances.
  async adjust(dto: ManualAdjustmentDto, actor: SuperAdminActor): Promise<ResellerWalletView> {
    const amount = new Prisma.Decimal(dto.amount);
    if (amount.isZero()) throw new BadRequestException(['The adjustment amount cannot be zero.']);
    return this.prisma.$transaction(async (tx) => {
      if (!(await tx.reseller.findFirst({ where: { id: dto.resellerId, deletedAt: null } }))) throw new NotFoundException('Reseller not found.');
      const wallet = await lockWallet(tx, dto.resellerId, dto.currency);
      const updated = await post(tx, wallet, { type: 'MANUAL_ADJUSTMENT', available: amount, description: `Manual adjustment: ${dto.reason}`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, action: 'reseller_wallet.adjusted', entityType: 'ResellerWallet', entityId: wallet.id, metadata: { resellerId: dto.resellerId, amount: amount.toFixed(2), currency: dto.currency, reason: dto.reason } }, tx);
      await notifyReseller(tx, dto.resellerId, { title: 'Wallet adjusted', body: `${amount.gt(0) ? 'Added' : 'Deducted'} ${fmt(amount.abs(), dto.currency)}: ${dto.reason}`, link: '/reseller/transactions' });
      return walletView(updated);
    });
  }

  async transactions(query: TransactionListQueryDto, resellerId?: string): Promise<Paginated<ResellerTransactionRow>> {
    const search = query.search?.trim();
    const where: Prisma.ResellerWalletTransactionWhereInput = {
      ...(resellerId ? { resellerId } : query.resellerId ? { resellerId: query.resellerId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
      ...(search
        ? {
            OR: [
              { number: { contains: search.toUpperCase() } },
              { description: { contains: search, mode: 'insensitive' } },
              ...(resellerId ? [] : [{ reseller: { name: { contains: search, mode: 'insensitive' as const } } }]),
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerWalletTransaction.findMany({ where, include: TRANSACTION_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.resellerWalletTransaction.count({ where }),
    ]);
    return toPage(rows.map(transactionView), total, query);
  }

  // ───────────── Withdrawals ─────────────

  // Holds the amount at once (wallet row locked), so requests can never add up to more than the available balance.
  async requestWithdrawal(resellerId: string, dto: RequestWithdrawalDto, meta: Pick<AuditEntry, 'ipAddress' | 'userAgent'>): Promise<ResellerWithdrawalRow> {
    const amount = new Prisma.Decimal(dto.amount);
    if (amount.lte(0)) throw new BadRequestException(['The withdrawal amount must be greater than zero.']);
    const created = await this.prisma.$transaction(async (tx) => {
      const wallet = await lockWallet(tx, resellerId, dto.currency);
      if (wallet.available.lt(amount)) throw new BadRequestException([`The amount is more than your available balance (${fmt(wallet.available.gt(0) ? wallet.available : '0', dto.currency)}).`]);
      const row = await tx.resellerWithdrawal.create({ data: { resellerId, walletId: wallet.id, amount, currency: dto.currency, method: dto.method, paymentDetails: dto.paymentDetails, remarks: dto.remarks ?? null }, include: WITHDRAWAL_INCLUDE });
      await post(tx, wallet, { type: 'WITHDRAWAL_REQUESTED', available: amount.neg(), reserved: amount, withdrawalId: row.id, description: `Withdrawal requested by ${RESELLER_PAYOUT_METHOD_LABELS[dto.method].toLowerCase()}.` });
      await this.audit.record({ actorType: 'RESELLER', resellerId, ...meta, action: 'reseller_withdrawal.requested', entityType: 'ResellerWithdrawal', entityId: row.id, metadata: { amount: amount.toFixed(2), currency: dto.currency, method: dto.method } }, tx);
      await notifySuperAdmins(tx, { title: 'Withdrawal requested', body: `${row.reseller.name} asked to withdraw ${fmt(amount, dto.currency)}.`, link: '/super-admin/resellers/wallets' }, resellerId);
      return row;
    });
    return withdrawalView(created);
  }

  async withdrawals(query: WithdrawalListQueryDto, resellerId?: string): Promise<Paginated<ResellerWithdrawalRow>> {
    const search = query.search?.trim();
    const where: Prisma.ResellerWithdrawalWhereInput = {
      ...(resellerId ? { resellerId } : query.resellerId ? { resellerId: query.resellerId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search && !resellerId ? { reseller: { name: { contains: search, mode: 'insensitive' } } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resellerWithdrawal.findMany({ where, include: WITHDRAWAL_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.resellerWithdrawal.count({ where }),
    ]);
    return toPage(rows.map(withdrawalView), total, query);
  }

  async approveWithdrawal(withdrawalId: string, actor: SuperAdminActor): Promise<ResellerWithdrawalRow> {
    return this.changeWithdrawal(withdrawalId, ['REQUESTED'], actor, async (tx, row, wallet) => {
      await tx.resellerWithdrawal.update({ where: { id: row.id }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null } });
      await post(tx, wallet, { type: 'WITHDRAWAL_APPROVED', withdrawalId: row.id, description: 'Withdrawal approved; payment to follow.', superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, action: 'reseller_withdrawal.approved', entityType: 'ResellerWithdrawal', entityId: row.id, metadata: { amount: money(row.amount), currency: row.currency } }, tx);
      await notifyReseller(tx, row.resellerId, { title: 'Withdrawal approved', body: `Your withdrawal of ${fmt(row.amount, row.currency)} was approved. Payment will follow.`, link: '/reseller/withdrawals' });
    });
  }

  // Releases the held amount back to the available balance.
  async rejectWithdrawal(withdrawalId: string, dto: RejectWithdrawalDto, actor: SuperAdminActor): Promise<ResellerWithdrawalRow> {
    return this.changeWithdrawal(withdrawalId, ['REQUESTED', 'APPROVED'], actor, async (tx, row, wallet) => {
      await tx.resellerWithdrawal.update({ where: { id: row.id }, data: { status: 'REJECTED', rejectionReason: dto.reason, reviewedAt: new Date(), reviewedBySuperAdminId: actor.superAdminId ?? null } });
      await post(tx, wallet, { type: 'WITHDRAWAL_REJECTED', available: row.amount, reserved: row.amount.neg(), withdrawalId: row.id, description: `Withdrawal rejected: ${dto.reason}`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, action: 'reseller_withdrawal.rejected', entityType: 'ResellerWithdrawal', entityId: row.id, metadata: { amount: money(row.amount), currency: row.currency, reason: dto.reason } }, tx);
      await notifyReseller(tx, row.resellerId, { title: 'Withdrawal rejected', body: `Your withdrawal of ${fmt(row.amount, row.currency)} was rejected: ${dto.reason}. The amount is back in your available balance.`, link: '/reseller/withdrawals' });
    });
  }

  // Records the payment of an approved withdrawal with its reference.
  async payWithdrawal(withdrawalId: string, dto: PayWithdrawalDto, actor: SuperAdminActor): Promise<ResellerWithdrawalRow> {
    return this.changeWithdrawal(withdrawalId, ['APPROVED'], actor, async (tx, row, wallet) => {
      await tx.resellerWithdrawal.update({ where: { id: row.id }, data: { status: 'PAID', paymentReference: dto.paymentReference, paidAt: new Date() } });
      await post(tx, wallet, { type: 'WITHDRAWAL_PAID', reserved: row.amount.neg(), withdrawn: row.amount, withdrawalId: row.id, description: `Withdrawal paid (reference ${dto.paymentReference}).`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, action: 'reseller_withdrawal.paid', entityType: 'ResellerWithdrawal', entityId: row.id, metadata: { amount: money(row.amount), currency: row.currency, paymentReference: dto.paymentReference } }, tx);
      await notifyReseller(tx, row.resellerId, { title: 'Withdrawal paid', body: `${fmt(row.amount, row.currency)} was paid (reference ${dto.paymentReference}).`, link: '/reseller/withdrawals' });
    });
  }

  private async changeWithdrawal(
    withdrawalId: string,
    from: ResellerWithdrawal['status'][],
    _actor: SuperAdminActor,
    change: (tx: Tx, row: ResellerWithdrawal, wallet: Awaited<ReturnType<typeof lockWallet>>) => Promise<void>,
  ): Promise<ResellerWithdrawalRow> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.resellerWithdrawal.findUnique({ where: { id: withdrawalId } });
      if (!current) throw new NotFoundException('Withdrawal not found.');
      // Wallet first, then the withdrawal: the same lock order as a new request, so they never wait on each other.
      const wallet = await lockWallet(tx, current.resellerId, current.currency);
      await tx.$queryRaw`SELECT "id" FROM "reseller_withdrawals" WHERE "id" = ${withdrawalId}::uuid FOR UPDATE`;
      const row = await tx.resellerWithdrawal.findUniqueOrThrow({ where: { id: withdrawalId } });
      if (!from.includes(row.status)) throw new ConflictException(`This withdrawal is already ${row.status.toLowerCase()}.`);
      await change(tx, row, wallet);
    });
    return withdrawalView(await this.prisma.resellerWithdrawal.findUniqueOrThrow({ where: { id: withdrawalId }, include: WITHDRAWAL_INCLUDE }));
  }
}

function withdrawalView(row: Prisma.ResellerWithdrawalGetPayload<{ include: typeof WITHDRAWAL_INCLUDE }>): ResellerWithdrawalRow {
  return {
    id: row.id,
    reseller: row.reseller,
    amount: money(row.amount),
    currency: row.currency,
    method: row.method,
    paymentDetails: row.paymentDetails,
    remarks: row.remarks,
    status: row.status,
    rejectionReason: row.rejectionReason,
    paymentReference: row.paymentReference,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
