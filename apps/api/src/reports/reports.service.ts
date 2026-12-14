// Basic reports of one location (owner request 2026-11-16): occupancy, room revenue, arrivals, payments, and bills for a
// range of hotel dates, read live and limited to the user's business and active location.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PAYMENT_METHODS, REPORT_MAX_DAYS, type AccountRole, type PaymentMethod, type ReportDay, type ReportSummary, type StaffPerformance, type StaffPerformanceRow } from '@hms/shared';
import { creditFor, hoursWithin, splitCents, type DutyShift } from './staff-credit.js';
import { dateOnly, formatDateOnly, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import type { PropertyScope } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DAY_MS = 86_400_000;

// Returns the hotel date "days" after the given one.
const addDays = (date: string, days: number) => formatDateOnly(new Date(dateOnly(date).getTime() + days * DAY_MS));

// Money is added up in whole cents, so the totals never pick up floating-point dust.
const cents = (value: { toString(): string }) => Math.round(Number(value.toString()) * 100);
const amount = (value: number) => (value / 100).toFixed(2);

// Service that builds the report.
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  // Returns the report of the active location for the range (default: this month up to today at the hotel).
  async summary(scope: PropertyScope, query: { from?: string; to?: string }): Promise<ReportSummary> {
    const location = await this.prisma.location.findFirst({
      where: { id: scope.locationId, businessId: scope.businessId },
      select: { id: true, name: true, currencyCode: true, timezone: true },
    });
    if (!location) throw new NotFoundException('Location not found.');
    const to = query.to ?? todayInTimeZone(location.timezone);
    const from = query.from ?? `${to.slice(0, 7)}-01`;
    const days = Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / DAY_MS) + 1;
    if (days < 1) throw new BadRequestException('The first day must not be after the last day.');
    if (days > REPORT_MAX_DAYS) throw new BadRequestException(`A report can cover at most ${REPORT_MAX_DAYS} days.`);

    const first = dateOnly(from);
    const afterLast = dateOnly(addDays(to, 1));
    // Payments and bills carry exact moments: the range starts and ends at midnight hotel time.
    const startMoment = zonedDateTime(from, '00:00', location.timezone);
    const endMoment = zonedDateTime(addDays(to, 1), '00:00', location.timezone);
    const booked = { in: ['RESERVED' as const, 'CHECKED_IN' as const, 'CHECKED_OUT' as const] };

    const [rooms, bookings, reservations, payments, finalized, outstanding, credited, checkedOut, dayBills] = await this.prisma.$transaction([
      this.prisma.room.count({ where: { ...scope, operationalStatus: { not: 'INACTIVE' } } }),
      // Booked rooms with at least one night in the range.
      this.prisma.reservationRoom.findMany({
        where: { ...scope, status: booked, startDate: { lt: afterLast }, endDate: { gt: first }, reservation: { deletedAt: null } },
        select: { startDate: true, endDate: true, nightlyRate: true, extraBeds: true, extraBedRate: true, room: { select: { roomType: { select: { name: true } } } } },
      }),
      // Bookings arriving or due to leave in the range.
      this.prisma.reservation.findMany({
        where: { ...scope, deletedAt: null, OR: [{ checkInDate: { gte: first, lt: afterLast } }, { checkOutDate: { gte: first, lt: afterLast } }] },
        select: { status: true, checkInDate: true, checkOutDate: true, adults: true, children: true },
      }),
      this.prisma.payment.findMany({
        where: { ...scope, receivedAt: { gte: startMoment, lt: endMoment }, reservation: { deletedAt: null } },
        select: { entryType: true, method: true, amount: true, receivedAt: true, isAdvance: true, reversesPayment: { select: { isAdvance: true } } },
      }),
      this.prisma.bill.aggregate({ where: { ...scope, status: 'FINALIZED', finalizedAt: { gte: startMoment, lt: endMoment }, stay: { reservationRoom: { reservation: { deletedAt: null } } } }, _count: { _all: true }, _sum: { grandTotal: true } }),
      this.prisma.bill.aggregate({ where: { ...scope, status: 'FINALIZED', balanceDue: { gt: 0 }, stay: { reservationRoom: { reservation: { deletedAt: null } } } }, _count: { _all: true }, _sum: { balanceDue: true } }),
      // Credit notes issued in the range (owner request 2026-12-02).
      this.prisma.creditNote.aggregate({ where: { ...scope, createdAt: { gte: startMoment, lt: endMoment }, bill: { stay: { reservationRoom: { reservation: { deletedAt: null } } } } }, _count: { _all: true }, _sum: { amount: true } }),
      // Rooms checked out, and the bills made, in the range (owner request 2026-12-14: the day table matches the
      // Checked-out list).
      this.prisma.stay.findMany({ where: { ...scope, checkedOutAt: { gte: startMoment, lt: endMoment }, reservationRoom: { reservation: { deletedAt: null } } }, select: { checkedOutAt: true } }),
      this.prisma.bill.findMany({ where: { ...scope, status: 'FINALIZED', finalizedAt: { gte: startMoment, lt: endMoment }, stay: { reservationRoom: { reservation: { deletedAt: null } } } }, select: { finalizedAt: true, grandTotal: true } }),
    ]);

    const daily = new Map<string, ReportDay & { paymentCents: number; billCents: number; advanceCents: number; refundCents: number }>();
    for (let index = 0; index < days; index += 1) {
      const date = addDays(from, index);
      daily.set(date, { date, arrivals: 0, departures: 0, occupiedRooms: 0, payments: '0.00', paymentCents: 0, bills: '0.00', billCents: 0, advances: '0.00', advanceCents: 0, refunds: '0.00', refundCents: 0 });
    }

    // Booked nights, room revenue, and the rooms occupied each night.
    let soldRoomNights = 0;
    let revenueCents = 0;
    const byType = new Map<string, { roomNights: number; revenueCents: number }>();
    for (const booking of bookings) {
      const start = Math.max(booking.startDate.getTime(), first.getTime());
      const end = Math.min(booking.endDate.getTime(), afterLast.getTime());
      const nights = Math.round((end - start) / DAY_MS);
      if (nights <= 0) continue;
      const nightly = cents(booking.nightlyRate) + booking.extraBeds * cents(booking.extraBedRate);
      soldRoomNights += nights;
      revenueCents += nights * nightly;
      const type = byType.get(booking.room.roomType.name) ?? { roomNights: 0, revenueCents: 0 };
      type.roomNights += nights;
      type.revenueCents += nights * nightly;
      byType.set(booking.room.roomType.name, type);
      for (let night = start; night < end; night += DAY_MS) {
        const day = daily.get(formatDateOnly(new Date(night)));
        if (day) day.occupiedRooms += 1;
      }
    }

    // Arrivals by what happened to them, and the arrivals of each day.
    const counts = { arrivals: 0, confirmed: 0, checkedIn: 0, checkedOut: 0, cancelled: 0, noShow: 0, guests: 0 };
    for (const reservation of reservations) {
      const kept = reservation.status !== 'CANCELLED' && reservation.status !== 'NO_SHOW';
      const arrival = daily.get(formatDateOnly(reservation.checkInDate));
      if (arrival) {
        counts.arrivals += 1;
        if (reservation.status === 'CONFIRMED') counts.confirmed += 1;
        else if (reservation.status === 'CHECKED_IN') counts.checkedIn += 1;
        else if (reservation.status === 'CHECKED_OUT') counts.checkedOut += 1;
        else if (reservation.status === 'CANCELLED') counts.cancelled += 1;
        else counts.noShow += 1;
        if (kept) {
          arrival.arrivals += 1;
          counts.guests += reservation.adults + reservation.children;
        }
      }
    }
    // Rooms checked out and bills made each day, by the hotel's own date.
    for (const stay of checkedOut) {
      const day = daily.get(todayInTimeZone(location.timezone, stay.checkedOutAt!));
      if (day) day.departures += 1;
    }
    for (const bill of dayBills) {
      const day = bill.finalizedAt ? daily.get(todayInTimeZone(location.timezone, bill.finalizedAt)) : undefined;
      if (day) day.billCents += cents(bill.grandTotal);
    }

    // Payments less reversals and refunds, per method and per day; reversals and refunds also on their own (owner request
    // 2026-12-02).
    const methods = new Map<PaymentMethod, { cents: number; count: number }>(PAYMENT_METHODS.map((method) => [method, { cents: 0, count: 0 }]));
    let paymentCents = 0;
    let paymentCount = 0;
    let reversalCents = 0;
    let refundCents = 0;
    for (const payment of payments) {
      const signed = payment.entryType === 'PAYMENT' ? cents(payment.amount) : -cents(payment.amount);
      if (payment.entryType === 'REVERSAL') reversalCents += cents(payment.amount);
      if (payment.entryType === 'REFUND') refundCents += cents(payment.amount);
      paymentCents += signed;
      const method = methods.get(payment.method)!;
      method.cents += signed;
      if (payment.entryType === 'PAYMENT') {
        method.count += 1;
        paymentCount += 1;
      }
      const day = daily.get(todayInTimeZone(location.timezone, payment.receivedAt));
      if (day) {
        day.paymentCents += signed;
        // Advances (and their reversals) and refunds of the day, shown on their own (owner request 2026-12-14).
        if (payment.entryType === 'PAYMENT' && payment.isAdvance) day.advanceCents += cents(payment.amount);
        if (payment.entryType === 'REVERSAL' && payment.reversesPayment?.isAdvance) day.advanceCents -= cents(payment.amount);
        if (payment.entryType === 'REFUND') day.refundCents += cents(payment.amount);
      }
    }

    const availableRoomNights = rooms * days;
    return {
      location,
      from,
      to,
      days,
      occupancy: {
        rooms,
        availableRoomNights,
        soldRoomNights,
        occupancyPercent: availableRoomNights ? Math.round((soldRoomNights / availableRoomNights) * 1000) / 10 : 0,
        roomRevenue: amount(revenueCents),
        averageDailyRate: amount(soldRoomNights ? Math.round(revenueCents / soldRoomNights) : 0),
        revPar: amount(availableRoomNights ? Math.round(revenueCents / availableRoomNights) : 0),
      },
      reservations: counts,
      payments: {
        total: amount(paymentCents),
        count: paymentCount,
        byMethod: [...methods].filter(([, value]) => value.count || value.cents).map(([method, value]) => ({ method, amount: amount(value.cents), count: value.count })),
        reversals: amount(reversalCents),
        refunds: amount(refundCents),
      },
      bills: {
        finalized: finalized._count._all,
        billed: amount(cents(finalized._sum.grandTotal ?? 0)),
        outstandingCount: outstanding._count._all,
        outstanding: amount(cents(outstanding._sum.balanceDue ?? 0)),
        creditNotes: credited._count._all,
        credited: amount(cents(credited._sum.amount ?? 0)),
      },
      roomTypes: [...byType]
        .map(([name, value]) => ({ name, roomNights: value.roomNights, revenue: amount(value.revenueCents) }))
        .sort((a, b) => b.roomNights - a.roomNights || a.name.localeCompare(b.name)),
      daily: [...daily.values()].map(({ paymentCents: dayCents, billCents, advanceCents, refundCents: dayRefunds, ...day }) => ({ ...day, payments: amount(dayCents), bills: amount(billCents), advances: amount(advanceCents), refunds: amount(dayRefunds) })),
    };
  }

  // Staff Performance (owner request 2026-11-29): who collected the most and did the most check-ins in the range, crediting
  // each payment and check-in to the staff on duty at that moment by their attendance (rules in staff-credit.ts).
  async staffPerformance(scope: PropertyScope, query: { from?: string; to?: string }, now = new Date()): Promise<StaffPerformance> {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { currencyCode: true, timezone: true } });
    if (!location) throw new NotFoundException('Location not found.');
    const to = query.to ?? todayInTimeZone(location.timezone);
    const from = query.from ?? `${to.slice(0, 7)}-01`;
    const days = Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / DAY_MS) + 1;
    if (days < 1) throw new BadRequestException('The first day must not be after the last day.');
    if (days > REPORT_MAX_DAYS) throw new BadRequestException(`A report can cover at most ${REPORT_MAX_DAYS} days.`);
    const startMoment = zonedDateTime(from, '00:00', location.timezone);
    const endMoment = zonedDateTime(addDays(to, 1), '00:00', location.timezone);

    const [attendance, payments, stays] = await Promise.all([
      // Every attendance record that overlaps the range at this location.
      this.prisma.attendanceRecord.findMany({
        where: { ...scope, checkInAt: { lt: endMoment }, OR: [{ checkOutAt: null }, { checkOutAt: { gt: startMoment } }] },
        select: { userId: true, checkInAt: true, checkOutAt: true, user: { select: { name: true, role: true } } },
      }),
      // Payments received in the range (bookings not deleted), with any reversal of them.
      this.prisma.payment.findMany({
        where: { ...scope, entryType: 'PAYMENT', receivedAt: { gte: startMoment, lt: endMoment }, reservation: { deletedAt: null } },
        select: { id: true, amount: true, receivedAt: true, recordedByUserId: true, reversedBy: { select: { amount: true } } },
      }),
      // Check-ins in the range (bookings not deleted).
      this.prisma.stay.findMany({
        where: { ...scope, checkedInAt: { gte: startMoment, lt: endMoment }, reservationRoom: { reservation: { deletedAt: null } } },
        select: { checkedInAt: true, checkedInByUserId: true },
      }),
    ]);

    const shifts: DutyShift[] = attendance.map((row) => ({ userId: row.userId, start: row.checkInAt.getTime(), end: row.checkOutAt?.getTime() ?? null, frontDesk: row.user.role === 'MANAGER' || row.user.role === 'RECEPTIONIST' }));
    const people = new Map<string, { name: string; role: AccountRole; cents: number; payments: number; checkIns: number; hours: number }>();
    const person = (userId: string, name: string, role: AccountRole) => {
      if (!people.has(userId)) people.set(userId, { name, role, cents: 0, payments: 0, checkIns: 0, hours: 0 });
      return people.get(userId)!;
    };
    for (const row of attendance) person(row.userId, row.user.name, row.user.role as AccountRole).hours += hoursWithin({ userId: row.userId, start: row.checkInAt.getTime(), end: row.checkOutAt?.getTime() ?? null, frontDesk: false }, startMoment.getTime(), endMoment.getTime(), now.getTime());

    let notOnDutyCents = 0;
    let notOnDutyPayments = 0;
    let notOnDutyCheckIns = 0;
    let totalCents = 0;
    for (const payment of payments) {
      const net = cents(payment.amount) - (payment.reversedBy ? cents(payment.reversedBy.amount) : 0);
      totalCents += net;
      const shares = creditFor(shifts, payment.receivedAt.getTime(), payment.recordedByUserId);
      if (shares.length === 0) {
        notOnDutyCents += net;
        notOnDutyPayments += 1;
        continue;
      }
      const split = splitCents(net, shares);
      for (const share of shares) {
        const p = people.get(share.userId)!;
        p.cents += split.get(share.userId) ?? 0;
        p.payments += share.share;
      }
    }
    for (const stay of stays) {
      const shares = creditFor(shifts, stay.checkedInAt.getTime(), stay.checkedInByUserId);
      if (shares.length === 0) {
        notOnDutyCheckIns += 1;
        continue;
      }
      for (const share of shares) people.get(share.userId)!.checkIns += share.share;
    }

    const round = (value: number) => Math.round(value * 100) / 100;
    const staff: StaffPerformanceRow[] = [...people.entries()]
      .map(([userId, p]) => ({ userId, name: p.name, role: p.role, amountCollected: amount(p.cents), payments: round(p.payments), checkIns: round(p.checkIns), hoursOnDuty: round(p.hours) }))
      .sort((a, b) => Number(b.amountCollected) - Number(a.amountCollected) || b.checkIns - a.checkIns || a.name.localeCompare(b.name));
    const topCents = Math.max(0, ...[...people.values()].map((p) => p.cents));
    const topCount = Math.max(0, ...[...people.values()].map((p) => round(p.checkIns)));
    return {
      from,
      to,
      currencyCode: location.currencyCode,
      staff,
      topCollector: topCents > 0 ? { names: [...people.values()].filter((p) => p.cents === topCents).map((p) => p.name).sort(), amount: amount(topCents) } : null,
      topCheckIns: topCount > 0 ? { names: [...people.values()].filter((p) => round(p.checkIns) === topCount).map((p) => p.name).sort(), count: topCount } : null,
      notOnDuty: { amount: amount(notOnDutyCents), payments: notOnDutyPayments, checkIns: notOnDutyCheckIns },
      totals: { amount: amount(totalCents), payments: payments.length, checkIns: stays.length },
    };
  }
}
