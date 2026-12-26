// Check-in and check-out data for import and export (owner request 2026-11-19 "use export import option for checkin
// checkout list"; owner choice "Past stays (history only)").
//
// Export "stays" (Walk-in Check-ins list): every room stay of the active location, in the hotel now or checked out, with
// the guest, room, dates, rate, and, once checked out, the bill's tax, total, paid amount, and payment methods.
// Export "in-house" (Check-out list): the guests staying now, with due-out date and whether they are overdue.
//
// Import "stays": past, checked-out stays from an old system, kept as history. Each row becomes a walk-in booking (a
// CloudMyHotel booking number; the old number goes into the notes), a checked-out stay on its real dates, and a finalized bill
// (a CloudMyHotel bill number, a room line and a tax line, and the amount paid as one payment on the check-out date), so the
// guest's history and Reports (occupancy, room revenue, payments, bills) include them for those dates. The room must
// already exist in CloudMyHotel; the guest is matched to an existing guest (same email, ID document, or name and phone) or
// added. Nothing changes the room board today: no room status, housekeeping task, or registration card (GRC) is made.
// Rows are refused when the dates are not in the past, the room is not in CloudMyHotel, or the room already has a stay on
// those nights; a stay already in CloudMyHotel (same room, check-in date, and guest name, or the same booking number) is
// skipped, so importing the same file twice adds nothing. Stays in the hotel now or later are never imported.
import { ConflictException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GUEST_DOCUMENT_TYPE_LABELS, PAYMENT_METHOD_LABELS, STAY_COLUMNS, headerKey, type DataImportResult, type PaymentMethod } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, timeInTimeZone, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { formatBillNumber } from '../billing/billing-rules.js';
import { ImportedGuestDto } from '../guests/dto/guest.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { formatReservationNumber } from '../reservations/reservation-rules.js';
import { ID_TYPE_WORDS, emptyResult, fitAadhaar, guestKeys, labelToIdType, money, normaliseDate, readable, summary, wholeNumber, type Sheet } from './transfer-helpers.js';

// Words an old file may use for each payment method (compared without spaces or punctuation).
const PAYMENT_WORDS: Record<string, PaymentMethod> = {
  cash: 'CASH',
  card: 'CARD',
  creditcard: 'CARD',
  debitcard: 'CARD',
  visa: 'CARD',
  mastercard: 'CARD',
  pos: 'CARD',
  swipe: 'CARD',
  upi: 'UPI',
  gpay: 'UPI',
  googlepay: 'UPI',
  phonepe: 'UPI',
  paytm: 'UPI',
  bhim: 'UPI',
  banktransfer: 'BANK_TRANSFER',
  bank: 'BANK_TRANSFER',
  transfer: 'BANK_TRANSFER',
  neft: 'BANK_TRANSFER',
  rtgs: 'BANK_TRANSFER',
  imps: 'BANK_TRANSFER',
  netbanking: 'BANK_TRANSFER',
};

// Status words that mean the guest has left (an empty status counts as checked out too).
const CHECKED_OUT_WORDS = new Set(['checkedout', 'checkout', 'completed', 'complete', 'closed', 'departed', 'done', 'out', 'settled', 'paid']);

// Times written on imported stays (the old file has dates only): check-in at noon, check-out at 11:00, hotel time.
const IMPORTED_CHECK_IN_TIME = '12:00';
const IMPORTED_CHECK_OUT_TIME = '11:00';

// Most nights one imported stay may have.
const MAX_NIGHTS = 366;

// One good row, ready to save.
interface StayRow {
  line: number;
  guestKeys: string[];
  guest: ImportedGuestDto;
  roomId: string;
  roomNumber: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  adults: number;
  children: number;
  nightlyRate: Prisma.Decimal;
  roomAmount: Prisma.Decimal;
  tax: Prisma.Decimal;
  total: Prisma.Decimal;
  paid: Prisma.Decimal;
  method: PaymentMethod;
  notes: string;
}

// A booked range of one room: [start, end) in hotel dates.
interface Booked {
  roomId: string;
  start: string;
  end: string;
  label: string;
}

