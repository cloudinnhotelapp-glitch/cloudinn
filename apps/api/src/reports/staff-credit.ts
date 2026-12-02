// Who gets the credit for a payment or a check-in (owner request 2026-11-29, Staff Performance), from staff attendance:
//   1. the person whose login recorded it, if they were on duty (punched in at the location) at that moment;
//   2. otherwise the front-desk staff on duty then (Managers and Receptionists), or, if none, whoever was on duty, in equal
//      shares;
//   3. nobody, when nobody was on duty (the caller shows it as "Not on duty").
// Pure functions, so the rule is tested on its own.

// One attendance record: on duty from `start` until `end` (null = still on duty), in milliseconds.
export interface DutyShift {
  userId: string;
  start: number;
  end: number | null;
  frontDesk: boolean;
}

// One staff member's part of a credit (the parts add up to 1).
export interface CreditShare {
  userId: string;
  share: number;
}

// The staff on duty at a moment (each person once).
export function onDutyAt(shifts: DutyShift[], at: number): DutyShift[] {
  const seen = new Map<string, DutyShift>();
  for (const shift of shifts) {
    if (shift.start <= at && (shift.end === null || at < shift.end) && !seen.has(shift.userId)) seen.set(shift.userId, shift);
  }
  return [...seen.values()];
}

// Who is credited for something recorded by `recordedBy` at `at`.
export function creditFor(shifts: DutyShift[], at: number, recordedBy: string | null): CreditShare[] {
  const onDuty = onDutyAt(shifts, at);
  if (recordedBy && onDuty.some((shift) => shift.userId === recordedBy)) return [{ userId: recordedBy, share: 1 }];
  const frontDesk = onDuty.filter((shift) => shift.frontDesk);
  const credited = frontDesk.length > 0 ? frontDesk : onDuty;
  // A stable order (by user id), so shared cents are always handed out the same way.
  const ids = credited.map((shift) => shift.userId).sort();
  return ids.map((userId) => ({ userId, share: 1 / ids.length }));
}

// Splits an amount in cents by the shares, in whole cents that add up exactly (the first shares take the leftover cents).
export function splitCents(amountCents: number, shares: CreditShare[]): Map<string, number> {
  const result = new Map<string, number>();
  if (shares.length === 0) return result;
  const base = Math.trunc(amountCents / shares.length);
  let left = amountCents - base * shares.length;
  for (const { userId } of shares) {
    const extra = left > 0 ? 1 : left < 0 ? -1 : 0;
    left -= extra;
    result.set(userId, base + extra);
  }
  return result;
}

// Hours of a shift inside [from, to) (an open shift counts until `now`).
export function hoursWithin(shift: DutyShift, from: number, to: number, now: number): number {
  const start = Math.max(shift.start, from);
  const end = Math.min(shift.end ?? now, to);
  return end > start ? (end - start) / 3_600_000 : 0;
}
