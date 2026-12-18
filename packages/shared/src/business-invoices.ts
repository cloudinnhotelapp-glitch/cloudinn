// Invoices from CloudMyHotel to its client businesses (owner request 2026-12-09: "Generate and manage invoices for each
// business through Super Admin"). The Super Admin creates an invoice for a business (blank, or prefilled from one of its
// subscriptions), edits it while it is unpaid, marks it paid, or cancels it with a reason; invoices are never deleted.
// Numbers run per calendar year of the invoice date: INV-2026-0001, INV-2026-0002, … Amounts are in Indian rupees; GST
// is added on top of the lines, either as CGST + SGST (half each, same state) or as IGST (another state), or not at all.
// Since the owner request 2026-12-09 ("no need seperate invoice menu invoice generate from subscription payment") the
// console makes invoices only from a recorded subscription payment: the invoice is paid on creation, its total is the
// amount received, and the GST is the part of that amount (total × rate ÷ (100 + rate)).

import type { SubscriptionPaymentMethod, SubscriptionPlan } from './subscriptions.js';

export const INVOICE_STATUSES = ['ISSUED', 'PAID', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_TAX_MODES = ['NONE', 'CGST_SGST', 'IGST'] as const;
export type InvoiceTaxMode = (typeof INVOICE_TAX_MODES)[number];

export const INVOICE_TAX_MODE_LABELS: Record<InvoiceTaxMode, string> = {
  NONE: 'No GST',
  CGST_SGST: 'CGST + SGST (same state)',
  IGST: 'IGST (other state)',
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = { ISSUED: 'Unpaid', PAID: 'Paid', CANCELLED: 'Cancelled' };

/** GST rate offered by default for software subscriptions. */
export const DEFAULT_INVOICE_GST_PERCENT = '18';

/** The list prices of the plans (owner request 2026-12-09), used to prefill an invoice from a subscription. */
export const PLAN_LIST_PRICES: Partial<Record<SubscriptionPlan, string>> = { QUARTERLY: '4000.00', HALF_YEARLY: '7000.00', YEARLY: '12000.00' };

/** Limits of an invoice. */
export const INVOICE_MAX_LINES = 20;

/** One line as entered (strings, two decimals at most). */
export interface InvoiceLineInput {
  description: string;
  quantity: string;
  unitPrice: string;
}

/** One stored line. */
export interface InvoiceLine extends InvoiceLineInput {
  amount: string;
}

/** The parties printed on the invoice. */
export interface InvoiceParty {
  name: string;
  address: string | null;
  gstin: string | null;
  phone: string | null;
  email: string | null;
}

/** What the form sends. */
export interface InvoiceInput {
  invoiceDate: string;
  dueDate: string | null;
  subscriptionId: string | null;
  issuer: InvoiceParty;
  billTo: InvoiceParty;
  lines: InvoiceLineInput[];
  taxMode: InvoiceTaxMode;
  taxPercent: string;
  notes: string | null;
}

/** An invoice as the console shows and prints it. */
export interface BusinessInvoice {
  id: string;
  invoiceNumber: string;
  businessId: string;
  businessName: string;
  status: InvoiceStatus;
  invoiceDate: string;
  dueDate: string | null;
  subscriptionId: string | null;
  /** The subscription payment it was generated from, or null. */
  paymentId: string | null;
  issuer: InvoiceParty;
  billTo: InvoiceParty;
  lines: InvoiceLine[];
  taxMode: InvoiceTaxMode;
  taxPercent: string;
  subtotal: string;
  taxAmount: string;
  total: string;
  notes: string | null;
  paidOn: string | null;
  paymentReference: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdByName: string | null;
  createdAt: string;
}

/** The invoices list with its counters. */
export interface BusinessInvoiceList {
  items: BusinessInvoice[];
  total: number;
  page: number;
  pageSize: number;
  counts: { unpaid: number; paid: number; cancelled: number; unpaidAmount: string };
}

/** Prefill for a new invoice: the business's details, the last issuer details used, and its subscriptions. */
export interface InvoiceDraft {
  businessId: string;
  businessName: string;
  billTo: InvoiceParty;
  issuer: InvoiceParty;
  subscriptions: { id: string; plan: SubscriptionPlan; startDate: string; endDate: string; listPrice: string | null }[];
}

/** The invoice of a payment (the one not cancelled), as payment lists show it. */
export interface PaymentInvoiceRef {
  id: string;
  invoiceNumber: string;
}

/** Prefill for the invoice of a subscription payment. */
export interface PaymentInvoiceDraft {
  paymentId: string;
  businessId: string;
  businessName: string;
  /** The amount received (rupees): the invoice total. */
  amount: string;
  paymentDate: string;
  method: SubscriptionPaymentMethod;
  referenceNumber: string | null;
  /** termYears: whole years of a Yearly subscription (null for other plans), for the invoice line. */
  subscription: { id: string; plan: SubscriptionPlan; termYears: number | null; startDate: string; endDate: string };
  billTo: InvoiceParty;
  /** The issuer details of the most recent invoice, so they are typed once. */
  issuer: InvoiceParty;
  /** The invoice already made for this payment, if any (then no other can be made until it is cancelled). */
  invoice: PaymentInvoiceRef | null;
  /** The referral joining offer this payment got (tax included), shown as a discount line (owner request 2026-12-12). */
  referralDiscount: { amount: string; code: string } | null;
}

/** What the form sends to generate the invoice of a payment (the amounts come from the payment). */
export interface PaymentInvoiceInput {
  invoiceDate: string;
  description: string;
  issuer: InvoiceParty;
  billTo: InvoiceParty;
  taxMode: InvoiceTaxMode;
  taxPercent: string;
  notes: string | null;
}

// Whole paise of a money string ("1234.5" → 123450).
function paise(value: string): number {
  return Math.round(Number(value) * 100);
}

// "1234.50" from paise.
function rupees(value: number): string {
  return (value / 100).toFixed(2);
}

/** The amount of one line (quantity × unit price, rounded to the paisa). */
export function invoiceLineAmount(line: Pick<InvoiceLineInput, 'quantity' | 'unitPrice'>): string {
  return rupees(Math.round(Number(line.quantity) * paise(line.unitPrice)));
}

export interface InvoiceTotals {
  subtotal: string;
  taxAmount: string;
  total: string;
  cgst: string;
  sgst: string;
  igst: string;
}

/** The GST split of a tax amount: CGST + SGST in two equal halves (the odd paisa goes to CGST), or all IGST. */
export function gstSplit(taxAmount: string, taxMode: InvoiceTaxMode): Pick<InvoiceTotals, 'cgst' | 'sgst' | 'igst'> {
  const tax = taxMode === 'NONE' ? 0 : paise(taxAmount);
  const sgst = taxMode === 'CGST_SGST' ? Math.floor(tax / 2) : 0;
  return { cgst: rupees(taxMode === 'CGST_SGST' ? tax - sgst : 0), sgst: rupees(sgst), igst: rupees(taxMode === 'IGST' ? tax : 0) };
}

/** Subtotal, GST, and total of the lines (GST added on top). */
export function invoiceTotals(lines: readonly Pick<InvoiceLineInput, 'quantity' | 'unitPrice'>[], taxMode: InvoiceTaxMode, taxPercent: string): InvoiceTotals {
  const subtotal = lines.reduce((sum, line) => sum + paise(invoiceLineAmount(line)), 0);
  const tax = taxMode === 'NONE' ? 0 : Math.round((subtotal * Number(taxPercent)) / 100);
  return { subtotal: rupees(subtotal), taxAmount: rupees(tax), total: rupees(subtotal + tax), ...gstSplit(rupees(tax), taxMode) };
}

/** The totals of an amount that already includes GST (a payment received): GST = total × rate ÷ (100 + rate), to the paisa. */
export function inclusiveInvoiceTotals(total: string, taxMode: InvoiceTaxMode, taxPercent: string): InvoiceTotals {
  const all = paise(total);
  const rate = taxMode === 'NONE' ? 0 : Number(taxPercent);
  const tax = Math.round((all * rate) / (100 + rate));
  return { subtotal: rupees(all - tax), taxAmount: rupees(tax), total: rupees(all), ...gstSplit(rupees(tax), taxMode) };
}

/** "INV-2026-0007" */
export function formatInvoiceNumber(year: number, sequence: number): string {
  return `INV-${year}-${String(sequence).padStart(4, '0')}`;
}

/** Amount in words for the printed invoice, Indian style: "Rupees Fourteen Thousand One Hundred Sixty Only". */
export function rupeesInWords(amount: string): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const belowHundred = (n: number) => (n < 20 ? ones[n]! : `${tens[Math.floor(n / 10)]!}${n % 10 ? ` ${ones[n % 10]!}` : ''}`);
  const belowThousand = (n: number) => [n >= 100 ? `${ones[Math.floor(n / 100)]!} Hundred` : '', n % 100 ? belowHundred(n % 100) : ''].filter(Boolean).join(' ');
  const words = (n: number): string => {
    if (n === 0) return 'Zero';
    const parts: string[] = [];
    const crore = Math.floor(n / 10_000_000);
    const lakh = Math.floor((n % 10_000_000) / 100_000);
    const thousand = Math.floor((n % 100_000) / 1000);
    const rest = n % 1000;
    if (crore) parts.push(`${words(crore)} Crore`);
    if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
    if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
    if (rest) parts.push(belowThousand(rest));
    return parts.join(' ');
  };
  const total = paise(amount);
  const whole = Math.floor(total / 100);
  const fraction = total % 100;
  return `Rupees ${words(whole)}${fraction ? ` and ${belowHundred(fraction)} Paise` : ''} Only`;
}