// Service for exporting check-ins and in-house guests, and importing past stays.
@Injectable()
export class StayTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Rows of the stays export: every room stay of the location, oldest check-in first.
  async stayRows(scope: PropertyScope): Promise<string[][]> {
    const timezone = (await this.location(scope)).timezone;
    const rows = await this.prisma.reservationRoom.findMany({
      where: { businessId: scope.businessId, locationId: scope.locationId, stay: { isNot: null }, reservation: { deletedAt: null } },
      include: {
        room: { select: { roomNumber: true } },
        reservation: {
          select: {
            reservationNumber: true,
            notes: true,
            guest: { select: { fullName: true, phone: true, email: true, idDocumentType: true, idDocumentNumber: true } },
          },
        },
        stay: {
          select: {
            status: true,
            checkedOutAt: true,
            expectedCheckOutDate: true,
            adults: true,
            children: true,
            bill: { select: { taxTotal: true, grandTotal: true, paidTotal: true, allocations: { select: { payment: { select: { method: true } } } } } },
          },
        },
      },
      orderBy: [{ startDate: 'asc' }, { reservation: { reservationNumber: 'asc' } }],
    });
    return rows.map((row) => {
      const stay = row.stay!;
      const guest = row.reservation.guest;
      const bill = stay.bill;
      const methods = [...new Set(bill?.allocations.map((a) => PAYMENT_METHOD_LABELS[a.payment.method]) ?? [])];
      const out = stay.status === 'CHECKED_OUT' && stay.checkedOutAt ? todayInTimeZone(timezone, stay.checkedOutAt) : formatDateOnly(stay.expectedCheckOutDate);
      return [
        row.reservation.reservationNumber,
        guest.fullName,
        guest.phone ?? '',
        guest.email ?? '',
        guest.idDocumentType ? GUEST_DOCUMENT_TYPE_LABELS[guest.idDocumentType] : '',
        guest.idDocumentNumber ?? '',
        row.room.roomNumber,
        formatDateOnly(row.startDate),
        out,
        String(stay.adults),
        String(stay.children),
        row.nightlyRate.toFixed(2),
        bill ? bill.taxTotal.toFixed(2) : '',
        bill ? bill.grandTotal.toFixed(2) : '',
        bill ? bill.paidTotal.toFixed(2) : '',
        methods.join(' + '),
        stay.status === 'CHECKED_OUT' ? 'Checked out' : 'In house',
        row.reservation.notes ?? '',
      ];
    });
  }

  // Rows of the in-house export: the guests staying now, due-out order.
  async inHouseRows(scope: PropertyScope): Promise<string[][]> {
    const timezone = (await this.location(scope)).timezone;
    const today = todayInTimeZone(timezone);
    const stays = await this.prisma.stay.findMany({
      where: { businessId: scope.businessId, locationId: scope.locationId, status: 'IN_HOUSE', reservationRoom: { reservation: { deletedAt: null } } },
      include: {
        registrationCard: { select: { grcNumber: true } },
        reservationRoom: {
          select: {
            nightlyRate: true,
            room: { select: { roomNumber: true, roomType: { select: { name: true } } } },
            reservation: { select: { reservationNumber: true, source: true, guest: { select: { fullName: true, phone: true } } } },
          },
        },
      },
      orderBy: [{ expectedCheckOutDate: 'asc' }, { checkedInAt: 'asc' }],
    });
    return stays.map((stay) => {
      const { room, reservation } = stay.reservationRoom;
      const due = formatDateOnly(stay.expectedCheckOutDate);
      return [
        reservation.reservationNumber,
        stay.registrationCard?.grcNumber ?? '',
        reservation.guest.fullName,
        reservation.guest.phone ?? '',
        room.roomNumber,
        room.roomType.name,
        `${todayInTimeZone(timezone, stay.checkedInAt)} ${timeInTimeZone(timezone, stay.checkedInAt)}`,
        due,
        String(stay.adults),
        String(stay.children),
        stay.reservationRoom.nightlyRate.toFixed(2),
        reservation.source === 'WALK_IN' ? 'Walk-in' : 'Reservation',
        due < today ? 'Overdue' : due === today ? 'Due today' : 'In house',
      ];
    });
  }

  // Checks every past-stay row and, unless only checking, saves the good ones (see the file comment).
  async importStays(access: PropertyScope, sheet: Sheet, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    // Only the business and location are copied into new records (the caller may pass a wider access object).
    const scope: PropertyScope = { businessId: access.businessId, locationId: access.locationId };
    const result = emptyResult('stays', dryRun, sheet);
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const where = { businessId: scope.businessId, locationId: scope.locationId };
    const [rooms, existingStays, numbers, guests] = await Promise.all([
      this.prisma.room.findMany({ where, select: { id: true, roomNumber: true, roomType: { select: { name: true } } } }),
      this.prisma.reservationRoom.findMany({
        where: { ...where, status: { in: ['CHECKED_IN', 'CHECKED_OUT'] }, reservation: { deletedAt: null } },
        select: {
          roomId: true,
          startDate: true,
          endDate: true,
          reservation: { select: { reservationNumber: true, guest: { select: { fullName: true } } } },
          stay: { select: { status: true, checkedOutAt: true } },
        },
      }),
      this.prisma.reservation.findMany({ where, select: { reservationNumber: true } }),
      this.prisma.guest.findMany({ where: { businessId: scope.businessId, archivedAt: null }, select: { id: true, fullName: true, phone: true, email: true, idDocumentType: true, idDocumentNumber: true } }),
    ]);
    const roomByNumber = new Map(rooms.map((room) => [room.roomNumber, room]));
    const bookingNumbers = new Set(numbers.map((n) => n.reservationNumber.toUpperCase()));
    const booked: Booked[] = existingStays.map((s) => ({
      roomId: s.roomId,
      start: formatDateOnly(s.startDate),
      end: s.stay?.status === 'CHECKED_OUT' && s.stay.checkedOutAt ? todayInTimeZone(location.timezone, s.stay.checkedOutAt) : formatDateOnly(s.endDate),
      label: `booking ${s.reservation.reservationNumber}`,
    }));
    const stayKey = (roomId: string, checkIn: string, name: string) => `${roomId}:${checkIn}:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    const seenStays = new Set(existingStays.map((s) => stayKey(s.roomId, formatDateOnly(s.startDate), s.reservation.guest.fullName)));
    const guestByKey = new Map<string, string>();
    for (const guest of guests) for (const key of guestKeys(guest)) if (!guestByKey.has(key)) guestByKey.set(key, guest.id);
    const newGuestKeys = new Set<string>();

    const good: StayRow[] = [];
    for (const { line, values } of sheet.rows) {
      const messages: string[] = [];
      const statusWord = headerKey(values.status ?? '');
      if (statusWord && !CHECKED_OUT_WORDS.has(statusWord)) {
        result.failed.push({ row: line, messages: [`Only past stays that have checked out can be imported (status "${values.status}").`] });
        continue;
      }

      // The guest, checked with the same rules as the guest form.
      const input: Record<string, unknown> = { fullName: values.fullName, phone: values.phone || undefined, email: values.email || undefined };
      if (values.idDocumentNumber) {
        input.idDocumentNumber = values.idDocumentNumber;
        input.idDocumentType = (values.idDocumentType && (ID_TYPE_WORDS[headerKey(values.idDocumentType)] ?? labelToIdType(values.idDocumentType))) || 'OTHER';
        fitAadhaar(input);
      }
      const guest = plainToInstance(ImportedGuestDto, input);
      const errors = await validate(guest, { whitelist: true });
      messages.push(...errors.flatMap((error) => Object.values(error.constraints ?? {}).map((message) => readable(message, STAY_COLUMNS))));

      // The room and the dates.
      const roomNumber = (values.roomNumber ?? '').trim().toUpperCase();
      const room = roomByNumber.get(roomNumber);
      if (!roomNumber) messages.push('Room is missing.');
      else if (!room) messages.push(`Room ${roomNumber} is not in CloudMyHotel. Add it in Property Setup → Rooms (or import rooms) first.`);
      const checkIn = normaliseDate(values.checkInDate ?? '');
      const checkOut = normaliseDate(values.checkOutDate ?? '');
      if (!checkIn) messages.push(`Check-in date "${values.checkInDate ?? ''}" is not a date (use YYYY-MM-DD, DD/MM/YYYY, or 10-Mar-2025).`);
      if (!checkOut) messages.push(`Check-out date "${values.checkOutDate ?? ''}" is not a date (use YYYY-MM-DD, DD/MM/YYYY, or 10-Mar-2025).`);
      let nights = 0;
      if (checkIn && checkOut) {
        nights = Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
        if (nights < 1) messages.push('Check-out date must be after the check-in date.');
        else if (nights > MAX_NIGHTS) messages.push(`A stay can be at most ${MAX_NIGHTS} nights.`);
        if (checkOut > today) messages.push(`Check-out date ${checkOut} is not in the past; only past stays can be imported.`);
        if (checkIn < '2000-01-01') messages.push('Check-in date must be in 2000 or later.');
      }
      const adults = wholeNumber(values.adults, 1, 1, 20, 'Adults', messages);
      const children = wholeNumber(values.children, 0, 0, 20, 'Children', messages);

      // The money: room charges from the rate (or from the total less tax), tax, total, and the amount paid.
      const amount = (raw: string | undefined, label: string) => (raw ? money(raw, null, label, messages) : null);
      const rate = amount(values.rate, 'Rate per night');
      const taxGiven = amount(values.tax, 'Tax');
      const totalGiven = amount(values.total, 'Total');
      const paidGiven = amount(values.paid, 'Paid');
      if (!values.rate && !values.total) messages.push('Give the Rate per night or the Total.');
      let roomAmount = new Prisma.Decimal(0);
      let tax = new Prisma.Decimal(taxGiven ?? 0);
      if (messages.length === 0 && nights > 0) {
        if (rate) {
          roomAmount = new Prisma.Decimal(rate).mul(nights);
          if (totalGiven && !taxGiven) tax = new Prisma.Decimal(totalGiven).sub(roomAmount);
          if (tax.lt(0)) messages.push(`Total ${totalGiven} is less than the rate × ${nights} night${nights === 1 ? '' : 's'} (${roomAmount.toFixed(2)}).`);
          if (totalGiven && taxGiven && !roomAmount.add(tax).sub(totalGiven).abs().lte(0.01)) {
            messages.push(`Total ${totalGiven} is not the rate × ${nights} night${nights === 1 ? '' : 's'} (${roomAmount.toFixed(2)}) plus tax (${tax.toFixed(2)}).`);
          }
        } else {
          roomAmount = new Prisma.Decimal(totalGiven!).sub(tax);
          if (roomAmount.lt(0)) messages.push(`Tax ${tax.toFixed(2)} is more than the Total ${totalGiven}.`);
        }
      }
      const total = roomAmount.add(tax);
      const paid = new Prisma.Decimal(paidGiven ?? 0);
      if (messages.length === 0 && paid.gt(total)) messages.push(`Paid ${paid.toFixed(2)} is more than the total ${total.toFixed(2)}.`);

      // Overlaps with stays already in CloudMyHotel (or earlier rows of this file) in the same room.
      if (messages.length === 0) {
        const key = stayKey(room!.id, checkIn!, guest.fullName);
        const number = (values.bookingNumber ?? '').trim().toUpperCase();
        if (seenStays.has(key) || (number && bookingNumbers.has(number))) {
          result.skipped.push({ row: line, messages: [`The stay of ${guest.fullName} in room ${roomNumber} from ${checkIn} is already in CloudMyHotel.`] });
          continue;
        }
        const clash = booked.find((b) => b.roomId === room!.id && b.start < checkOut! && checkIn! < b.end);
        if (clash) messages.push(`Room ${roomNumber} already has a stay from ${clash.start} to ${clash.end} (${clash.label}).`);
      }
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }

      const keys = guestKeys(guest);
      if (!keys.some((k) => guestByKey.has(k) || newGuestKeys.has(k))) {
        result.newGuests += 1;
        keys.forEach((k) => newGuestKeys.add(k));
      }
      seenStays.add(stayKey(room!.id, checkIn!, guest.fullName));
      booked.push({ roomId: room!.id, start: checkIn!, end: checkOut!, label: `line ${line} of this file` });
      const oldNumber = (values.bookingNumber ?? '').trim();
      const notes = (values.notes ?? '').trim();
      good.push({
        line,
        guestKeys: keys,
        guest,
        roomId: room!.id,
        roomNumber: room!.roomNumber,
        roomTypeName: room!.roomType.name,
        checkInDate: checkIn!,
        checkOutDate: checkOut!,
        nights,
        adults,
        children,
        nightlyRate: rate ? new Prisma.Decimal(rate) : roomAmount.div(nights).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
        roomAmount,
        tax,
        total,
        paid,
        method: PAYMENT_WORDS[headerKey(values.paymentMethod ?? '')] ?? (headerKey(values.paymentMethod ?? '') === '' ? 'CASH' : 'OTHER'),
        notes: [`Imported past stay${oldNumber ? ` (old booking no. ${oldNumber})` : ''}.`, notes].filter(Boolean).join(' ').slice(0, 1000),
      });
    }
    result.created = good.length;
    if (dryRun) return result;

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const guestIds = new Map(guestByKey);
          for (const row of good) {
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
            }
            await this.saveStay(tx, scope, location, row, guestId, actor);
          }
          await this.audit.record(
            { ...actor, ...where, action: 'data.imported', entityType: 'Stay', metadata: { ...summary(result, sheet.fileName), newGuests: result.newGuests } },
            tx,
          );
        },
        { timeout: 180_000, maxWait: 10_000 },
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Bookings or bills were changed while importing. Nothing was saved; check the file again.');
      throw error;
    }
    return result;
  }

  // Saves one past stay: a checked-out walk-in booking, its room, the stay, and a finalized bill with its payment.
  private async saveStay(
    tx: Prisma.TransactionClient,
    scope: PropertyScope,
    location: { code: string; timezone: string; currencyCode: string; taxRatePercent: Prisma.Decimal },
    row: StayRow,
    guestId: string,
    actor: AuditActor,
  ): Promise<void> {
    const userId = actor.businessUserId!;
    const checkedInAt = zonedDateTime(row.checkInDate, IMPORTED_CHECK_IN_TIME, location.timezone);
    const checkedOutAt = zonedDateTime(row.checkOutDate, IMPORTED_CHECK_OUT_TIME, location.timezone);
    const reservation = await tx.reservation.create({
      data: {
        ...scope,
        reservationNumber: (await issueCustomNumber(tx, scope.businessId, 'RESERVATION')) ?? formatReservationNumber(location.code, await nextSequenceValue(tx, scope, 'RESERVATION')),
        guestId,
        status: 'CHECKED_OUT',
        checkInDate: dateOnly(row.checkInDate),
        checkOutDate: dateOnly(row.checkOutDate),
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
        endDate: dateOnly(row.checkOutDate),
        status: 'CHECKED_OUT',
        nightlyRate: row.nightlyRate,
      },
    });
    const stay = await tx.stay.create({
      data: {
        ...scope,
        reservationRoomId: allocation.id,
        status: 'CHECKED_OUT',
        checkedInAt,
        checkedInByUserId: userId,
        expectedCheckOutDate: dateOnly(row.checkOutDate),
        checkedOutAt,
        checkedOutByUserId: userId,
        adults: row.adults,
        children: row.children,
      },
    });
    const bill = await tx.bill.create({
      data: {
        ...scope,
        stayId: stay.id,
        billNumber: (await issueCustomNumber(tx, scope.businessId, 'BILL')) ?? formatBillNumber(location.code, await nextSequenceValue(tx, scope, 'BILL')),
        status: 'FINALIZED',
        currencyCode: location.currencyCode,
        taxRatePercent: location.taxRatePercent,
        subtotal: row.roomAmount,
        taxTotal: row.tax,
        grandTotal: row.total,
        paidTotal: row.paid,
        balanceDue: row.total.sub(row.paid),
        finalizedAt: checkedOutAt,
        finalizedByUserId: userId,
      },
    });
    const nightsText = `${row.nights} night${row.nights === 1 ? '' : 's'}`;
    await tx.charge.createMany({
      data: [
        {
          ...scope,
          billId: bill.id,
          type: 'ROOM' as const,
          description: `Room ${row.roomNumber} · ${row.roomTypeName} (${nightsText})`,
          serviceDate: dateOnly(row.checkInDate),
          quantity: new Prisma.Decimal(row.nights),
          unitAmount: row.nightlyRate,
          amount: row.roomAmount,
          isTaxable: true,
          createdByUserId: userId,
        },
        ...(row.tax.gt(0)
          ? [{ ...scope, billId: bill.id, type: 'TAX' as const, description: 'Tax', quantity: new Prisma.Decimal(1), unitAmount: row.tax, amount: row.tax, isTaxable: false, createdByUserId: userId }]
          : []),
      ],
    });
    if (row.paid.gt(0)) {
      const payment = await tx.payment.create({
        data: {
          ...scope,
          reservationId: reservation.id,
          billId: bill.id,
          entryType: 'PAYMENT',
          isAdvance: false,
          method: row.method,
          amount: row.paid,
          currencyCode: location.currencyCode,
          notes: 'Imported past stay',
          receivedAt: checkedOutAt,
          recordedByUserId: userId,
        },
      });
      await tx.paymentAllocation.create({ data: { ...scope, paymentId: payment.id, billId: bill.id, amount: row.paid, createdByUserId: userId } });
    }
  }

  // The location's code, time zone, currency, and tax rate.
  private location(scope: PropertyScope) {
    return this.prisma.location.findFirstOrThrow({
      where: { id: scope.locationId, businessId: scope.businessId },
      select: { code: true, timezone: true, currencyCode: true, taxRatePercent: true },
    });
  }
}
