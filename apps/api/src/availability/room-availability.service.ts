// The one place that decides whether rooms can be booked for a stay (Phase 6.4). Used by the availability search, by
// reservation create, edit, and room reassignment, and (from Phase 6.5) by walk-in check-in.
//
// A room is available for [checkIn, checkOut) when all of these hold:
// - it is active, not archived, and its floor and room type are active (out-of-service and inactive rooms never are);
// - no other RESERVED or CHECKED_IN booking of the room shares a night (cancelled, no-show, and checked-out bookings
//   never block; the same rule as the "reservation_rooms_no_overlap" exclusion constraint, which stays the final guard);
// - on a same-day turnover with both times recorded, the new guest does not arrive before the previous guest leaves
//   (or leave after the next guest arrives);
// - the current occupant does not hold it: an in-house stay holds the room until its expected checkout, or for tonight
//   when that date has passed; a room marked occupied without a stay record is held for tonight;
// - when guest numbers are given, the room sleeps them with its allowed extra beds;
// - Channel Manager (owner request 2026-12-18): it is not allocated online, unless the booking being changed or checked in
//   already holds it (online rooms are sold only by the website and channels until moved to Direct).
// Hourly bookings (owner request 2026-12-10) are compared with every other booking by the exact hours they hold (see
// availability-rules.ts); a room without hourly prices cannot be booked by the hour, and an hourly booking has no extra
// beds. The database keeps a second exclusion constraint for hourly bookings against each other.
// Housekeeping states (needs cleaning, being cleaned) never block a booking; they are reported as notices.
//
// Everything is scoped to the business and location given by the caller (from the server-side session) and is read
// from the database: rates, taxes, and room states sent by a browser are never used. "Today" is the hotel's own date.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { HOURLY_MAX_HOURS, HOURLY_MIN_HOURS, hourlyPrice, RESERVATION_LIMITS, type AvailabilityRoom, type RoomAvailability } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { dateOnly, formatDateOnly, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ONLINE_ROOM_REASON, onlineRoomsReserved } from '../channel-manager/online-rooms.js';
import { addDays, estimate, formatTime, nightsBetween } from '../reservations/reservation-rules.js';
import {
  allocationBlock,
  guestFit,
  hoursText,
  periodsOverlap,
  housekeepingNotice,
  occupantBlock,
  occupantHoldsUntil,
  turnoverNotice,
  unbookableReason,
  type BookingClock,
  type HeldAllocation,
  type StayWindow,
} from './availability-rules.js';
import type { RoomAvailabilityQueryDto } from './dto/availability.dto.js';

// The business and location an availability question is about (always decided on the server).
export interface AvailabilityScope {
  businessId: string;
  locationId: string;
}

// A stay to check, optionally ignoring one reservation's own rooms (when that reservation is being edited).
export interface BookingWindow extends StayWindow {
  excludeReservationId?: string;
  /** An hourly booking: the exact moments it holds the room (checkInDate is that day, checkOutDate the next). */
  hourly?: { startAt: Date; endAt: Date } | null;
}

// One room requested for a booking.
export interface RequestedRoom {
  roomId: string;
  extraBeds?: number;
}

// Room-holding booking states (the exclusion constraint applies to exactly these).
const HOLDING: ('RESERVED' | 'CHECKED_IN')[] = ['RESERVED', 'CHECKED_IN'];

// Room details needed to decide availability and to price a booking.
export const BOOKABLE_ROOM_SELECT = {
  id: true,
  roomNumber: true,
  capacity: true,
  maxExtraBeds: true,
  standardRate: true,
  extraBedRate: true,
  hourlyBaseRate: true,
  hourlyExtraRate: true,
  operationalStatus: true,
  occupancyStatus: true,
  housekeepingStatus: true,
  salesPool: true,
  floor: { select: { id: true, name: true, isActive: true, sortOrder: true } },
  roomType: { select: { id: true, name: true, isActive: true, hourlyBaseRate: true, hourlyExtraRate: true } },
} as const;

