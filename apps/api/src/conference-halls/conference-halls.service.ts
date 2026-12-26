// Conference halls of a location and their bookings (owner request 2026-11-27). Every query is limited to the business and
// location of the session (or, for the Super Admin, of a location the server looked up), so one hotel can never read or
// change another's halls or bookings.
//
// Booking rules:
// - A booking is one hall on one hotel day, from a start to a later end time ("HH:mm", hotel time).
// - Bookings of one hall never overlap unless cancelled. New bookings and changes take a per-location lock first, so two
//   simultaneous requests cannot both take the same time.
// - Attendees cannot exceed the hall's seats; new dates and changed dates cannot be in the past (hotel time).
// - Billing is the booking's own: amount (before tax) + tax at the location's rate when booked = total; paid ≤ total.
//   It is separate from room bills.
// - Only confirmed bookings are edited, completed, or cancelled (with a reason); cancelled ones stay listed.
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatHallBookingNumber,
  HALL_BOOKING_STATUS_LABELS,
  type ConferenceHallView,
  type HallBookingDetail,
  type HallBookingList,
  type HallBookingView,
  type HallPricing, formatClock } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CancelHallBookingDto,
  CompleteHallBookingDto,
  CreateConferenceHallDto,
  CreateHallBookingDto,
  HallBookingListQueryDto,
  UpdateConferenceHallDto,
  UpdateHallBookingDto,
} from './dto/conference-halls.dto.js';

type Tx = Prisma.TransactionClient;

// Most bookings returned by one list request.
const LIST_LIMIT = 500;

const BOOKING_INCLUDE = {
  hall: { select: { name: true, capacity: true } },
  createdBy: { select: { name: true } },
  cancelledBy: { select: { name: true } },
} as const;
type BookingRow = Prisma.ConferenceHallBookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;

// The view of one hall.
function toHallView(hall: Prisma.ConferenceHallGetPayload<object>, upcomingBookings: number): ConferenceHallView {
  return {
    id: hall.id,
    name: hall.name,
    capacity: hall.capacity,
    hourlyRate: hall.hourlyRate.toFixed(2),
    halfDayRate: hall.halfDayRate.toFixed(2),
    fullDayRate: hall.fullDayRate.toFixed(2),
    notes: hall.notes,
    isActive: hall.isActive,
    upcomingBookings,
    createdAt: hall.createdAt.toISOString(),
    updatedAt: hall.updatedAt.toISOString(),
  };
}

// A booking's number: the business's own format when it was issued with one (owner request 2026-12-24), otherwise CH-0001.
function hallNumberOf(row: { bookingNumber: number; bookingCode: string | null }): string {
  return row.bookingCode ?? formatHallBookingNumber(row.bookingNumber);
}

