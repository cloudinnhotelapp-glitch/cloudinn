// Partner expenses (owner request 2026-12-09 "Partner-wise expense management in Super Admin"): CloudMyHotel's own business
// costs (server, domain, marketing, travel, ...), each with the partner who paid it. The console shows, for every partner,
// what they paid in expenses and what subscription payments they received, so the partners can settle up.
import type { SubscriptionCurrency, SubscriptionPaymentMethod } from './subscriptions.js';

// No category (owner request 2026-12-09 "remove category no need").

/** Longest description of an expense. */
export const PARTNER_EXPENSE_DESCRIPTION_MAX = 200;

/** A new expense, or the full set of values when editing one. */
export interface PartnerExpenseInput {
  /** YYYY-MM-DD. */
  expenseDate: string;
  description: string;
  /** Greater than zero, at most two decimals, for example "1500.00". */
  amount: string;
  currency: SubscriptionCurrency;
  /** The partner who paid it (typed in, 2–60 characters). */
  paidBy: string;
  method: SubscriptionPaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
}

/** One expense in the Super Admin's list. */
export interface PartnerExpenseRow {
  id: string;
  expenseDate: string;
  description: string;
  amount: string;
  currency: SubscriptionCurrency;
  paidBy: string;
  method: SubscriptionPaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  /** The Super Admin who recorded it, when known. */
  recordedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** An amount in one currency. */
export interface CurrencyAmount {
  currency: SubscriptionCurrency;
  amount: string;
}

/** A page of expenses, with the totals of every expense matching the filters (not only this page). */
export interface PartnerExpenseList {
  items: PartnerExpenseRow[];
  total: number;
  page: number;
  pageSize: number;
  totals: CurrencyAmount[];
}

/** One partner's figures for the chosen period. Names are matched ignoring capitals and extra spaces. */
export interface PartnerSummaryRow {
  /** The partner's name as last typed. */
  partner: string;
  /** Expenses the partner paid, per currency. */
  expensesPaid: CurrencyAmount[];
  expenseCount: number;
  /** Subscription payments the partner received (refunded payments left out), per currency. */
  paymentsReceived: CurrencyAmount[];
  paymentCount: number;
  /** Received minus paid, per currency: what the partner holds for CloudMyHotel (negative: CloudMyHotel owes the partner). */
  balance: CurrencyAmount[];
}

/** Every partner's figures for the chosen period, with the totals over all partners. */
export interface PartnerSummary {
  partners: PartnerSummaryRow[];
  totalExpenses: CurrencyAmount[];
  totalReceived: CurrencyAmount[];
  /** Subscription payments with no "received by" (recorded before it was asked), per currency. */
  receivedUnassigned: CurrencyAmount[];
}
