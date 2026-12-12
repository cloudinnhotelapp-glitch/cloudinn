// The referral reward wallet ledger (owner request 2026-12-12). Every change to a business's reward wallet is made here,
// inside the caller's transaction, with the wallet row locked (SELECT … FOR UPDATE), so two requests at once can never
// both spend the same money. Each change writes one append-only ledger entry with the available balance after it.
// One wallet per business and currency; Decimal arithmetic only.
import { randomUUID } from 'node:crypto';
import type { ReferralWalletTransactionRow, ReferralWalletView } from '@hms/shared';
import { Prisma, type ReferralWallet, type ReferralWalletTransactionType, type SubscriptionCurrency } from '../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;
const ZERO = new Prisma.Decimal(0);

// Locks (creating if needed) the business's reward wallet in a currency for the rest of the transaction.
export async function lockReferralWallet(tx: Tx, businessId: string, currency: SubscriptionCurrency): Promise<ReferralWallet> {
  await tx.$executeRaw`INSERT INTO "referral_wallets" ("id", "businessId", "currency", "updatedAt") VALUES (${randomUUID()}::uuid, ${businessId}::uuid, ${currency}::"SubscriptionCurrency", now()) ON CONFLICT ("businessId", "currency") DO NOTHING`;
  const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "referral_wallets" WHERE "businessId" = ${businessId}::uuid AND "currency" = ${currency}::"SubscriptionCurrency" FOR UPDATE`;
  return tx.referralWallet.findUniqueOrThrow({ where: { id: locked!.id } });
}

export interface ReferralLedgerChange {
  type: ReferralWalletTransactionType;
  /** Change to the available balance. */
  available?: Prisma.Decimal;
  pending?: Prisma.Decimal;
  earned?: Prisma.Decimal;
  used?: Prisma.Decimal;
  expired?: Prisma.Decimal;
  description: string;
  cashbackId?: string;
  superAdminId?: string | null;
}

// Applies a change to a locked wallet and writes its ledger entry; returns the wallet after the change.
export async function postReferral(tx: Tx, wallet: ReferralWallet, change: ReferralLedgerChange): Promise<ReferralWallet> {
  const available = change.available ?? ZERO;
  const pending = change.pending ?? ZERO;
  const updated = await tx.referralWallet.update({
    where: { id: wallet.id },
    data: {
      available: wallet.available.add(available),
      pending: wallet.pending.add(pending),
      totalEarned: wallet.totalEarned.add(change.earned ?? ZERO),
      totalUsed: wallet.totalUsed.add(change.used ?? ZERO),
      totalExpired: wallet.totalExpired.add(change.expired ?? ZERO),
    },
  });
  await tx.referralWalletTransaction.create({
    data: {
      walletId: wallet.id,
      businessId: wallet.businessId,
      type: change.type,
      amount: available,
      pendingChange: pending,
      currency: wallet.currency,
      balanceAfter: updated.available,
      cashbackId: change.cashbackId ?? null,
      description: change.description.slice(0, 500),
      superAdminId: change.superAdminId ?? null,
    },
  });
  return updated;
}

export const money = (value: Prisma.Decimal | null | undefined): string => (value ?? ZERO).toFixed(2);

export function referralWalletView(wallet: ReferralWallet): ReferralWalletView {
  return { currency: wallet.currency, available: money(wallet.available), pending: money(wallet.pending), totalEarned: money(wallet.totalEarned), totalUsed: money(wallet.totalUsed), totalExpired: money(wallet.totalExpired) };
}

export function referralTransactionView(row: Prisma.ReferralWalletTransactionGetPayload<object>): ReferralWalletTransactionRow {
  return { id: row.id, type: row.type, amount: money(row.amount), pendingChange: money(row.pendingChange), currency: row.currency, balanceAfter: money(row.balanceAfter), description: row.description, createdAt: row.createdAt.toISOString() };
}
