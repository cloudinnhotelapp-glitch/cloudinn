// Unit tests for the Staff Performance credit rule (owner request 2026-11-29): the recorder on duty first, then the
// front-desk staff on duty (shared), then anyone on duty, else nobody; cents split exactly; hours within a range.
import { creditFor, hoursWithin, onDutyAt, splitCents, type DutyShift } from './staff-credit.js';

const H = 3_600_000;
const shifts: DutyShift[] = [
  { userId: 'rita', start: 9 * H, end: 17 * H, frontDesk: true },
  { userId: 'mohan', start: 13 * H, end: null, frontDesk: true },
  { userId: 'sunil', start: 6 * H, end: 14 * H, frontDesk: false },
];

describe('staff credit', () => {
  it('knows who is on duty (start included, end excluded; open shifts count)', () => {
    expect(onDutyAt(shifts, 9 * H).map((s) => s.userId).sort()).toEqual(['rita', 'sunil']);
    expect(onDutyAt(shifts, 17 * H).map((s) => s.userId)).toEqual(['mohan']);
    expect(onDutyAt(shifts, 5 * H)).toEqual([]);
  });

  it('credits the recorder when they were on duty', () => {
    expect(creditFor(shifts, 15 * H, 'mohan')).toEqual([{ userId: 'mohan', share: 1 }]);
  });

  it('otherwise shares between the front-desk staff on duty', () => {
    // Recorded by someone not on duty (e.g. an Admin): Rita and Mohan were at the desk, Sunil (housekeeping) is left out.
    expect(creditFor(shifts, 13.5 * H, 'admin')).toEqual([
      { userId: 'mohan', share: 0.5 },
      { userId: 'rita', share: 0.5 },
    ]);
    expect(creditFor(shifts, 10 * H, null)).toEqual([{ userId: 'rita', share: 1 }]);
  });

  it('falls back to anyone on duty, then to nobody', () => {
    expect(creditFor(shifts, 7 * H, 'admin')).toEqual([{ userId: 'sunil', share: 1 }]);
    expect(creditFor(shifts, 3 * H, 'admin')).toEqual([]);
  });

  it('splits cents exactly', () => {
    const shares = [
      { userId: 'a', share: 1 / 3 },
      { userId: 'b', share: 1 / 3 },
      { userId: 'c', share: 1 / 3 },
    ];
    expect([...splitCents(100, shares).values()]).toEqual([34, 33, 33]);
    expect([...splitCents(-100, shares).values()]).toEqual([-34, -33, -33]);
    expect([...splitCents(336000, shares.slice(0, 2)).values()]).toEqual([168000, 168000]);
  });

  it('counts hours on duty inside the range only', () => {
    expect(hoursWithin(shifts[0]!, 0, 24 * H, 24 * H)).toBe(8);
    expect(hoursWithin(shifts[0]!, 12 * H, 24 * H, 24 * H)).toBe(5);
    // An open shift counts until now.
    expect(hoursWithin(shifts[1]!, 0, 24 * H, 20 * H)).toBe(7);
    expect(hoursWithin(shifts[2]!, 15 * H, 24 * H, 24 * H)).toBe(0);
  });
});
