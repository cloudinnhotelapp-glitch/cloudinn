// Check-in for business users (Phase 6.5): arrivals that can be checked in, the check-in preview, check-in of a confirmed
// reservation, walk-in check-in without a reservation, and the printable Guest Registration Cards (GRC).
//
// Phase 6.6 owner decisions: the guest needs an ID type and number before check-in; a property may also require an
// uploaded ID document, which only an Admin or Manager may override with an audited reason; a multi-room reservation may
// be checked in partly (chosen rooms now, the rest stay reserved); walk-ins stay limited to one room; the default
// expected departure is the property's standard check-out time.
//
// Both kinds of check-in use the same records: the reservation (a walk-in creates one with source "Walk-in" that starts
// checked in, so staff never create a reservation separately), one reservation room and one in-house stay per room, one
// GRC per stay with a number from the location's GRC sequence, and payments on the reservation. Everything happens in one
// transaction: the rooms are locked and checked again by the central availability service (and must be empty now), the
// reservation and rooms become CHECKED_IN, the stays and GRCs are created, the rooms become Occupied, the payments
// actually received are recorded (none when "No payment received" is chosen), and audit entries are written. If any step
// fails, nothing is kept. Rates, taxes, and room details always come from the database; business, location, and role come
// from the session. Final bills and checkout belong to Phase 6.6.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { withoutGstChoice } from './without-gst.js';
import { complimentaryChoice, complimentaryRoomFields, guestTypeFields, withStayTiming } from './check-in-options.js';
import { groupDiscountCents, RESERVATION_LIMITS, toCents, type CheckInArrival, type CheckInPreview, type CheckInResult, type RegistrationCard } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoomAvailabilityService } from '../availability/room-availability.service.js';
import type { RoomAvailabilityQueryDto } from '../availability/dto/availability.dto.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { issueGrcNumber } from '../grc-numbering/grc-numbering.js';
import { dateOnly, formatDateOnly, timeInTimeZone, todayInTimeZone } from '../common/time/location-date.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { GuestsService, maskIdNumber } from '../guests/guests.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RecordPaymentDto } from '../reservations/dto/reservation.dto.js';
import { assertStayDates, billableRooms, estimate, formatReservationNumber, formatTime, nightsBetween, roomAmount, timeValue } from '../reservations/reservation-rules.js';
import { lockReservation } from '../billing/payment-guards.js';
import {
  asConflict,
  assertGuest,
  assertOccupancy,
  paidOf,
  priceRoom,
  requirePermission,
  ReservationsService,
  scopeOf,
  type ReservationAccess,
} from '../reservations/reservations.service.js';
import { addressLine, assertIdentity, assertPaymentChoice, assertWithinOutstanding, checkInProblems, splitOccupancy, sumPayments } from './check-in-rules.js';
import type { ArrivalsQueryDto, CheckInPaymentDto, ReservationCheckInDto, WalkInCheckInDto } from './dto/check-in.dto.js';
import { hourlyRoomFields, NIGHTLY_FIELDS, planFrom } from '../reservations/hourly-booking.js';

// The location details check-in needs.
interface CheckInLocation {
  code: string;
  timezone: string;
  currencyCode: string;
  taxRatePercent: Prisma.Decimal;
  standardCheckOutTime: string;
  requireIdDocumentUpload: boolean;
  /** 24-hour check-in (owner request 2026-12-10): days counted from the arrival time. */
  stayTimingPolicy: 'FIXED_TIMES' | 'TWENTY_FOUR_HOURS';
}

// Travel details printed on the GRC.
interface Travel {
  arrivingFrom: string | null;
  goingTo: string | null;
  purposeOfVisit: string | null;
}

// One stay created by a check-in.
interface IssuedStay {
  stayId: string;
  roomNumber: string;
  grcNumber: string;
}

// What the arrivals list loads per reservation.
const ARRIVAL_INCLUDE = {
  guest: { select: { id: true, fullName: true, phone: true, email: true } },
  location: { select: { currencyCode: true, taxRatePercent: true } },
  rooms: {
    select: { status: true, nightlyRate: true, extraBedRate: true, extraBeds: true, room: { select: { roomNumber: true, roomType: { select: { name: true } } } } },
    orderBy: { room: { roomNumber: 'asc' } },
  },
  payments: { select: { entryType: true, amount: true } },
} satisfies Prisma.ReservationInclude;

