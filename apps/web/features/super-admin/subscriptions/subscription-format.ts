// Display helpers for the Super Admin subscription screens (owner request 2026-12-04).
import { SUBSCRIPTION_STATE_LABELS, type SubscriptionCurrency, type SubscriptionState } from '@hms/shared';

// "AED 2,500.00" for a stored amount.
export function formatMoney(currency: SubscriptionCurrency, amount: string): string {
  const value = Number(amount);
  return `${currency} ${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Amounts in several currencies, joined ("AED 100.00 · INR 5,000.00"), or a dash.
export function formatAmounts(amounts: readonly { currency: SubscriptionCurrency; amount: string }[]): string {
  return amounts.length === 0 ? '—' : amounts.map((a) => formatMoney(a.currency, a.amount)).join(' · ');
}

// The badge status and label for a business's subscription state.
export function stateBadge(state: SubscriptionState): { status: string; label: string } {
  return { status: state === 'NONE' ? 'NO_SUBSCRIPTION' : state, label: SUBSCRIPTION_STATE_LABELS[state] };
}
