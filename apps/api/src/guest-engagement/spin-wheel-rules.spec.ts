// Unit tests for the spin wheel rules (owner request 2026-12-06): the weighted pick with the configured chances, chances
// totalling 100%, reward discounts (percentage with a cap, fixed amount, never more than the base), reward codes and
// tokens, reward state, the checks before a reward is used on a bill, and the reward line on a bill.
import { probabilitiesTotal100, pickWeighted, rewardDescription, rewardDiscountCents } from '@hms/shared';
import { draftBill } from '../billing/billing-rules.js';
import { Prisma } from '../generated/prisma/client.js';
import { assertRewardFitsBill, assertUsableAtCheckout, generateFeedbackToken, generateRewardCode, rewardLineAmount, rewardState, type RewardRow } from './rewards.js';

const D = (value: string) => new Prisma.Decimal(value);
const room = { roomNumber: '101', roomTypeName: 'Deluxe', nightlyRate: D('3000.00'), extraBedRate: D('500.00'), extraBeds: 0, nights: 2, rateOverridden: false, rateOverrideReason: null };
const reward = (extra: Partial<RewardRow> = {}): RewardRow => ({
  id: 'r1',
  code: 'CI-ABCDEFGH',
  title: '10% off',
  kind: 'PERCENT_DISCOUNT',
  value: D('10'),
  maxDiscountAmount: null,
  minBillAmount: null,
  appliesTo: 'ROOM_CHARGES',
  roomTypeIds: [],
  combinable: true,
  terms: null,
  currencyCode: 'INR',
  expiresOn: new Date('2026-12-31T00:00:00Z'),
  status: 'ISSUED',
  ...extra,
});

// The message of the error a check throws (Bad Request errors carry their messages in the response).
function failure(check: () => void): string {
  try {
    check();
  } catch (error) {
    const response = (error as { getResponse?: () => unknown }).getResponse?.();
    return JSON.stringify(response ?? (error as Error).message);
  }
  return '';
}

