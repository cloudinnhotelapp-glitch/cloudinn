// Bookings that arrive from online channels (owner request 2026-12-18): OTA webhooks and the hotel website. Every one is
// written into the same central inventory as front-desk bookings, inside one transaction that
// 1. locks every candidate room (the same per-room advisory locks the front desk takes, so the two can never interleave),
// 2. picks free ONLINE rooms of the booked room type with the shared availability rules (RoomAvailabilityService),
// 3. inserts the reservation and its rooms; the reservation_rooms_no_overlap exclusion constraint is the final guard.
// If no ONLINE room is free the booking is refused (409) and nothing is stored: the channel is told so it can tell the
// guest, and the next availability push corrects what the channel shows. A booking sent twice is stored once (the
// channel's booking id is unique per channel; each webhook event id is unique per channel too).
// Cancellation releases the rooms only for a CONFIRMED reservation of that channel: a guest who checked in or out, or a
// no-show, keeps the record as it is and the channel is told why.
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BOOKING_CHANNEL_KIND_LABELS, propertyLabel, CHANNEL_LIMITS, type ChannelWebhookResult, type PublicBookingAvailability } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import type { BookingChannel } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { RoomAvailabilityService } from '../availability/room-availability.service.js';
import { isConcurrencyConflict, isReservationOverlapError, isUniqueViolation } from '../common/database/prisma-errors.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { dateOnly, todayInTimeZone } from '../common/time/location-date.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertStayDates, formatReservationNumber } from '../reservations/reservation-rules.js';
import { decryptToken } from '../whatsapp/whatsapp-token-crypto.js';
import { ChannelInventoryService } from './channel-inventory.service.js';
import { readMappings, signatureMatches } from './channel-rules.js';
import { ChannelWebhookDto, PublicBookingDto, type ChannelBookingPayloadDto, type ChannelGuestDto } from './dto/channel-manager.dto.js';

// The label the channel secret is encrypted under (its own key, derived from SESSION_SECRET).
export const CHANNEL_SECRET_INFO = 'channel-manager-secret';

const TAKEN = 'The room was just taken by another booking at the same moment. No booking was made; please try again.';

// What a booking request led to.
export interface BookingOutcome extends ChannelWebhookResult {
  reservationId: string | null;
}

// A normalized booking from any online channel.
interface IncomingBooking {
  externalId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  rooms: number;
  nightlyRate: string | null;
  guest: ChannelGuestDto;
  notes: string | null;
}

@Injectable()
export class ChannelBookingService {
  private readonly logger = new Logger(ChannelBookingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditLogService,
    private readonly availability: RoomAvailabilityService,
    private readonly inventory: ChannelInventoryService,
  ) {}

  // Handles one webhook call: checks the channel and the signature of the exact bytes sent, reads the event, answers a
  // repeated event with its first result, and otherwise creates, changes, or cancels the booking. Returns the HTTP
  // status to answer with: 200 accepted or repeated, 409 refused (no rooms, cannot cancel), 500 failed (retry later).
  async receiveWebhook(channelId: string, rawBody: Buffer | undefined, signature: string | undefined): Promise<{ status: number; body: ChannelWebhookResult }> {
    const channel = await this.prisma.bookingChannel.findFirst({ where: { id: channelId, archivedAt: null } });
    if (!channel) throw new NotFoundException('Channel not found.');
    if (!rawBody || rawBody.length === 0) throw new BadRequestException(['The request has no body.']);
    if (!signatureMatches(this.secretOf(channel), rawBody, signature)) throw new UnauthorizedException('The signature does not match this channel.');

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException(['The body is not valid JSON.']);
    }
    const event = plainToInstance(ChannelWebhookDto, parsed);
    const problems = await validate(event, { whitelist: true, forbidNonWhitelisted: false });
    if (problems.length > 0) throw new BadRequestException(problems.flatMap((p) => [...Object.values(p.constraints ?? {}), ...(p.children ?? []).flatMap((c) => Object.values(c.constraints ?? {}))]));

