// Availability sync to channels (owner request 2026-12-18). Database triggers write a row to inventory_changes in the
// same transaction as every change of booked rooms or of a room's sellable state (so no booking path can skip it). This
// worker, every few seconds:
// 1. turns new changes into one PENDING job per active channel with an availability address, merging the dates into a
//    job still waiting for that channel;
// 2. claims due jobs (FOR UPDATE SKIP LOCKED, so two API instances never send the same job), reads the free ONLINE rooms
//    per room type and night from the central inventory at that moment, and POSTs them, signed, to the channel;
// 3. on failure waits longer each time (30 s, 1 min, 2 min…) and gives up after the last attempt (Retry by hand);
// every attempt is logged. Because a push always sends the current availability, a late retry can never send stale
// numbers. Jobs left RUNNING by a stopped server go back to PENDING after 5 minutes.
import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CHANNEL_LIMITS, CHANNEL_SIGNATURE_HEADER } from '@hms/shared';
import type { BookingChannel, ChannelSyncJob } from '../generated/prisma/client.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays } from '../reservations/reservation-rules.js';
import { ChannelBookingService } from './channel-booking.service.js';
import { ChannelInventoryService } from './channel-inventory.service.js';
import { clampToSyncWindow, coveringRange, readMappings, retryDelayMs, signBody, syncExhausted } from './channel-rules.js';

const TICK_MS = 5_000;
const PUSH_TIMEOUT_MS = 10_000;
const STUCK_MS = 5 * 60_000;
const CLAIM_BATCH = 20;

export interface SyncRunResult {
  queued: number;
  pushed: number;
  failed: number;
}