// Service holding the check-in rules.
@Injectable()
export class CheckInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly availability: RoomAvailabilityService,
    private readonly reservations: ReservationsService,
    private readonly guests: GuestsService,
  ) {}

  // Lists reservations of the active location whose stay includes today and that have rooms waiting for check-in:
  // confirmed ones, and partly checked-in ones (only their waiting rooms are listed).
  async arrivals(access: ReservationAccess, query: ArrivalsQueryDto): Promise<CheckInArrival[]> {
    const location = await this.location(access);
    const today = dateOnly(todayInTimeZone(location.timezone));
    const search = query.search?.trim();
    const rows = await this.prisma.reservation.findMany({
      where: {
        ...scopeOf(access),
        deletedAt: null,
        OR: [{ status: 'CONFIRMED' }, { status: 'CHECKED_IN', rooms: { some: { status: 'RESERVED' } } }],
        checkInDate: { lte: today },
        checkOutDate: { gt: today },
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { reservationNumber: { contains: search, mode: 'insensitive' } },
                    // One guest join for both (Prisma joined guests twice; 2026-12-23 load test).
                    { guest: { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { phone: { contains: search } }] } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: ARRIVAL_INCLUDE,
      orderBy: [{ checkInDate: 'asc' }, { checkInTime: 'asc' }, { reservationNumber: 'asc' }],
      take: 100,
    });
    return rows.map((row) => {
      const checkInDate = formatDateOnly(row.checkInDate);
      const checkOutDate = formatDateOnly(row.checkOutDate);
      return {
        id: row.id,
        reservationNumber: row.reservationNumber,
        guest: row.guest,
        rooms: row.rooms.filter((r) => r.status === 'RESERVED').map((r) => ({ roomNumber: r.room.roomNumber, roomTypeName: r.room.roomType.name })),
        checkInDate,
        checkOutDate,
        checkInTime: formatTime(row.checkInTime),
        checkOutTime: formatTime(row.checkOutTime),
        adults: row.adults,
        children: row.children,
        source: row.source as CheckInArrival['source'],
        estimate: estimate(billableRooms(row.rooms), nightsBetween(checkInDate, checkOutDate), row.location.taxRatePercent, paidOf(row.payments), row.location.currencyCode),
      };
    });
  }

  // Shows one reservation for check-in, with what (if anything) prevents it now: its status and dates, and each room's
  // availability for the stay with the room required to be empty now (the central availability service decides).
  async preview(access: ReservationAccess, id: string): Promise<CheckInPreview> {
    const reservation = await this.reservations.get(access, id);
    const location = await this.location(access);
    const today = todayInTimeZone(location.timezone);
    const waiting = reservation.rooms.filter((room) => room.status === 'RESERVED');
    const problems = checkInProblems(reservation, today, waiting.length);
    if (problems.length === 0) {
      const query = { checkInDate: reservation.checkInDate, checkOutDate: reservation.checkOutDate, excludeReservationId: id, vacantNow: true } as RoomAvailabilityQueryDto;
      const rooms = await this.availability.search(scopeOf(access), query);
      for (const booked of waiting) {
        const row = rooms.rooms.find((room) => room.id === booked.roomId);
        if (!row) problems.push(`Room ${booked.roomNumber} is no longer in this location.`);
        else if (!row.available) problems.push(`Room ${booked.roomNumber}: ${row.reason}. Change the room on the reservation first.`);
      }
    }
    // The identification itself is fixed on this page (edit the guest), so it is reported but checked again on confirm.
    const guest = await this.prisma.guest.findFirstOrThrow({
      where: { id: reservation.guest.id, businessId: access.businessId },
      select: { idDocumentType: true, idDocumentNumber: true, nationality: true, _count: { select: { documents: { where: { deletedAt: null } } } } },
    });
    return {
      reservation,
      today,
      timezone: location.timezone,
      problems,
      guestIdentity: {
        idDocumentType: guest.idDocumentType,
        idDocumentNumberMasked: maskIdNumber(guest.idDocumentNumber),
        nationality: guest.nationality,
        documentCount: guest._count.documents,
      },
      idRequirement: { uploadRequired: location.requireIdDocumentUpload, canOverride: access.permissions.includes('checkIn.overrideIdDocument') },
      pendingRoomIds: waiting.map((room) => room.id),
    };
  }

  // Checks in a reservation: the chosen waiting rooms (all of them for a single room) each become an in-house stay with
  // its own GRC; other rooms stay reserved for a later check-in.
  async checkInReservation(access: ReservationAccess, id: string, dto: ReservationCheckInDto, actor: AuditActor): Promise<CheckInResult> {
    // Common check-out or 24 hours, as chosen at check-in (owner request 2026-12-18); the location setting otherwise.
    const location = withStayTiming(await this.location(access), dto.stayTiming);
    // Complimentary rooms (owner request 2026-12-18): rate 0, with permission and a reason.
    const free = complimentaryChoice(access, dto);
    const today = todayInTimeZone(location.timezone);
    assertPaymentChoice(dto.payments, dto.noPaymentReceived);
    if (dto.payments?.length) requirePermission(access, 'payments.record', 'You do not have permission to record payments.');
    // With or without GST for the rooms checked in now (owner request 2026-11-29).
    const gst = withoutGstChoice(dto);

    const existing = await this.prisma.reservation.findFirst({
      where: { id, ...scopeOf(access), deletedAt: null },
      include: {
        rooms: { include: { room: { select: { roomNumber: true, capacity: true, maxExtraBeds: true } } }, orderBy: { room: { roomNumber: 'asc' } } },
        guest: { select: { idDocumentType: true, idDocumentNumber: true, _count: { select: { documents: { where: { deletedAt: null } } } } } },
      },
    });
    if (!existing) throw new NotFoundException('Reservation not found.');
    const checkInDate = formatDateOnly(existing.checkInDate);
    const checkOutDate = formatDateOnly(existing.checkOutDate);
    const waiting = existing.rooms.filter((r) => r.status === 'RESERVED');
    const problems = checkInProblems({ status: existing.status, checkInDate, checkOutDate }, today, waiting.length);
    if (problems.length > 0) throw new ConflictException(problems.join(' '));
    const idOverridden = assertIdentity(existing.guest, existing.guest._count.documents, location.requireIdDocumentUpload, {
      reason: dto.idDocumentOverrideReason,
      allowed: access.permissions.includes('checkIn.overrideIdDocument'),
    });
    // The guests not yet placed in a stay (for a later partial check-in), at least one adult (Phase 6.7 fix: a remaining
    // room used to default to the whole party).
    const placed = await this.prisma.stay.aggregate({ where: { reservationRoom: { reservationId: id } }, _sum: { adults: true, children: true } });
    const party = {
      adults: Math.max(1, existing.adults - (placed._sum.adults ?? 0)),
      children: Math.max(0, existing.children - (placed._sum.children ?? 0)),
    };
    const occupancy = splitOccupancy(
      waiting.map((r) => ({ id: r.id, roomNumber: r.room.roomNumber, capacity: r.room.capacity, maxExtraBeds: r.room.maxExtraBeds, extraBeds: r.extraBeds })),
      dto.rooms,
      party,
    );
    const selected = waiting.filter((r) => occupancy.has(r.id));
    // An hourly booking (owner request 2026-12-10) runs its booked hours from the guest's actual arrival; under the
    // 24-hour check-in a nightly guest is due to leave at the time of day they arrive.
    const now = new Date();
    const arrivalTime = timeInTimeZone(location.timezone, now);
    const hourlyRow = selected.find((r) => r.hourly);
    const plan = hourlyRow ? planFrom(now, hourlyRow.bookedHours!, location.timezone) : null;
    const twentyFourHour = location.stayTimingPolicy === 'TWENTY_FOUR_HOURS' && !plan;
    const adults = [...occupancy.values()].reduce((sum, o) => sum + o.adults, 0);
    const children = [...occupancy.values()].reduce((sum, o) => sum + o.children, 0);

    let stays: IssuedStay[] = [];
    try {
      stays = await this.prisma.$transaction(
        async (tx) => {
          // Locks and rechecks the rooms; they must still be sellable, free of other bookings, and empty now.
          const bookable = await this.availability.assertBookable(
            tx,
            scopeOf(access),
            plan
              ? { checkInDate: plan.checkInDate, checkOutDate: plan.checkOutDate, checkInTime: plan.startTime, checkOutTime: plan.endTime, hourly: { startAt: plan.startAt, endAt: plan.endAt }, excludeReservationId: id }
              : { checkInDate, checkOutDate, ...(twentyFourHour ? { checkInTime: arrivalTime, checkOutTime: arrivalTime } : {}), excludeReservationId: id },
            selected.map((r) => ({ roomId: r.roomId, extraBeds: occupancy.get(r.id)!.extraBeds })),
            today,
            { requireVacant: true },
          );
          // A given rate entered at check-in (different from the agreed one) is priced like any agreed rate: against the
          // room's actual rate, needing "billing.rateOverride" and a reason (owner request: actual rate shown, given rate editable).
          const given = new Map<string, ReturnType<typeof priceRoom>>();
          for (const booked of selected) {
            const input = dto.rooms?.find((entry) => entry.reservationRoomId === booked.id);
            if (free || booked.hourly || input?.nightlyRate === undefined || booked.nightlyRate.equals(input.nightlyRate)) continue;
            given.set(booked.id, priceRoom(access, { roomId: booked.roomId, nightlyRate: input.nightlyRate, rateOverrideReason: input.rateOverrideReason }, bookable.get(booked.roomId)!));
          }
          await lockReservation(tx, id);
          const { count } = await tx.reservation.updateMany({
            where: { id, ...scopeOf(access), status: { in: ['CONFIRMED', 'CHECKED_IN'] } },
            data: {
              status: 'CHECKED_IN',
              ...(plan
                ? { checkInTime: timeValue(plan.startTime), checkOutTime: timeValue(plan.endTime) }
                : twentyFourHour
                  ? { checkOutTime: timeValue(arrivalTime) }
                  : dto.checkOutTime !== undefined
                    ? { checkOutTime: timeValue(dto.checkOutTime) }
                    : {}),
              ...(dto.specialRequests !== undefined ? { notes: dto.specialRequests } : {}),
              ...guestTypeFields(dto),
            },
          });
          if (count === 0) throw new ConflictException('This reservation was changed in the meantime. Reload it.');

          // Payments may not exceed what is still outstanding on the estimate (with the extra beds set now).
          const paidBefore = paidOf(await tx.payment.findMany({ where: { reservationId: id }, select: { entryType: true, amount: true } }));
          const checkingIn = new Set(selected.map((r) => r.id));
          const money = estimate(
            billableRooms(existing.rooms).map((r) => ({
              nightlyRate: free && checkingIn.has(r.id) ? new Prisma.Decimal(0) : (given.get(r.id)?.nightlyRate ?? r.nightlyRate),
              extraBedRate: free && checkingIn.has(r.id) ? new Prisma.Decimal(0) : r.extraBedRate,
              extraBeds: occupancy.get(r.id)?.extraBeds ?? r.extraBeds,
              discountPercent: r.discountPercent,
              discountAmount: r.discountAmount,
              taxExempt: checkingIn.has(r.id) ? gst.taxExempt : r.taxExempt,
            })),
            nightsBetween(checkInDate, checkOutDate),
            location.taxRatePercent,
            paidBefore,
            location.currencyCode,
          );
          assertWithinOutstanding(new Prisma.Decimal(money.outstanding), sumPayments(dto.payments), location.currencyCode);

          const guest = await tx.guest.findFirstOrThrow({ where: { id: existing.guestId, businessId: access.businessId } });
          const issued: IssuedStay[] = [];
          for (const booked of selected) {
            const o = occupancy.get(booked.id)!;
            // Only one check-in of a room can win: a repeated (or double-clicked) request finds it no longer reserved.
            const rate = given.get(booked.id);
            const moved = await tx.reservationRoom.updateMany({
              where: { id: booked.id, reservationId: id, status: 'RESERVED' },
              data: {
                status: 'CHECKED_IN',
                extraBeds: o.extraBeds,
                ...gst,
                ...(rate ? { nightlyRate: rate.nightlyRate, rateOverridden: rate.rateOverridden, rateOverrideReason: rate.rateOverrideReason } : {}),
                // The hours start now (the price of the booked hours is unchanged).
                ...(plan && booked.hourly ? { startDate: dateOnly(plan.checkInDate), endDate: dateOnly(plan.checkOutDate), startAt: plan.startAt, endAt: plan.endAt } : {}),
                ...(free ? complimentaryRoomFields(free, booked.hourly) : {}),
              },
            });
            if (moved.count === 0) throw new ConflictException(`Room ${booked.room.roomNumber} was checked in or changed in the meantime. Reload the reservation.`);
            issued.push(
              await this.issueStay(tx, access, location, actor, guest, {
                reservationRoomId: booked.id,
                roomNumber: booked.room.roomNumber,
                expectedCheckOutDate: plan && booked.hourly ? todayInTimeZone(location.timezone, plan.endAt) : checkOutDate,
                ...o,
                travel: travelOf(dto),
                now,
              }),
            );
          }
          await tx.room.updateMany({ where: { id: { in: selected.map((r) => r.roomId) }, ...scopeOf(access) }, data: { occupancyStatus: 'OCCUPIED' } });
          await this.recordPayments(tx, access, id, existing.reservationNumber, location.currencyCode, dto.payments, actor);
          await this.auditCheckIn(tx, access, actor, id, existing.reservationNumber, false, issued, adults, children, dto, {
            idOverridden,
            roomsStillReserved: waiting.length - selected.length,
            ratesChanged: selected.filter((r) => given.has(r.id)).map((r) => r.room.roomNumber),
          });
          return issued;
        },
        { maxWait: 10_000, timeout: 20_000 },
      );
    } catch (error) {
      asConflict(error);
    }
    const detail = await this.reservations.get(access, id);
    return { reservationId: id, reservationNumber: existing.reservationNumber, walkIn: false, stays, estimate: detail.estimate };
  }

  // Checks in a walk-in guest without a reservation: from today (hotel date and time) to the chosen check-out date, in
  // one room picked from the availability search. Creates the reservation (source "Walk-in", already checked in), the
  // stay, and the GRC together, and the guest too when a new one is entered.
  // A group walk-in (owner request 2026-11-19) works the same way with two or more rooms: one walk-in reservation under the
  // group leader, and a stay and GRC for each room with that room's own guests.
  async walkIn(access: ReservationAccess, dto: WalkInCheckInDto, actor: AuditActor): Promise<CheckInResult> {
    if (Boolean(dto.guestId) === Boolean(dto.guest)) throw new BadRequestException(['Choose an existing guest or enter a new guest (one of the two).']);
    if (Boolean(dto.room) === Boolean(dto.rooms)) throw new BadRequestException(['Choose one room, or two or more rooms for a group check-in.']);
    const group = Boolean(dto.rooms);
    // Hourly walk-in (owner request 2026-12-10): one room, from now, no extra beds or group discount.
    if (dto.hourly && group) throw new BadRequestException(['An hourly stay is for one room. Check in each room separately.']);
    if (dto.hourly && dto.discount) throw new BadRequestException(['A discount can only be given on a group check-in.']);
    // Each room with its own guests (a single room takes the walk-in's adults and children).
    const parts = dto.rooms
      ? dto.rooms.map((input) => ({ input, adults: input.adults, children: input.children ?? 0, extraBeds: input.extraBeds ?? 0 }))
      : [{ input: dto.room!, adults: dto.adults ?? 1, children: dto.children ?? 0, extraBeds: dto.room!.extraBeds ?? 0 }];
    if (new Set(parts.map((p) => p.input.roomId)).size !== parts.length) throw new BadRequestException(['Each room can be chosen only once.']);
    const totalAdults = parts.reduce((sum, p) => sum + p.adults, 0);
    const totalChildren = parts.reduce((sum, p) => sum + p.children, 0);
    if (totalAdults > RESERVATION_LIMITS.maxAdults || totalChildren > RESERVATION_LIMITS.maxChildren) {
      throw new BadRequestException([`A check-in can have at most ${RESERVATION_LIMITS.maxAdults} adults and ${RESERVATION_LIMITS.maxChildren} children.`]);
    }
    // Common check-out or 24 hours, as chosen at check-in (owner request 2026-12-18); an hourly stay keeps its hours.
    const location = withStayTiming(await this.location(access), dto.hourly ? undefined : dto.stayTiming);
    // Complimentary rooms (owner request 2026-12-18): rate 0, with permission and a reason; no discount on top.
    const free = complimentaryChoice(access, dto);
    if (free && dto.discount) throw new BadRequestException(['A complimentary stay has no discount.']);
    const now = new Date();
    const today = todayInTimeZone(location.timezone, now);
    const plan = dto.hourly ? planFrom(now, dto.hourly.hours, location.timezone) : null;
    const checkOutDate = plan ? plan.checkOutDate : dto.checkOutDate;
    const nights = assertStayDates(today, checkOutDate, today);
    assertPaymentChoice(dto.payments, dto.noPaymentReceived);
    if (dto.payments?.length) requirePermission(access, 'payments.record', 'You do not have permission to record payments.');
    // With or without GST (owner request 2026-11-29).
    const gst = withoutGstChoice(dto);
    // Group discount (owner request 2026-11-29): group check-ins only, Admins and Managers, within its limits.
    if (dto.discount) {
      if (!group) throw new BadRequestException(['A discount can only be given on a group check-in.']);
      requirePermission(access, 'billing.discount', 'You do not have permission to give discounts.');
      const value = Number(dto.discount.value);
      if (!(value > 0)) throw new BadRequestException(['Enter a discount above 0.']);
      if (dto.discount.type === 'PERCENT' && value > 100) throw new BadRequestException(['A percentage discount can be at most 100%.']);
    }
    const arrivalTime = timeInTimeZone(location.timezone, now);
    // Hourly: the end of the hours; 24-hour check-in: the time of day the guest arrived; otherwise as chosen or standard.
    const departureTime = plan ? plan.endTime : location.stayTimingPolicy === 'TWENTY_FOUR_HOURS' ? arrivalTime : (dto.checkOutTime ?? location.standardCheckOutTime);
    const canOverrideId = access.permissions.includes('checkIn.overrideIdDocument');
    // A new guest has no uploaded ID yet, so the property's upload rule is checked now; an existing guest inside the transaction.
    const newGuestOverride = dto.guest
      ? assertIdentity(
          { idDocumentType: dto.guest.idDocumentType ?? null, idDocumentNumber: dto.guest.idDocumentNumber ?? null },
          0,
          location.requireIdDocumentUpload,
          { reason: dto.idDocumentOverrideReason, allowed: canOverrideId },
        )
      : false;

    let result: { reservationId: string; reservationNumber: string; stays: IssuedStay[] } | undefined;
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          const guestId = dto.guestId
            ? await assertGuest(tx, access, dto.guestId)
            : (await this.guests.createWithin(tx, { ...scopeOf(access), canSeeNotes: access.permissions.includes('guests.notes.view') }, dto.guest!, actor)).id;
          let idOverridden = newGuestOverride;
          if (dto.guestId) {
            const known = await tx.guest.findFirstOrThrow({
              where: { id: guestId, businessId: access.businessId },
              select: { idDocumentType: true, idDocumentNumber: true, _count: { select: { documents: { where: { deletedAt: null } } } } },
            });
            idOverridden = assertIdentity(known, known._count.documents, location.requireIdDocumentUpload, { reason: dto.idDocumentOverrideReason, allowed: canOverrideId });
          }
          // Locks and checks the rooms for tonight onwards; they must also be empty now.
          const rooms = await this.availability.assertBookable(
            tx,
            scopeOf(access),
            { checkInDate: today, checkOutDate, checkInTime: arrivalTime, checkOutTime: departureTime, hourly: plan ? { startAt: plan.startAt, endAt: plan.endAt } : null },
            parts.map((p) => ({ roomId: p.input.roomId, extraBeds: p.extraBeds })),
            today,
            { requireVacant: true },
          );
          if (group) {
            // Each room must sleep its own guests.
            for (const p of parts) {
              const room = rooms.get(p.input.roomId)!;
              const sleeps = room.capacity + p.extraBeds;
              if (p.adults + p.children > sleeps) {
                throw new BadRequestException([`Room ${room.roomNumber} sleeps at most ${sleeps} guest${sleeps === 1 ? '' : 's'} (including extra beds). Add extra beds or move guests to another room.`]);
              }
            }
          } else {
            assertOccupancy(totalAdults, totalChildren, [parts[0]!.input], rooms);
          }
          const priced = parts.map((p) => {
            const room = rooms.get(p.input.roomId)!;
            const hourly = plan ? hourlyRoomFields(room, plan) : null;
            const extraBedRate = free ? new Prisma.Decimal(0) : room.extraBedRate;
            if (free) return { ...p, room, hourly, extraBedRate, price: { nightlyRate: new Prisma.Decimal(0), rateOverridden: true, rateOverrideReason: `Complimentary: ${free.reason}` } };
            return { ...p, room, hourly, extraBedRate, price: hourly ? { nightlyRate: hourly.nightlyRate, rateOverridden: false, rateOverrideReason: null } : priceRoom(access, p.input, room) };
          });
          // Each room's part of a group discount, in cents, from its room nights and extra beds for the stay.
          const bases = priced.map((p) => toCents(p.price.nightlyRate.mul(nights).add(p.extraBedRate.mul(p.extraBeds).mul(nights)).toFixed(2)));
          if (dto.discount?.type === 'FIXED' && toCents(dto.discount.value) > bases.reduce((sum, base) => sum + base, 0)) {
            throw new BadRequestException([`The discount cannot be more than the room charges (${location.currencyCode} ${(bases.reduce((sum, base) => sum + base, 0) / 100).toFixed(2)}).`]);
          }
          const shares = dto.discount ? groupDiscountCents(dto.discount, bases) : priced.map(() => 0);
          const discountTotal = new Prisma.Decimal(shares.reduce((sum, share) => sum + share, 0)).div(100);
          const money = estimate(
            priced.map((p, index) => ({
              nightlyRate: p.price.nightlyRate,
              extraBedRate: p.extraBedRate,
              extraBeds: p.extraBeds,
              discountPercent: dto.discount?.type === 'PERCENT' ? new Prisma.Decimal(dto.discount.value) : null,
              discountAmount: dto.discount?.type === 'FIXED' ? new Prisma.Decimal(shares[index]!).div(100) : null,
              taxExempt: gst.taxExempt,
            })),
            nights,
            location.taxRatePercent,
            new Prisma.Decimal(0),
            location.currencyCode,
          );
          assertWithinOutstanding(new Prisma.Decimal(money.outstanding), sumPayments(dto.payments), location.currencyCode);

          const reservationNumber = (await issueCustomNumber(tx, scopeOf(access).businessId, 'RESERVATION')) ?? formatReservationNumber(location.code, await nextSequenceValue(tx, scopeOf(access), 'RESERVATION'));
          const reservation = await tx.reservation.create({
            data: {
              ...scopeOf(access),
              reservationNumber,
              guestId,
              status: 'CHECKED_IN',
              checkInDate: dateOnly(today),
              checkOutDate: dateOnly(checkOutDate),
              checkInTime: timeValue(arrivalTime),
              checkOutTime: timeValue(departureTime),
              adults: totalAdults,
              children: totalChildren,
              source: 'WALK_IN',
              ...guestTypeFields(dto, 'DIRECT'),
              notes: dto.specialRequests ?? null,
              ...(dto.discount ? { discountType: dto.discount.type, discountValue: dto.discount.value, discountReason: dto.discount.reason } : {}),
              createdByUserId: actor.businessUserId!,
            },
          });
          const allocations: string[] = [];
          for (const [index, p] of priced.entries()) {
            const allocation = await tx.reservationRoom.create({
              data: {
                ...scopeOf(access),
                reservationId: reservation.id,
                roomId: p.room.id,
                startDate: dateOnly(today),
                endDate: dateOnly(checkOutDate),
                status: 'CHECKED_IN',
                extraBeds: p.extraBeds,
                nightlyRate: p.price.nightlyRate,
                extraBedRate: p.extraBedRate,
                rateOverridden: p.price.rateOverridden,
                rateOverrideReason: p.price.rateOverrideReason,
                discountPercent: dto.discount?.type === 'PERCENT' ? dto.discount.value : null,
                discountAmount: dto.discount?.type === 'FIXED' ? new Prisma.Decimal(shares[index]!).div(100) : null,
                ...gst,
                ...(p.hourly ?? NIGHTLY_FIELDS),
                ...(free ? complimentaryRoomFields(free, Boolean(p.hourly)) : {}),
              },
            });
            allocations.push(allocation.id);
          }
          await this.audit.record(
            {
              ...actor,
              ...scopeOf(access),
              action: 'reservation.created',
              entityType: 'Reservation',
              entityId: reservation.id,
              metadata: {
                reservationNumber,
                checkInDate: today,
                checkOutDate,
                nights,
                ...(plan ? { hourly: { startTime: plan.startTime, endTime: plan.endTime, hours: plan.hours } } : {}),
                adults: totalAdults,
                children: totalChildren,
                rooms: priced.map((p) => p.room.roomNumber),
                newGuest: Boolean(dto.guest),
                rateOverridden: priced.some((p) => p.price.rateOverridden),
                walkIn: true,
                ...(group ? { group: true } : {}),
                ...(dto.discount ? { discount: { type: dto.discount.type, value: dto.discount.value, reason: dto.discount.reason, total: discountTotal.toFixed(2) } } : {}),
              },
            },
            tx,
          );
          const guest = await tx.guest.findFirstOrThrow({ where: { id: guestId, businessId: access.businessId } });
          // One stay and GRC per room, with that room's guests.
          const stays: IssuedStay[] = [];
          for (const [index, p] of priced.entries()) {
            stays.push(
              await this.issueStay(tx, access, location, actor, guest, {
                reservationRoomId: allocations[index]!,
                roomNumber: p.room.roomNumber,
                expectedCheckOutDate: plan ? todayInTimeZone(location.timezone, plan.endAt) : checkOutDate,
                adults: p.adults,
                children: p.children,
                extraBeds: p.extraBeds,
                travel: travelOf(dto),
                now,
              }),
            );
            await tx.room.updateMany({ where: { id: p.room.id, ...scopeOf(access) }, data: { occupancyStatus: 'OCCUPIED' } });
          }
          await this.recordPayments(tx, access, reservation.id, reservationNumber, location.currencyCode, dto.payments, actor);
          await this.auditCheckIn(tx, access, actor, reservation.id, reservationNumber, true, stays, totalAdults, totalChildren, dto, { idOverridden, roomsStillReserved: 0 });
          return { reservationId: reservation.id, reservationNumber, stays };
        },
        { maxWait: 10_000, timeout: 30_000 },
      );
    } catch (error) {
      asConflict(error);
    }
    const detail = await this.reservations.get(access, result!.reservationId);
    return { reservationId: result!.reservationId, reservationNumber: result!.reservationNumber, walkIn: true, stays: result!.stays, estimate: detail.estimate };
  }

  // Returns the printable GRCs of a reservation of the active location (one per checked-in room), with the ID number
  // masked and no link to any ID file ("Print with ID proofs" reads the guest's files through the documents API).
  async registrationCards(access: ReservationAccess, reservationId: string): Promise<RegistrationCard[]> {
    const row = await this.prisma.reservation.findFirst({
      where: { id: reservationId, ...scopeOf(access), deletedAt: null },
      include: {
        location: {
          select: {
            name: true,
            code: true,
            address: true,
            phone: true,
            taxNumber: true,
            timezone: true,
            currencyCode: true,
            taxRatePercent: true,
            standardCheckOutTime: true,
            business: { select: { name: true, contactEmail: true, contactPhone: true, logoStorageKey: true, logoUpdatedAt: true } },
          },
        },
        rooms: {
          include: {
            room: { select: { roomNumber: true, floor: { select: { name: true } }, roomType: { select: { name: true } } } },
            stay: { include: { registrationCard: { include: { issuedBy: { select: { name: true } } } } } },
          },
          orderBy: { room: { roomNumber: 'asc' } },
        },
        payments: { orderBy: { receivedAt: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('Reservation not found.');
    const checkInDate = formatDateOnly(row.checkInDate);
    const checkOutDate = formatDateOnly(row.checkOutDate);
    const nights = nightsBetween(checkInDate, checkOutDate);
    const money = estimate(billableRooms(row.rooms), nights, row.location.taxRatePercent, paidOf(row.payments), row.location.currencyCode);
    const cards: RegistrationCard[] = [];
    for (const r of row.rooms) {
      const card = r.stay?.registrationCard;
      if (!r.stay || !card) continue;
      cards.push({
        grcNumber: card.grcNumber,
        issuedAt: card.issuedAt.toISOString(),
        issuedBy: card.issuedBy.name,
        property: {
          businessName: row.location.business.name,
          locationName: row.location.name,
          locationCode: row.location.code,
          address: row.location.address,
          // Printed like the checkout invoice (owner request 2026-12-22): the business's phone when the location has none,
          // its email, the location's tax number, and the business logo.
          phone: row.location.phone ?? row.location.business.contactPhone,
          email: row.location.business.contactEmail,
          taxNumber: row.location.taxNumber,
          logoUpdatedAt: row.location.business.logoStorageKey ? (row.location.business.logoUpdatedAt?.toISOString() ?? null) : null,
          timezone: row.location.timezone,
        },
        reservation: { id: row.id, reservationNumber: row.reservationNumber, source: row.source as RegistrationCard['reservation']['source'], walkIn: row.source === 'WALK_IN' },
        guest: {
          id: row.guestId,
          fullName: card.guestFullName,
          phone: card.phone,
          email: card.email,
          address: card.address,
          nationality: card.nationality,
          idDocumentType: card.idDocumentType,
          idDocumentNumberMasked: maskIdNumber(card.idDocumentNumber),
        },
        room: { roomNumber: r.room.roomNumber, roomTypeName: r.room.roomType.name, floorName: r.room.floor?.name ?? null },
        stay: {
          id: r.stay.id,
          checkedInAt: r.stay.checkedInAt.toISOString(),
          expectedCheckOutDate: formatDateOnly(r.stay.expectedCheckOutDate),
          expectedCheckOutTime: formatTime(row.checkOutTime) ?? row.location.standardCheckOutTime,
          checkedOutAt: r.stay.checkedOutAt?.toISOString() ?? null,
          adults: r.stay.adults,
          children: r.stay.children,
          extraBeds: r.stay.extraBeds,
          nights,
        },
        travel: { arrivingFrom: card.arrivingFrom, goingTo: card.goingTo, purposeOfVisit: card.purposeOfVisit, guestGstin: card.guestGstin, companyName: card.guestCompanyName, companyAddress: card.guestCompanyAddress },
        roomCharges: { nightlyRate: r.nightlyRate.toFixed(2), extraBedRate: r.extraBedRate.toFixed(2), amount: roomAmount(r, nights).toFixed(2) },
        estimate: money,
        payments: row.payments.map((p) => ({ method: p.method, amount: (p.entryType === 'PAYMENT' ? p.amount : p.amount.neg()).toFixed(2), reference: p.reference, receivedAt: p.receivedAt.toISOString() })),
        roomsOnReservation: billableRooms(row.rooms).length,
      });
    }
    if (cards.length === 0) throw new NotFoundException('This reservation has no registration card yet. Check the guest in first.');
    return cards;
  }

  // Creates one in-house stay and its GRC (guest details copied as they are at check-in; the number comes from the
  // business's GRC numbering, standard or custom, taken atomically so two check-ins at the same moment never share one).
  private async issueStay(
    tx: Prisma.TransactionClient,
    access: ReservationAccess,
    location: CheckInLocation,
    actor: AuditActor,
    guest: Prisma.GuestGetPayload<object>,
    stay: { reservationRoomId: string; roomNumber: string; expectedCheckOutDate: string; adults: number; children: number; extraBeds: number; travel: Travel; now?: Date },
  ): Promise<IssuedStay> {
    const now = stay.now ?? new Date();
    const created = await tx.stay.create({
      data: {
        ...scopeOf(access),
        reservationRoomId: stay.reservationRoomId,
        checkedInAt: now,
        checkedInByUserId: actor.businessUserId!,
        expectedCheckOutDate: dateOnly(stay.expectedCheckOutDate),
        // Under the 24-hour check-in, this guest's days run from now (kept even if the setting changes later).
        twentyFourHour: location.stayTimingPolicy === 'TWENTY_FOUR_HOURS',
        adults: stay.adults,
        children: stay.children,
        extraBeds: stay.extraBeds,
      },
    });
    // "CCBLR-2026-2027/1" (standard: location code, financial year, running number) or the business's own format such as
    // "GRC-00045" (owner request 2026-12-11).
    const grcNumber = await issueGrcNumber(tx, access.businessId, location);
    await tx.guestRegistrationCard.create({
      data: {
        ...scopeOf(access),
        stayId: created.id,
        guestId: guest.id,
        grcNumber,
        guestFullName: guest.fullName,
        nationality: guest.nationality,
        idDocumentType: guest.idDocumentType,
        idDocumentNumber: guest.idDocumentNumber,
        address: addressLine([guest.addressLine, guest.city, guest.state, guest.postalCode, guest.country]),
        phone: guest.phone,
        email: guest.email,
        // The guest's GST number as it is now (entered on the guest form; owner request 2026-12-18).
        guestGstin: guest.gstin,
        guestCompanyName: guest.companyName,
        guestCompanyAddress: guest.companyAddress,
        ...stay.travel,
        adults: stay.adults,
        children: stay.children,
        issuedAt: now,
        issuedByUserId: actor.businessUserId!,
      },
    });
    return { stayId: created.id, roomNumber: stay.roomNumber, grcNumber };
  }

  // Records each payment actually received at check-in (nothing when "No payment received" was chosen).
  private async recordPayments(
    tx: Prisma.TransactionClient,
    access: ReservationAccess,
    reservationId: string,
    reservationNumber: string,
    currencyCode: string,
    payments: CheckInPaymentDto[] | undefined,
    actor: AuditActor,
  ): Promise<void> {
    for (const payment of payments ?? []) {
      const dto = { amount: payment.amount, method: payment.method, reference: payment.reference ?? null } as RecordPaymentDto;
      await this.reservations.recordPaymentWithin(tx, access, reservationId, reservationNumber, currencyCode, dto, actor, true);
    }
  }

  // Writes the check-in audit entry: numbers, rooms, counts, and amounts only (never guest names, contacts, or ID details).
  private async auditCheckIn(
    tx: Prisma.TransactionClient,
    access: ReservationAccess,
    actor: AuditActor,
    reservationId: string,
    reservationNumber: string,
    walkIn: boolean,
    stays: IssuedStay[],
    adults: number,
    children: number,
    dto: {
      payments?: CheckInPaymentDto[];
      noPaymentReceived?: boolean;
      idDocumentOverrideReason?: string | null;
      withoutGst?: boolean;
      withoutGstReason?: string | null;
      stayTiming?: string;
      complimentary?: boolean;
      complimentaryReason?: string | null;
      guestType?: string;
    },
    extra: { idOverridden: boolean; roomsStillReserved: number; ratesChanged?: string[] },
  ): Promise<void> {
    await this.audit.record(
      {
        ...actor,
        ...scopeOf(access),
        action: 'reservation.checked_in',
        entityType: 'Reservation',
        entityId: reservationId,
        metadata: {
          reservationNumber,
          walkIn,
          rooms: stays.map((s) => s.roomNumber),
          grcNumbers: stays.map((s) => s.grcNumber),
          stayIds: stays.map((s) => s.stayId),
          adults,
          children,
          paymentsRecorded: dto.payments?.length ?? 0,
          amountReceived: sumPayments(dto.payments).toFixed(2),
          noPaymentReceived: dto.noPaymentReceived === true,
          roomsStillReserved: extra.roomsStillReserved,
          ...(extra.ratesChanged?.length ? { ratesChanged: extra.ratesChanged } : {}),
          ...(extra.idOverridden ? { idDocumentOverride: true, idDocumentOverrideReason: dto.idDocumentOverrideReason } : {}),
          ...(dto.withoutGst ? { withoutGst: true, withoutGstReason: dto.withoutGstReason } : {}),
          ...(dto.stayTiming ? { stayTiming: dto.stayTiming } : {}),
          ...(dto.complimentary ? { complimentary: true, complimentaryReason: dto.complimentaryReason } : {}),
          ...(dto.guestType ? { guestType: dto.guestType } : {}),
        },
      },
      tx,
    );
  }

  // The active location's settings (code, time zone, currency, tax).
  private async location(access: ReservationAccess): Promise<CheckInLocation> {
    const location = await this.prisma.location.findFirst({
      where: { id: access.locationId, businessId: access.businessId },
      select: { code: true, timezone: true, currencyCode: true, taxRatePercent: true, standardCheckOutTime: true, requireIdDocumentUpload: true, stayTimingPolicy: true },
    });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }
}

// The travel details sent with a check-in.
function travelOf(dto: { arrivingFrom?: string | null; goingTo?: string | null; purposeOfVisit?: string | null }): Travel {
  return { arrivingFrom: dto.arrivingFrom ?? null, goingTo: dto.goingTo ?? null, purposeOfVisit: dto.purposeOfVisit ?? null };
}
