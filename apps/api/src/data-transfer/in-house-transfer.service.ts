// Check-in list import (owner request 2026-12-22 "import and export data to these list tables"): guests already staying
// when the hotel moves from an old system. Each row becomes a checked-in walk-in booking (a CloudMyHotel booking number;
// the old number goes into the notes) with one room, an in-house stay from the check-in date and time in the file, and
// the room marked occupied, so the guest is on the Check-in list and is checked out the usual way (the bill is made at
// checkout from the rate). No GRC number is issued for them, so the hotel's GRC numbering is not used up by old stays.
// Rows are refused when the check-in is in the future, the due-out date is before today, the room is not in CloudMyHotel,
// cannot be booked, is occupied, or is booked by someone else on those nights (also against earlier rows of the file).
// A guest already in house in that room with the same name (or the same old booking number) is skipped, so importing the
// same file twice adds nothing. The guest is matched to an existing guest (same email, ID document, or name and phone) or
// added. The rate is the room's standard rate unless the file gives one. The check runs every row inside a transaction
// that is then rolled back, so it reports exactly what the import would do.
import { ConflictException, HttpException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IN_HOUSE_COLUMNS, type DataImportResult } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoomAvailabilityService } from '../availability/room-availability.service.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { ImportedGuestDto } from '../guests/dto/guest.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { formatReservationNumber } from '../reservations/reservation-rules.js';
import { emptyResult, guestKeys, money, normaliseDate, readable, summary, wholeNumber, type Sheet } from './transfer-helpers.js';

// Check-in time used when the file gives a date only.
const DEFAULT_CHECK_IN_TIME = '12:00';

// Most nights one imported stay may have.
const MAX_NIGHTS = 366;

// Thrown at the end of a check to roll the transaction back.
class CheckOnly extends Error {}

