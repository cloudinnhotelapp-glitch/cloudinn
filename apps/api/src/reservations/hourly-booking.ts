// Hourly room booking (owner request 2026-12-10: "Hourly room booking with a minimum 3-hour duration and configurable
// charges"). An hourly booking holds its room from a start time for 3 to 12 hours. It is stored like a one-night booking
// (that day to the next, so every date-based view counts it once) with the exact hours, the prices per hour agreed at
// booking (the room's own or its room type's), and the price of the booked hours as its "nightly" rate, so estimates,
// payments, and lists work unchanged. The bill at checkout charges the hours actually used (at least those booked).
import { BadRequestException } from '@nestjs/common';
import { hourlyPrice, type ReservationHourly } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { hourlyRatesOf, type BookableRoom } from '../availability/room-availability.service.js';
import { timeInTimeZone, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { addDays } from './reservation-rules.js';

// The hours of one hourly booking, in moments and in hotel dates and times.
export interface HourlyPlan {
  startAt: Date;
  endAt: Date;
  hours: number;
  /** The booking's day, and the next day (the stored departure date). */
  checkInDate: string;
  checkOutDate: string;
  /** "HH:mm" start and end, stored as the reservation's expected arrival and departure times. */
  startTime: string;
  endTime: string;
}

// Plans hourly booking from a hotel date and start time.
export function hourlyPlan(date: string, startTime: string, hours: number, timeZone: string): HourlyPlan {
  const startAt = zonedDateTime(date, startTime, timeZone);
  return planFrom(startAt, hours, timeZone);
}

// Plans hourly booking that starts at an exact moment (a check-in now).
export function planFrom(startAt: Date, hours: number, timeZone: string): HourlyPlan {
  const endAt = new Date(startAt.getTime() + hours * 3_600_000);
  const checkInDate = todayInTimeZone(timeZone, startAt);
  return { startAt, endAt, hours, checkInDate, checkOutDate: addDays(checkInDate, 1), startTime: timeInTimeZone(timeZone, startAt), endTime: timeInTimeZone(timeZone, endAt) };
}

// Refuses a start time that has already passed (a few minutes' slack for the time spent filling in the form).
export function assertStartNotPast(plan: HourlyPlan, now = new Date()): void {
  if (plan.startAt.getTime() < now.getTime() - 15 * 60_000) throw new BadRequestException(['The start time has already passed. Choose a later time, or check the guest in now.']);
}

// The booked-room fields of an hourly booking in a room, priced from the room's hourly prices.
export function hourlyRoomFields(room: BookableRoom, plan: HourlyPlan) {
  const rates = hourlyRatesOf(room);
  if (!rates) throw new BadRequestException([`Room ${room.roomNumber} is not sold by the hour. Set its hourly prices in Room Types first.`]);
  return {
    hourly: true,
    startAt: plan.startAt,
    endAt: plan.endAt,
    bookedHours: plan.hours,
    hourlyBaseRate: rates.baseRate,
    hourlyExtraRate: rates.extraRate,
    nightlyRate: new Prisma.Decimal(hourlyPrice(rates.baseRate.toFixed(2), rates.extraRate.toFixed(2), plan.hours)),
    rateOverridden: false,
    rateOverrideReason: null,
  };
}

// The same fields for a nightly booking (all empty).
export const NIGHTLY_FIELDS = { hourly: false, startAt: null, endAt: null, bookedHours: null, hourlyBaseRate: null, hourlyExtraRate: null } as const;

// The hourly details of a reservation, from its first hourly room (all its rooms share the same hours); null when nightly.
export function hourlyOf(rooms: { hourly: boolean; startAt: Date | null; endAt: Date | null; bookedHours: number | null; hourlyBaseRate: Prisma.Decimal | null; hourlyExtraRate: Prisma.Decimal | null }[]): ReservationHourly | null {
  const row = rooms.find((room) => room.hourly);
  if (!row) return null;
  return { hours: row.bookedHours!, startAt: row.startAt!.toISOString(), endAt: row.endAt!.toISOString(), baseRate: row.hourlyBaseRate!.toFixed(2), extraRate: row.hourlyExtraRate!.toFixed(2) };
}
