// The central inventory as the Channel Manager sees it (owner request 2026-12-18). Nothing here keeps a second copy of
// availability: every answer is read from the rooms and from reservation_rooms, the one table where every booking from
// every channel holds its room (guarded by the reservation_rooms_no_overlap exclusion constraint).
// - overview: each room's state on one night (available, booked, occupied, cleaning, maintenance, inactive) by pool;
// - onlineAvailability: free ONLINE rooms per room type and night, which is exactly what channels are sent;
// - moveRooms: moves rooms between the online and direct pools. It never changes or cancels a booking: a booked room
//   stays booked for its nights whichever pool it is in.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ChannelOverview, ChannelPoolCounts, ChannelRoom, ChannelRoomState, OnlineAvailability, RoomSalesPool } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { unbookableReason } from '../availability/availability-rules.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays, nightsBetween } from '../reservations/reservation-rules.js';
import { countFreeByNight, type OnlineRoomHold } from './channel-rules.js';

export interface InventoryScope {
  businessId: string;
  locationId: string;
}

type Db = Pick<Prisma.TransactionClient, 'room' | 'reservationRoom' | 'stay' | 'roomType' | 'location'>;

const HOLDING = ['RESERVED', 'CHECKED_IN'] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const ROOM_SELECT = {
  id: true,
  roomNumber: true,
  salesPool: true,
  operationalStatus: true,
  occupancyStatus: true,
  housekeepingStatus: true,
  roomType: { select: { id: true, name: true, isActive: true } },
  floor: { select: { name: true, isActive: true } },
} satisfies Prisma.RoomSelect;

