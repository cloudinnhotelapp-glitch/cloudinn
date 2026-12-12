// Unit tests for hourly booking and the 24-hour check-in rules (owner request 2026-12-10): the price of the booked hours,
// the hours charged at checkout with the grace minutes, days of 24 hours from the arrival, hourly bill lines, hour
// periods that overlap, and the plan of an hourly booking in the hotel's time zone (overnight too).
import { HOURLY_HOUR_CHOICES, hourlyChargedHours, hourlyPrice, hoursLabel, twentyFourHourDays } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { hourlyRoomLines } from '../billing/billing-rules.js';
import { hoursText, periodsOverlap } from '../availability/availability-rules.js';
import { hourlyPlan, planFrom } from './hourly-booking.js';

describe('hourly prices', () => {
  it('charges the first 3 hours at the base price and each further hour at the extra price', () => {
    expect(hourlyPrice('800', '200', 3)).toBe('800.00');
    expect(hourlyPrice('800', '200', 4)).toBe('1000.00');
    expect(hourlyPrice('799.99', '150.50', 12)).toBe('2154.49');
    expect(HOURLY_HOUR_CHOICES).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(hoursLabel(1)).toBe('1 hour');
    expect(hoursLabel(3)).toBe('3 hours');
  });

  it('charges at least the booked hours, then each hour or part of one past the grace minutes', () => {
    expect(hourlyChargedHours(4, 90, 60)).toEqual({ chargedHours: 4, overstayHours: 0 }); // left early
    expect(hourlyChargedHours(3, 180 + 60, 60)).toEqual({ chargedHours: 3, overstayHours: 0 }); // exactly the grace
    expect(hourlyChargedHours(3, 180 + 61, 60)).toEqual({ chargedHours: 5, overstayHours: 2 }); // 61 minutes is 2 hours
    expect(hourlyChargedHours(3, 180 + 30, 0)).toEqual({ chargedHours: 4, overstayHours: 1 }); // no grace
  });
});

describe('24-hour days', () => {
  it('counts each 24 hours from the arrival, at least one day', () => {
    expect(twentyFourHourDays(0, 60, 6)).toEqual({ days: 1, lateHours: 0 });
    expect(twentyFourHourDays(23 * 60, 60, 6)).toEqual({ days: 1, lateHours: 0 });
    expect(twentyFourHourDays(24 * 60, 60, 6)).toEqual({ days: 1, lateHours: 0 });
    expect(twentyFourHourDays(72 * 60, 60, 6)).toEqual({ days: 3, lateHours: 0 });
  });

  it('frees the grace minutes, then suggests extra hours, then charges a full day', () => {
    expect(twentyFourHourDays(24 * 60 + 60, 60, 6)).toEqual({ days: 1, lateHours: 0 });
    expect(twentyFourHourDays(24 * 60 + 61, 60, 6)).toEqual({ days: 1, lateHours: 2 });
    expect(twentyFourHourDays(24 * 60 + 6 * 60, 60, 6)).toEqual({ days: 1, lateHours: 6 });
    expect(twentyFourHourDays(24 * 60 + 6 * 60 + 1, 60, 6)).toEqual({ days: 2, lateHours: 0 });
    // A grace longer than the full-day limit: the day is still added past the limit.
    expect(twentyFourHourDays(24 * 60 + 5 * 60, 600, 4)).toEqual({ days: 1, lateHours: 0 });
  });
});

describe('hourly bill lines', () => {
  const rates = { baseRate: new Prisma.Decimal('800.00'), extraRate: new Prisma.Decimal('200.00') };

  it('bills the first 3 hours as one line', () => {
    const lines = hourlyRoomLines('101', 'Deluxe', { ...rates, chargedHours: 3 });
    expect(lines.map((line) => [line.description, line.quantity.toString(), line.amount.toFixed(2)])).toEqual([['Room 101 · Deluxe (hourly, first 3 hours)', '1', '800.00']]);
  });

  it('adds the further hours at the extra price', () => {
    const lines = hourlyRoomLines('101', 'Deluxe', { ...rates, chargedHours: 4 });
    expect(lines.map((line) => [line.description, line.quantity.toString(), line.amount.toFixed(2)])).toEqual([
      ['Room 101 · Deluxe (hourly, first 3 hours)', '1', '800.00'],
      ['Room 101 · Deluxe (1 more hour)', '1', '200.00'],
    ]);
    expect(hourlyRoomLines('101', 'Deluxe', { ...rates, chargedHours: 7 })[1]).toMatchObject({ description: 'Room 101 · Deluxe (4 more hours)', isTaxable: true });
    expect(hourlyRoomLines('101', 'Deluxe', { ...rates, chargedHours: 7 })[1]!.amount.toFixed(2)).toBe('800.00');
  });
});

describe('hour periods', () => {
  it('overlap only when they share time (back to back is free)', () => {
    expect(periodsOverlap(10, 13, 13, 17)).toBe(false);
    expect(periodsOverlap(10, 13, 12, 15)).toBe(true);
    expect(periodsOverlap(10, 20, 12, 15)).toBe(true);
    expect(periodsOverlap(12, 15, 10, 12)).toBe(false);
  });

  it('plans an hourly booking in the hotel time zone, overnight too', () => {
    const plan = hourlyPlan('2026-12-20', '22:00', 4, 'Asia/Kolkata');
    expect(plan).toMatchObject({ hours: 4, checkInDate: '2026-12-20', checkOutDate: '2026-12-21', startTime: '22:00', endTime: '02:00' });
    expect(plan.startAt.toISOString()).toBe('2026-12-20T16:30:00.000Z');
    expect(plan.endAt.toISOString()).toBe('2026-12-20T20:30:00.000Z');
    expect(hoursText(plan.startAt, plan.endAt, 'Asia/Kolkata')).toBe('10:00 pm–2:00 am');
    // Starting at an exact moment: the hotel date of that moment.
    expect(planFrom(new Date('2026-12-20T19:00:00.000Z'), 3, 'Asia/Kolkata')).toMatchObject({ checkInDate: '2026-12-21', startTime: '00:30', endTime: '03:30' });
  });
});
