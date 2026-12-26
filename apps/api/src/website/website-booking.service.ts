// Room bookings made by visitors on a published hotel website (owner request 2026-12-21: "book from website … add
// reservation form details to book room and list on reservations"). A booking becomes a normal confirmed reservation with the
// source "Website", so it is listed in Reservations and holds its rooms like any other.
// - Only for a published website of an active business that has the "Book from Website" feature and a running plan, whose Admin
//   left the button on, and only for the rooms that website shows; anything else is "not found".
// - The hotel, location, and price come from the database, never from the request. The price is the one the website shows.
// - Rooms: the same locks and availability rules as the front desk (RoomAvailabilityService), so a room is never booked twice.
//   The hotel's own website sells the same rooms as the front desk (owner decision 2026-12-22, "option 1"): any free room,
//   except the rooms the Channel Manager keeps for the booking sites (Online rooms) while that feature is on.
import { ConflictException, BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { websiteRoomDetails, type WebsiteAvailability, type WebsiteBookingQuote, type WebsiteBookingResult, type WebsiteContent } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoomAvailabilityService } from '../availability/room-availability.service.js';
import { findOrCreateGuest, ownerUserId } from '../channel-manager/channel-booking.service.js';
import { onlineRoomsReserved } from '../channel-manager/online-rooms.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { isConcurrencyConflict, isReservationOverlapError, isUniqueViolation } from '../common/database/prisma-errors.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertStayDates, estimate, formatReservationNumber } from '../reservations/reservation-rules.js';
import type { WebsiteAvailabilityDto, WebsiteBookingDto, WebsiteBookingQuoteDto } from './dto/website-booking.dto.js';
import { WebsiteService } from './website.service.js';

const CLOSED = 'Online booking is not available. Please contact the hotel.';
const TAKEN = 'Sorry, this room was just booked by someone else. Please check the dates again.';

type Db = Prisma.TransactionClient;

