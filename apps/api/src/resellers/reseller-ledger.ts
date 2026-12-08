// The reseller wallet ledger (owner request 2026-12-07). Every change to a wallet is made here, inside the caller's
// database transaction, with the wallet row locked (SELECT … FOR UPDATE), so two requests at once can never both spend the
// same money. Each change writes one append-only ledger entry with the available balance after it. Decimal arithmetic
// only; one wallet per reseller and currency.
import { randomUUID } from 'node:crypto';
import type { ResellerTransactionRow, ResellerWalletView } from '@hms/shared';
import { Prisma, type ResellerWallet, type ResellerWalletTransactionType, type SubscriptionCurrency } from '../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;
const ZERO = new Prisma.Decimal(0);

// Locks (creating if needed) the reseller's wallet in a currency for the rest of the transaction.
export async function lockWallet(tx: Tx, resellerId: string, currency: SubscriptionCurrency): Promise<ResellerWallet> {
  await tx.$executeRaw`INSERT INTO "reseller_wallets" ("id", "resellerId", "currency", "updatedAt") VALUES (${randomUUID()}::uuid, ${resellerId}::uuid, ${currency}::"SubscriptionCurrency", now()) ON CONFLICT ("resellerId", "currency") DO NOTHING`;
  const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "reseller_wallets" WHERE "resellerId" = ${resellerId}::uuid AND "currency" = ${currency}::"SubscriptionCurrency" FOR UPDATE`;
  return tx.resellerWallet.findUniqueOrThrow({ where: { id: locked!.id } });
}

export interface LedgerChange {
  type: ResellerWalletTransactionType;
  /** Change to the available balance. */
  available?: Prisma.Decimal;
  pending?: Prisma.Decimal;
  reserved?: Prisma.Decimal;
  earned?: Prisma.Decimal;
  withdrawn?: Prisma.Decimal;
  description: string;
  commissionId?: string;
  withdrawalId?: string;
  superAdminId?: string | null;
}

// Applies a change to a locked wallet and writes its ledger entry; returns the wallet after the change.
export async function post(tx: Tx, wallet: ResellerWallet, change: LedgerChange): Promise<ResellerWallet> {
  const available = change.available ?? ZERO;
  const pending = change.pending ?? ZERO;
  const updated = await tx.resellerWallet.update({
    where: { id: wallet.id },
    data: {
      available: wallet.available.add(available),
      pending: wallet.pending.add(pending),
      reserved: wallet.reserved.add(change.reserved ?? ZERO),
      totalEarned: wallet.totalEarned.add(change.earned ?? ZERO),
      totalWithdrawn: wallet.totalWithdrawn.add(change.withdrawn ?? ZERO),
    },
  });
  const [{ next }] = await tx.$queryRaw<{ next: bigint }[]>`SELECT nextval('reseller_wallet_transaction_number_seq') AS "next"`;
  await tx.resellerWalletTransaction.create({
    data: {
      number: `RT-${String(next).padStart(6, '0')}`,
      walletId: wallet.id,
      resellerId: wallet.resellerId,
      type: change.type,
      amount: available,
      pendingChange: pending,
      currency: wallet.currency,
      balanceAfter: updated.available,
      commissionId: change.commissionId ?? null,
      withdrawalId: change.withdrawalId ?? null,
      description: change.description.slice(0, 500),
      superAdminId: change.superAdminId ?? null,
    },
  });
  return updated;
}

export const money = (value: Prisma.Decimal | null | undefined): string => (value ?? ZERO).toFixed(2);

export function walletView(wallet: ResellerWallet): ResellerWalletView {
  return { currency: wallet.currency, totalEarned: money(wallet.totalEarned), pending: money(wallet.pending), available: money(wallet.available), reserved: money(wallet.reserved), totalWithdrawn: money(wallet.totalWithdrawn) };
}

// What a ledger listing needs from each entry.
export const TRANSACTION_INCLUDE = {
  reseller: { select: { id: true, name: true } },
  commission: { select: { status: true, business: { select: { name: true } }, subscriptionPayment: { select: { referenceNumber: true, id: true } } } },
  withdrawal: { select: { status: true } },
} satisfies Prisma.ResellerWalletTransactionInclude;

type TransactionWithLinks = Prisma.ResellerWalletTransactionGetPayload<{ include: typeof TRANSACTION_INCLUDE }>;

export function transactionView(row: TransactionWithLinks): ResellerTransactionRow {
  return {
    id: row.id,
    number: row.number,
    reseller: row.reseller,
    type: row.type,
    amount: money(row.amount),
    pendingChange: money(row.pendingChange),
    currency: row.currency,
    balanceAfter: money(row.balanceAfter),
    businessName: row.commission?.business.name ?? null,
    paymentReference: row.commission ? (row.commission.subscriptionPayment.referenceNumber ?? row.commission.subscriptionPayment.id.slice(0, 8).toUpperCase()) : null,
    withdrawalId: row.withdrawalId,
    description: row.description,
    status: row.commission?.status ?? row.withdrawal?.status ?? 'RECORDED',
    createdAt: row.createdAt.toISOString(),
  };
}
