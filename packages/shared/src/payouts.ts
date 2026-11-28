// Payouts (owner request 2026-11-27): money a location pays out (an expense), recorded by business Admins: date, the
// person who received it and their mobile, the expense type and payee ("Paid To", each with "+" to add one), description,
// with or without GST, amount, and payment mode. Deleting a payout archives it (Archived list → delete permanently).
import type { PaymentMethod } from './reservations.js';

// One expense type or payee of the location.
export interface PayoutOption {
  id: string;
  name: string;
}

// What the payout form needs: the choices, the location's tax rate (the default GST %), currency, and today.
export interface PayoutOptions {
  expenseTypes: PayoutOption[];
  payees: PayoutOption[];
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
