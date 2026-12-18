// The heart of the Google Business Profile integration (owner request 2026-12-11): whether it is configured, the business's
// connection, a valid access token (refreshed when it expires, and the connection marked "Reconnect needed" when Google
// revokes it), the Google location mapped to the session's active CloudMyHotel location, Google errors as HTTP answers, and
// the sync log. Every lookup is by the business from the session, so one tenant can never reach another's Google data.
import { ConflictException, HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GoogleErrorCode, GoogleLocationMapping } from '@hms/shared';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleApiClient, GoogleApiError } from './google-api.client.js';
import { decryptGoogleToken, encryptGoogleToken } from './google-crypto.js';

export type ConnectionRow = NonNullable<Awaited<ReturnType<PrismaService['googleBusinessConnection']['findUnique']>>>;
export type MappingRow = NonNullable<Awaited<ReturnType<PrismaService['googleBusinessLocation']['findUnique']>>>;

/** A Google call made for a business: the access token and the mapped location (when one was needed). */
export interface GoogleContext {
  connection: ConnectionRow;
  token: string;
}

const STATUS_FOR: Record<GoogleErrorCode, number> = {
  GOOGLE_NOT_CONFIGURED: 503,
  GOOGLE_NOT_CONNECTED: 409,
  GOOGLE_RECONNECT_REQUIRED: 409,
  GOOGLE_LOCATION_NOT_MAPPED: 409,
  GOOGLE_ACCESS_NOT_APPROVED: 502,
  GOOGLE_PERMISSION_DENIED: 502,
  GOOGLE_NOT_FOUND: 404,
  GOOGLE_INVALID_ARGUMENT: 400,
  GOOGLE_RATE_LIMITED: 503,
  GOOGLE_UNAVAILABLE: 502,
};

/** A Google problem as an HTTP answer with a code the web app understands. */
export function googleHttpError(code: GoogleErrorCode, message: string): HttpException {
  return new HttpException({ statusCode: STATUS_FOR[code], message, code, error: code }, STATUS_FOR[code]);
}

/** Rethrows Google errors as HTTP answers; other errors pass through. */
export function asHttp(error: unknown): never {
  if (error instanceof GoogleApiError) throw googleHttpError(error.code, error.message);
  throw error;
}

const MAPPING_INCLUDE = { location: { select: { id: true, name: true } } } as const;
type MappingWithLocation = MappingRow & { location: { id: string; name: string } };

export function mappingView(row: MappingWithLocation): GoogleLocationMapping {
  return {
    id: row.id,
    cloudInnLocation: { id: row.location.id, name: row.location.name },
    googleAccountName: row.googleAccountName,
    googleLocationName: row.googleLocationName,
    title: row.title,
    placeId: row.placeId,
    mapsUri: row.mapsUri,
    newReviewUri: row.newReviewUri,
    syncStatus: row.syncStatus,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastError: row.lastError,
    averageRating: row.averageRating === null ? null : Number(row.averageRating),
    totalReviewCount: row.totalReviewCount,
  };
}