@Injectable()
export class ChannelInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Every room of the location with its state on `date` (default: the hotel's today), counted per pool.
  async overview(scope: InventoryScope, date?: string): Promise<ChannelOverview> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const night = date ?? today;
    if (!ISO_DATE.test(night)) throw new BadRequestException(['Choose a valid date.']);

    const [rooms, held, pending, failed, active] = await Promise.all([
      this.prisma.room.findMany({ where: { ...scope, archivedAt: null }, select: ROOM_SELECT, orderBy: [{ floor: { sortOrder: 'asc' } }, { roomNumber: 'asc' }] }),
      this.prisma.reservationRoom.findMany({
        where: { ...scope, status: { in: [...HOLDING] }, startDate: { lte: dateOnly(night) }, endDate: { gt: dateOnly(night) }, reservation: { deletedAt: null } },
        select: {
          roomId: true,
          status: true,
          reservation: {
            select: {
              id: true,
              reservationNumber: true,
              checkInDate: true,
              checkOutDate: true,
              source: true,
              guest: { select: { fullName: true } },
              channelBookings: { select: { channel: { select: { name: true } } }, take: 1 },
            },
          },
        },
      }),
      this.prisma.channelSyncJob.count({ where: { ...scope, status: { in: ['PENDING', 'RUNNING'] } } }),
      this.prisma.channelSyncJob.count({ where: { ...scope, status: 'FAILED' } }),
      this.prisma.bookingChannel.count({ where: { ...scope, isActive: true, archivedAt: null } }),
    ]);

    const byRoom = new Map(held.map((row) => [row.roomId, row]));
    const isToday = night === today;
    const list: ChannelRoom[] = rooms.map((room) => {
      const booking = byRoom.get(room.id);
      const reason = unbookableReason(room);
      let state: ChannelRoomState;
      if (reason === 'Maintenance') state = 'MAINTENANCE';
      else if (reason) state = 'INACTIVE';
      else if (booking?.status === 'CHECKED_IN' || (isToday && room.occupancyStatus === 'OCCUPIED')) state = 'OCCUPIED';
      else if (booking) state = 'BOOKED';
      else if (isToday && room.housekeepingStatus !== 'CLEAN') state = 'CLEANING';
      else state = 'AVAILABLE';
      const channelName = booking?.reservation.channelBookings[0]?.channel.name ?? null;
      return {
        id: room.id,
        roomNumber: room.roomNumber,
        roomTypeId: room.roomType.id,
        roomTypeName: room.roomType.name,
        floorName: room.floor?.name ?? null,
        salesPool: room.salesPool,
        state,
        booking: booking
          ? {
              reservationId: booking.reservation.id,
              reservationNumber: booking.reservation.reservationNumber,
              guestName: booking.reservation.guest.fullName,
              checkInDate: formatDateOnly(booking.reservation.checkInDate),
              checkOutDate: formatDateOnly(booking.reservation.checkOutDate),
              source: channelName ?? booking.reservation.source ?? 'Front desk',
              online: channelName !== null,
            }
          : null,
      };
    });

    return {
      date: night,
      today,
      location: { id: location.id, name: location.name },
      totalRooms: list.length,
      online: countPool(list.filter((room) => room.salesPool === 'ONLINE')),
      direct: countPool(list.filter((room) => room.salesPool === 'DIRECT')),
      rooms: list,
      channels: { active, failedSyncs: failed, pendingSyncs: pending },
    };
  }

  // Free ONLINE rooms per room type for each night of [from, to): what the hotel website and OTAs may sell.
  async onlineAvailability(scope: InventoryScope, from: string, to: string, db: Db = this.prisma): Promise<OnlineAvailability> {
    if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || nightsBetween(from, to) < 1) throw new BadRequestException(['Choose a valid date range.']);
    if (nightsBetween(from, to) > 400) throw new BadRequestException(['Choose at most 400 nights.']);
    const location = await db.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true } });
    if (!location) throw new NotFoundException('Location not found.');
    const today = todayInTimeZone(location.timezone);

    const [roomTypes, rooms] = await Promise.all([
      db.roomType.findMany({ where: { ...scope, archivedAt: null, isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      db.room.findMany({
        where: { ...scope, archivedAt: null, salesPool: 'ONLINE', operationalStatus: 'ACTIVE', roomType: { isActive: true, archivedAt: null }, OR: [{ floorId: null }, { floor: { isActive: true } }] },
        select: { id: true, roomTypeId: true, occupancyStatus: true },
      }),
    ]);
    const ids = rooms.map((room) => room.id);
    const [bookings, overstays] = await Promise.all([
      db.reservationRoom.findMany({
        where: { ...scope, roomId: { in: ids }, status: { in: [...HOLDING] }, startDate: { lt: dateOnly(to) }, endDate: { gt: dateOnly(from) } },
        select: { roomId: true, startDate: true, endDate: true },
      }),
      // A guest still in a room past the booked departure holds it tonight.
      db.stay.findMany({
        where: { ...scope, status: 'IN_HOUSE', expectedCheckOutDate: { lte: dateOnly(today) }, reservationRoom: { roomId: { in: ids } } },
        select: { reservationRoom: { select: { roomId: true } } },
      }),
    ]);
    const overstayed = new Set(overstays.map((row) => row.reservationRoom.roomId));
    const holds: OnlineRoomHold[] = rooms.map((room) => ({
      roomId: room.id,
      roomTypeId: room.roomTypeId,
      holds: [
        ...bookings.filter((row) => row.roomId === room.id).map((row) => ({ start: formatDateOnly(row.startDate), end: formatDateOnly(row.endDate) })),
        ...(overstayed.has(room.id) ? [{ start: today, end: addDays(today, 1) }] : []),
      ],
    }));
    const counts = countFreeByNight(holds, from, to);
    return {
      fromDate: from,
      toDate: to,
      roomTypes: roomTypes.map((type) => {
        const perNight = counts.get(type.id);
        return {
          roomTypeId: type.id,
          roomTypeName: type.name,
          onlineRooms: rooms.filter((room) => room.roomTypeId === type.id).length,
          nights: perNight ? [...perNight].map(([date, available]) => ({ date, available })) : nightsArray(from, to),
        };
      }),
    };
  }

  // Moves rooms to the online or direct pool. Bookings are untouched: a room keeps every booking it has whichever pool
  // it is in, so a move can never override a reservation (owner request 2026-12-18, rule 14). Returns how many of the
  // moved rooms have bookings from today on (kept).
  async moveRooms(scope: InventoryScope, roomIds: string[], pool: RoomSalesPool, actor: AuditActor): Promise<{ moved: number; withBookings: number }> {
    const ids = [...new Set(roomIds)];
    if (ids.length === 0) throw new BadRequestException(['Choose at least one room.']);
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    return this.prisma.$transaction(async (tx) => {
      const rooms = await tx.room.findMany({ where: { id: { in: ids }, ...scope, archivedAt: null }, select: { id: true, roomNumber: true, salesPool: true } });
      if (rooms.length !== ids.length) throw new NotFoundException('One or more rooms were not found in this location.');
      const changing = rooms.filter((room) => room.salesPool !== pool);
      if (changing.length > 0) {
        await tx.room.updateMany({ where: { id: { in: changing.map((room) => room.id) }, ...scope }, data: { salesPool: pool } });
        await this.audit.record(
          {
            ...actor,
            ...scope,
            action: 'channel.rooms_moved',
            entityType: 'Location',
            entityId: scope.locationId,
            metadata: { pool, rooms: changing.map((room) => room.roomNumber).sort() },
          },
          tx,
        );
      }
      const withBookings = await tx.reservationRoom.groupBy({
        by: ['roomId'],
        where: { ...scope, roomId: { in: changing.map((room) => room.id) }, status: { in: [...HOLDING] }, endDate: { gt: dateOnly(today) } },
      });
      return { moved: changing.length, withBookings: withBookings.length };
    });
  }

  private async location(scope: InventoryScope) {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { id: true, name: true, timezone: true } });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }
}

// Counts the rooms of one pool by state.
function countPool(rooms: ChannelRoom[]): ChannelPoolCounts {
  const count = (state: ChannelRoomState) => rooms.filter((room) => room.state === state).length;
  return {
    total: rooms.length,
    available: count('AVAILABLE'),
    booked: count('BOOKED'),
    occupied: count('OCCUPIED'),
    cleaning: count('CLEANING'),
    maintenance: count('MAINTENANCE'),
    inactive: count('INACTIVE'),
  };
}

// Zero for every night (a room type with no online rooms).
function nightsArray(from: string, to: string): { date: string; available: number }[] {
  const out: { date: string; available: number }[] = [];
  for (let night = from; night < to; night = addDays(night, 1)) out.push({ date: night, available: 0 });
  return out;
}
