// Display helpers for business invoices (owner request 2026-12-09).
import type { InvoiceStatus } from '@hms/shared';

// "₹14,160.00"
export function rupees(amount: string): string {
  return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// The badge colours of each status.
export const INVOICE_STATUS_TONES: Record<InvoiceStatus, string> = {
  ISSUED: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  PAID: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  CANCELLED: 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};