// A room loaded with BOOKABLE_ROOM_SELECT.
export type BookableRoom = Prisma.RoomGetPayload<{ select: typeof BOOKABLE_ROOM_SELECT }>;

// The hourly prices of a room: its own, else its room type's; null when it is not sold by the hour.
export function hourlyRatesOf(room: Pick<BookableRoom, 'hourlyBaseRate' | 'hourlyExtraRate' | 'roomType'>): { baseRate: Prisma.Decimal; extraRate: Prisma.Decimal } | null {
  if (room.hourlyBaseRate !== null && room.hourlyExtraRate !== null) return { baseRate: room.hourlyBaseRate, extraRate: room.hourlyExtraRate };
  if (room.roomType.hourlyBaseRate !== null && room.roomType.hourlyExtraRate !== null) return { baseRate: room.roomType.hourlyBaseRate, extraRate: room.roomType.hourlyExtraRate };
  return null;
}

// The location details that place bookings in time.
const CLOCK_SELECT = { timezone: true, standardCheckInTime: true, standardCheckOutTime: true, stayTimingPolicy: true } as const;
type ClockRow = { timezone: string; standardCheckInTime: string; standardCheckOutTime: string; stayTimingPolicy: 'FIXED_TIMES' | 'TWENTY_FOUR_HOURS' };
const clockOf = (row: ClockRow): BookingClock => ({
  timezone: row.timezone,
  standardCheckInTime: row.standardCheckInTime,
  standardCheckOutTime: row.standardCheckOutTime,
  twentyFourHour: row.stayTimingPolicy === 'TWENTY_FOUR_HOURS',
  now: new Date(),
});

// What blocks a room for a stay (null when nothing does), with a short detail for error messages, plus notices.
interface RoomVerdict {
  reason: string | null;
  detail: string | null;
  notices: string[];
}

// Database access the checks need (the normal client or a transaction).
type Db = Pick<Prisma.TransactionClient, 'reservationRoom' | 'stay'>;

