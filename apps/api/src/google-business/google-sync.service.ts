// Synchronization, Performance, Notifications, and Super Admin monitoring of the Google Business Profile integration
// (owner request 2026-12-11).
//
// - Scheduled synchronization: every few minutes this server looks for mapped locations not synchronized for
//   GOOGLE_SYNC_INTERVAL_MINUTES (default 6 hours) and synchronizes up to five, one after another (no aggressive polling).
//   A location is claimed with one atomic UPDATE (a lease), so two servers or a manual sync never run it at the same
//   time. Each step (profile, reviews, media, posts, performance) has its own sync-log entry; Google 429/5xx answers are
//   retried with backoff by the client.
// - Notifications: Google Pub/Sub pushes are verified (OIDC), matched to the one business whose mapping has the location,
//   stored once per Pub/Sub message id, and a review notification triggers a review sync. Notifications are a speed-up
//   only: the schedule keeps everything current without them.
import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GOOGLE_DAILY_METRIC_LABELS,
  GOOGLE_DAILY_METRICS,
  GOOGLE_NOTIFICATION_TYPE_LABELS,
  GOOGLE_PERFORMANCE_MAX_DAYS,
  type GoogleBusinessMonitor,
  type GoogleDailyMetric,
  type GoogleNotificationRow,
  type GooglePerformanceView,
  type Paginated,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleApiError } from './google-api.client.js';
import { asHttp, GoogleBusinessCore, type ConnectionRow, type MappingRow } from './google-business-core.service.js';
import { GoogleContentService } from './google-content.service.js';
import { dailyRangeQuery, metricRows, parseNotification } from './google-mappers.js';
import { GoogleProfileService } from './google-profile.service.js';
import { GooglePubSubVerifier } from './google-pubsub-verifier.js';

const TICK_MS = 5 * 60 * 1000;
const LOCATIONS_PER_TICK = 5;
const LEASE_MINUTES = 30;
const MANUAL_SYNC_COOLDOWN_MS = 2 * 60 * 1000;
/** Days of metrics read on each synchronization (Google's figures for the last days can still change). */
const PERFORMANCE_SYNC_DAYS = 45;

const day = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (text: string, n: number) => day(new Date(Date.parse(`${text}T00:00:00Z`) + n * 86_400_000));

