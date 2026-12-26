// Arrival reminders for advance bookings (owner request 2026-12-09: "for advance booking popup notifications 2 days before
// check-in and click to send WhatsApp reminders to that guest whatsapp"), always for the session's active location.
// - Due: a confirmed, not deleted booking whose check-in date is 1 or 2 days after today at the hotel, and whose reminder
//   has not been sent yet. On the check-in day itself it is an arrival, not a reminder.
// - Staff open WhatsApp with the prepared message (they send it; CloudMyHotel sends nothing); the booking is then marked as
//   reminded (arrivalReminderSentAt), which takes it off the list. Audited without the message.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ARRIVAL_REMINDER_DAYS, propertyLabel, type ArrivalReminder, type ArrivalReminders } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// What the list reads about a booking.
const REMINDER_INCLUDE = {
  guest: { select: { fullName: true, phone: true } },
  rooms: { select: { room: { select: { roomNumber: true, roomType: { select: { name: true } } } } }, orderBy: { room: { roomNumber: 'asc' } } },
} satisfies Prisma.ReservationInclude;
type ReminderRow = Prisma.ReservationGetPayload<{ include: typeof REMINDER_INCLUDE }>;

const DAY_MS = 86_400_000;

// "YYYY-MM-DD" plus a number of days.
function addDays(value: string, days: number): string {
  return formatDateOnly(new Date(dateOnly(value).getTime() + days * DAY_MS));
}

@Injectable()
export class ArrivalRemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The bookings due for their arrival reminder, nearest check-in first, at most 50.
  async list(scope: PropertyScope): Promise<ArrivalReminders> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const where = dueWhere(scope, today);
    const [rows, total] = await Promise.all([
      this.prisma.reservation.findMany({ where, include: REMINDER_INCLUDE, orderBy: [{ checkInDate: 'asc' }, { checkInTime: 'asc' }, { reservationNumber: 'asc' }], take: 50 }),
      this.prisma.reservation.count({ where }),
    ]);
    return { items: rows.map((row) => toReminder(row, today)), total, hotelName: propertyLabel(location.business.name, location.name), hotelPhone: location.phone };
  }

  // Marks the booking's reminder as sent (WhatsApp was opened with it). 404 for another location's booking; 409 when it
  // is no longer due (already reminded, cancelled, checked in, or outside the 2 days).
  async markSent(scope: PropertyScope, reservationId: string, actor: AuditActor): Promise<void> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const existing = await this.prisma.reservation.findFirst({ where: { id: reservationId, ...scope, deletedAt: null }, select: { id: true } });
    if (!existing) throw new NotFoundException('Reservation not found.');
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reservation.updateMany({ where: { ...dueWhere(scope, today), id: reservationId }, data: { arrivalReminderSentAt: new Date() } });
      if (count === 0) throw new ConflictException('This booking is not due for an arrival reminder (it was already sent, or the booking changed).');
      await this.audit.record({ ...actor, ...scope, action: 'reservation.arrival_reminder_sent', entityType: 'Reservation', entityId: reservationId, metadata: { channel: 'WHATSAPP' } }, tx);
    });
  }

  // The active location's name, phone, and time zone.
  private async location(scope: PropertyScope) {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { name: true, phone: true, timezone: true, business: { select: { name: true } } } });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }
}

// Confirmed bookings checking in 1 to ARRIVAL_REMINDER_DAYS days after today, not reminded yet.
function dueWhere(scope: PropertyScope, today: string): Prisma.ReservationWhereInput {
  return {
    ...scope,
    deletedAt: null,
    status: 'CONFIRMED',
    arrivalReminderSentAt: null,
    checkInDate: { gte: dateOnly(addDays(today, 1)), lte: dateOnly(addDays(today, ARRIVAL_REMINDER_DAYS)) },
  };
}

// Converts a row into the list item.
function toReminder(row: ReminderRow, today: string): ArrivalReminder {
  const checkInDate = formatDateOnly(row.checkInDate);
  return {
    reservationId: row.id,
    reservationNumber: row.reservationNumber,
    guestName: row.guest.fullName,
    phone: row.guest.phone,
    checkInDate,
    checkOutDate: formatDateOnly(row.checkOutDate),
    checkInTime: row.checkInTime ? row.checkInTime.toISOString().slice(11, 16) : null,
    daysToCheckIn: Math.round((dateOnly(checkInDate).getTime() - dateOnly(today).getTime()) / DAY_MS),
    rooms: row.rooms.map(({ room }) => `${room.roomNumber} (${room.roomType.name})`),
    adults: row.adults,
    children: row.children,
  };
}
