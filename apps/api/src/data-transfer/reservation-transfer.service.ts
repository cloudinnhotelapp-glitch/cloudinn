// Reservations import and export (owner request 2026-12-22 "import and export data to these list tables", on the
// Reservations list).
//
// Export "reservations": the bookings on the Reservations page (confirmed, not yet checked in) of the active location, one
// row per booked room, with the guest, room, dates, guests, rate, source, and the advance received.
//
// Import "reservations": bookings from an old system for today or later. Each row becomes a confirmed reservation (a
// CloudMyHotel booking number; the old number goes into the notes) holding one room, checked by the same room rules as the
// reservation form (the room must exist, be bookable, and be free on those nights, also against earlier rows of the
// file). The guest is matched to an existing guest (same email, ID document, or name and phone) or added. The rate is the
// room's standard rate unless the file gives one. Advances are not imported (record them on the booking). A booking
// already in CloudMyHotel (same old booking number, or same room, check-in date, and guest name) is skipped, so importing
// the same file twice adds nothing. The check runs every row inside a transaction that is then rolled back, so it reports
// exactly what the import would do.
import { ConflictException, HttpException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BOOKING_SOURCES, BOOKING_SOURCE_LABELS, RESERVATION_COLUMNS, headerKey, type BookingSource, type DataImportResult } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoomAvailabilityService } from '../availability/room-availability.service.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { ImportedGuestDto } from '../guests/dto/guest.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { formatReservationNumber } from '../reservations/reservation-rules.js';
import { ID_TYPE_WORDS, emptyResult, fitAadhaar, guestKeys, labelToIdType, money, normaliseDate, readable, summary, wholeNumber, type Sheet } from './transfer-helpers.js';

// Most nights one imported booking may have.
const MAX_NIGHTS = 366;

// Words an old file may use for each booking source (compared without spaces or punctuation); the labels are added below.
const SOURCE_WORDS: Record<string, BookingSource> = {
  walkin: 'WALK_IN',
  call: 'PHONE',
  telephone: 'PHONE',
  mail: 'EMAIL',
  online: 'WEBSITE',
  web: 'WEBSITE',
  agent: 'TRAVEL_AGENT',
  travelagent: 'TRAVEL_AGENT',
  ta: 'TRAVEL_AGENT',
  bookingcom: 'OTA',
  makemytrip: 'OTA',
  mmt: 'OTA',
  goibibo: 'OTA',
  agoda: 'OTA',
  expedia: 'OTA',
  airbnb: 'OTA',
  oyo: 'OTA',
  company: 'CORPORATE',
  corporate: 'CORPORATE',
  ...Object.fromEntries(BOOKING_SOURCES.map((source) => [headerKey(BOOKING_SOURCE_LABELS[source]), source])),
  ...Object.fromEntries(BOOKING_SOURCES.map((source) => [headerKey(source), source])),
};

// Thrown at the end of a check to roll the transaction back.
class CheckOnly extends Error {}

// One row whose fields are fine, ready for the room checks and saving.
interface ReservationRow {
  line: number;
  guestKeys: string[];
  guest: ImportedGuestDto;
  roomId: string;
  roomNumber: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  adults: number;
  children: number;
  rate: string | null;
  source: BookingSource | null;
  notes: string;
}

