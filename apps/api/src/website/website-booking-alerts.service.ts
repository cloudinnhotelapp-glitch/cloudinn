// Staff alert for new website bookings (owner request 2026-12-21: an alert for staff when a website booking comes in),
// always for the session's active location.
// - New: a confirmed, not deleted reservation a visitor made on the hotel website, whose stay is not over, until a staff
//   member marks it as seen. Cancelled and checked-in bookings leave the list by themselves.
// - Both facts are read from the audit log (written by the website booking and by "Mark as seen"), so no table was added.
//   A reservation that staff typed in with the source "Website" has no such entry and never alerts.
import { Injectable, NotFoundException } from '@nestjs/common';
import type { NewWebsiteBooking, NewWebsiteBookings } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SEEN = 'reservation.website_booking_seen';
// The panel lists at most this many; the count covers them all.
const LIST_LIMIT = 50;

@Injectable()
export class WebsiteBookingAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The website bookings nobody has marked as seen yet, newest first.
  async list(scope: PropertyScope): Promise<NewWebsiteBookings> {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true } });
    if (!location) throw new NotFoundException('Location not found.');
    const upcoming = await this.prisma.reservation.findMany({
      where: { ...scope, source: 'WEBSITE', status: 'CONFIRMED', deletedAt: null, checkOutDate: { gte: dateOnly(todayInTimeZone(location.timezone)) } },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    if (upcoming.length === 0) return { items: [], total: 0 };
    const entries = await this.prisma.auditLog.findMany({
      where: {
        ...scope,
        entityType: 'Reservation',
        entityId: { in: upcoming.map((row) => row.id) },
        OR: [{ action: SEEN }, { action: 'reservation.created', actorType: 'SYSTEM' }],
      },
      select: { entityId: true, action: true },
    });
    const seen = new Set(entries.filter((entry) => entry.action === SEEN).map((entry) => entry.entityId));
    const byVisitor = new Set(entries.filter((entry) => entry.action !== SEEN).map((entry) => entry.entityId));
    const fresh = upcoming.map((row) => row.id).filter((id) => byVisitor.has(id) && !seen.has(id));
    const rows = await this.prisma.reservation.findMany({
      where: { ...scope, id: { in: fresh.slice(0, LIST_LIMIT) } },
      select: {
        id: true,
        reservationNumber: true,
        checkInDate: true,
        checkOutDate: true,
        createdAt: true,
        guest: { select: { fullName: true, phone: true } },
        rooms: { select: { room: { select: { roomNumber: true, roomType: { select: { name: true } } } } }, orderBy: { room: { roomNumber: 'asc' } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const items = rows.map(
      (row): NewWebsiteBooking => ({
        reservationId: row.id,
        reservationNumber: row.reservationNumber,
        guestName: row.guest.fullName,
        phone: row.guest.phone,
        checkInDate: formatDateOnly(row.checkInDate),
        checkOutDate: formatDateOnly(row.checkOutDate),
        rooms: row.rooms.map(({ room }) => `${room.roomNumber} (${room.roomType.name})`),
        bookedAt: row.createdAt.toISOString(),
      }),
    );
    return { items, total: fresh.length };
  }

  // Takes a booking off every staff member's list. Marking it again changes nothing; another location's booking is 404.
  async markSeen(scope: PropertyScope, reservationId: string, actor: AuditActor): Promise<void> {
    const booking = await this.prisma.reservation.findFirst({ where: { id: reservationId, ...scope, source: 'WEBSITE', deletedAt: null }, select: { id: true } });
    if (!booking) throw new NotFoundException('Reservation not found.');
    const already = await this.prisma.auditLog.findFirst({ where: { ...scope, entityType: 'Reservation', entityId: reservationId, action: SEEN }, select: { id: true } });
    if (already) return;
    await this.audit.record({ ...actor, ...scope, action: SEEN, entityType: 'Reservation', entityId: reservationId });
  }
}