// The day after a YYYY-MM-DD date.
function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Reads "2026-12-20 14:30", "20/12/2026 2:30 pm", or a date alone; null when the date part is not a date.
function readCheckIn(raw: string): { date: string; time: string } | null {
  const value = raw.trim();
  const match = /^(.*?)[\sT]+(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(value);
  const date = normaliseDate(match ? match[1]! : value);
  if (!date) return null;
  if (!match) return { date, time: DEFAULT_CHECK_IN_TIME };
  let hour = Number(match[2]);
  const minute = Number(match[3]);
  const half = match[4]?.toLowerCase();
  if (half === 'pm' && hour < 12) hour += 12;
  if (half === 'am' && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return { date, time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
}

// One row whose fields are fine, ready for the room checks and saving.
interface InHouseRow {
  line: number;
  guestKeys: string[];
  guest: ImportedGuestDto;
  roomId: string;
  roomNumber: string;
  checkInDate: string;
  checkInTime: string;
  dueOut: string;
  adults: number;
  children: number;
  rate: string | null;
  notes: string;
}

// Service for importing the guests in house.
@Injectable()
export class InHouseTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly rooms: RoomAvailabilityService,
  ) {}

  // Checks every row and, unless only checking, saves the good ones (see the file comment).
  async importInHouse(access: PropertyScope, sheet: Sheet, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    const scope: PropertyScope = { businessId: access.businessId, locationId: access.locationId };
    const result = emptyResult('in-house', dryRun, sheet);
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: { code: true, timezone: true } });
    const today = todayInTimeZone(location.timezone);
    const where = { businessId: scope.businessId, locationId: scope.locationId };
    const [rooms, inHouse, guests] = await Promise.all([
      this.prisma.room.findMany({ where: { ...where, archivedAt: null }, select: { id: true, roomNumber: true } }),
      this.prisma.reservationRoom.findMany({
        where: { ...where, status: 'CHECKED_IN', reservation: { deletedAt: null } },
        select: { roomId: true, reservation: { select: { reservationNumber: true, notes: true, guest: { select: { fullName: true } } } } },
      }),
      this.prisma.guest.findMany({ where: { businessId: scope.businessId, archivedAt: null }, select: { id: true, fullName: true, phone: true, email: true, idDocumentType: true, idDocumentNumber: true } }),
    ]);
    const roomByNumber = new Map(rooms.map((room) => [room.roomNumber.toUpperCase(), room]));
    const numbers = new Set<string>();
    for (const r of inHouse) {
      numbers.add(r.reservation.reservationNumber.toUpperCase());
      const old = /old booking no\. ([^)]+)\)/i.exec(r.reservation.notes ?? '')?.[1];
      if (old) numbers.add(old.trim().toUpperCase());
    }
    const stayKey = (roomId: string, name: string) => `${roomId}:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    const seen = new Set(inHouse.map((r) => stayKey(r.roomId, r.reservation.guest.fullName)));
    const guestByKey = new Map<string, string>();
    for (const guest of guests) for (const key of guestKeys(guest)) if (!guestByKey.has(key)) guestByKey.set(key, guest.id);

    // The fields of each row.
    const good: InHouseRow[] = [];
    for (const { line, values } of sheet.rows) {
      const messages: string[] = [];
      const guest = plainToInstance(ImportedGuestDto, { fullName: values.fullName, phone: values.phone || undefined });
      const errors = await validate(guest, { whitelist: true });
      messages.push(...errors.flatMap((error) => Object.values(error.constraints ?? {}).map((message) => readable(message, IN_HOUSE_COLUMNS))));
      const roomNumber = (values.roomNumber ?? '').trim().toUpperCase();
      const room = roomByNumber.get(roomNumber);
      if (!roomNumber) messages.push('Room is missing.');
      else if (!room) messages.push(`Room ${roomNumber} is not in CloudMyHotel. Add it in Property Setup → Rooms (or import rooms) first.`);
      const checkIn = readCheckIn(values.checkedInAt ?? '');
      const dueOut = normaliseDate(values.dueOut ?? '');
      if (!checkIn) messages.push(`Checked in "${values.checkedInAt ?? ''}" is not a date (use YYYY-MM-DD, DD/MM/YYYY, or 20-Dec-2026, with a time such as 14:30 if known).`);
      if (!dueOut) messages.push(`Due out "${values.dueOut ?? ''}" is not a date (use YYYY-MM-DD, DD/MM/YYYY, or 24-Dec-2026).`);
      if (checkIn && dueOut) {
        if (checkIn.date > today) messages.push(`Checked in ${checkIn.date} is in the future; only guests staying now can be imported (future bookings go on the Reservations list).`);
        if (dueOut < today) messages.push(`Due out ${dueOut} is before today; check the guest out in the old system and import the stay on the Check-out list instead.`);
        const nights = Math.round((Date.parse(`${dueOut}T00:00:00Z`) - Date.parse(`${checkIn.date}T00:00:00Z`)) / 86_400_000);
        if (nights < 1) messages.push('Due out must be after the check-in date.');
        else if (nights > MAX_NIGHTS) messages.push(`A stay can be at most ${MAX_NIGHTS} nights.`);
      }
      const adults = wholeNumber(values.adults, 1, 1, 20, 'Adults', messages);
      const children = wholeNumber(values.children, 0, 0, 20, 'Children', messages);
      const rate = values.rate ? money(values.rate, null, 'Rate per night', messages) : null;
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }
      const number = (values.bookingNumber ?? '').trim();
      if (seen.has(stayKey(room!.id, guest.fullName)) || (number && numbers.has(number.toUpperCase()))) {
        result.skipped.push({ row: line, messages: [`${guest.fullName} is already checked in to room ${roomNumber} in CloudMyHotel.`] });
        continue;
      }
      seen.add(stayKey(room!.id, guest.fullName));
      if (number) numbers.add(number.toUpperCase());
      good.push({
        line,
        guestKeys: guestKeys(guest),
        guest,
        roomId: room!.id,
        roomNumber: room!.roomNumber,
        checkInDate: checkIn!.date,
        checkInTime: checkIn!.time,
        dueOut: dueOut!,
        adults,
        children,
        rate,
        notes: `Imported guest in house${number ? ` (old booking no. ${number})` : ''}.`,
      });
    }

    // The room checks and the saving, in one transaction (rolled back when only checking).
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const guestIds = new Map(guestByKey);
          const newGuestKeys = new Set<string>();
          for (const row of good) {
            // From today on: the room must be bookable, vacant, and free until the due-out date (a guest due out today
            // holds it for today).
            const until = row.dueOut > today ? row.dueOut : nextDay(today);
            let bookable;
            try {
              bookable = await this.rooms.assertBookable(tx, scope, { checkInDate: today, checkOutDate: until, checkInTime: null, checkOutTime: null }, [{ roomId: row.roomId }], today, { requireVacant: true });
            } catch (error) {
              if (!(error instanceof HttpException)) throw error;
              const response = error.getResponse() as string | { message?: string | string[] };
              const message = typeof response === 'string' ? response : response.message;
              result.failed.push({ row: row.line, messages: [Array.isArray(message) ? message.join(' ') : (message ?? `Room ${row.roomNumber} cannot be used on those dates.`)] });
              continue;
            }
            // The nights already spent must not overlap another booking of the room.
            if (row.checkInDate < today) {
              const clash = await tx.reservationRoom.findFirst({
                where: { roomId: row.roomId, status: { in: ['RESERVED', 'CHECKED_IN', 'CHECKED_OUT'] }, startDate: { lt: dateOnly(today) }, endDate: { gt: dateOnly(row.checkInDate) }, reservation: { deletedAt: null } },
                select: { reservation: { select: { reservationNumber: true } } },
              });
              if (clash) {
                result.failed.push({ row: row.line, messages: [`Room ${row.roomNumber} already has booking ${clash.reservation.reservationNumber} on nights since ${row.checkInDate}.`] });
                continue;
              }
            }
            const room = bookable.get(row.roomId)!;
            if (row.adults + row.children > room.capacity + room.maxExtraBeds) {
              result.failed.push({ row: row.line, messages: [`Room ${row.roomNumber} sleeps at most ${room.capacity} guest${room.capacity === 1 ? '' : 's'}${room.maxExtraBeds ? ` (plus ${room.maxExtraBeds} on extra beds)` : ''}.`] });
              continue;
            }
            let guestId = row.guestKeys.map((k) => guestIds.get(k)).find(Boolean);
            if (!guestId) {
              const created = await tx.guest.create({ data: { businessId: scope.businessId, fullName: row.guest.fullName, phone: row.guest.phone ?? null } });
              guestId = created.id;
              row.guestKeys.forEach((k) => guestIds.set(k, created.id));
              if (!row.guestKeys.some((k) => newGuestKeys.has(k))) result.newGuests += 1;
              row.guestKeys.forEach((k) => newGuestKeys.add(k));
            }
            const rate = row.rate ? new Prisma.Decimal(row.rate) : room.standardRate;
            const userId = actor.businessUserId!;
            const reservation = await tx.reservation.create({
              data: {
                ...scope,
                reservationNumber: (await issueCustomNumber(tx, scope.businessId, 'RESERVATION')) ?? formatReservationNumber(location.code, await nextSequenceValue(tx, scope, 'RESERVATION')),
                guestId,
                status: 'CHECKED_IN',
                checkInDate: dateOnly(row.checkInDate),
                checkOutDate: dateOnly(row.dueOut),
                adults: row.adults,
                children: row.children,
                source: 'WALK_IN',
                notes: row.notes,
                createdByUserId: userId,
              },
            });
            const allocation = await tx.reservationRoom.create({
              data: {
                ...scope,
                reservationId: reservation.id,
                roomId: row.roomId,
                startDate: dateOnly(row.checkInDate),
                endDate: dateOnly(row.dueOut),
                status: 'CHECKED_IN',
                nightlyRate: rate,
                extraBedRate: room.extraBedRate,
                rateOverridden: !rate.equals(room.standardRate),
                rateOverrideReason: rate.equals(room.standardRate) ? null : 'Rate from the imported file',
              },
            });
            await tx.stay.create({
              data: {
                ...scope,
                reservationRoomId: allocation.id,
                checkedInAt: zonedDateTime(row.checkInDate, row.checkInTime, location.timezone),
                checkedInByUserId: userId,
                expectedCheckOutDate: dateOnly(row.dueOut),
                adults: row.adults,
                children: row.children,
              },
            });
            await tx.room.updateMany({ where: { id: row.roomId, ...scope }, data: { occupancyStatus: 'OCCUPIED' } });
            result.created += 1;
          }
          result.failed.sort((a, b) => a.row - b.row);
          if (dryRun) throw new CheckOnly();
          await this.audit.record({ ...actor, ...where, action: 'data.imported', entityType: 'Stay', metadata: { ...summary(result, sheet.fileName), inHouse: true, newGuests: result.newGuests } }, tx);
        },
        { timeout: 180_000, maxWait: 10_000 },
      );
    } catch (error) {
      if (error instanceof CheckOnly) return result;
      if (isUniqueViolation(error)) throw new ConflictException('Bookings were changed while importing. Nothing was saved; check the file again.');
      throw error;
    }
    return result;
  }
}