// Service for exporting and importing the Reservations list.
@Injectable()
export class ReservationTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly rooms: RoomAvailabilityService,
  ) {}

  // Rows of the export: every booked room of the location's confirmed reservations, earliest check-in first.
  async reservationRows(scope: PropertyScope): Promise<string[][]> {
    const rows = await this.prisma.reservationRoom.findMany({
      where: { businessId: scope.businessId, locationId: scope.locationId, status: 'RESERVED', reservation: { status: 'CONFIRMED', deletedAt: null } },
      select: {
        startDate: true,
        endDate: true,
        nightlyRate: true,
        room: { select: { roomNumber: true, roomType: { select: { name: true } } } },
        reservation: {
          select: {
            reservationNumber: true,
            adults: true,
            children: true,
            source: true,
            notes: true,
            guest: { select: { fullName: true, phone: true, email: true } },
            payments: { select: { amount: true, entryType: true, isAdvance: true } },
          },
        },
      },
      orderBy: [{ startDate: 'asc' }, { reservation: { reservationNumber: 'asc' } }],
    });
    return rows.map((row) => {
      const r = row.reservation;
      // The advance received on the booking (refunds taken off).
      const advance = r.payments.filter((p) => p.isAdvance).reduce((sum, p) => (p.entryType === 'PAYMENT' ? sum.add(p.amount) : sum.sub(p.amount)), new Prisma.Decimal(0));
      return [
        r.reservationNumber,
        r.guest.fullName,
        r.guest.phone ?? '',
        r.guest.email ?? '',
        row.room.roomNumber,
        row.room.roomType.name,
        formatDateOnly(row.startDate),
        formatDateOnly(row.endDate),
        String(r.adults),
        String(r.children),
        row.nightlyRate.toFixed(2),
        r.source ? BOOKING_SOURCE_LABELS[r.source as BookingSource] : '',
        advance.toFixed(2),
        r.notes ?? '',
      ];
    });
  }

  // Checks every row and, unless only checking, saves the good ones (see the file comment).
  async importReservations(access: PropertyScope, sheet: Sheet, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    const scope: PropertyScope = { businessId: access.businessId, locationId: access.locationId };
    const result = emptyResult('reservations', dryRun, sheet);
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: { code: true, timezone: true } });
    const today = todayInTimeZone(location.timezone);
    const where = { businessId: scope.businessId, locationId: scope.locationId };
    const [rooms, existing, guests] = await Promise.all([
      this.prisma.room.findMany({ where: { ...where, archivedAt: null }, select: { id: true, roomNumber: true } }),
      this.prisma.reservationRoom.findMany({
        where: { ...where, reservation: { deletedAt: null } },
        select: { roomId: true, startDate: true, reservation: { select: { reservationNumber: true, notes: true, guest: { select: { fullName: true } } } } },
      }),
      this.prisma.guest.findMany({ where: { businessId: scope.businessId, archivedAt: null }, select: { id: true, fullName: true, phone: true, email: true, idDocumentType: true, idDocumentNumber: true } }),
    ]);
    const roomByNumber = new Map(rooms.map((room) => [room.roomNumber.toUpperCase(), room]));
    // Booking numbers already here: CloudMyHotel's own, and old numbers kept in the notes of earlier imports.
    const numbers = new Set<string>();
    for (const e of existing) {
      numbers.add(e.reservation.reservationNumber.toUpperCase());
      const old = /old booking no\. ([^)]+)\)/i.exec(e.reservation.notes ?? '')?.[1];
      if (old) numbers.add(old.trim().toUpperCase());
    }
    const bookingKey = (roomId: string, checkIn: string, name: string) => `${roomId}:${checkIn}:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    const seen = new Set(existing.map((e) => bookingKey(e.roomId, formatDateOnly(e.startDate), e.reservation.guest.fullName)));
    const guestByKey = new Map<string, string>();
    for (const guest of guests) for (const key of guestKeys(guest)) if (!guestByKey.has(key)) guestByKey.set(key, guest.id);

    // The fields of each row.
    const good: ReservationRow[] = [];
    for (const { line, values } of sheet.rows) {
      const messages: string[] = [];
      const input: Record<string, unknown> = { fullName: values.fullName, phone: values.phone || undefined, email: values.email || undefined };
      if (values.idDocumentNumber) {
        input.idDocumentNumber = values.idDocumentNumber;
        input.idDocumentType = (values.idDocumentType && (ID_TYPE_WORDS[headerKey(values.idDocumentType)] ?? labelToIdType(values.idDocumentType))) || 'OTHER';
        fitAadhaar(input);
      }
      const guest = plainToInstance(ImportedGuestDto, input);
      const errors = await validate(guest, { whitelist: true });
      messages.push(...errors.flatMap((error) => Object.values(error.constraints ?? {}).map((message) => readable(message, RESERVATION_COLUMNS))));

      const roomNumber = (values.roomNumber ?? '').trim().toUpperCase();
      const room = roomByNumber.get(roomNumber);
      if (!roomNumber) messages.push('Room is missing.');
      else if (!room) messages.push(`Room ${roomNumber} is not in CloudMyHotel. Add it in Property Setup → Rooms (or import rooms) first.`);
      const checkIn = normaliseDate(values.checkInDate ?? '');
      const checkOut = normaliseDate(values.checkOutDate ?? '');
      if (!checkIn) messages.push(`Check-in date "${values.checkInDate ?? ''}" is not a date (use YYYY-MM-DD, DD/MM/YYYY, or 10-Mar-2027).`);
      if (!checkOut) messages.push(`Check-out date "${values.checkOutDate ?? ''}" is not a date (use YYYY-MM-DD, DD/MM/YYYY, or 10-Mar-2027).`);
      let nights = 0;
      if (checkIn && checkOut) {
        nights = Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
        if (nights < 1) messages.push('Check-out date must be after the check-in date.');
        else if (nights > MAX_NIGHTS) messages.push(`A booking can be at most ${MAX_NIGHTS} nights.`);
        if (checkIn < today) messages.push(`Check-in date ${checkIn} is in the past; only bookings from today on can be imported (past stays go on the Check-out list).`);
      }
      const adults = wholeNumber(values.adults, 1, 1, 20, 'Adults', messages);
      const children = wholeNumber(values.children, 0, 0, 20, 'Children', messages);
      const rate = values.rate ? money(values.rate, null, 'Rate per night', messages) : null;
      const sourceWord = headerKey(values.source ?? '');
      const source = sourceWord ? (SOURCE_WORDS[sourceWord] ?? 'OTHER') : null;
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }
      const number = (values.bookingNumber ?? '').trim();
      if (seen.has(bookingKey(room!.id, checkIn!, guest.fullName)) || (number && numbers.has(number.toUpperCase()))) {
        result.skipped.push({ row: line, messages: [`The booking of ${guest.fullName} in room ${roomNumber} from ${checkIn} is already in CloudMyHotel.`] });
        continue;
      }
      seen.add(bookingKey(room!.id, checkIn!, guest.fullName));
      if (number) numbers.add(number.toUpperCase());
      const notes = (values.notes ?? '').trim();
      good.push({
        line,
        guestKeys: guestKeys(guest),
        guest,
        roomId: room!.id,
        roomNumber: room!.roomNumber,
        checkInDate: checkIn!,
        checkOutDate: checkOut!,
        nights,
        adults,
        children,
        rate,
        source,
        notes: [`Imported booking${number ? ` (old booking no. ${number})` : ''}.`, notes].filter(Boolean).join(' ').slice(0, 1000),
      });
    }

    // The room checks and the saving, in one transaction (rolled back when only checking).
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const guestIds = new Map(guestByKey);
          const newGuestKeys = new Set<string>();
          for (const row of good) {
            let bookable;
            try {
              bookable = await this.rooms.assertBookable(tx, scope, { checkInDate: row.checkInDate, checkOutDate: row.checkOutDate, checkInTime: null, checkOutTime: null }, [{ roomId: row.roomId }], today);
            } catch (error) {
              if (!(error instanceof HttpException)) throw error;
              const response = error.getResponse() as string | { message?: string | string[] };
              const message = typeof response === 'string' ? response : response.message;
              result.failed.push({ row: row.line, messages: [Array.isArray(message) ? message.join(' ') : (message ?? `Room ${row.roomNumber} cannot be booked on those dates.`)] });
              continue;
            }
            const room = bookable.get(row.roomId)!;
            if (row.adults + row.children > room.capacity + room.maxExtraBeds) {
              result.failed.push({ row: row.line, messages: [`Room ${row.roomNumber} sleeps at most ${room.capacity} guest${room.capacity === 1 ? '' : 's'}${room.maxExtraBeds ? ` (plus ${room.maxExtraBeds} on extra beds)` : ''}.`] });
              continue;
            }
            let guestId = row.guestKeys.map((k) => guestIds.get(k)).find(Boolean);
            if (!guestId) {
              const created = await tx.guest.create({
                data: {
                  businessId: scope.businessId,
                  fullName: row.guest.fullName,
                  phone: row.guest.phone ?? null,
                  email: row.guest.email ?? null,
                  idDocumentType: row.guest.idDocumentType ?? null,
                  idDocumentNumber: row.guest.idDocumentNumber ?? null,
                },
              });
              guestId = created.id;
              row.guestKeys.forEach((k) => guestIds.set(k, created.id));
              if (!row.guestKeys.some((k) => newGuestKeys.has(k))) result.newGuests += 1;
              row.guestKeys.forEach((k) => newGuestKeys.add(k));
            }
            const rate = row.rate ? new Prisma.Decimal(row.rate) : room.standardRate;
            const reservation = await tx.reservation.create({
              data: {
                ...scope,
                reservationNumber: (await issueCustomNumber(tx, scope.businessId, 'RESERVATION')) ?? formatReservationNumber(location.code, await nextSequenceValue(tx, scope, 'RESERVATION')),
                guestId,
                checkInDate: dateOnly(row.checkInDate),
                checkOutDate: dateOnly(row.checkOutDate),
                adults: row.adults,
                children: row.children,
                source: row.source,
                notes: row.notes,
                createdByUserId: actor.businessUserId!,
              },
            });
            await tx.reservationRoom.create({
              data: {
                ...scope,
                reservationId: reservation.id,
                roomId: row.roomId,
                startDate: dateOnly(row.checkInDate),
                endDate: dateOnly(row.checkOutDate),
                nightlyRate: rate,
                extraBedRate: room.extraBedRate,
                rateOverridden: !rate.equals(room.standardRate),
                rateOverrideReason: rate.equals(room.standardRate) ? null : 'Rate from the imported file',
              },
            });
            result.created += 1;
          }
          result.failed.sort((a, b) => a.row - b.row);
          if (dryRun) throw new CheckOnly();
          await this.audit.record({ ...actor, ...where, action: 'data.imported', entityType: 'Reservation', metadata: { ...summary(result, sheet.fileName), newGuests: result.newGuests } }, tx);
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
