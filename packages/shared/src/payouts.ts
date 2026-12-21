// Payouts (owner request 2026-11-27): money a location pays out (an expense), recorded by business Admins: date, the
// person who received it and their mobile, the expense type and payee ("Paid To", each with "+" to add one), description,
// with or without GST, amount, and payment mode. Deleting a payout archives it (Archived list → delete permanently).
import type { PaymentMethod } from './reservations.js';

// One expense type or payee of the location.
export interface PayoutOption {
  id: string;
  name: string;
}

// The hotel's own bank accounts and GPay / UPI numbers that expenses are paid from (owner request 2026-12-21).
export const PAYMENT_ACCOUNT_KINDS = ['BANK', 'UPI'] as const;
export type PaymentAccountKind = (typeof PAYMENT_ACCOUNT_KINDS)[number];

export interface PaymentAccount {
  id: string;
  kind: PaymentAccountKind;
  /** The bank's name, or whose GPay number it is. */
  name: string;
  /** The account number, or the GPay number / UPI ID. */
  number: string;
}

// The kind of account a payment mode is paid from; null when none is chosen (cash, card, other).
export function accountKindFor(method: string): PaymentAccountKind | null {
  return method === 'BANK_TRANSFER' ? 'BANK' : method === 'UPI' ? 'UPI' : null;
}

// Bank account numbers (also IBANs), and GPay numbers or UPI IDs.
const BANK_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 -]{3,33}$/;
const UPI_NUMBER = /^(\+?[0-9][0-9 -]{5,19}|[A-Za-z0-9._-]{2,60}@[A-Za-z0-9.-]{2,19})$/;

// What is wrong with an account's number, or null when it is fine (checked by the form and again by the server).
export function paymentAccountNumberProblem(kind: PaymentAccountKind, number: string): string | null {
  if (kind === 'BANK') return BANK_NUMBER.test(number) ? null : 'Enter a valid account number (4 to 34 letters or digits).';
  return UPI_NUMBER.test(number) ? null : 'Enter a valid GPay number or UPI ID.';
}

// How an account is shown, for example "HDFC Bank · 50100123456789".
export function paymentAccountLabel(account: Pick<PaymentAccount, 'name' | 'number'>): string {
  return `${account.name} · ${account.number}`;
}

// The uploaded bill of a payout.
export interface PayoutBill {
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

// What the payout form needs: the choices, the location's tax rate (the default GST %), currency, and today.
export interface PayoutOptions {
  expenseTypes: PayoutOption[];
  payees: PayoutOption[];
  accounts: PaymentAccount[];
  taxRatePercent: string;
  currencyCode: string;
  today: string;
}

// One payout as the list and the edit form show it (amounts are decimal strings).
export interface PayoutView {
  id: string;
  payoutDate: string;
  name: string;
  mobile: string | null;
  expenseType: PayoutOption;
  payee: PayoutOption;
  description: string | null;
  withGst: boolean;
  gstRatePercent: string;
  amount: string;
  gstAmount: string;
  total: string;
  method: PaymentMethod;
  /** The bank account or GPay number it was paid from. */
  account: PaymentAccount | null;
  /** The uploaded bill; null on expenses recorded before bills were required (2026-12-21). */
  bill: PayoutBill | null;
  createdBy: string;
  createdAt: string;
}

// The payout list with its totals (the newest 500 matching payouts; `truncated` when there are more).
export interface PayoutList {
  items: PayoutView[];
  totals: { amount: string; gstAmount: string; total: string; count: number };
  currencyCode: string;
  truncated: boolean;
}

// GST of an amount at a rate, rounded half up to 2 decimals, and the total (for showing before saving; the server
// computes the stored values the same way).
export function payoutTotals(amount: string, withGst: boolean, gstRatePercent: string): { gstAmount: string; total: string } {
  const cents = Math.round(Number(amount) * 100);
  const gstCents = withGst ? Math.round((cents * Number(gstRatePercent)) / 100 + Number.EPSILON) : 0;
  return { gstAmount: (gstCents / 100).toFixed(2), total: ((cents + gstCents) / 100).toFixed(2) };
}
