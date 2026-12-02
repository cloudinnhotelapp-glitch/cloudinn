// Unit tests for group check-in discounts (owner request 2026-11-29): the shared rules (percentage rounding, fixed amounts
// shared between rooms to the cent), the estimate, and the bill's discount line.
import { groupDiscountCents, percentOfCents, splitFixedCents, toCents } from '@hms/shared';
import { draftBill } from '../billing/billing-rules.js';
import { Prisma } from '../generated/prisma/client.js';
import { estimate, roomDiscount } from '../reservations/reservation-rules.js';

const D = (value: string) => new Prisma.Decimal(value);

describe('shared discount rules', () => {
  it('rounds a percentage half up to the cent', () => {
    expect(percentOfCents(toCents('3333.33'), '10')).toBe(33333);
    expect(percentOfCents(toCents('100.05'), '10')).toBe(1001); // 10.005 -> 10.01
    expect(percentOfCents(toCents('1000'), '12.5')).toBe(12500);
  });

  it('shares a fixed amount by the rooms’ charges, adding up exactly', () => {
    expect(splitFixedCents(100000, [600000, 700000])).toEqual([46154, 53846]);
    expect(splitFixedCents(100, [100, 100, 100])).toEqual([34, 33, 33]);
    const shares = splitFixedCents(99999, [123456, 654321, 111]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(99999);
    // Never more than the charges in total, and nothing for empty rooms.
    expect(splitFixedCents(500000, [100000, 200000])).toEqual([100000, 200000]);
    expect(splitFixedCents(1000, [0, 0])).toEqual([0, 0]);
    expect(groupDiscountCents({ type: 'PERCENT', value: '10' }, [600000, 700000])).toEqual([60000, 70000]);
  });
});

describe('discount in the estimate and on the bill', () => {
  it('takes the discount off before tax in the estimate', () => {
    const rooms = [
      { nightlyRate: D('3000'), extraBedRate: D('500'), extraBeds: 0, discountPercent: D('10') },
      { nightlyRate: D('3000'), extraBedRate: D('500'), extraBeds: 1, discountAmount: D('100000') },
    ];
    expect(roomDiscount(rooms[0]!, 2).toFixed(2)).toBe('600.00');
    // A fixed share is never more than the room's charges.
    expect(roomDiscount(rooms[1]!, 2).toFixed(2)).toBe('7000.00');
    const result = estimate(rooms, 2, D('12'), D('0'), 'INR');
    expect(result).toMatchObject({ roomCharges: '12000.00', extraBedCharges: '1000.00', discount: '7600.00', subtotal: '5400.00', tax: '648.00', total: '6048.00' });
  });

  it('adds a negative "Group discount" line after the room charges, before tax', () => {
    const room = { roomNumber: '101', roomTypeName: 'Deluxe', nightlyRate: D('3000'), extraBedRate: D('500'), extraBeds: 1, nights: 2, rateOverridden: false, rateOverrideReason: null };
    const percent = draftBill({ ...room, discount: { percent: D('10'), amount: null } }, [{ description: 'Laundry', amount: '200' }], D('12'));
    expect(percent.lines.map((line) => [line.type, line.description, line.amount.toFixed(2)])).toEqual([
      ['ROOM', 'Room 101 · Deluxe (2 nights)', '6000.00'],
      ['EXTRA_BED', 'Extra bed × 1 (2 nights)', '1000.00'],
      ['DISCOUNT', 'Group discount (10%)', '-700.00'],
      ['ADDITIONAL', 'Laundry', '200.00'],
      ['TAX', 'Tax 12.00%', '780.00'],
    ]);
    // Additional charges are not discounted: (7000 - 700 + 200) x 12% = 780.
    expect([percent.subtotal.toFixed(2), percent.total.toFixed(2)]).toEqual(['6500.00', '7280.00']);
    const fixed = draftBill({ ...room, discount: { percent: null, amount: D('250.50') } }, [], D('12'));
    expect(fixed.lines.find((line) => line.type === 'DISCOUNT')!.amount.toFixed(2)).toBe('-250.50');
    expect(fixed.lines.find((line) => line.type === 'DISCOUNT')!.description).toBe('Group discount');
    // No discount: no line.
    expect(draftBill(room, [], D('12')).lines.some((line) => line.type === 'DISCOUNT')).toBe(false);
  });
});