@Injectable()
export class ChannelSyncService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ChannelSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly inventory: ChannelInventoryService,
    private readonly bookings: ChannelBookingService,
  ) {}

  // Starts the worker (not under automated tests, which call runOnce themselves).
  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runOnce();
    } catch (error) {
      this.logger.error(`Channel sync run failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }

  // One full pass: queue new changes, free stuck jobs, and send every due job.
  async runOnce(now: Date = new Date()): Promise<SyncRunResult> {
    const queued = await this.queueChanges(now);
    await this.prisma.channelSyncJob.updateMany({ where: { status: 'RUNNING', updatedAt: { lt: new Date(now.getTime() - STUCK_MS) } }, data: { status: 'PENDING' } });
    let pushed = 0;
    let failed = 0;
    for (const job of await this.claimDue(now)) {
      if (await this.push(job, now)) pushed++;
      else failed++;
    }
    return { queued, pushed, failed };
  }

  // Sends a channel the whole sync window (Sync now), whatever changed.
  async syncNow(scope: { businessId: string; locationId: string }, channelId: string): Promise<{ jobId: string }> {
    const channel = await this.prisma.bookingChannel.findFirst({ where: { id: channelId, ...scope, archivedAt: null } });
    if (!channel) throw new NotFoundException('Channel not found.');
    if (!channel.availabilityUrl) throw new BadRequestException(['Add the channel’s availability address first.']);
    const today = await this.todayOf(scope.locationId);
    const job = await this.prisma.channelSyncJob.create({ data: { ...scope, channelId, fromDate: dateOnly(today), toDate: dateOnly(addDays(today, CHANNEL_LIMITS.syncDays)) } });
    return { jobId: job.id };
  }

  // Puts a failed job back in the queue (Retry).
  async retry(scope: { businessId: string; locationId: string }, jobId: string): Promise<void> {
    const { count } = await this.prisma.channelSyncJob.updateMany({ where: { id: jobId, ...scope, status: 'FAILED' }, data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lastError: null } });
    if (count === 0) throw new NotFoundException('No failed sync with this id.');
  }

  // Step 1: inventory changes → one waiting job per channel (dates merged).
  private async queueChanges(now: Date): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const changes = await tx.$queryRaw<{ id: string; locationId: string; businessId: string; fromDate: Date; toDate: Date }[]>`
        SELECT "id", "locationId", "businessId", "fromDate", "toDate" FROM "inventory_changes"
        WHERE "processedAt" IS NULL ORDER BY "createdAt" LIMIT 1000 FOR UPDATE SKIP LOCKED`;
      if (changes.length === 0) return 0;
      let queued = 0;
      const byLocation = new Map<string, typeof changes>();
      for (const change of changes) byLocation.set(change.locationId, [...(byLocation.get(change.locationId) ?? []), change]);
      for (const [locationId, rows] of byLocation) {
        const businessId = rows[0]!.businessId;
        const location = await tx.location.findFirst({ where: { id: locationId }, select: { timezone: true } });
        const range = location && coveringRange(rows.map((row) => ({ from: formatDateOnly(row.fromDate), to: formatDateOnly(row.toDate) })));
        const window = range && clampToSyncWindow(range, todayInTimeZone(location.timezone, now));
        if (!window) continue;
        const channels = await tx.bookingChannel.findMany({ where: { locationId, businessId, isActive: true, archivedAt: null, availabilityUrl: { not: null } }, select: { id: true } });
        for (const channel of channels) {
          const waiting = await tx.channelSyncJob.findFirst({ where: { channelId: channel.id, status: 'PENDING' }, orderBy: { createdAt: 'asc' } });
          if (waiting) {
            const merged = coveringRange([{ from: formatDateOnly(waiting.fromDate), to: formatDateOnly(waiting.toDate) }, window])!;
            await tx.channelSyncJob.update({ where: { id: waiting.id }, data: { fromDate: dateOnly(merged.from), toDate: dateOnly(merged.to) } });
          } else {
            await tx.channelSyncJob.create({ data: { businessId, locationId, channelId: channel.id, fromDate: dateOnly(window.from), toDate: dateOnly(window.to), nextAttemptAt: now } });
            queued++;
          }
        }
      }
      await tx.inventoryChange.updateMany({ where: { id: { in: changes.map((row) => row.id) } }, data: { processedAt: now } });
      return queued;
    });
  }

  // Step 2a: claims due jobs so no other worker sends them at the same time.
  private async claimDue(now: Date): Promise<(ChannelSyncJob & { channel: BookingChannel })[]> {
    const claimed = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "channel_sync_jobs" SET "status" = 'RUNNING', "updatedAt" = ${now}
      WHERE "id" IN (
        SELECT "id" FROM "channel_sync_jobs" WHERE "status" = 'PENDING' AND "nextAttemptAt" <= ${now}
        ORDER BY "nextAttemptAt" LIMIT ${CLAIM_BATCH} FOR UPDATE SKIP LOCKED
      )
      RETURNING "id"`;
    if (claimed.length === 0) return [];
    return this.prisma.channelSyncJob.findMany({ where: { id: { in: claimed.map((row) => row.id) } }, include: { channel: true }, orderBy: { createdAt: 'asc' } });
  }

  // Step 2b/3: sends one job and records the attempt. Returns whether it was delivered.
  private async push(job: ChannelSyncJob & { channel: BookingChannel }, now: Date): Promise<boolean> {
    const channel = job.channel;
    const attempt = job.attempts + 1;
    const started = Date.now();
    let ok = false;
    let httpStatus: number | null = null;
    let message: string;
    try {
      if (!channel.isActive || channel.archivedAt || !channel.availabilityUrl) throw new SyncError('The channel is switched off or has no availability address.', true);
      assertAllowedUrl(channel.availabilityUrl, this.config.get('NODE_ENV', { infer: true }));
      const scope = { businessId: job.businessId, locationId: job.locationId };
      const availability = await this.inventory.onlineAvailability(scope, formatDateOnly(job.fromDate), formatDateOnly(job.toDate));
      const location = await this.prisma.location.findFirstOrThrow({ where: { id: job.locationId }, select: { code: true, name: true } });
      const mappings = readMappings(channel.roomTypeMappings);
      const body = JSON.stringify({
        type: 'availability.update',
        channelId: channel.id,
        hotel: { locationId: job.locationId, code: location.code, name: location.name },
        fromDate: availability.fromDate,
        toDate: availability.toDate,
        generatedAt: new Date().toISOString(),
        roomTypes: availability.roomTypes
          .map((type) => ({ type, code: mappings.find((entry) => entry.roomTypeId === type.roomTypeId)?.code ?? (channel.kind === 'WEBSITE' ? type.roomTypeId : null) }))
          .filter((entry) => entry.code !== null)
          .map(({ type, code }) => ({ code, roomTypeId: type.roomTypeId, name: type.roomTypeName, nights: type.nights })),
      });
      const response = await fetch(channel.availabilityUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [CHANNEL_SIGNATURE_HEADER]: signBody(this.bookings.secretOf(channel), body), 'user-agent': 'CloudMyHotel-ChannelManager/1.0' },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
      });
      httpStatus = response.status;
      ok = response.ok;
      message = ok ? `Sent ${formatDateOnly(job.fromDate)} to ${formatDateOnly(job.toDate)}.` : `The channel answered ${response.status} ${response.statusText}`.trim();
    } catch (error) {
      message = error instanceof Error ? (error.name === 'TimeoutError' ? `No answer within ${PUSH_TIMEOUT_MS / 1000} seconds.` : error.message) : String(error);
      if (error instanceof SyncError && error.final) {
        await this.finish(job, attempt, false, null, message, Date.now() - started, now, true);
        return false;
      }
    }
    await this.finish(job, attempt, ok, httpStatus, message, Date.now() - started, now, false);
    return ok;
  }

  private async finish(job: ChannelSyncJob, attempt: number, ok: boolean, httpStatus: number | null, message: string, durationMs: number, now: Date, giveUp: boolean): Promise<void> {
    const text = message.slice(0, 500);
    const exhausted = !ok && (giveUp || syncExhausted(attempt));
    await this.prisma.$transaction([
      this.prisma.channelSyncLog.create({ data: { businessId: job.businessId, locationId: job.locationId, channelId: job.channelId, jobId: job.id, attempt, ok, httpStatus, message: text, durationMs } }),
      this.prisma.channelSyncJob.update({
        where: { id: job.id },
        data: ok
          ? { status: 'SUCCEEDED', attempts: attempt, completedAt: new Date(), lastError: null }
          : { status: exhausted ? 'FAILED' : 'PENDING', attempts: attempt, lastError: text, nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempt)) },
      }),
      this.prisma.bookingChannel.update({ where: { id: job.channelId }, data: ok ? { lastSyncAt: new Date(), lastSyncError: null } : { lastSyncError: text } }),
    ]);
  }

  private async todayOf(locationId: string): Promise<string> {
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: locationId }, select: { timezone: true } });
    return todayInTimeZone(location.timezone);
  }
}

// A push problem that retrying cannot fix.
class SyncError extends Error {
  constructor(
    message: string,
    readonly final: boolean,
  ) {
    super(message);
  }
}

// In production only https addresses on public hosts are called (not localhost or private networks).
export function assertAllowedUrl(url: string, nodeEnv: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SyncError('The availability address is not a valid URL.', true);
  }
  if (nodeEnv !== 'production') return;
  if (parsed.protocol !== 'https:') throw new SyncError('The availability address must start with https://', true);
  if (isPrivateHost(parsed.hostname)) throw new SyncError('The availability address must be a public internet address.', true);
}

// Whether a host name is local or in a private network range (literal addresses and localhost names only).
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host.includes(':')) return host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80') || host.startsWith('::ffff:');
  const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!v4) return false;
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}
