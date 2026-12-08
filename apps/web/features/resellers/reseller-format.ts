// Display helpers for Reseller Management (owner request 2026-12-07), shared by the console and the reseller app.
import {
  RESELLER_COMMISSION_BASIS_LABELS,
  type ResellerCommissionBasis,
  type ResellerCommissionType,
  type SubscriptionCurrency,
} from '@hms/shared';

// "INR 1,250.00" for a stored amount (negative amounts keep their sign).
export function money(currency: SubscriptionCurrency, amount: string): string {
  const value = Number(amount);
  return `${value < 0 ? '−' : ''}${currency} ${Math.abs(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// "10% of every payment" or "INR 500.00 on the first payment".
export function commissionRule(rule: { commissionType: ResellerCommissionType; commissionValue: string; fixedCurrency: SubscriptionCurrency | null; commissionBasis: ResellerCommissionBasis }): string {
  const value = rule.commissionType === 'PERCENTAGE' ? `${Number(rule.commissionValue)}%` : money(rule.fixedCurrency ?? 'INR', rule.commissionValue);
  return `${value} · ${RESELLER_COMMISSION_BASIS_LABELS[rule.commissionBasis]}`;
}

// Today in the browser, YYYY-MM-DD.
export function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// Page background of the reseller login and referral pages: the brand green of the landing page with soft light spots
// (owner request 2026-12-07 "box outer background changed to modern theme green").
export const RESELLER_PAGE_BACKGROUND = 'bg-[#2d7d62] bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.12),transparent_45%),radial-gradient(circle_at_bottom_left,rgba(251,191,36,0.12),transparent_40%)]';