@Injectable()
export class GoogleSyncService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(GoogleSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly core: GoogleBusinessCore,
    private readonly content: GoogleContentService,
    private readonly profile: GoogleProfileService,
    private readonly verifier: GooglePubSubVerifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    const minutes = this.config.get('GOOGLE_SYNC_INTERVAL_MINUTES', { infer: true });
    // Not in automated tests (they call syncDue directly), and not without an OAuth client.
    if (minutes <= 0 || this.config.get('NODE_ENV', { infer: true }) === 'test' || !this.core.configured()) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.syncDue('schedule');
      // OAuth states are short-lived: wipe their tokens when expired and remove week-old rows.
      await this.prisma.googleOAuthState.updateMany({ where: { expiresAt: { lt: new Date() }, encryptedRefreshToken: { not: null } }, data: { encryptedRefreshToken: null, encryptedAccessToken: null } });
      await this.prisma.googleOAuthState.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
    } catch (error) {
      this.logger.error('Scheduled Google synchronization failed', error instanceof Error ? error.stack : undefined);
    } finally {
      this.ticking = false;
    }
  }

  /** Synchronizes up to five due locations (also used by tests). Returns how many were synchronized. */
  async syncDue(trigger: 'schedule' | 'test'): Promise<number> {
    const minutes = Math.max(1, this.config.get('GOOGLE_SYNC_INTERVAL_MINUTES', { infer: true }));
    const due = await this.prisma.googleBusinessLocation.findMany({
      where: { connection: { status: 'ACTIVE' }, OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(Date.now() - minutes * 60_000) } }], syncStatus: { not: 'RUNNING' } },
      orderBy: [{ lastSyncedAt: { sort: 'asc', nulls: 'first' } }],
      take: LOCATIONS_PER_TICK,
      select: { id: true },
    });
    let done = 0;
    for (const { id } of due) if (await this.syncLocation(id, trigger).catch(() => false)) done += 1;
    return done;
  }

  /** Claims a location for synchronization (atomic lease); false when another sync holds it. */
  private async claim(mappingId: string): Promise<boolean> {
    // One UPDATE … WHERE, so two servers (or a manual and a scheduled sync) cannot both claim it.
    const claimed = await this.prisma.googleBusinessLocation.updateMany({
      where: { id: mappingId, OR: [{ syncStatus: { not: 'RUNNING' } }, { updatedAt: { lt: new Date(Date.now() - LEASE_MINUTES * 60_000) } }] },
      data: { syncStatus: 'RUNNING' },
    });
    return claimed.count === 1;
  }

  /** Synchronizes one mapped location: profile, reviews, media, posts, and performance. */
  async syncLocation(mappingId: string, trigger: string): Promise<boolean> {
    if (!(await this.claim(mappingId))) return false;
    const mapping = await this.prisma.googleBusinessLocation.findUniqueOrThrow({ where: { id: mappingId } });
    let failure: string | null = null;
    try {
      const connection = await this.prisma.googleBusinessConnection.findUniqueOrThrow({ where: { id: mapping.connectionId } });
      if (connection.status !== 'ACTIVE' || connection.businessId !== mapping.businessId) throw new GoogleApiError('GOOGLE_NOT_CONNECTED', 'The Google account is not connected.', null);
      const steps: [string, (token: string) => Promise<unknown>][] = [
        ['profile', (token) => this.profile.refreshSnapshot(connection, token, mapping)],
        ['reviews', (token) => this.content.syncReviews(token, mapping)],
        ['media', (token) => this.content.syncMedia(token, mapping)],
        ['posts', (token) => this.content.syncPosts(token, mapping)],
        ['performance', (token) => this.syncPerformance(token, mapping)],
      ];
      for (const [operation, step] of steps) {
        try {
          await this.core.logged({ businessId: mapping.businessId, googleLocationId: mapping.id, operation, trigger }, () => this.core.withConnection(connection, ({ token }) => step(token)));
        } catch (error) {
          failure ??= error instanceof GoogleApiError ? error.message : 'Synchronization failed.';
          // Without access nothing else can work; stop here.
          if (error instanceof GoogleApiError && ['GOOGLE_RECONNECT_REQUIRED', 'GOOGLE_ACCESS_NOT_APPROVED', 'GOOGLE_NOT_CONNECTED'].includes(error.code)) break;
        }
      }
    } catch (error) {
      failure = error instanceof GoogleApiError ? error.message : 'Synchronization failed.';
    }
    await this.prisma.googleBusinessLocation.update({ where: { id: mappingId }, data: { syncStatus: failure ? 'FAILED' : 'OK', lastSyncedAt: new Date(), lastError: failure?.slice(0, 500) ?? null } });
    return !failure;
  }

  /** The Admin's "Sync now" for the active location (at most once every two minutes). */
  async manualSync(auth: BusinessAuthContext): Promise<{ ok: boolean; message: string }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    await this.core.activeConnection(auth.businessId);
    if (mapping.syncStatus === 'RUNNING') throw new HttpException('A synchronization of this location is already running.', HttpStatus.TOO_MANY_REQUESTS);
    if (mapping.lastSyncedAt && Date.now() - mapping.lastSyncedAt.getTime() < MANUAL_SYNC_COOLDOWN_MS) throw new HttpException('This location was synchronized less than two minutes ago. Try again shortly.', HttpStatus.TOO_MANY_REQUESTS);
    const ok = await this.syncLocation(mapping.id, 'manual');
    const after = await this.prisma.googleBusinessLocation.findUniqueOrThrow({ where: { id: mapping.id }, select: { lastError: true } });
    return { ok, message: ok ? 'Synchronized with Google.' : (after.lastError ?? 'Synchronization failed.') };
  }

  // ───────────── Performance ─────────────

  async syncPerformance(token: string, mapping: MappingRow, from?: string, to?: string): Promise<number> {
    // Google's latest complete day is usually two or three days ago; asking up to yesterday is safe.
    const end = to ?? addDays(day(new Date()), -1);
    const start = from ?? addDays(end, -(PERFORMANCE_SYNC_DAYS - 1));
    const body = await this.core.client.call<Parameters<typeof metricRows>[0]>(token, 'GET', 'performance', `/v1/${mapping.googleLocationName}:fetchMultiDailyMetricsTimeSeries`, {
      query: { dailyMetrics: GOOGLE_DAILY_METRICS, ...dailyRangeQuery(start, end) },
    });
    const rows = metricRows(body);
    const now = new Date();
    for (const row of rows) {
      await this.prisma.googleBusinessPerformance.upsert({
        where: { googleLocationId_date_metric: { googleLocationId: mapping.id, date: new Date(row.date), metric: row.metric } },
        create: { googleLocationId: mapping.id, date: new Date(row.date), metric: row.metric, value: BigInt(row.value), syncedAt: now },
        update: { value: BigInt(row.value), syncedAt: now },
      });
    }
    await this.prisma.googleBusinessLocation.update({ where: { id: mapping.id }, data: { performanceSyncedAt: now } });
    return rows.length;
  }

  private range(from?: string, to?: string): { from: string; to: string } {
    const end = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : addDays(day(new Date()), -1);
    const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : addDays(end, -27);
    if (start > end) throw new BadRequestException('The start date must be before the end date.');
    const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
    if (days > GOOGLE_PERFORMANCE_MAX_DAYS) throw new BadRequestException(`Choose at most ${GOOGLE_PERFORMANCE_MAX_DAYS} days.`);
    return { from: start, to: end };
  }

  async performance(auth: BusinessAuthContext, query: { from?: string; to?: string }): Promise<GooglePerformanceView> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const { from, to } = this.range(query.from, query.to);
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
    const prevFrom = addDays(from, -days);
    const prevTo = addDays(from, -1);
    const rows = await this.prisma.googleBusinessPerformance.findMany({ where: { googleLocationId: mapping.id, date: { gte: new Date(prevFrom), lte: new Date(to) } }, orderBy: { date: 'asc' } });
    const oldest = await this.prisma.googleBusinessPerformance.findFirst({ where: { googleLocationId: mapping.id }, orderBy: { date: 'asc' }, select: { date: true } });
    const havePrevious = Boolean(oldest && day(oldest.date) <= prevFrom);
    const metrics = GOOGLE_DAILY_METRICS.map((metric) => {
      const own = rows.filter((r) => r.metric === metric);
      const current = own.filter((r) => day(r.date) >= from);
      const previous = own.filter((r) => day(r.date) <= prevTo);
      return {
        metric,
        label: GOOGLE_DAILY_METRIC_LABELS[metric],
        total: current.reduce((s, r) => s + Number(r.value), 0),
        previousTotal: havePrevious ? previous.reduce((s, r) => s + Number(r.value), 0) : null,
        daily: current.map((r) => ({ date: day(r.date), value: Number(r.value) })),
      };
    }).filter((m) => m.daily.length > 0 || m.total > 0);
    const monthly = new Map<string, Partial<Record<GoogleDailyMetric, number>>>();
    for (const r of rows) {
      const d = day(r.date);
      if (d < from) continue;
      const month = d.slice(0, 7);
      const entry = monthly.get(month) ?? {};
      const metric = r.metric as GoogleDailyMetric;
      entry[metric] = (entry[metric] ?? 0) + Number(r.value);
      monthly.set(month, entry);
    }
    return { from, to, metrics, monthly: [...monthly.entries()].map(([month, values]) => ({ month, values })), syncedAt: mapping.performanceSyncedAt?.toISOString() ?? null };
  }

  async refreshPerformance(auth: BusinessAuthContext, query: { from?: string; to?: string }): Promise<GooglePerformanceView> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const { from, to } = this.range(query.from, query.to);
    // The comparison period is read too, so "previous period" figures are real Google numbers.
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
    const start = addDays(from, -Math.min(days, GOOGLE_PERFORMANCE_MAX_DAYS - days));
    await this.core
      .logged({ businessId: auth.businessId, googleLocationId: mapping.id, operation: 'performance', trigger: 'manual' }, () => this.core.withGoogle(auth.businessId, ({ token }) => this.syncPerformance(token, mapping, start, to)))
      .catch(asHttp);
    return this.performance(auth, { from, to });
  }

  // ───────────── Notifications ─────────────

  /** Handles a Pub/Sub push. Throws on an unverifiable request (401); unknown locations are acknowledged and ignored. */
  async receivePush(authorization: string | undefined, body: { message?: { data?: string; messageId?: string; message_id?: string; attributes?: Record<string, string> } }): Promise<void> {
    await this.verifier.verify(authorization).catch(() => {
      throw new UnauthorizedException('The push request could not be verified.');
    });
    const message = body.message;
    const messageId = message?.messageId ?? message?.message_id;
    if (!message || !messageId) return;
    const parsed = parseNotification(message);
    if (!parsed?.locationName) return;
    const mapping = await this.prisma.googleBusinessLocation.findUnique({ where: { googleLocationName: parsed.locationName }, include: { connection: { select: { status: true, notificationTypes: true } } } });
    if (!mapping || mapping.connection.status === 'DISCONNECTED') return;
    const created = await this.prisma.googleBusinessNotification.createMany({
      data: [{ businessId: mapping.businessId, googleLocationId: mapping.id, pubsubMessageId: messageId.slice(0, 120), notificationType: parsed.type.slice(0, 60), payload: { type: parsed.type, location: parsed.locationName, review: parsed.reviewName } as Prisma.InputJsonValue }],
      skipDuplicates: true,
    });
    if (created.count === 1 && (parsed.type === 'NEW_REVIEW' || parsed.type === 'UPDATED_REVIEW') && mapping.connection.status === 'ACTIVE') {
      const connection = (await this.prisma.googleBusinessConnection.findUnique({ where: { id: mapping.connectionId } })) as ConnectionRow;
      void this.core
        .logged({ businessId: mapping.businessId, googleLocationId: mapping.id, operation: 'reviews', trigger: 'notification' }, () => this.core.withConnection(connection, ({ token }) => this.content.syncReviews(token, mapping)))
        .catch(() => undefined);
    }
  }

  private link(type: string): string | null {
    if (type === 'NEW_REVIEW' || type === 'UPDATED_REVIEW') return '/google-business/reviews';
    if (type === 'NEW_CUSTOMER_MEDIA') return '/google-business/media';
    if (type === 'GOOGLE_UPDATE' || type === 'DUPLICATE_LOCATION' || type === 'VOICE_OF_MERCHANT_UPDATED') return '/google-business/profile';
    return null;
  }

  async notifications(auth: BusinessAuthContext, query: { page?: number; pageSize?: number; unread?: boolean }): Promise<Paginated<GoogleNotificationRow>> {
    const connection = await this.prisma.googleBusinessConnection.findUnique({ where: { businessId: auth.businessId }, select: { notificationTypes: true } });
    const types = connection?.notificationTypes ?? ['NEW_REVIEW', 'UPDATED_REVIEW', 'GOOGLE_UPDATE'];
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(5, query.pageSize ?? 20));
    const where: Prisma.GoogleBusinessNotificationWhereInput = { businessId: auth.businessId, notificationType: { in: types }, ...(query.unread ? { readAt: null } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.googleBusinessNotification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { location: { select: { title: true } } } }),
      this.prisma.googleBusinessNotification.count({ where }),
    ]);
    return {
      items: rows.map((n) => ({
        id: n.id,
        type: n.notificationType,
        label: GOOGLE_NOTIFICATION_TYPE_LABELS[n.notificationType as keyof typeof GOOGLE_NOTIFICATION_TYPE_LABELS] ?? n.notificationType,
        locationName: n.location?.title ?? null,
        link: this.link(n.notificationType),
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    };
  }

  async markRead(auth: BusinessAuthContext, id: string | 'all'): Promise<void> {
    if (id === 'all') {
      await this.prisma.googleBusinessNotification.updateMany({ where: { businessId: auth.businessId, readAt: null }, data: { readAt: new Date() } });
      return;
    }
    const updated = await this.prisma.googleBusinessNotification.updateMany({ where: { id, businessId: auth.businessId }, data: { readAt: new Date() } });
    if (updated.count === 0) throw new NotFoundException('Notification not found.');
  }

  // ───────────── Super Admin monitoring (no tokens, no review content) ─────────────

  async monitor(): Promise<GoogleBusinessMonitor> {
    const since = new Date(Date.now() - 86_400_000);
    const [connections, mappedLocations, failed, ok, last, errors] = await Promise.all([
      this.prisma.googleBusinessConnection.findMany({
        select: { businessId: true, status: true, lastError: true, business: { select: { name: true } }, locations: { select: { lastSyncedAt: true, lastError: true } } },
        orderBy: { connectedAt: 'desc' },
        take: 500,
      }),
      this.prisma.googleBusinessLocation.count(),
      this.prisma.googleBusinessSyncLog.count({ where: { status: 'FAILED', startedAt: { gte: since } } }),
      this.prisma.googleBusinessSyncLog.count({ where: { status: 'OK', startedAt: { gte: since } } }),
      this.prisma.googleBusinessSyncLog.findFirst({ where: { status: 'OK' }, orderBy: { startedAt: 'desc' }, select: { completedAt: true } }),
      this.prisma.googleBusinessSyncLog.findMany({ where: { status: 'FAILED' }, orderBy: { startedAt: 'desc' }, take: 50, include: { business: { select: { name: true } } } }),
    ]);
    const count = (status: string) => connections.filter((c) => c.status === status).length;
    return {
      configured: this.core.configured(),
      pubsubConfigured: Boolean(this.config.get('GOOGLE_PUBSUB_TOPIC', { infer: true })) && this.verifier.configured(),
      connections: { total: connections.length, active: count('ACTIVE'), needsReconnect: count('NEEDS_RECONNECT'), disconnected: count('DISCONNECTED') },
      mappedLocations,
      failedSyncs24h: failed,
      successfulSyncs24h: ok,
      lastSyncAt: last?.completedAt?.toISOString() ?? null,
      businesses: connections.map((c) => {
        const synced = c.locations.map((l) => l.lastSyncedAt).filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime());
        return {
          businessId: c.businessId,
          businessName: c.business.name,
          status: c.status,
          locations: c.locations.length,
          lastSyncedAt: synced[0]?.toISOString() ?? null,
          lastError: c.lastError ?? c.locations.find((l) => l.lastError)?.lastError ?? null,
        };
      }),
      recentErrors: errors.map((e) => ({ id: e.id, at: e.startedAt.toISOString(), businessName: e.business?.name ?? null, operation: e.operation, errorCode: e.errorCode, message: e.errorMessage })),
    };
  }
}