@Injectable()
export class WebsiteBookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly website: WebsiteService,
    private readonly availability: RoomAvailabilityService,
    private readonly audit: AuditLogService,
  ) {}

  // The room types the website lists: those with a room free on every night (owner request 2026-12-21 "website only display
  // avilable rooms"). Without dates it answers for tonight, on the calendar of the first location.
  async available(slug: string, dto: WebsiteAvailabilityDto): Promise<WebsiteAvailability> {
    const website = await this.website.findPublished(slug);
    const content = website.published as unknown as WebsiteContent;
    if (content.onlineBooking === false || !content.sections.rooms || !(await this.website.bookingOpen(website.businessId))) throw new NotFoundException(CLOSED);
    const types = await this.prisma.roomType.findMany({
      where: { id: { in: content.roomTypeIds }, businessId: website.businessId, isActive: true, archivedAt: null, location: { status: 'ACTIVE', archivedAt: null } },
      select: { id: true, locationId: true, location: { select: { timezone: true } } },
    });
    types.sort((a, b) => content.roomTypeIds.indexOf(a.id) - content.roomTypeIds.indexOf(b.id));
    const checkInDate = dto.checkInDate ?? todayInTimeZone(types[0]?.location.timezone ?? 'UTC');
    const checkOutDate = dto.checkOutDate ?? formatDateOnly(new Date(dateOnly(checkInDate).getTime() + 86_400_000));
    const stay = { checkInDate, checkOutDate };
    const free = new Set<string>();
    for (const locationId of new Set(types.map((type) => type.locationId))) {
      const here = types.filter((type) => type.locationId === locationId);
      const scope = { businessId: website.businessId, locationId };
      const today = todayInTimeZone(here[0]!.location.timezone);
      // In a location where the day has already changed, tonight's default starts a day early: nothing is free there.
      if (!dto.checkInDate && checkInDate < today) continue;
      assertStayDates(checkInDate, checkOutDate, today);
      const rooms = await this.candidates(this.prisma, scope, here.map((type) => type.id));
      const ids = new Set(await this.availability.freeRoomIds(this.prisma, scope, stayOf(stay), rooms.map((room) => room.id), today));
      for (const room of rooms) if (ids.has(room.id)) free.add(room.roomTypeId);
    }
    return { ...stay, roomTypeIds: types.map((type) => type.id).filter((id) => free.has(id)) };
  }

  // The free rooms and price for the dates.
  async quote(slug: string, dto: WebsiteBookingQuoteDto): Promise<WebsiteBookingQuote> {
    const room = await this.bookableRoom(slug, dto.roomTypeId);
    const today = todayInTimeZone(room.location.timezone);
    const nights = assertStayDates(dto.checkInDate, dto.checkOutDate, today);
    const candidates = await this.candidates(this.prisma, room.scope, [room.roomTypeId]);
    const free = await this.availability.freeRoomIds(this.prisma, room.scope, stayOf(dto), candidates.map((c) => c.id), today);
    return this.toQuote(room, dto, nights, free.length);
  }

  // Books the rooms. The request id is the reservation's id, so the same form sent twice makes one reservation.
  async book(slug: string, dto: WebsiteBookingDto, meta: ClientMeta): Promise<WebsiteBookingResult> {
    const room = await this.bookableRoom(slug, dto.roomTypeId);
    const { scope } = room;
    const again = await this.madeBefore(dto.requestId, room);
    if (again) return { ...this.toQuote(room, again, again.nights, 0), ...this.contactOf(room), reservationNumber: again.reservationNumber };
    const today = todayInTimeZone(room.location.timezone);
    const nights = assertStayDates(dto.checkInDate, dto.checkOutDate, today);
    const guests = dto.adults + dto.children;
    if (guests > room.capacity * dto.rooms) {
      throw new BadRequestException([`${dto.rooms === 1 ? 'This room' : `${dto.rooms} rooms`} can take up to ${room.capacity * dto.rooms} guests. Choose more rooms, or contact the hotel.`]);
    }
    try {
      const reservationNumber = await this.prisma.$transaction(async (tx) => {
        const candidates = await this.candidates(tx, room.scope, [room.roomTypeId]);
        await this.availability.lockRooms(tx, candidates.map((c) => c.id));
        const free = await this.availability.freeRoomIds(tx, scope, stayOf(dto), candidates.map((c) => c.id), today);
        if (free.length < dto.rooms) {
          throw new ConflictException(free.length === 0 ? 'Sorry, this room is not free on these dates. Please choose other dates.' : `Only ${free.length} of these rooms ${free.length === 1 ? 'is' : 'are'} free on these dates.`);
        }
        const chosen = free.slice(0, dto.rooms).map((id) => candidates.find((c) => c.id === id)!);
        const guestId = await findOrCreateGuest(tx, scope.businessId, dto);
        const createdByUserId = await ownerUserId(tx, scope.businessId);
        const number = (await issueCustomNumber(tx, scope.businessId, 'RESERVATION')) ?? formatReservationNumber(room.location.code, await nextSequenceValue(tx, scope, 'RESERVATION'));
        await tx.reservation.create({
          data: {
            id: dto.requestId,
            ...scope,
            reservationNumber: number,
            guestId,
            checkInDate: dateOnly(dto.checkInDate),
            checkOutDate: dateOnly(dto.checkOutDate),
            adults: dto.adults,
            children: dto.children,
            source: 'WEBSITE',
            // What the visitor typed, because a returning guest keeps the name and contacts already on their profile.
            notes: [`Booked on the hotel website by ${dto.fullName}, ${[dto.phone, dto.email].filter(Boolean).join(', ')}.`, dto.message ? `Message: ${dto.message}` : null].filter(Boolean).join(' ').slice(0, 1000),
            createdByUserId,
          },
        });
        await tx.reservationRoom.createMany({
          data: chosen.map((c) => ({ ...scope, reservationId: dto.requestId, roomId: c.id, startDate: dateOnly(dto.checkInDate), endDate: dateOnly(dto.checkOutDate), nightlyRate: room.nightlyRate, extraBedRate: c.extraBedRate })),
        });
        await this.audit.record(
          {
            actorType: 'SYSTEM',
            ...scope,
            ...meta,
            action: 'reservation.created',
            entityType: 'Reservation',
            entityId: dto.requestId,
            metadata: { reservationNumber: number, source: 'WEBSITE', website: slug, checkInDate: dto.checkInDate, checkOutDate: dto.checkOutDate, nights, adults: dto.adults, children: dto.children, rooms: chosen.map((c) => c.roomNumber), online: true },
          },
          tx,
        );
        return number;
      });
      return { ...this.toQuote(room, dto, nights, 0), ...this.contactOf(room), reservationNumber };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const first = await this.madeBefore(dto.requestId, room);
        if (first) return { ...this.toQuote(room, first, first.nights, 0), ...this.contactOf(room), reservationNumber: first.reservationNumber };
      }
      if (isReservationOverlapError(error) || isConcurrencyConflict(error) || isUniqueViolation(error)) throw new ConflictException(TAKEN);
      throw error;
    }
  }

  // The room type a website offers for booking, with the price and guest number the website shows, or "not found".
  private async bookableRoom(slug: string, roomTypeId: string) {
    const website = await this.website.findPublished(slug);
    const content = website.published as unknown as WebsiteContent;
    const offered = content.onlineBooking !== false && content.sections.rooms && content.roomTypeIds.includes(roomTypeId);
    if (!offered || !(await this.website.bookingOpen(website.businessId))) throw new NotFoundException(CLOSED);
    const type = await this.prisma.roomType.findFirst({
      where: { id: roomTypeId, businessId: website.businessId, isActive: true, archivedAt: null, location: { status: 'ACTIVE', archivedAt: null } },
      select: { id: true, name: true, locationId: true, defaultCapacity: true, defaultStandardRate: true, location: { select: { name: true, code: true, timezone: true, currencyCode: true, taxRatePercent: true } } },
    });
    if (!type) throw new NotFoundException(CLOSED);
    const details = websiteRoomDetails(content, roomTypeId);
    return {
      scope: { businessId: website.businessId, locationId: type.locationId },
      roomTypeId,
      name: details.name.trim() || type.name,
      capacity: details.capacity ?? type.defaultCapacity,
      nightlyRate: details.rate ? new Prisma.Decimal(details.rate) : type.defaultStandardRate,
      location: type.location,
      hotelName: content.hotelName,
      phone: content.phone,
    };
  }

  // The rooms this website may sell: the types' rooms in use, without the Channel Manager's Online rooms.
  private async candidates(db: Db, scope: BookableWebsiteRoom['scope'], roomTypeIds: string[]) {
    const keepOnline = await onlineRoomsReserved(db, scope.businessId);
    return db.room.findMany({
      where: { ...scope, roomTypeId: { in: roomTypeIds }, archivedAt: null, operationalStatus: 'ACTIVE', ...(keepOnline ? { salesPool: 'DIRECT' as const } : {}) },
      select: { id: true, roomTypeId: true, roomNumber: true, extraBedRate: true },
      orderBy: { roomNumber: 'asc' },
    });
  }

  // The reservation an earlier try of the same form made, if any (only this hotel's website bookings).
  private async madeBefore(requestId: string, room: BookableWebsiteRoom) {
    const found = await this.prisma.reservation.findFirst({
      where: { id: requestId, ...room.scope, source: 'WEBSITE' },
      select: { reservationNumber: true, checkInDate: true, checkOutDate: true, _count: { select: { rooms: true } } },
    });
    if (!found) return null;
    const nights = Math.round((found.checkOutDate.getTime() - found.checkInDate.getTime()) / 86_400_000);
    return { reservationNumber: found.reservationNumber, checkInDate: found.checkInDate.toISOString().slice(0, 10), checkOutDate: found.checkOutDate.toISOString().slice(0, 10), rooms: found._count.rooms, nights };
  }

  private toQuote(room: BookableWebsiteRoom, stay: Pick<WebsiteBookingQuoteDto, 'checkInDate' | 'checkOutDate' | 'rooms'>, nights: number, available: number): WebsiteBookingQuote {
    const zero = new Prisma.Decimal(0);
    const money = estimate(Array.from({ length: stay.rooms }, () => ({ nightlyRate: room.nightlyRate, extraBedRate: zero, extraBeds: 0 })), nights, room.location.taxRatePercent, zero, room.location.currencyCode);
    return {
      roomName: room.name,
      checkInDate: stay.checkInDate,
      checkOutDate: stay.checkOutDate,
      nights,
      available,
      rooms: stay.rooms,
      maxGuests: room.capacity * stay.rooms,
      currencyCode: money.currencyCode,
      nightlyRate: room.nightlyRate.toFixed(2),
      roomCharges: money.roomCharges,
      taxRatePercent: money.taxRatePercent,
      tax: money.tax,
      total: money.total,
    };
  }

  private contactOf(room: BookableWebsiteRoom) {
    return { hotelName: room.hotelName, locationName: room.location.name, phone: room.phone };
  }
}

type BookableWebsiteRoom = Awaited<ReturnType<WebsiteBookingService['bookableRoom']>>;

// The nights asked for, as the availability rules read them (no arrival or departure time is asked).
function stayOf(dto: Pick<WebsiteBookingQuoteDto, 'checkInDate' | 'checkOutDate'>) {
  return { checkInDate: dto.checkInDate, checkOutDate: dto.checkOutDate, checkInTime: null, checkOutTime: null };
}