// Service holding the availability rules.
@Injectable()
export class RoomAvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  // Lists the location's rooms for a stay with rates, estimated charges, tax, room states, and whether each room can be
  // booked (and why not). Filters narrow the rooms; `availableOnly` leaves out the rooms that cannot be booked.
  async search(scope: AvailabilityScope, query: RoomAvailabilityQueryDto): Promise<RoomAvailability> {
    const location = await this.prisma.location.findFirst({
      where: { id: scope.locationId, businessId: scope.businessId },
      select: { id: true, name: true, currencyCode: true, taxRatePercent: true, ...CLOCK_SELECT },
    });
    if (!location) throw new NotFoundException('Location not found.');
    const today = todayInTimeZone(location.timezone);
    // An hourly search (owner request 2026-12-10): the start time and hours on the check-in date.
    const hourly = hourlyWindow(query, location.timezone);
    const nights = hourly ? 1 : assertSearchWindow(query, today);
    const stay: BookingWindow = {
      checkInDate: query.checkInDate,
      checkOutDate: hourly ? addDays(query.checkInDate, 1) : query.checkOutDate,
      checkInTime: query.checkInTime ?? null,
      checkOutTime: query.checkOutTime ?? null,
      excludeReservationId: query.excludeReservationId,
      hourly,
    };

    const rateFilter = {
      ...(query.minRate !== undefined ? { gte: new Prisma.Decimal(query.minRate) } : {}),
      ...(query.maxRate !== undefined ? { lte: new Prisma.Decimal(query.maxRate) } : {}),
    };
    const [rooms, floors, roomTypes] = await Promise.all([
      this.prisma.room.findMany({
        where: {
          ...scope,
          archivedAt: null,
          ...(query.floorId ? { floorId: query.floorId } : {}),
          ...(query.roomTypeId ? { roomTypeId: query.roomTypeId } : {}),
          ...(query.minCapacity ? { capacity: { gte: query.minCapacity } } : {}),
          ...(Object.keys(rateFilter).length > 0 ? { standardRate: rateFilter } : {}),
        },
        select: BOOKABLE_ROOM_SELECT,
        orderBy: [{ floor: { sortOrder: 'asc' } }, { roomNumber: 'asc' }],
      }),
      this.prisma.floor.findMany({ where: { ...scope, archivedAt: null }, select: { id: true, name: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.roomType.findMany({ where: { ...scope, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);

    const verdicts = await this.verdicts(this.prisma, scope, rooms, stay, today, clockOf(location));
    const online = await this.onlineOnly(this.prisma, scope, rooms, stay.excludeReservationId);
    const guests = query.adults !== undefined || query.children !== undefined ? (query.adults ?? 1) + (query.children ?? 0) : null;
    const zero = new Prisma.Decimal(0);
    const all: AvailabilityRoom[] = rooms.map((room) => {
      const verdict = verdicts.get(room.id)!;
      const fit = guests === null ? { fits: true, extraBedsNeeded: 0 } : guestFit(room, guests);
      const occupiedNow = query.vacantNow && room.occupancyStatus === 'OCCUPIED' ? 'Occupied now' : null;
      const rates = hourlyRatesOf(room);
      // Hourly: only rooms with hourly prices, and no extra beds.
      const hourlyReason = hourly && !rates ? 'Not sold by the hour' : hourly && fit.extraBedsNeeded > 0 ? `Sleeps at most ${room.capacity} for an hourly stay` : null;
      const reason = unbookableReason(room) ?? (online.has(room.id) ? ONLINE_ROOM_REASON : null) ?? hourlyReason ?? verdict.reason ?? occupiedNow ?? (fit.fits ? null : `Sleeps at most ${room.capacity + room.maxExtraBeds}`);
      const extraBeds = hourly ? 0 : Math.min(fit.extraBedsNeeded, room.maxExtraBeds);
      const price = hourly && rates ? new Prisma.Decimal(hourlyPrice(rates.baseRate.toFixed(2), rates.extraRate.toFixed(2), hoursOf(hourly))) : room.standardRate;
      const money = estimate([{ nightlyRate: price, extraBedRate: room.extraBedRate, extraBeds }], nights, location.taxRatePercent, zero, location.currencyCode);
      return {
        id: room.id,
        roomNumber: room.roomNumber,
        floorId: room.floor?.id ?? null,
        floorName: room.floor?.name ?? null,
        roomTypeId: room.roomType.id,
        roomTypeName: room.roomType.name,
        capacity: room.capacity,
        maxExtraBeds: room.maxExtraBeds,
        standardRate: room.standardRate.toFixed(2),
        extraBedRate: room.extraBedRate.toFixed(2),
        applicableRate: room.standardRate.toFixed(2),
        operationalStatus: room.operationalStatus,
        occupancyStatus: room.occupancyStatus,
        housekeepingStatus: room.housekeepingStatus,
        available: reason === null,
        reason,
        extraBedsNeeded: fit.extraBedsNeeded,
        estimate: { extraBeds, roomCharges: money.roomCharges, extraBedCharges: money.extraBedCharges, subtotal: money.subtotal, tax: money.tax, total: money.total },
        hourlyRates: rates ? { baseRate: rates.baseRate.toFixed(2), extraRate: rates.extraRate.toFixed(2) } : null,
        notices: verdict.notices,
      };
    });
    const available = all.filter((room) => room.available).length;

    return {
      checkInDate: query.checkInDate,
      checkOutDate: stay.checkOutDate,
      checkInTime: stay.checkInTime ?? null,
      checkOutTime: stay.checkOutTime ?? null,
      nights,
      hourly: hourly ? { startAt: hourly.startAt.toISOString(), endAt: hourly.endAt.toISOString(), hours: hoursOf(hourly) } : null,
      location: { id: location.id, name: location.name, timezone: location.timezone },
      today,
      currencyCode: location.currencyCode,
      taxRatePercent: location.taxRatePercent.toFixed(2),
      rooms: query.availableOnly ? all.filter((room) => room.available) : all,
      counts: { matching: all.length, available },
      facets: { floors, roomTypes },
    };
  }

  // Checks, inside the caller's transaction, that every requested room can be booked for the stay, and returns the
  // rooms. The rooms are locked first (in a fixed order, so two bookings never wait on each other in a circle), which
  // makes the checks below safe against bookings made at the same moment; the exclusion constraint remains the final
  // guard. Refuses: duplicates or too many extra beds (400), unknown rooms (404), unbookable or taken rooms (409).
  // `requireVacant` is for a check-in now (Phase 6.5): a room with a guest still in it is refused, even when that guest
  // is due to leave today (a future booking may start that day, but nobody can move in before the checkout).
  async assertBookable(
    tx: Prisma.TransactionClient,
    scope: AvailabilityScope,
    stay: BookingWindow,
    requested: RequestedRoom[],
    today: string,
    options: { requireVacant?: boolean } = {},
  ): Promise<Map<string, BookableRoom>> {
    const ids = requested.map((input) => input.roomId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException(['Each room can be chosen only once.']);
    await this.lockRooms(tx, ids);
    const rows = await tx.room.findMany({ where: { id: { in: ids }, ...scope, archivedAt: null }, select: BOOKABLE_ROOM_SELECT });
    if (rows.length !== ids.length) throw new NotFoundException('One or more rooms were not found in this location.');
    const rooms = new Map(rows.map((room) => [room.id, room]));

    for (const input of requested) {
      const room = rooms.get(input.roomId)!;
      const reason = unbookableReason(room);
      // "Maintenance" reads as "under maintenance" in a sentence (owner request 2026-12-11: Out of service renamed Maintenance).
      if (reason) throw new ConflictException(`Room ${room.roomNumber} cannot be booked: ${reason === 'Maintenance' ? 'under maintenance' : reason.toLowerCase()}.`);
      if (stay.hourly && !hourlyRatesOf(room)) throw new ConflictException(`Room ${room.roomNumber} is not sold by the hour. Set its hourly prices in Room Types first.`);
      if (stay.hourly && (input.extraBeds ?? 0) > 0) throw new BadRequestException(['An hourly booking has no extra beds.']);
      if ((input.extraBeds ?? 0) > room.maxExtraBeds) {
        throw new BadRequestException([`Room ${room.roomNumber} allows at most ${room.maxExtraBeds} extra bed${room.maxExtraBeds === 1 ? '' : 's'}.`]);
      }
    }

    // Online rooms are for the website and channels only, unless this booking already holds them.
    const online = await this.onlineOnly(tx, scope, rows, stay.excludeReservationId);
    for (const input of requested) {
      const room = rooms.get(input.roomId)!;
      if (online.has(room.id)) throw new ConflictException(`Room ${room.roomNumber} is kept for online bookings. Move it to Direct rooms in the Channel Manager to book it at the front desk.`);
    }

    const location = await tx.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: CLOCK_SELECT });
    const verdicts = await this.verdicts(tx, scope, rows, stay, today, clockOf(location));
    const taken = requested
      .map((input) => ({ room: rooms.get(input.roomId)!, verdict: verdicts.get(input.roomId)! }))
      .map(({ room, verdict }) => ({ room, detail: verdict.reason !== null ? verdict.detail : options.requireVacant && room.occupancyStatus === 'OCCUPIED' ? 'occupied now' : null }))
      .filter(({ detail }) => detail !== null)
      .map(({ room, detail }) => `${room.roomNumber} (${detail})`);
    if (taken.length > 0) throw new ConflictException(`Not available for ${stay.hourly ? 'these hours' : 'these dates'}: room ${taken.join(', ')}. Choose other rooms or ${stay.hourly ? 'times' : 'dates'}.`);
    return rooms;
  }

  // Channel Manager (owner request 2026-12-18): of the given rooms, the ones that can be booked for the stay, in the
  // order given, decided by the same rules as assertBookable (sellable, not held by a booking or the current occupant).
  // Call inside the booking transaction after lockRooms, so the answer stays true until commit.
  async freeRoomIds(tx: Prisma.TransactionClient, scope: AvailabilityScope, stay: BookingWindow, roomIds: string[], today: string): Promise<string[]> {
    if (roomIds.length === 0) return [];
    const rows = await tx.room.findMany({ where: { id: { in: roomIds }, ...scope, archivedAt: null }, select: BOOKABLE_ROOM_SELECT });
    const location = await tx.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: CLOCK_SELECT });
    const verdicts = await this.verdicts(tx, scope, rows, stay, today, clockOf(location));
    const byId = new Map(rows.map((room) => [room.id, room]));
    return roomIds.filter((id) => {
      const room = byId.get(id);
      return room !== undefined && unbookableReason(room) === null && verdicts.get(id)?.reason === null;
    });
  }

  // Channel Manager (owner request 2026-12-18): the rooms the front desk may not take because they are allocated online
  // (only while the business has the Channel Manager feature), leaving out the rooms the given reservation already holds.
  private async onlineOnly(
    db: Pick<Prisma.TransactionClient, 'business' | 'reservationRoom'>,
    scope: AvailabilityScope,
    rooms: Pick<BookableRoom, 'id' | 'salesPool'>[],
    reservationId: string | undefined,
  ): Promise<Set<string>> {
    const onlineIds = rooms.filter((room) => room.salesPool === 'ONLINE').map((room) => room.id);
    if (onlineIds.length === 0 || !(await onlineRoomsReserved(db, scope.businessId))) return new Set();
    const held = reservationId
      ? await db.reservationRoom.findMany({ where: { ...scope, reservationId, roomId: { in: onlineIds }, status: { in: HOLDING } }, select: { roomId: true } })
      : [];
    const own = new Set(held.map((row) => row.roomId));
    return new Set(onlineIds.filter((id) => !own.has(id)));
  }

  // Takes a transaction-level lock per room, in sorted order. Every booking path calls this before checking a room,
  // so two transactions working on the same room run one after the other; PostgreSQL releases the locks at commit or
  // rollback. pg_advisory_xact_lock returns "void", which Prisma cannot read, so the result is cast to text.
  async lockRooms(tx: Pick<Prisma.TransactionClient, '$queryRaw'>, roomIds: string[]): Promise<void> {
    for (const id of [...new Set(roomIds)].sort()) {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`room:${id}`}::text, 0))::text AS locked`;
    }
  }

  // Decides, for each room, what blocks it for the stay (other bookings, same-day time clashes, the current occupant)
  // and which notices apply. Unbookable rooms and guest fit are checked by the callers.
  private async verdicts(
    db: Db,
    scope: AvailabilityScope,
    rooms: Pick<BookableRoom, 'id' | 'occupancyStatus' | 'housekeepingStatus'>[],
    stay: BookingWindow,
    today: string,
    clock: BookingClock,
  ): Promise<Map<string, RoomVerdict>> {
    const result = new Map<string, RoomVerdict>(rooms.map((room) => [room.id, { reason: null, detail: null, notices: [] }]));
    if (rooms.length === 0) return result;
    const roomIds = rooms.map((room) => room.id);
    const notThisReservation = stay.excludeReservationId ? { reservationId: { not: stay.excludeReservationId } } : {};

    // Bookings that share a night with the stay or touch it on a turnover day (start on its check-out date or end on its check-in date).
    const allocations = await db.reservationRoom.findMany({
      where: {
        ...scope,
        roomId: { in: roomIds },
        status: { in: HOLDING },
        startDate: { lte: dateOnly(stay.checkOutDate) },
        endDate: { gte: dateOnly(stay.checkInDate) },
        ...notThisReservation,
      },
      select: { roomId: true, status: true, startDate: true, endDate: true, hourly: true, startAt: true, endAt: true, reservation: { select: { reservationNumber: true, checkInTime: true, checkOutTime: true } } },
      orderBy: { startDate: 'asc' },
    });
    // Guests currently in the house (stays are created by check-in from Phase 6.5).
    const inHouse = await db.stay.findMany({
      where: { ...scope, status: 'IN_HOUSE', reservationRoom: { roomId: { in: roomIds }, ...notThisReservation } },
      select: { expectedCheckOutDate: true, reservationRoom: { select: { roomId: true, hourly: true } } },
    });
    const expectedCheckOut = new Map<string, string>();
    // Rooms with an hourly guest in now: held by that booking's own hours (below), not for the night.
    const hourlyGuestIn = new Set(inHouse.filter((row) => row.reservationRoom.hourly).map((row) => row.reservationRoom.roomId));
    for (const row of inHouse) {
      if (row.reservationRoom.hourly) continue;
      const date = formatDateOnly(row.expectedCheckOutDate);
      const current = expectedCheckOut.get(row.reservationRoom.roomId);
      if (!current || date > current) expectedCheckOut.set(row.reservationRoom.roomId, date);
    }

    // The moments a booking holds its room: an hourly one its hours, a nightly one from its arrival to its departure
    // (a guest in the room holds it from now on, and past the due time while still there).
    const at = (date: Date, time: string | null, fallback: string) => zonedDateTime(formatDateOnly(date), time ?? fallback, clock.timezone).getTime();
    const now = clock.now.getTime();
    const periodOf = (row: (typeof allocations)[number]): [number, number] => {
      const inRoom = row.status === 'CHECKED_IN';
      if (row.hourly) return [inRoom ? Math.min(row.startAt!.getTime(), now) : row.startAt!.getTime(), inRoom ? Math.max(row.endAt!.getTime(), now) : row.endAt!.getTime()];
      const arrivalTime = formatTime(row.reservation.checkInTime);
      const start = at(row.startDate, arrivalTime, clock.standardCheckInTime);
      const end = at(row.endDate, formatTime(row.reservation.checkOutTime), clock.twentyFourHour ? (arrivalTime ?? clock.standardCheckInTime) : clock.standardCheckOutTime);
      return [inRoom ? Math.min(start, now) : start, inRoom ? Math.max(end, now) : end];
    };
    const tz = clock.timezone;
    const describeHeld = (row: (typeof allocations)[number]) =>
      row.hourly
        ? `${row.status === 'CHECKED_IN' ? 'Occupied' : 'Booked'} ${hoursText(row.startAt!, row.endAt!, tz)} (${row.reservation.reservationNumber})`
        : `${row.status === 'CHECKED_IN' ? 'Occupied' : 'Booked'} (${row.reservation.reservationNumber})`;
    // The nightly stay asked for, as moments (to compare with hourly bookings).
    const nightly: [number, number] = [
      zonedDateTime(stay.checkInDate, stay.checkInTime ?? clock.standardCheckInTime, tz).getTime(),
      zonedDateTime(stay.checkOutDate, stay.checkOutTime ?? (clock.twentyFourHour ? (stay.checkInTime ?? clock.standardCheckInTime) : clock.standardCheckOutTime), tz).getTime(),
    ];
    const endOfToday = zonedDateTime(addDays(today, 1), '00:00', tz).getTime();

    for (const room of rooms) {
      const verdict = result.get(room.id)!;
      const mine = allocations.filter((row) => row.roomId === room.id);
      if (stay.hourly) {
        // An hourly booking: every other booking is compared by the hours it holds.
        const [start, end] = [stay.hourly.startAt.getTime(), stay.hourly.endAt.getTime()];
        const clash = mine.find((row) => periodsOverlap(start, end, ...periodOf(row)));
        const occupiedUnknown = room.occupancyStatus === 'OCCUPIED' && !mine.some((row) => row.status === 'CHECKED_IN') && start < endOfToday;
        if (clash) {
          verdict.reason = describeHeld(clash);
          verdict.detail = clash.reservation.reservationNumber;
        } else if (occupiedUnknown) {
          verdict.reason = 'Occupied';
          verdict.detail = 'occupied';
        }
        const cleaning = housekeepingNotice(room.housekeepingStatus);
        if (cleaning) verdict.notices.push(cleaning);
        continue;
      }
      // A nightly booking: hourly bookings are compared by their hours.
      const hourlyClash = mine.filter((row) => row.hourly).find((row) => periodsOverlap(nightly[0], nightly[1], ...periodOf(row)));
      const held: HeldAllocation[] = mine
        .filter((row) => !row.hourly)
        .map((row) => ({
          startDate: formatDateOnly(row.startDate),
          endDate: formatDateOnly(row.endDate),
          status: row.status as 'RESERVED' | 'CHECKED_IN',
          reservationNumber: row.reservation.reservationNumber,
          checkInTime: formatTime(row.reservation.checkInTime),
          checkOutTime: formatTime(row.reservation.checkOutTime),
        }));
      // Shared nights are reported before same-day time clashes.
      const blocks = held.map((other) => ({ other, block: allocationBlock(stay, other) })).filter((entry) => entry.block !== null);
      const first = blocks.find((entry) => entry.block!.overlap) ?? blocks[0];
      if (hourlyClash && !first) {
        verdict.reason = describeHeld(hourlyClash);
        verdict.detail = hourlyClash.reservation.reservationNumber;
      } else if (first) {
        verdict.reason = first.block!.reason;
        verdict.detail = first.block!.overlap ? first.other.reservationNumber : lowerFirst(first.block!.reason);
      } else {
        const expected = expectedCheckOut.get(room.id) ?? null;
        const holdsUntil = occupantHoldsUntil(today, room.occupancyStatus === 'OCCUPIED' && !hourlyGuestIn.has(room.id), expected);
        const occupied = occupantBlock(stay, today, holdsUntil, expected !== null && expected < today);
        if (occupied) {
          verdict.reason = occupied;
          verdict.detail = lowerFirst(occupied);
        }
      }
      if (!verdict.reason) {
        for (const other of held) {
          const notice = turnoverNotice(stay, other);
          if (notice) verdict.notices.push(notice);
        }
      }
      const cleaning = housekeepingNotice(room.housekeepingStatus);
      if (cleaning) verdict.notices.push(cleaning);
    }
    return result;
  }
}

// The hours of an hourly search, or null for a nightly one: both the start time and the hours are needed.
function hourlyWindow(query: RoomAvailabilityQueryDto, timeZone: string): { startAt: Date; endAt: Date } | null {
  if (query.hourlyStartTime === undefined && query.hours === undefined) return null;
  if (!query.hourlyStartTime || query.hours === undefined) throw new BadRequestException(['For an hourly booking choose the start time and the hours.']);
  if (query.hours < HOURLY_MIN_HOURS || query.hours > HOURLY_MAX_HOURS) throw new BadRequestException([`An hourly booking is ${HOURLY_MIN_HOURS} to ${HOURLY_MAX_HOURS} hours.`]);
  const startAt = zonedDateTime(query.checkInDate, query.hourlyStartTime, timeZone);
  return { startAt, endAt: new Date(startAt.getTime() + query.hours * 3_600_000) };
}

// Whole hours of an hourly window.
function hoursOf(window: { startAt: Date; endAt: Date }): number {
  return Math.round((window.endAt.getTime() - window.startAt.getTime()) / 3_600_000);
}

// Checks the searched dates and price range; returns the number of nights. Past check-in dates are allowed here so an
// existing reservation can be edited, but creating a booking still refuses them (reservation rules).
function assertSearchWindow(query: RoomAvailabilityQueryDto, today: string): number {
  const nights = nightsBetween(query.checkInDate, query.checkOutDate);
  const problems: string[] = [];
  if (nights < 1) problems.push('The check-out date must be after the check-in date.');
  if (nights > RESERVATION_LIMITS.maxNights) problems.push(`A stay can be at most ${RESERVATION_LIMITS.maxNights} nights.`);
  if (query.checkInDate > addDays(today, RESERVATION_LIMITS.maxDaysAhead)) problems.push('The check-in date is too far ahead (at most 2 years).');
  if (query.minRate !== undefined && query.maxRate !== undefined && new Prisma.Decimal(query.minRate).gt(query.maxRate)) {
    problems.push('The lowest rate cannot be more than the highest rate.');
  }
  if (problems.length > 0) throw new BadRequestException(problems);
  return nights;
}

// "Previous guest…" becomes "previous guest…" inside a sentence.
function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
