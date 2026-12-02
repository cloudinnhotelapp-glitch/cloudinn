// Group check-in discounts (owner request 2026-11-29: "Group check-in discount options with both percentage-based and
// fixed-amount discounts"). A discount applies to the room nights and extra beds only, before tax. Each room of a group
// has its own bill, so a percentage applies to every room, and a fixed amount is shared between the rooms in proportion
// to each room's charges at check-in. The same rules run in the browser (the estimate) and on the server (the stored
// shares and the bill), in whole cents so both agree to the cent.

export const DISCOUNT_TYPES = ['PERCENT', 'FIXED'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];
export const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = { PERCENT: 'Percentage', FIXED: 'Fixed amount' };

// The discount sent with a group walk-in check-in.
export interface GroupDiscountInput {
  type: DiscountType;
  /** The percentage (above 0, at most 100) or the fixed amount for the whole group, as a decimal string. */
  value: string;
  reason: string;
}

// A decimal amount ("1234.5") in cents (123450), rounded to the nearest cent.
export function toCents(value: string | number): number {
  return Math.round(Number(value) * 100);
}

// A percentage of an amount in cents, rounded half up to the cent (as the server rounds money).
export function percentOfCents(baseCents: number, percent: string | number): number {
  const hundredths = Math.round(Number(percent) * 100);
  return Math.floor((baseCents * hundredths + 5000) / 10000);
}

// Splits a fixed amount (cents) between rooms in proportion to their charges (cents). Whole cents are handed out from the
// largest remainders, so the shares add up exactly to the amount; no share is larger than its room's charges.
export function splitFixedCents(amountCents: number, basesCents: number[]): number[] {
  const total = basesCents.reduce((sum, base) => sum + base, 0);
  if (total <= 0 || amountCents <= 0) return basesCents.map(() => 0);
  const capped = Math.min(amountCents, total);
  const exact = basesCents.map((base) => (capped * base) / total);
  const shares = exact.map((value) => Math.floor(value));
  let left = capped - shares.reduce((sum, share) => sum + share, 0);
  const order = exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    if (shares[index]! < basesCents[index]!) {
      shares[index]! += 1;
      left -= 1;
    }
  }
  return shares;
}

// Each room's discount in cents for a group discount, given each room's charges (room nights and extra beds) in cents.
export function groupDiscountCents(discount: Pick<GroupDiscountInput, 'type' | 'value'>, basesCents: number[]): number[] {
  return discount.type === 'PERCENT' ? basesCents.map((base) => percentOfCents(base, discount.value)) : splitFixedCents(toCents(discount.value), basesCents);
}

// The bill line's description, for example "Group discount (10%)" or "Group discount".
export function discountLabel(percent: string | number | null): string {
  return percent !== null && percent !== undefined ? `Group discount (${Number(percent)}%)` : 'Group discount';
}