// The view of one booking.
function toBookingView(b: BookingRow): HallBookingView {
  return {
    id: b.id,
    bookingNumber: hallNumberOf(b),
    status: b.status,
    hallId: b.hallId,
    hallName: b.hall.name,
    hallCapacity: b.hall.capacity,
    date: formatDateOnly(b.date),
    startTime: b.startTime,
    endTime: b.endTime,
    rateType: b.rateType,
    guestName: b.guestName,
    companyName: b.companyName,
    phone: b.phone,
    attendees: b.attendees,
    purpose: b.purpose,
    amount: b.amount.toFixed(2),
    taxRatePercent: b.taxRatePercent.toFixed(2),
    taxAmount: b.taxAmount.toFixed(2),
    total: b.total.toFixed(2),
    paidAmount: b.paidAmount.toFixed(2),
    balance: b.status === 'CANCELLED' ? '0.00' : Prisma.Decimal.max(b.total.minus(b.paidAmount), 0).toFixed(2),
    notes: b.notes,
    completedAt: b.completedAt?.toISOString() ?? null,
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    cancelReason: b.cancelReason,
    cancelledBy: b.cancelledBy?.name ?? null,
    createdBy: b.createdBy?.name ?? null,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

// Tax and total of an amount at a tax rate, rounded to 2 decimals (half up, like the rest of billing).
export function hallBookingTotals(amount: string, taxRatePercent: Prisma.Decimal | string): { amount: Prisma.Decimal; taxAmount: Prisma.Decimal; total: Prisma.Decimal } {
  const base = new Prisma.Decimal(amount).toDecimalPlaces(2);
  const taxAmount = base.times(taxRatePercent).dividedBy(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return { amount: base, taxAmount, total: base.plus(taxAmount) };
}

@Injectable()
export class ConferenceHallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // ───────────── Halls ─────────────

  // The location's halls by name, with how many bookings each still has ahead.
  async listHalls(scope: PropertyScope): Promise<ConferenceHallView[]> {
    const [halls, upcoming] = await Promise.all([
      this.prisma.conferenceHall.findMany({ where: scope, orderBy: { name: 'asc' } }),
      this.prisma.conferenceHallBooking.groupBy({ by: ['hallId'], where: { ...scope, status: 'CONFIRMED', endsAt: { gt: new Date() } }, _count: { _all: true } }),
    ]);
    const counts = new Map(upcoming.map((row) => [row.hallId, row._count._all]));
    return halls.map((hall) => toHallView(hall, counts.get(hall.id) ?? 0));
  }

  // Adds a hall.
  async createHall(scope: PropertyScope, dto: CreateConferenceHallDto, actor: AuditActor): Promise<ConferenceHallView> {
    try {
      const hall = await this.prisma.$transaction(async (tx) => {
        const created = await tx.conferenceHall.create({
          data: { ...scope, name: dto.name, capacity: dto.capacity, hourlyRate: dto.hourlyRate, halfDayRate: dto.halfDayRate, fullDayRate: dto.fullDayRate, notes: dto.notes ?? null },
        });
        await this.audit.record({ ...actor, ...scope, action: 'conference_hall.created', entityType: 'ConferenceHall', entityId: created.id, metadata: { name: created.name, capacity: created.capacity } }, tx);
        return created;
      });
      return toHallView(hall, 0);
    } catch (error) {
      if (isUniqueViolation(error)) throw this.hallNameTaken(dto.name);
      throw error;
    }
  }

  // Changes a hall's name, seats, rates, or notes. Existing bookings keep their agreed amounts.
  async updateHall(scope: PropertyScope, hallId: string, dto: UpdateConferenceHallDto, actor: AuditActor): Promise<ConferenceHallView> {
    await this.findHall(scope, hallId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.conferenceHall.update({
          where: { id: hallId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
            ...(dto.hourlyRate !== undefined ? { hourlyRate: dto.hourlyRate } : {}),
            ...(dto.halfDayRate !== undefined ? { halfDayRate: dto.halfDayRate } : {}),
            ...(dto.fullDayRate !== undefined ? { fullDayRate: dto.fullDayRate } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          },
        });
        await this.audit.record(
          { ...actor, ...scope, action: 'conference_hall.updated', entityType: 'ConferenceHall', entityId: hallId, metadata: { name: updated.name, changed: Object.keys(dto) } },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error) && dto.name !== undefined) throw this.hallNameTaken(dto.name);
      throw error;
    }
    return this.hallView(scope, hallId);
  }

  // Activates or deactivates a hall. A hall with bookings still ahead cannot be deactivated.
  async setHallActive(scope: PropertyScope, hallId: string, isActive: boolean, actor: AuditActor): Promise<ConferenceHallView> {
    const hall = await this.findHall(scope, hallId);
    if (!isActive) {
      const upcoming = await this.prisma.conferenceHallBooking.count({ where: { ...scope, hallId, status: 'CONFIRMED', endsAt: { gt: new Date() } } });
      if (upcoming > 0) {
        throw new ConflictException(`${hall.name} has ${upcoming} upcoming booking${upcoming === 1 ? '' : 's'}. Cancel or move ${upcoming === 1 ? 'it' : 'them'} to another hall first.`);
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.conferenceHall.update({ where: { id: hallId }, data: { isActive } });
      await this.audit.record(
        { ...actor, ...scope, action: isActive ? 'conference_hall.activated' : 'conference_hall.deactivated', entityType: 'ConferenceHall', entityId: hallId, metadata: { name: hall.name } },
        tx,
      );
    });
    return this.hallView(scope, hallId);
  }

  // Deletes a hall that was never booked (owner request 2026-12-21); a booked one keeps its history and is deactivated.
  async deleteHall(scope: PropertyScope, hallId: string, actor: AuditActor): Promise<void> {
    const hall = await this.findHall(scope, hallId);
    await this.prisma.$transaction(async (tx) => {
      // Bookings are made under the same lock, so none can appear in between.
      await this.lockLocation(tx, scope);
      const bookings = await tx.conferenceHallBooking.count({ where: { ...scope, hallId } });
      if (bookings > 0) throw new ConflictException(`${hall.name} has ${bookings} booking${bookings === 1 ? '' : 's'}, whose history must be kept. Deactivate the hall instead.`);
      const { count } = await tx.conferenceHall.deleteMany({ where: { id: hallId, ...scope } });
      if (count === 0) throw new NotFoundException('Conference hall not found.');
      await this.audit.record({ ...actor, ...scope, action: 'conference_hall.deleted', entityType: 'ConferenceHall', entityId: hallId, metadata: { name: hall.name } }, tx);
    });
  }

  // ───────────── Bookings ─────────────

  // Bookings matching the filters, by date and start time; at most LIST_LIMIT rows.
  async listBookings(scope: PropertyScope, query: HallBookingListQueryDto): Promise<HallBookingList> {
    if (query.from && query.to && query.from > query.to) throw new BadRequestException(['The From date must not be after the To date.']);
    const where: Prisma.ConferenceHallBookingWhereInput = {
      ...scope,
      ...(query.hallId ? { hallId: query.hallId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to ? { date: { ...(query.from ? { gte: dateOnly(query.from) } : {}), ...(query.to ? { lte: dateOnly(query.to) } : {}) } } : {}),
    };
    if (query.search) {
      const number = /^(ch-?)?0*(\d{1,9})$/i.exec(query.search);
      where.OR = [
        { guestName: { contains: query.search, mode: 'insensitive' } },
        { companyName: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        ...(number ? [{ bookingNumber: Number(number[2]), bookingCode: null }] : []),
        { bookingCode: { equals: query.search.trim(), mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.conferenceHallBooking.findMany({ where, include: BOOKING_INCLUDE, orderBy: [{ startsAt: 'asc' }, { bookingNumber: 'asc' }], take: LIST_LIMIT + 1 });
    return { items: rows.slice(0, LIST_LIMIT).map(toBookingView), truncated: rows.length > LIST_LIMIT };
  }

  // The location's tax rate, currency, and today, for the booking form.
  async pricing(scope: PropertyScope): Promise<HallPricing> {
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { taxRatePercent: true, currencyCode: true, timezone: true } });
    return { taxRatePercent: location.taxRatePercent.toFixed(2), currencyCode: location.currencyCode, today: todayInTimeZone(location.timezone) };
  }

  // Deletes a cancelled booking without payments (owner request 2026-12-21). Confirmed bookings are cancelled first;
  // completed and paid ones are bills and stay.
  async deleteBooking(scope: PropertyScope, bookingId: string, actor: AuditActor): Promise<void> {
    const booking = await this.findBooking(scope, bookingId);
    const number = toBookingView(booking).bookingNumber;
    if (booking.status === 'CONFIRMED') throw new ConflictException(`Booking ${number} is confirmed. Cancel it first.`);
    if (booking.status === 'COMPLETED') throw new ConflictException(`Booking ${number} is completed. Its bill must be kept.`);
    if (!booking.paidAmount.isZero()) throw new ConflictException(`Booking ${number} has a payment, which must be kept.`);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.conferenceHallBooking.deleteMany({ where: { id: bookingId, ...scope, status: 'CANCELLED', paidAmount: 0 } });
      if (count === 0) throw new ConflictException('This booking was changed in the meantime. Reload the list.');
      await this.audit.record({ ...actor, ...scope, action: 'hall_booking.deleted', entityType: 'ConferenceHallBooking', entityId: bookingId, metadata: { bookingNumber: number } }, tx);
    });
  }

  // One booking with what the printed hall bill needs.
  async bookingDetail(scope: PropertyScope, bookingId: string): Promise<HallBookingDetail> {
    const booking = await this.findBooking(scope, bookingId);
    const location = await this.prisma.location.findUniqueOrThrow({
      where: { id: scope.locationId },
      select: { name: true, address: true, phone: true, taxNumber: true, timezone: true, currencyCode: true, business: { select: { name: true, logoStorageKey: true, logoUpdatedAt: true } } },
    });
    return {
      ...toBookingView(booking),
      currencyCode: location.currencyCode,
      property: {
        businessName: location.business.name,
        locationName: location.name,
        address: location.address, phone: location.phone, taxNumber: location.taxNumber, timezone: location.timezone,
        // The business logo from Settings, printed on the hall bill like every invoice (owner request 2026-12-22 "add business logo to all invoices").
        logoUpdatedAt: location.business.logoStorageKey ? (location.business.logoUpdatedAt?.toISOString() ?? null) : null,
      },
    };
  }

  // Books a hall.
  async createBooking(scope: PropertyScope, dto: CreateHallBookingDto, actor: AuditActor): Promise<HallBookingDetail> {
    const location = await this.location(scope);
    this.assertNotPast(dto.date, location.timezone);
    const created = await this.prisma.$transaction(async (tx) => {
      await this.lockLocation(tx, scope);
      const fields = await this.bookingFields(tx, scope, dto, location, location.taxRatePercent, null);
      const last = await tx.conferenceHallBooking.aggregate({ where: { locationId: scope.locationId }, _max: { bookingNumber: true } });
      const booking = await tx.conferenceHallBooking.create({
        data: { ...scope, ...fields, bookingNumber: (last._max.bookingNumber ?? 0) + 1, bookingCode: await issueCustomNumber(tx, scope.businessId, 'HALL_BOOKING'), createdByUserId: actor.businessUserId ?? null },
      });
      await this.audit.record(
        {
          ...actor,
          ...scope,
          action: 'hall_booking.created',
          entityType: 'ConferenceHallBooking',
          entityId: booking.id,
          metadata: { bookingNumber: hallNumberOf(booking), hallId: booking.hallId, date: dto.date, startTime: dto.startTime, endTime: dto.endTime, total: booking.total.toFixed(2) },
        },
        tx,
      );
      return booking;
    });
    return this.bookingDetail(scope, created.id);
  }

  // Changes a confirmed booking. The tax rate stays the one agreed when it was booked.
  async updateBooking(scope: PropertyScope, bookingId: string, dto: UpdateHallBookingDto, actor: AuditActor): Promise<HallBookingDetail> {
    const location = await this.location(scope);
    await this.prisma.$transaction(async (tx) => {
      await this.lockLocation(tx, scope);
      const current = await this.findBooking(scope, bookingId, tx);
      this.assertConfirmed(current, 'edited');
      if (dto.date !== formatDateOnly(current.date)) this.assertNotPast(dto.date, location.timezone);
      const fields = await this.bookingFields(tx, scope, dto, location, current.taxRatePercent, current);
      await tx.conferenceHallBooking.update({ where: { id: bookingId }, data: { ...fields, updatedByUserId: actor.businessUserId ?? null } });
      await this.audit.record(
        {
          ...actor,
          ...scope,
          action: 'hall_booking.updated',
          entityType: 'ConferenceHallBooking',
          entityId: bookingId,
          metadata: { bookingNumber: hallNumberOf(current), hallId: dto.hallId, date: dto.date, startTime: dto.startTime, endTime: dto.endTime, total: fields.total.toFixed(2) },
        },
        tx,
      );
    });
    return this.bookingDetail(scope, bookingId);
  }

  // Marks a confirmed booking completed, with what has been paid in all.
  async completeBooking(scope: PropertyScope, bookingId: string, dto: CompleteHallBookingDto, actor: AuditActor): Promise<HallBookingDetail> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockLocation(tx, scope);
      const current = await this.findBooking(scope, bookingId, tx);
      this.assertConfirmed(current, 'completed');
      const paid = new Prisma.Decimal(dto.paidAmount);
      if (paid.greaterThan(current.total)) throw new BadRequestException([`The amount paid cannot be more than the total of ${current.total.toFixed(2)}.`]);
      await tx.conferenceHallBooking.update({ where: { id: bookingId }, data: { status: 'COMPLETED', completedAt: new Date(), paidAmount: paid, updatedByUserId: actor.businessUserId ?? null } });
      await this.audit.record(
        { ...actor, ...scope, action: 'hall_booking.completed', entityType: 'ConferenceHallBooking', entityId: bookingId, metadata: { bookingNumber: hallNumberOf(current), paidAmount: paid.toFixed(2), total: current.total.toFixed(2) } },
        tx,
      );
    });
    return this.bookingDetail(scope, bookingId);
  }

  // Cancels a confirmed booking with a reason; the hall is free again for that time.
  async cancelBooking(scope: PropertyScope, bookingId: string, dto: CancelHallBookingDto, actor: AuditActor): Promise<HallBookingDetail> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockLocation(tx, scope);
      const current = await this.findBooking(scope, bookingId, tx);
      this.assertConfirmed(current, 'cancelled');
      await tx.conferenceHallBooking.update({
        where: { id: bookingId },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason, cancelledByUserId: actor.businessUserId ?? null, updatedByUserId: actor.businessUserId ?? null },
      });
      await this.audit.record(
        { ...actor, ...scope, action: 'hall_booking.cancelled', entityType: 'ConferenceHallBooking', entityId: bookingId, metadata: { bookingNumber: hallNumberOf(current), reason: dto.reason } },
        tx,
      );
    });
    return this.bookingDetail(scope, bookingId);
  }

  // ───────────── Helpers ─────────────

  // Checks a booking's hall, times, seats, overlap, and amounts, and returns the columns to save.
  private async bookingFields(
    tx: Tx,
    scope: PropertyScope,
    dto: CreateHallBookingDto,
    location: { timezone: string },
    taxRatePercent: Prisma.Decimal,
    current: BookingRow | null,
  ) {
    const hall = await tx.conferenceHall.findFirst({ where: { id: dto.hallId, ...scope } });
    if (!hall) throw new BadRequestException(['Choose a hall of this location.']);
    if (!hall.isActive && hall.id !== current?.hallId) throw new BadRequestException([`${hall.name} is inactive and cannot be booked.`]);
    if (dto.endTime <= dto.startTime) throw new BadRequestException(['The end time must be later than the start time on the same day.']);
    if (dto.attendees > hall.capacity) throw new BadRequestException([`${hall.name} seats ${hall.capacity}. Enter at most ${hall.capacity} attendees or choose a larger hall.`]);
    const startsAt = zonedDateTime(dto.date, dto.startTime, location.timezone);
    const endsAt = zonedDateTime(dto.date, dto.endTime, location.timezone);
    const clash = await tx.conferenceHallBooking.findFirst({
      where: { hallId: hall.id, status: { not: 'CANCELLED' }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...(current ? { id: { not: current.id } } : {}) },
      orderBy: { startsAt: 'asc' },
    });
    if (clash) {
      throw new ConflictException(
        `${hall.name} is already booked from ${formatClock(clash.startTime)} to ${formatClock(clash.endTime)} on this day (${hallNumberOf(clash)}). Choose another time or hall.`,
      );
    }
    const totals = hallBookingTotals(dto.amount, taxRatePercent);
    const paid = new Prisma.Decimal(dto.paidAmount ?? current?.paidAmount ?? 0);
    if (paid.greaterThan(totals.total)) throw new BadRequestException([`The advance paid cannot be more than the total of ${totals.total.toFixed(2)}.`]);
    return {
      hallId: hall.id,
      date: dateOnly(dto.date),
      startTime: dto.startTime,
      endTime: dto.endTime,
      startsAt,
      endsAt,
      rateType: dto.rateType,
      guestName: dto.guestName,
      companyName: dto.companyName ?? null,
      phone: dto.phone,
      attendees: dto.attendees,
      purpose: dto.purpose ?? null,
      amount: totals.amount,
      taxRatePercent,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paidAmount: paid,
      notes: dto.notes ?? null,
    };
  }

  // One lock per location for hall bookings, held until the transaction ends.
  private async lockLocation(tx: Tx, scope: PropertyScope): Promise<void> {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`hall-bookings:${scope.locationId}`}::text, 0))::text AS locked`;
  }

  // The location's time zone and tax rate.
  private async location(scope: PropertyScope) {
    return this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { timezone: true, taxRatePercent: true } });
  }

  // Refuses a date before today at the hotel.
  private assertNotPast(date: string, timezone: string): void {
    if (date < todayInTimeZone(timezone)) throw new BadRequestException(['The date cannot be in the past.']);
  }

  // Refuses a change to a booking that is no longer confirmed.
  private assertConfirmed(booking: BookingRow, verb: string): void {
    if (booking.status !== 'CONFIRMED') {
      throw new ConflictException(`This booking is ${HALL_BOOKING_STATUS_LABELS[booking.status].toLowerCase()} and cannot be ${verb}.`);
    }
  }

  private async findHall(scope: PropertyScope, hallId: string) {
    const hall = await this.prisma.conferenceHall.findFirst({ where: { id: hallId, ...scope } });
    if (!hall) throw new NotFoundException('Conference hall not found.');
    return hall;
  }

  private async hallView(scope: PropertyScope, hallId: string): Promise<ConferenceHallView> {
    const hall = await this.findHall(scope, hallId);
    const upcoming = await this.prisma.conferenceHallBooking.count({ where: { ...scope, hallId, status: 'CONFIRMED', endsAt: { gt: new Date() } } });
    return toHallView(hall, upcoming);
  }

  private async findBooking(scope: PropertyScope, bookingId: string, db: Pick<Tx, 'conferenceHallBooking'> = this.prisma): Promise<BookingRow> {
    const booking = await db.conferenceHallBooking.findFirst({ where: { id: bookingId, ...scope }, include: BOOKING_INCLUDE });
    if (!booking) throw new NotFoundException('Hall booking not found.');
    return booking;
  }

  private hallNameTaken(name: string): ConflictException {
    return new ConflictException(`A hall named "${name}" already exists at this location.`);
  }
}