describe('spin wheel rules', () => {
  it('picks segments in proportion to their chances, skipping those that cannot win', () => {
    const weights = [2500, 0, 7500];
    expect(pickWeighted(weights, 0)).toBe(0);
    expect(pickWeighted(weights, 2499)).toBe(0);
    expect(pickWeighted(weights, 2500)).toBe(2);
    expect(pickWeighted(weights, 9999)).toBe(2);
    expect(pickWeighted([0, 0], 0)).toBe(-1);
    // Every random number in range maps to a segment, and each segment gets exactly its share.
    const counts = [0, 0, 0];
    for (let n = 0; n < 10_000; n++) counts[pickWeighted(weights, n)]!++;
    expect(counts).toEqual([2500, 0, 7500]);
  });

  it('checks that chances total exactly 100%', () => {
    expect(probabilitiesTotal100(['33.33', '33.33', '33.34'])).toBe(true);
    expect(probabilitiesTotal100(['50', '50.00'])).toBe(true);
    expect(probabilitiesTotal100(['50', '49.99'])).toBe(false);
    expect(probabilitiesTotal100(['60', '50'])).toBe(false);
    expect(probabilitiesTotal100([])).toBe(false);
  });

  it('works out reward discounts', () => {
    const pct = { kind: 'PERCENT_DISCOUNT' as const, value: '10', maxDiscountAmount: null };
    expect(rewardDiscountCents(pct, 600_000)).toBe(60_000);
    expect(rewardDiscountCents({ ...pct, maxDiscountAmount: '500' }, 600_000)).toBe(50_000);
    expect(rewardDiscountCents({ ...pct, value: '12.5' }, 333)).toBe(42); // 41.625 rounds half up
    expect(rewardDiscountCents({ kind: 'AMOUNT_DISCOUNT', value: '1000', maxDiscountAmount: null }, 60_000)).toBe(60_000); // never more than the base
    expect(rewardDiscountCents({ kind: 'FREE_ITEM', value: null, maxDiscountAmount: null }, 60_000)).toBe(0);
    expect(rewardDiscountCents({ kind: 'NO_PRIZE', value: null, maxDiscountAmount: null }, 60_000)).toBe(0);
    expect(rewardDiscountCents(pct, 0)).toBe(0);
    expect(rewardDescription({ ...pct, maxDiscountAmount: '500', minBillAmount: null, appliesTo: 'ROOM_CHARGES', title: 'x' }, 'INR')).toBe('10% off room charges (up to INR 500.00)');
  });

  it('makes unique-looking codes and unguessable tokens', () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateRewardCode()));
    expect(codes.size).toBe(2000);
    for (const code of codes) expect(code).toMatch(/^CI-[2-9A-HJ-NP-Z]{8}$/);
    expect(generateFeedbackToken()).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(generateFeedbackToken()).not.toBe(generateFeedbackToken());
  });

  it('knows when a reward is expired or redeemed', () => {
    expect(rewardState(reward(), '2026-12-31')).toBe('ISSUED');
    expect(rewardState(reward(), '2027-01-01')).toBe('EXPIRED');
    expect(rewardState(reward({ status: 'REDEEMED' }), '2027-01-01')).toBe('REDEEMED');
    expect(failure(() => assertUsableAtCheckout(reward(), '2027-01-01', 'INR'))).toMatch(/expired/);
    expect(failure(() => assertUsableAtCheckout(reward({ status: 'REDEEMED' }), '2026-12-01', 'INR'))).toMatch(/already been redeemed/);
    expect(failure(() => assertUsableAtCheckout(reward({ kind: 'FREE_ITEM', value: null }), '2026-12-01', 'INR'))).not.toBe('');
    expect(failure(() => assertUsableAtCheckout(reward(), '2026-12-01', 'USD'))).not.toBe('');
    expect(failure(() => assertUsableAtCheckout(reward(), '2026-12-01', 'INR'))).toBe('');
  });

  it('puts the reward on the bill before tax and checks its conditions', () => {
    // 6000 room; 10% capped at 500 → 500 off; 12% tax on 5500 = 660.
    const bill = draftBill(room, [{ description: 'Laundry', amount: '200' }], D('12'), [], undefined, { code: 'CI-ABCDEFGH', title: '10% off', kind: 'PERCENT_DISCOUNT', value: '10.00', maxDiscountAmount: '500.00', appliesTo: 'ROOM_CHARGES' });
    expect(bill.lines.map((l) => [l.type, l.amount.toFixed(2)])).toEqual([
      ['ROOM', '6000.00'],
      ['ADDITIONAL', '200.00'],
      ['DISCOUNT', '-500.00'],
      ['TAX', '684.00'],
    ]);
    expect([bill.subtotal.toFixed(2), bill.total.toFixed(2)]).toEqual(['5700.00', '6384.00']);
    expect(rewardLineAmount(bill).toFixed(2)).toBe('500.00');
    // The line names the offer, not the code (owner request 2026-12-14).
    expect(bill.lines[2]!.description).toBe('Spin wheel discount · 10% off');
    expect(bill.roomNet.toFixed(2)).toBe('6000.00');
    // On the whole bill: 10% of 6200 = 620.
    const whole = draftBill(room, [{ description: 'Laundry', amount: '200' }], D('12'), [], undefined, { code: 'CI-X', title: 't', kind: 'PERCENT_DISCOUNT', value: '10.00', maxDiscountAmount: null, appliesTo: 'WHOLE_BILL' });
    expect(rewardLineAmount(whole).toFixed(2)).toBe('620.00');

    const plain = draftBill(room, [], D('12'));
    expect(failure(() => assertRewardFitsBill(reward({ minBillAmount: D('7000') }), plain, 'type-1', 'INR'))).toMatch(/at least/);
    expect(failure(() => assertRewardFitsBill(reward({ roomTypeIds: ['type-2'] }), plain, 'type-1', 'INR'))).toMatch(/room type/);
    expect(failure(() => assertRewardFitsBill(reward({ roomTypeIds: ['type-1'], minBillAmount: D('6000') }), plain, 'type-1', 'INR'))).toBe('');
    const discounted = { ...plain, lines: [...plain.lines, { ...plain.lines[0]!, type: 'DISCOUNT' as const }] };
    expect(failure(() => assertRewardFitsBill(reward({ combinable: false }), discounted, 'type-1', 'INR'))).toMatch(/combined/);
    expect(failure(() => assertRewardFitsBill(reward({ combinable: true }), discounted, 'type-1', 'INR'))).toBe('');
  });
});
