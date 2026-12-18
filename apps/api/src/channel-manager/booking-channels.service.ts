// Booking channels of a location and the Channel Manager's logs (owner request 2026-12-18): add and edit channels (the
// secret is made here, stored encrypted, and shown once), and list channel bookings, webhook events, sync jobs, and
// sync attempts. Everything is scoped to the business and location of the session.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  API_BASE_PATH,
  type BookingChannelView,
  type BookingChannelWithSecret,
  type ChannelBookingRow,
  type ChannelEventRow,
  type ChannelSyncJobRow,
  type ChannelSyncLogRow,
} from '@hms/shared';
import type { BookingChannel } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import { formatDateOnly } from '../common/time/location-date.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { encryptToken } from '../whatsapp/whatsapp-token-crypto.js';
import { CHANNEL_SECRET_INFO } from './channel-booking.service.js';
import { newChannelSecret, readMappings } from './channel-rules.js';
import type { SaveChannelDto } from './dto/channel-manager.dto.js';

export interface ChannelScope {
  businessId: string;
  locationId: string;
}

const LOG_LIMIT = 100;

@Injectable()
export class BookingChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditLogService,
  ) {}

  async list(scope: ChannelScope): Promise<BookingChannelView[]> {
    const rows = await this.prisma.bookingChannel.findMany({ where: { ...scope, archivedAt: null }, include: { _count: { select: { bookings: true } } }, orderBy: { name: 'asc' } });
    return rows.map((row) => view(row, row._count.bookings));
  }

  async create(scope: ChannelScope, dto: SaveChannelDto, actor: AuditActor): Promise<BookingChannelWithSecret> {
    const mappings = await this.checkedMappings(scope, dto);
    const secret = newChannelSecret();
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.bookingChannel.create({
          data: {
            ...scope,
            name: dto.name,
            kind: dto.kind,
            isActive: dto.isActive ?? true,
            availabilityUrl: dto.availabilityUrl ?? null,
            roomTypeMappings: mappings,
            secretEncrypted: encryptToken(this.secret, secret, CHANNEL_SECRET_INFO),
          },
        });
        await this.audit.record({ ...actor, ...scope, action: 'channel.created', entityType: 'BookingChannel', entityId: created.id, metadata: { name: dto.name, kind: dto.kind } }, tx);
        return created;
      });
      return { ...view(row, 0), secret };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(`A channel named ${dto.name} already exists at this location.`);
      throw error;
    }
  }

  async update(scope: ChannelScope, id: string, dto: SaveChannelDto, actor: AuditActor): Promise<BookingChannelView> {
    await this.findOrThrow(scope, id);
    const mappings = await this.checkedMappings(scope, dto);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.bookingChannel.update({
          where: { id },
          data: { name: dto.name, kind: dto.kind, isActive: dto.isActive ?? true, availabilityUrl: dto.availabilityUrl ?? null, roomTypeMappings: mappings },
          include: { _count: { select: { bookings: true } } },
        });
        await this.audit.record({ ...actor, ...scope, action: 'channel.updated', entityType: 'BookingChannel', entityId: id, metadata: { name: dto.name, kind: dto.kind, isActive: dto.isActive ?? true } }, tx);
        return updated;
      });
      return view(row, row._count.bookings);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(`A channel named ${dto.name} already exists at this location.`);
      throw error;
    }
  }

  // Replaces the channel's secret; the old one stops working at once. The new secret is shown once.
  async rotateSecret(scope: ChannelScope, id: string, actor: AuditActor): Promise<BookingChannelWithSecret> {
    await this.findOrThrow(scope, id);
    const secret = newChannelSecret();
    const row = await this.prisma.bookingChannel.update({ where: { id }, data: { secretEncrypted: encryptToken(this.secret, secret, CHANNEL_SECRET_INFO) }, include: { _count: { select: { bookings: true } } } });
    await this.audit.record({ ...actor, ...scope, action: 'channel.secret_replaced', entityType: 'BookingChannel', entityId: id, metadata: { name: row.name } });
    return { ...view(row, row._count.bookings), secret };
  }

  // Removes a channel from the list (its bookings, events, and logs are kept; its reservations are untouched).
  async archive(scope: ChannelScope, id: string, actor: AuditActor): Promise<void> {
    const channel = await this.findOrThrow(scope, id);
    await this.prisma.bookingChannel.update({ where: { id }, data: { archivedAt: new Date(), isActive: false } });
    await this.audit.record({ ...actor, ...scope, action: 'channel.archived', entityType: 'BookingChannel', entityId: id, metadata: { name: channel.name } });
  }

  async bookings(scope: ChannelScope): Promise<ChannelBookingRow[]> {
    const rows = await this.prisma.channelBooking.findMany({
      where: scope,
      orderBy: { createdAt: 'desc' },
      take: LOG_LIMIT,
      select: {
        id: true,
        externalBookingId: true,
        status: true,
        createdAt: true,
        channel: { select: { name: true } },
        reservation: { select: { id: true, reservationNumber: true, status: true, checkInDate: true, checkOutDate: true, guest: { select: { fullName: true } }, rooms: { select: { room: { select: { roomNumber: true } } } } } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      channelName: row.channel.name,
      externalBookingId: row.externalBookingId,
      status: row.status,
      reservationId: row.reservation.id,
      reservationNumber: row.reservation.reservationNumber,
      reservationStatus: row.reservation.status,
      guestName: row.reservation.guest.fullName,
      checkInDate: formatDateOnly(row.reservation.checkInDate),
      checkOutDate: formatDateOnly(row.reservation.checkOutDate),
      rooms: row.reservation.rooms.map((entry) => entry.room.roomNumber).sort(),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async events(scope: ChannelScope): Promise<ChannelEventRow[]> {
    const rows = await this.prisma.channelEvent.findMany({ where: scope, orderBy: { receivedAt: 'desc' }, take: LOG_LIMIT, include: { channel: { select: { name: true } } } });
    return rows.map((row) => ({
      id: row.id,
      channelName: row.channel.name,
      eventId: row.eventId,
      eventType: row.eventType,
      externalBookingId: row.externalBookingId,
      result: row.result,
      message: row.message,
      receivedAt: row.receivedAt.toISOString(),
    }));
  }

  async syncJobs(scope: ChannelScope): Promise<ChannelSyncJobRow[]> {
    const rows = await this.prisma.channelSyncJob.findMany({ where: scope, orderBy: { createdAt: 'desc' }, take: LOG_LIMIT, include: { channel: { select: { name: true } } } });
    return rows.map((row) => ({
      id: row.id,
      channelName: row.channel.name,
      fromDate: formatDateOnly(row.fromDate),
      toDate: formatDateOnly(row.toDate),
      status: row.status,
      attempts: row.attempts,
      nextAttemptAt: row.nextAttemptAt.toISOString(),
      lastError: row.lastError,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
    }));
  }

  async syncLogs(scope: ChannelScope): Promise<ChannelSyncLogRow[]> {
    const rows = await this.prisma.channelSyncLog.findMany({ where: scope, orderBy: { createdAt: 'desc' }, take: LOG_LIMIT, include: { channel: { select: { name: true } } } });
    return rows.map((row) => ({
      id: row.id,
      channelName: row.channel.name,
      jobId: row.jobId,
      attempt: row.attempt,
      ok: row.ok,
      httpStatus: row.httpStatus,
      message: row.message,
      durationMs: row.durationMs,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private get secret(): string {
    return this.config.get('SESSION_SECRET', { infer: true });
  }

  private async findOrThrow(scope: ChannelScope, id: string): Promise<BookingChannel> {
    const channel = await this.prisma.bookingChannel.findFirst({ where: { id, ...scope, archivedAt: null } });
    if (!channel) throw new NotFoundException('Channel not found.');
    return channel;
  }

  // Room types must belong to this location; each code and room type is mapped once.
  private async checkedMappings(scope: ChannelScope, dto: SaveChannelDto): Promise<{ roomTypeId: string; code: string }[]> {
    const mappings = (dto.roomTypeMappings ?? []).map((entry) => ({ roomTypeId: entry.roomTypeId, code: entry.code }));
    if (new Set(mappings.map((entry) => entry.code.toLowerCase())).size !== mappings.length) throw new BadRequestException(['Each channel code can be used once.']);
    if (new Set(mappings.map((entry) => entry.roomTypeId)).size !== mappings.length) throw new BadRequestException(['Each room type can be mapped once.']);
    if (mappings.length > 0) {
      const found = await this.prisma.roomType.count({ where: { id: { in: mappings.map((entry) => entry.roomTypeId) }, ...scope, archivedAt: null } });
      if (found !== mappings.length) throw new BadRequestException(['Map only this location’s room types.']);
    }
    return mappings;
  }
}

function view(row: BookingChannel, bookings: number): BookingChannelView {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    isActive: row.isActive,
    availabilityUrl: row.availabilityUrl,
    roomTypeMappings: readMappings(row.roomTypeMappings),
    webhookPath: `${API_BASE_PATH}/public/channels/${row.id}/webhook`,
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    lastSyncError: row.lastSyncError,
    bookings,
    createdAt: row.createdAt.toISOString(),
  };
}