@Injectable()
export class GoogleBusinessCore {
  private readonly logger = new Logger(GoogleBusinessCore.name);
  /** Refreshes in progress per connection, so parallel requests share one refresh. */
  private readonly refreshing = new Map<string, Promise<string>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    readonly client: GoogleApiClient,
  ) {}

  configured(): boolean {
    return Boolean(this.config.get('GOOGLE_CLIENT_ID', { infer: true }) && this.config.get('GOOGLE_CLIENT_SECRET', { infer: true }) && this.config.get('GOOGLE_REDIRECT_URI', { infer: true }) && this.config.get('GOOGLE_TOKEN_ENCRYPTION_KEY', { infer: true }));
  }

  assertConfigured(): void {
    if (!this.configured()) throw googleHttpError('GOOGLE_NOT_CONFIGURED', 'The Google Business Profile integration is not set up on this CloudMyHotel server yet. Ask the CloudMyHotel administrator.');
  }

  private secret(): string {
    const key = this.config.get('GOOGLE_TOKEN_ENCRYPTION_KEY', { infer: true });
    if (!key) throw new ServiceUnavailableException('Google token encryption is not configured.');
    return key;
  }

  encrypt(token: string): string {
    return this.encryptWith(token);
  }

  private encryptWith(token: string): string {
    return encryptGoogleToken(this.secret(), token);
  }

  decrypt(stored: string | null): string | null {
    return stored ? decryptGoogleToken(this.secret(), stored) : null;
  }

  /** The business's connection, refusing when there is none usable. */
  async activeConnection(businessId: string): Promise<ConnectionRow> {
    this.assertConfigured();
    const connection = await this.prisma.googleBusinessConnection.findUnique({ where: { businessId } });
    if (!connection || connection.status === 'DISCONNECTED') throw googleHttpError('GOOGLE_NOT_CONNECTED', 'Connect the business’s Google account first (Google Business Profile → Settings).');
    if (connection.status === 'NEEDS_RECONNECT') throw googleHttpError('GOOGLE_RECONNECT_REQUIRED', 'Google no longer accepts CloudMyHotel’s access. Reconnect the Google account (Google Business Profile → Settings).');
    return connection;
  }

  /** A valid access token for the connection (refreshing it when it expires within a minute). */
  async accessToken(connection: ConnectionRow, force = false): Promise<string> {
    const current = this.decrypt(connection.encryptedAccessToken);
    if (!force && current && connection.tokenExpiresAt && connection.tokenExpiresAt.getTime() - Date.now() > 60_000) return current;
    const pending = this.refreshing.get(connection.id);
    if (pending) return pending;
    const run = this.refreshToken(connection).finally(() => this.refreshing.delete(connection.id));
    this.refreshing.set(connection.id, run);
    return run;
  }

  private async refreshToken(connection: ConnectionRow): Promise<string> {
    const refreshToken = this.decrypt(connection.encryptedRefreshToken);
    if (!refreshToken) {
      await this.markReconnect(connection.id, 'The stored Google access could not be read (the encryption key changed). Reconnect the Google account.');
      throw new GoogleApiError('GOOGLE_RECONNECT_REQUIRED', 'Reconnect the Google account (the stored access could not be read).', null);
    }
    try {
      const fresh = await this.client.refresh(refreshToken);
      await this.prisma.googleBusinessConnection.update({
        where: { id: connection.id },
        data: {
          encryptedAccessToken: this.encryptWith(fresh.accessToken),
          tokenExpiresAt: new Date(Date.now() + fresh.expiresIn * 1000),
          ...(fresh.refreshToken ? { encryptedRefreshToken: this.encryptWith(fresh.refreshToken) } : {}),
          lastError: null,
        },
      });
      return fresh.accessToken;
    } catch (error) {
      if (error instanceof GoogleApiError && error.code === 'GOOGLE_RECONNECT_REQUIRED') await this.markReconnect(connection.id, error.message);
      throw error;
    }
  }

  async markReconnect(connectionId: string, message: string): Promise<void> {
    await this.prisma.googleBusinessConnection.update({ where: { id: connectionId }, data: { status: 'NEEDS_RECONNECT', encryptedAccessToken: null, tokenExpiresAt: null, lastError: message.slice(0, 500) } });
  }

  /** Runs Google calls for a business with a valid token; a 401 refreshes once and retries, then asks to reconnect. */
  async withGoogle<T>(businessId: string, fn: (ctx: GoogleContext) => Promise<T>): Promise<T> {
    const connection = await this.activeConnection(businessId);
    return this.withConnection(connection, fn);
  }

  async withConnection<T>(connection: ConnectionRow, fn: (ctx: GoogleContext) => Promise<T>): Promise<T> {
    let token = await this.accessToken(connection);
    try {
      return await fn({ connection, token });
    } catch (error) {
      if (!(error instanceof GoogleApiError) || error.code !== 'GOOGLE_RECONNECT_REQUIRED' || error.httpStatus !== 401) throw error;
      token = await this.accessToken(connection, true);
      try {
        return await fn({ connection, token });
      } catch (again) {
        if (again instanceof GoogleApiError && again.code === 'GOOGLE_RECONNECT_REQUIRED') await this.markReconnect(connection.id, again.message);
        throw again;
      }
    }
  }

  /** The Google location mapped to a CloudMyHotel location of the business (404-style error when none). */
  async mappingFor(businessId: string, locationId: string | null): Promise<MappingWithLocation> {
    if (!locationId) throw new ConflictException('Choose a location first.');
    const mapping = await this.prisma.googleBusinessLocation.findFirst({ where: { businessId, locationId }, include: MAPPING_INCLUDE });
    if (!mapping) throw googleHttpError('GOOGLE_LOCATION_NOT_MAPPED', 'This CloudMyHotel location is not linked to a Google Business Profile location yet (Google Business Profile → Settings).');
    return mapping;
  }

  async mappings(businessId: string): Promise<MappingWithLocation[]> {
    return this.prisma.googleBusinessLocation.findMany({ where: { businessId }, include: MAPPING_INCLUDE, orderBy: { createdAt: 'asc' } });
  }

  // ───────────── Sync log ─────────────

  async logStart(entry: { businessId: string | null; googleLocationId: string | null; operation: string; trigger: string }): Promise<string> {
    const row = await this.prisma.googleBusinessSyncLog.create({ data: { ...entry, status: 'RUNNING' }, select: { id: true } });
    return row.id;
  }

  async logEnd(id: string, error: unknown | null): Promise<void> {
    const failure = error instanceof GoogleApiError ? { code: error.code, message: error.message } : error ? { code: 'INTERNAL', message: error instanceof HttpException ? String((error.getResponse() as { message?: unknown }).message ?? error.message) : 'Unexpected error' } : null;
    if (error && !(error instanceof GoogleApiError) && !(error instanceof HttpException)) this.logger.error('Google Business Profile sync failed', error instanceof Error ? error.stack : undefined);
    await this.prisma.googleBusinessSyncLog.update({
      where: { id },
      data: { status: failure ? 'FAILED' : 'OK', errorCode: failure?.code ?? null, errorMessage: failure?.message.slice(0, 500) ?? null, completedAt: new Date() },
    });
  }

  /** Runs an operation with a sync-log entry (rethrowing its error). */
  async logged<T>(entry: { businessId: string | null; googleLocationId: string | null; operation: string; trigger: string }, fn: () => Promise<T>): Promise<T> {
    const id = await this.logStart(entry);
    try {
      const result = await fn();
      await this.logEnd(id, null);
      return result;
    } catch (error) {
      await this.logEnd(id, error);
      throw error;
    }
  }
}
