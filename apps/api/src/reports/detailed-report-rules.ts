// Pure helpers of the detailed reports (owner request 2026-12-12), kept apart so they can be unit tested.
import { formatDateOnly, dateOnly } from '../common/time/location-date.js';

const DAY_MS = 86_400_000;

// Money is added up in whole cents, so totals never pick up floating-point dust.
export const toCents = (value: { toString(): string } | null | undefined) => (value == null ? 0 : Math.round(Number(value.toString()) * 100));
export const fromCents = (value: number) => (value / 100).toFixed(2);

// Splits GST into CGST and SGST. A hotel room is supplied where the hotel is, so its GST is always intra-state: half
// central, half state. An odd paisa goes to SGST so the two always add up to the tax on the bill.
export function splitGst(taxCents: number): { cgst: number; sgst: number } {
  const cgst = Math.trunc(taxCents / 2);
  return { cgst, sgst: taxCents - cgst };
}

// The hotel date "days" after the given one.
export const addDays = (date: string, days: number) => formatDateOnly(new Date(dateOnly(date).getTime() + days * DAY_MS));

// Days from one hotel date to another, both included.
export const daysBetween = (from: string, to: string) => Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / DAY_MS) + 1;

// First and last day of a calendar month (YYYY-MM).
export function monthRange(month: string): { from: string; to: string } {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

// Nights of a booking that fall inside a range of hotel dates (the departure day is not a night).
export function nightsWithin(start: Date, end: Date, first: Date, afterLast: Date): number {
  const from = Math.max(start.getTime(), first.getTime());
  const to = Math.min(end.getTime(), afterLast.getTime());
  return Math.max(0, Math.round((to - from) / DAY_MS));
}