    const seen = await this.prisma.channelEvent.findUnique({ where: { channelId_eventId: { channelId, eventId: event.eventId } } });
    if (seen) return { status: 200, body: { result: 'DUPLICATE', message: `Event already received (${seen.result.toLowerCase()}): ${seen.message ?? ''}`.trim(), reservationNumber: null, rooms: [] } };

    let outcome: BookingOutcome;
    if (!channel.isActive) {
      outcome = refused('This channel is switched off in the Channel Manager.');
    } else {
      try {
        outcome =
          event.type === 'booking.created'
            ? await this.createFromChannel(channel, this.incoming(channel, event.booking))
            : event.type === 'booking.modified'
              ? await this.modifyFromChannel(channel, event.booking)
              : await this.cancelFromChannel(channel, event.booking.externalId, event.reason ?? null);
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() < 500) {
          outcome = refused(messageOf(error));
        } else {
          this.logger.error(`Channel ${channel.id} event ${event.eventId} failed: ${error instanceof Error ? error.message : String(error)}`);
          outcome = { result: 'FAILED', message: 'The booking could not be processed. Send the event again later.', reservationNumber: null, rooms: [], reservationId: null };
        }
      }
    }

    await this.logEvent(channel, event, outcome, parsed);
    const status = outcome.result === 'ACCEPTED' || outcome.result === 'DUPLICATE' ? 200 : outcome.result === 'REJECTED' ? 409 : 500;
    const { reservationId: _ignored, ...body } = outcome;
    return { status, body };
  }

  // Room types with free online rooms for the hotel website's booking form.
  async websiteAvailability(channelId: string, checkInDate: string, checkOutDate: string): Promise<PublicBookingAvailability> {
    const channel = await this.websiteChannel(channelId);
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: channel.locationId }, select: { name: true, timezone: true, currencyCode: true, business: { select: { name: true } } } });
    const nights = assertStayDates(checkInDate, checkOutDate, todayInTimeZone(location.timezone));
    const scope = { businessId: channel.businessId, locationId: channel.locationId };
    const [availability, types] = await Promise.all([
      this.inventory.onlineAvailability(scope, checkInDate, checkOutDate),
      this.prisma.roomType.findMany({ where: { ...scope, archivedAt: null, isActive: true }, select: { id: true, name: true, description: true, defaultCapacity: true, defaultStandardRate: true } }),
    ]);
    const byId = new Map(types.map((type) => [type.id, type]));
    return {
      hotelName: propertyLabel(location.business.name, location.name),
      checkInDate,
      checkOutDate,
      nights,
      currencyCode: location.currencyCode,
      roomTypes: availability.roomTypes
        .filter((row) => row.onlineRooms > 0 && byId.has(row.roomTypeId))
        .map((row) => {
          const type = byId.get(row.roomTypeId)!;
          return {
            roomTypeId: row.roomTypeId,
            name: type.name,
            description: type.description,
            capacity: type.defaultCapacity,
            nightlyRate: type.defaultStandardRate.toFixed(2),
            available: Math.min(...row.nights.map((night) => night.available)),
          };
        }),
    };
  }

  // A booking made on the hotel website. The idempotency key (from the website) makes a repeated submit book once.
  async bookFromWebsite(channelId: string, dto: PublicBookingDto, idempotencyKey?: string): Promise<{ status: number; body: ChannelWebhookResult }> {
    const channel = await this.websiteChannel(channelId);
    const key = idempotencyKey && /^[A-Za-z0-9-]{8,80}$/.test(idempotencyKey) ? idempotencyKey : randomUUID();
    try {
      const outcome = await this.createFromChannel(channel, {
        externalId: `WEB-${key}`,
        roomTypeId: dto.roomTypeId,
        checkInDate: dto.checkInDate,
        checkOutDate: dto.checkOutDate,
        adults: dto.adults,
        children: dto.children ?? 0,
        rooms: dto.rooms ?? 1,
        nightlyRate: null,
        guest: dto.guest,
        notes: dto.notes ?? null,
      });
      const { reservationId: _ignored, ...body } = outcome;
      return { status: outcome.result === 'DUPLICATE' ? 200 : 201, body };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 409) return { status: 409, body: { result: 'REJECTED', message: messageOf(error), reservationNumber: null, rooms: [] } };
      throw error;
    }
  }

  // Creates a booking from a channel in the central inventory (see the file comment for the steps).
  async createFromChannel(channel: BookingChannel, input: IncomingBooking): Promise<BookingOutcome> {
    const scope = { businessId: channel.businessId, locationId: channel.locationId };
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: { code: true, timezone: true } });
    const today = todayInTimeZone(location.timezone);
    const nights = assertStayDates(input.checkInDate, input.checkOutDate, today);
    if (input.rooms < 1 || input.rooms > CHANNEL_LIMITS.roomsPerBooking) throw new BadRequestException([`A booking can hold 1 to ${CHANNEL_LIMITS.roomsPerBooking} rooms.`]);
    const roomType = await this.prisma.roomType.findFirst({ where: { id: input.roomTypeId, ...scope, archivedAt: null, isActive: true }, select: { id: true, name: true } });
    if (!roomType) throw new NotFoundException('This room type is not sold at this hotel.');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.channelBooking.findUnique({
          where: { channelId_externalBookingId: { channelId: channel.id, externalBookingId: input.externalId } },
          select: { reservation: { select: { id: true, reservationNumber: true, rooms: { select: { room: { select: { roomNumber: true } } } } } } },
        });
        if (existing) {
          return {
            result: 'DUPLICATE',
            message: `Booking ${input.externalId} was already received as reservation ${existing.reservation.reservationNumber}.`,
            reservationNumber: existing.reservation.reservationNumber,
            rooms: existing.reservation.rooms.map((row) => row.room.roomNumber).sort(),
            reservationId: existing.reservation.id,
          } satisfies BookingOutcome;
        }

        // Every ONLINE room of the type is locked before any is checked, so a front-desk booking or another channel
        // booking of the same rooms waits for this transaction (and sees its result).
        const candidates = await tx.room.findMany({
          where: { ...scope, roomTypeId: roomType.id, salesPool: 'ONLINE', archivedAt: null, operationalStatus: 'ACTIVE' },
          select: { id: true, roomNumber: true, capacity: true, maxExtraBeds: true, standardRate: true, extraBedRate: true },
          orderBy: { roomNumber: 'asc' },
        });
        await this.availability.lockRooms(tx, candidates.map((room) => room.id));
        const stay = { checkInDate: input.checkInDate, checkOutDate: input.checkOutDate, checkInTime: null, checkOutTime: null };
        const free = await this.availability.freeRoomIds(tx, scope, stay, candidates.map((room) => room.id), today);
        if (free.length < input.rooms) {
          throw new ConflictException(
            `No ${roomType.name} room is free online for ${input.checkInDate} to ${input.checkOutDate}` + (input.rooms > 1 ? ` (${input.rooms} asked, ${free.length} free).` : '.'),
          );
        }
        const chosen = free.slice(0, input.rooms).map((id) => candidates.find((room) => room.id === id)!);
        const sleeps = chosen.reduce((sum, room) => sum + room.capacity + room.maxExtraBeds, 0);
        if (input.adults + input.children > sleeps) throw new ConflictException(`${input.adults + input.children} guests do not fit ${chosen.length} ${roomType.name} room${chosen.length === 1 ? '' : 's'}.`);

        const guestId = await findOrCreateGuest(tx, scope.businessId, input.guest);
        const createdByUserId = await ownerUserId(tx, scope.businessId);
        const reservationNumber = (await issueCustomNumber(tx, scope.businessId, 'RESERVATION')) ?? formatReservationNumber(location.code, await nextSequenceValue(tx, scope, 'RESERVATION'));
        const label = BOOKING_CHANNEL_KIND_LABELS[channel.kind];
        const reservation = await tx.reservation.create({
          data: {
            ...scope,
            reservationNumber,
            guestId,
            checkInDate: dateOnly(input.checkInDate),
            checkOutDate: dateOnly(input.checkOutDate),
            adults: input.adults,
            children: input.children,
            source: channel.name.slice(0, 40),
            notes: [`${label} booking ${input.externalId}.`, input.notes].filter(Boolean).join(' ').slice(0, 1000),
            createdByUserId,
          },
        });
        await tx.reservationRoom.createMany({
          data: chosen.map((room) => ({
            ...scope,
            reservationId: reservation.id,
            roomId: room.id,
            startDate: dateOnly(input.checkInDate),
            endDate: dateOnly(input.checkOutDate),
            nightlyRate: input.nightlyRate ? new Prisma.Decimal(input.nightlyRate) : room.standardRate,
            extraBedRate: room.extraBedRate,
          })),
        });
        await tx.channelBooking.create({ data: { ...scope, channelId: channel.id, externalBookingId: input.externalId, reservationId: reservation.id } });
        const roomNumbers = chosen.map((room) => room.roomNumber).sort();
        await this.audit.record(
          {
            actorType: 'SYSTEM',
            ...scope,
            action: 'reservation.created',
            entityType: 'Reservation',
            entityId: reservation.id,
            metadata: { reservationNumber, channel: channel.name, channelKind: channel.kind, externalBookingId: input.externalId, checkInDate: input.checkInDate, checkOutDate: input.checkOutDate, nights, adults: input.adults, children: input.children, rooms: roomNumbers, online: true },
          },
          tx,
        );
        return { result: 'ACCEPTED', message: `Booked as reservation ${reservationNumber}.`, reservationNumber, rooms: roomNumbers, reservationId: reservation.id } satisfies BookingOutcome;
      });
    } catch (error) {
      // The same booking id arrived twice at the same moment: the second answer is the first booking.
      if (isUniqueViolation(error)) {
        const again = await this.prisma.channelBooking.findUnique({ where: { channelId_externalBookingId: { channelId: channel.id, externalBookingId: input.externalId } }, select: { reservation: { select: { id: true, reservationNumber: true } } } });
        if (again) return { result: 'DUPLICATE', message: `Booking ${input.externalId} was already received as reservation ${again.reservation.reservationNumber}.`, reservationNumber: again.reservation.reservationNumber, rooms: [], reservationId: again.reservation.id };
      }
      if (isReservationOverlapError(error) || isConcurrencyConflict(error)) throw new ConflictException(TAKEN);
      throw error;
    }
  }

  // Changes the dates or guest numbers of a channel booking. The booking keeps its rooms when they are still free for the
  // new dates (its own nights do not count against it); a room that is not is swapped for another free ONLINE room of
  // the same type. When no room is free the change is refused and the booking stays exactly as it was.
  async modifyFromChannel(channel: BookingChannel, payload: ChannelBookingPayloadDto): Promise<BookingOutcome> {
    const scope = { businessId: channel.businessId, locationId: channel.locationId };
    if (!payload.checkInDate || !payload.checkOutDate) throw new BadRequestException(['A changed booking needs its check-in and check-out dates.']);
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId }, select: { timezone: true } });
    const today = todayInTimeZone(location.timezone);
    const nights = assertStayDates(payload.checkInDate, payload.checkOutDate, today);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const booking = await this.channelBookingOrThrow(tx, channel, payload.externalId);
        const reservation = booking.reservation;
        if (reservation.status !== 'CONFIRMED') throw new ConflictException(`Reservation ${reservation.reservationNumber} is ${reservation.status.toLowerCase().replace('_', ' ')} and cannot be changed by the channel.`);
        const current = reservation.rooms.filter((row) => row.status === 'RESERVED');
        if (current.length === 0) throw new ConflictException(`Reservation ${reservation.reservationNumber} has no booked rooms left.`);
        const typeIds = [...new Set(current.map((row) => row.room.roomTypeId))];
        const others = await tx.room.findMany({
          where: { ...scope, roomTypeId: { in: typeIds }, salesPool: 'ONLINE', archivedAt: null, operationalStatus: 'ACTIVE', id: { notIn: current.map((row) => row.roomId) } },
          select: { id: true, roomNumber: true, roomTypeId: true },
          orderBy: { roomNumber: 'asc' },
        });
        await this.availability.lockRooms(tx, [...current.map((row) => row.roomId), ...others.map((room) => room.id)]);
        const stay = { checkInDate: payload.checkInDate!, checkOutDate: payload.checkOutDate!, checkInTime: null, checkOutTime: null, excludeReservationId: reservation.id };
        const stillFree = new Set(await this.availability.freeRoomIds(tx, scope, stay, current.map((row) => row.roomId), today));
        const spare = await this.availability.freeRoomIds(tx, scope, stay, others.map((room) => room.id), today);
        const plan: { rowId: string; roomId: string; roomNumber: string }[] = [];
        for (const row of current) {
          if (stillFree.has(row.roomId)) {
            plan.push({ rowId: row.id, roomId: row.roomId, roomNumber: row.room.roomNumber });
            continue;
          }
          const index = spare.findIndex((id) => others.find((room) => room.id === id)!.roomTypeId === row.room.roomTypeId);
          if (index < 0) throw new ConflictException(`No room is free online for ${payload.checkInDate} to ${payload.checkOutDate}. The booking was not changed.`);
          const [replacement] = spare.splice(index, 1);
          plan.push({ rowId: row.id, roomId: replacement!, roomNumber: others.find((room) => room.id === replacement)!.roomNumber });
        }
        await tx.reservation.update({
          where: { id: reservation.id },
          data: { checkInDate: dateOnly(payload.checkInDate!), checkOutDate: dateOnly(payload.checkOutDate!), ...(payload.adults ? { adults: payload.adults } : {}), ...(payload.children !== undefined ? { children: payload.children } : {}) },
        });
        for (const step of plan) {
          await tx.reservationRoom.update({ where: { id: step.rowId }, data: { roomId: step.roomId, startDate: dateOnly(payload.checkInDate!), endDate: dateOnly(payload.checkOutDate!) } });
        }
        const roomNumbers = plan.map((step) => step.roomNumber).sort();
        await this.audit.record(
          {
            actorType: 'SYSTEM',
            ...scope,
            action: 'reservation.updated',
            entityType: 'Reservation',
            entityId: reservation.id,
            metadata: { reservationNumber: reservation.reservationNumber, channel: channel.name, externalBookingId: payload.externalId, checkInDate: payload.checkInDate!, checkOutDate: payload.checkOutDate!, nights, rooms: roomNumbers, online: true },
          },
          tx,
        );
        return { result: 'ACCEPTED', message: `Reservation ${reservation.reservationNumber} changed.`, reservationNumber: reservation.reservationNumber, rooms: roomNumbers, reservationId: reservation.id } satisfies BookingOutcome;
      });
    } catch (error) {
      if (isReservationOverlapError(error) || isConcurrencyConflict(error)) throw new ConflictException(TAKEN);
      throw error;
    }
  }

  // Cancels a channel booking, after checking that the booking is this channel's and that its reservation can still be
  // cancelled (CONFIRMED). The database trigger then releases its rooms; checked-in, checked-out, and no-show
  // reservations are never released by a channel.
  async cancelFromChannel(channel: BookingChannel, externalId: string, reason: string | null): Promise<BookingOutcome> {
    const scope = { businessId: channel.businessId, locationId: channel.locationId };
    return this.prisma.$transaction(async (tx) => {
      const booking = await this.channelBookingOrThrow(tx, channel, externalId);
      const reservation = booking.reservation;
      if (reservation.status === 'CANCELLED') {
        return { result: 'DUPLICATE', message: `Reservation ${reservation.reservationNumber} was already cancelled.`, reservationNumber: reservation.reservationNumber, rooms: [], reservationId: reservation.id } satisfies BookingOutcome;
      }
      if (reservation.status !== 'CONFIRMED') {
        const why = reservation.status === 'CHECKED_IN' ? 'the guest has checked in' : reservation.status === 'CHECKED_OUT' ? 'the guest has checked out' : 'it was marked as a no-show';
        throw new ConflictException(`Reservation ${reservation.reservationNumber} cannot be cancelled: ${why}.`);
      }
      const { count } = await tx.reservation.updateMany({
        where: { id: reservation.id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: (reason ?? `Cancelled on ${channel.name}`).slice(0, 500) },
      });
      if (count === 0) throw new ConflictException('The reservation changed at the same moment. Send the cancellation again.');
      await tx.channelBooking.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } });
      await this.audit.record(
        { actorType: 'SYSTEM', ...scope, action: 'reservation.cancelled', entityType: 'Reservation', entityId: reservation.id, metadata: { reservationNumber: reservation.reservationNumber, channel: channel.name, externalBookingId: externalId, reason: reason ?? null, online: true } },
        tx,
      );
      return { result: 'ACCEPTED', message: `Reservation ${reservation.reservationNumber} cancelled; its rooms are free again.`, reservationNumber: reservation.reservationNumber, rooms: reservation.rooms.map((row) => row.room.roomNumber).sort(), reservationId: reservation.id } satisfies BookingOutcome;
    });
  }

  // The channel's secret (decrypted); a secret that cannot be read matches nothing.
  secretOf(channel: Pick<BookingChannel, 'secretEncrypted'>): string {
    return decryptToken(this.config.get('SESSION_SECRET', { infer: true }), channel.secretEncrypted, CHANNEL_SECRET_INFO) ?? randomUUID();
  }

  // Turns a webhook booking into the common shape, with the room type found through the channel's mapping.
  private incoming(channel: BookingChannel, booking: ChannelBookingPayloadDto): IncomingBooking {
    if (!booking.checkInDate || !booking.checkOutDate) throw new BadRequestException(['A new booking needs its check-in and check-out dates.']);
    if (!booking.guest) throw new BadRequestException(['A new booking needs the guest.']);
    const mapping = readMappings(channel.roomTypeMappings).find((entry) => entry.code === booking.roomTypeCode);
    if (!mapping) throw new BadRequestException([`Room type code "${booking.roomTypeCode ?? ''}" is not mapped for this channel.`]);
    return {
      externalId: booking.externalId,
      roomTypeId: mapping.roomTypeId,
      checkInDate: booking.checkInDate,
      checkOutDate: booking.checkOutDate,
      adults: booking.adults ?? 1,
      children: booking.children ?? 0,
      rooms: booking.rooms ?? 1,
      nightlyRate: booking.nightlyRate ?? null,
      guest: booking.guest,
      notes: booking.notes ?? null,
    };
  }

  private async channelBookingOrThrow(tx: Prisma.TransactionClient, channel: BookingChannel, externalId: string) {
    const booking = await tx.channelBooking.findUnique({
      where: { channelId_externalBookingId: { channelId: channel.id, externalBookingId: externalId } },
      select: {
        id: true,
        locationId: true,
        reservation: {
          select: {
            id: true,
            reservationNumber: true,
            status: true,
            businessId: true,
            locationId: true,
            rooms: { select: { id: true, roomId: true, status: true, room: { select: { roomNumber: true, roomTypeId: true } } } },
          },
        },
      },
    });
    // A booking id of another channel, business, or location is unknown here (tenant isolation).
    if (!booking || booking.reservation.businessId !== channel.businessId || booking.reservation.locationId !== channel.locationId) {
      throw new NotFoundException(`Booking ${externalId} was not received from this channel.`);
    }
    return booking;
  }

  private async websiteChannel(channelId: string): Promise<BookingChannel> {
    const channel = await this.prisma.bookingChannel.findFirst({ where: { id: channelId, kind: 'WEBSITE', archivedAt: null } });
    if (!channel) throw new NotFoundException('Online booking is not available for this hotel.');
    if (!channel.isActive) throw new ForbiddenException('Online booking is switched off for this hotel.');
    return channel;
  }

  // Stores what happened to an event (append-only). A repeat delivery racing this one is already logged: that is fine.
  private async logEvent(channel: BookingChannel, event: ChannelWebhookDto, outcome: BookingOutcome, payload: unknown): Promise<void> {
    try {
      await this.prisma.channelEvent.create({
        data: {
          businessId: channel.businessId,
          locationId: channel.locationId,
          channelId: channel.id,
          eventId: event.eventId,
          eventType: event.type,
          externalBookingId: event.booking?.externalId ?? null,
          result: outcome.result,
          message: outcome.message.slice(0, 500),
          reservationId: outcome.reservationId,
          payload: redactGuest(payload),
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
}

// Finds the guest by email, then phone, within the business; otherwise adds a new guest.
export async function findOrCreateGuest(tx: Prisma.TransactionClient, businessId: string, guest: Pick<ChannelGuestDto, 'fullName' | 'email' | 'phone'>): Promise<string> {
  const email = guest.email?.trim().toLowerCase() || null;
  const phone = guest.phone?.trim() || null;
  const found =
    (email ? await tx.guest.findFirst({ where: { businessId, archivedAt: null, email: { equals: email, mode: 'insensitive' } }, select: { id: true } }) : null) ??
    (phone ? await tx.guest.findFirst({ where: { businessId, archivedAt: null, phone }, select: { id: true } }) : null);
  if (found) return found.id;
  const created = await tx.guest.create({ data: { businessId, fullName: guest.fullName.trim(), email, phone }, select: { id: true } });
  return created.id;
}

// The business's first active Admin: reservations need a creating user, and channel bookings are made on the business's
// behalf. The audit entry (actor SYSTEM, with the channel) records who really made it.
export async function ownerUserId(tx: Prisma.TransactionClient, businessId: string): Promise<string> {
  const admin =
    (await tx.businessUser.findFirst({ where: { businessId, role: 'ADMIN', status: 'ACTIVE' }, orderBy: { createdAt: 'asc' }, select: { id: true } })) ??
    (await tx.businessUser.findFirst({ where: { businessId, role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } }));
  if (!admin) throw new HttpException('The hotel has no Admin user to own channel bookings.', HttpStatus.INTERNAL_SERVER_ERROR);
  return admin.id;
}

// A refused request (stored as REJECTED, answered 409).
function refused(message: string): BookingOutcome {
  return { result: 'REJECTED', message, reservationNumber: null, rooms: [], reservationId: null };
}

// The readable message of an HTTP error.
function messageOf(error: HttpException): string {
  const response = error.getResponse();
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  return Array.isArray(message) ? message.join(' ') : typeof message === 'string' ? message : error.message;
}

// The event as stored in the log, without the guest's email and phone (kept on the guest record only).
function redactGuest(payload: unknown): Prisma.InputJsonValue {
  if (typeof payload !== 'object' || payload === null) return {};
  const copy = JSON.parse(JSON.stringify(payload)) as { booking?: { guest?: Record<string, unknown> } };
  if (copy.booking?.guest) {
    if (copy.booking.guest.email) copy.booking.guest.email = '[stored on the guest]';
    if (copy.booking.guest.phone) copy.booking.guest.phone = '[stored on the guest]';
  }
  return copy as Prisma.InputJsonValue;
}

