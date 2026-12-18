// Connecting a business's Google account and mapping its Google locations (owner request 2026-12-11).
//
// OAuth flow (session cookies are SameSite=Strict, so Google's redirect back carries no session):
//  1. POST /google-business/connect (signed-in Admin): a random state is stored hashed with the business and user, single
//     use, 10 minutes; the browser goes to Google's consent screen.
//  2. GET /public/google-business/oauth/callback (public): the state is checked, the code exchanged on the server, and the tokens kept
//     encrypted on the state row; the browser returns to CloudMyHotel with a one-time completion code.
//  3. POST /google-business/oauth/complete (signed-in again, same site): the completion code must belong to the same
//     business and user that started step 1; only then do the tokens become the business's connection.
// Tokens never leave the server. A Google location can be mapped by one CloudMyHotel business only.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GOOGLE_NOTIFICATION_TYPES,
  type GoogleAccountOption,
  type GoogleAvailableLocation,
  type GoogleBusinessStatus,
  type GoogleNotificationPreferences,
  type GoogleNotificationType,
} from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleApiError } from './google-api.client.js';
import { asHttp, GoogleBusinessCore, googleHttpError, mappingView } from './google-business-core.service.js';
import { randomToken, sha256Hex } from './google-crypto.js';
import { addressFromGoogle, addressText, type GLocation } from './google-mappers.js';
import { GooglePubSubVerifier } from './google-pubsub-verifier.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const LOCATION_READ_MASK = 'name,title,storefrontAddress,metadata,latlng';

interface IdTokenClaims {
  sub?: string;
  email?: string;
}

/** The claims of an id_token received directly from Google's token endpoint over TLS (no signature check needed there). */
function idTokenClaims(idToken: string | null): IdTokenClaims {
  if (!idToken) return {};
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as IdTokenClaims;
  } catch {
    return {};
  }
}

@Injectable()
export class GoogleConnectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly core: GoogleBusinessCore,
    private readonly audit: AuditLogService,
    private readonly config: ConfigService<Env, true>,
    private readonly pubsub: GooglePubSubVerifier,
  ) {}

  async status(auth: BusinessAuthContext): Promise<GoogleBusinessStatus> {
    const [connection, mappings, unread] = await Promise.all([
      this.prisma.googleBusinessConnection.findUnique({ where: { businessId: auth.businessId } }),
      this.core.mappings(auth.businessId),
      this.prisma.googleBusinessNotification.count({ where: { businessId: auth.businessId, readAt: null } }),
    ]);
    const locations = mappings.map(mappingView);
    return {
      configured: this.core.configured(),
      pubsubConfigured: Boolean(this.config.get('GOOGLE_PUBSUB_TOPIC', { infer: true })) && this.pubsub.configured(),
      mapsEmbedAvailable: Boolean(this.config.get('GOOGLE_MAPS_API_KEY', { infer: true })),
      connection: connection
        ? {
            status: connection.status,
            googleEmail: connection.googleEmail,
            connectedByName: connection.connectedByName,
            connectedAt: connection.connectedAt.toISOString(),
            lastError: connection.lastError,
            notificationsRegisteredAt: connection.notificationsRegisteredAt?.toISOString() ?? null,
          }
        : null,
      locations,
      activeMapping: locations.find((l) => l.cloudInnLocation.id === auth.activeLocationId) ?? null,
      unreadNotifications: unread,
    };
  }

  // ───────────── OAuth ─────────────

  async start(auth: BusinessAuthContext): Promise<{ url: string }> {
    this.core.assertConfigured();
    const state = randomToken();
    await this.prisma.googleOAuthState.create({ data: { stateHash: sha256Hex(state), businessId: auth.businessId, userId: auth.userId, expiresAt: new Date(Date.now() + STATE_TTL_MS) } });
    return { url: this.core.client.authorizationUrl(state) };
  }

  /** Handles Google's redirect; returns the CloudMyHotel page to send the browser to (never echoes Google's raw values). */
  async callback(query: { code?: string; state?: string; error?: string }): Promise<string> {
    const settings = `${this.config.get('FRONTEND_ORIGIN', { infer: true }).replace(/\/+$/, '')}/google-business/settings`;
    const fail = (reason: string) => `${settings}?google=error&reason=${encodeURIComponent(reason)}`;
    if (!this.core.configured() || !query.state || query.state.length > 200) return fail('invalid_state');
    const row = await this.prisma.googleOAuthState.findUnique({ where: { stateHash: sha256Hex(query.state) } });
    if (!row || row.usedAt || row.completionHash || row.expiresAt.getTime() < Date.now()) return fail('invalid_state');
    if (query.error || !query.code) {
      await this.prisma.googleOAuthState.update({ where: { id: row.id }, data: { usedAt: new Date() } });
      return fail(query.error === 'access_denied' ? 'access_denied' : 'google_error');
    }
    try {
      const tokens = await this.core.client.exchangeCode(query.code);
      if (!tokens.refreshToken) {
        await this.prisma.googleOAuthState.update({ where: { id: row.id }, data: { usedAt: new Date() } });
        return fail('no_refresh_token');
      }
      if (!tokens.scope.split(' ').includes('https://www.googleapis.com/auth/business.manage')) {
        await this.core.client.revoke(tokens.refreshToken);
        await this.prisma.googleOAuthState.update({ where: { id: row.id }, data: { usedAt: new Date() } });
        return fail('scope_missing');
      }
      const claims = idTokenClaims(tokens.idToken);
      const completion = randomToken();
      await this.prisma.googleOAuthState.update({
        where: { id: row.id },
        data: {
          completionHash: sha256Hex(completion),
          encryptedRefreshToken: this.core.encrypt(tokens.refreshToken),
          encryptedAccessToken: this.core.encrypt(tokens.accessToken),
          tokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
          scopes: tokens.scope.slice(0, 500),
          googleSubject: claims.sub?.slice(0, 64) ?? null,
          googleEmail: claims.email?.slice(0, 254) ?? null,
          expiresAt: new Date(Date.now() + STATE_TTL_MS),
        },
      });
      return `${settings}?google=connect&ref=${encodeURIComponent(completion)}`;
    } catch (error) {
      await this.prisma.googleOAuthState.update({ where: { id: row.id }, data: { usedAt: new Date() } });
      return fail(error instanceof GoogleApiError ? 'token_exchange_failed' : 'google_error');
    }
  }

  async complete(auth: BusinessAuthContext, ref: string, actor: AuditActor): Promise<GoogleBusinessStatus> {
    this.core.assertConfigured();
    const row = await this.prisma.googleOAuthState.findUnique({ where: { completionHash: sha256Hex(ref) } });
    // Only the same signed-in user of the same business who started the connection may complete it.
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now() || row.businessId !== auth.businessId || row.userId !== auth.userId || !row.encryptedRefreshToken) {
      throw new ConflictException('This Google connection link has expired or belongs to another sign-in. Click Connect Google Account again.');
    }
    const user = await this.prisma.businessUser.findUnique({ where: { id: auth.userId }, select: { name: true } });
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.googleOAuthState.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date(), encryptedRefreshToken: null, encryptedAccessToken: null } });
      if (claimed.count !== 1) throw new ConflictException('This Google connection link was already used.');
      const data = {
        googleSubject: row.googleSubject,
        googleEmail: row.googleEmail,
        encryptedRefreshToken: row.encryptedRefreshToken,
        encryptedAccessToken: row.encryptedAccessToken,
        tokenExpiresAt: row.tokenExpiresAt,
        scopes: row.scopes ?? '',
        status: 'ACTIVE' as const,
        connectedByUserId: auth.userId,
        connectedByName: user?.name ?? null,
        connectedAt: new Date(),
        disconnectedAt: null,
        lastError: null,
      };
      const connection = await tx.googleBusinessConnection.upsert({ where: { businessId: auth.businessId }, create: { businessId: auth.businessId, ...data }, update: data });
      await this.audit.record({ ...actor, action: 'google_business.connected', businessId: auth.businessId, entityType: 'GoogleBusinessConnection', entityId: connection.id, metadata: { googleEmail: row.googleEmail } }, tx);
    });
    return this.status(auth);
  }

  async disconnect(auth: BusinessAuthContext, actor: AuditActor): Promise<GoogleBusinessStatus> {
    const connection = await this.prisma.googleBusinessConnection.findUnique({ where: { businessId: auth.businessId } });
    if (!connection || connection.status === 'DISCONNECTED') return this.status(auth);
    const refreshToken = this.core.configured() ? this.core.decrypt(connection.encryptedRefreshToken) : null;
    if (refreshToken) await this.core.client.revoke(refreshToken);
    await this.prisma.$transaction(async (tx) => {
      await tx.googleBusinessConnection.update({
        where: { id: connection.id },
        data: { status: 'DISCONNECTED', encryptedRefreshToken: null, encryptedAccessToken: null, tokenExpiresAt: null, disconnectedAt: new Date(), notificationsRegisteredAt: null, lastError: null },
      });
      await this.audit.record({ ...actor, action: 'google_business.disconnected', businessId: auth.businessId, entityType: 'GoogleBusinessConnection', entityId: connection.id, metadata: {} }, tx);
    });
    return this.status(auth);
  }

  // ───────────── Accounts and locations ─────────────

  async accounts(businessId: string): Promise<GoogleAccountOption[]> {
    return this.core
      .withGoogle(businessId, async ({ token }) => {
        const out: GoogleAccountOption[] = [];
        let pageToken: string | undefined;
        for (let page = 0; page < 10; page += 1) {
          const body = await this.core.client.call<{ accounts?: { name?: string; accountName?: string; type?: string; role?: string }[]; nextPageToken?: string }>(token, 'GET', 'accountManagement', '/v1/accounts', { query: { pageSize: 20, pageToken } });
          for (const a of body.accounts ?? []) if (a.name) out.push({ name: a.name, accountName: a.accountName ?? a.name, type: a.type ?? 'ACCOUNT_TYPE_UNSPECIFIED', role: a.role ?? null });
          pageToken = body.nextPageToken;
          if (!pageToken) break;
        }
        return out;
      })
      .catch(asHttp);
  }

  async availableLocations(businessId: string, accountName: string): Promise<GoogleAvailableLocation[]> {
    if (!/^accounts\/[A-Za-z0-9_-]{1,100}$/.test(accountName)) throw new NotFoundException('Choose a Google account.');
    const google = await this.core
      .withGoogle(businessId, async ({ token }) => {
        const out: GLocation[] = [];
        let pageToken: string | undefined;
        for (let page = 0; page < 20; page += 1) {
          const body = await this.core.client.call<{ locations?: GLocation[]; nextPageToken?: string }>(token, 'GET', 'businessInformation', `/v1/${accountName}/locations`, { query: { readMask: LOCATION_READ_MASK, pageSize: 100, pageToken } });
          out.push(...(body.locations ?? []));
          pageToken = body.nextPageToken;
          if (!pageToken) break;
        }
        return out;
      })
      .catch(asHttp);
    const names = google.map((l) => l.name).filter((n): n is string => Boolean(n));
    const used = await this.prisma.googleBusinessLocation.findMany({ where: { googleLocationName: { in: names } }, select: { googleLocationName: true, businessId: true, location: { select: { id: true, name: true } } } });
    const byName = new Map(used.map((u) => [u.googleLocationName, u]));
    return google
      .filter((l): l is GLocation & { name: string } => Boolean(l.name))
      .map((l) => {
        const mapped = byName.get(l.name);
        const own = mapped && mapped.businessId === businessId;
        return {
          name: l.name,
          title: l.title ?? l.name,
          address: addressText(addressFromGoogle(l)),
          placeId: l.metadata?.placeId ?? null,
          mapsUri: l.metadata?.mapsUri ?? null,
          mappedTo: own ? { cloudInnLocationId: mapped.location.id, name: mapped.location.name } : null,
          unavailable: Boolean(mapped && !own),
        };
      });
  }

  async map(auth: BusinessAuthContext, body: { cloudInnLocationId: string; googleAccountName: string; googleLocationName: string }, actor: AuditActor): Promise<GoogleBusinessStatus> {
    const location = await this.prisma.location.findFirst({ where: { id: body.cloudInnLocationId, businessId: auth.businessId, archivedAt: null }, select: { id: true, name: true } });
    if (!location) throw new NotFoundException('Location not found.');
    const connection = await this.core.activeConnection(auth.businessId);
    // Reading the location with the business's own token proves its Google account may manage it.
    const google = await this.core
      .withConnection(connection, ({ token }) => this.core.client.call<GLocation>(token, 'GET', 'businessInformation', `/v1/${body.googleLocationName}`, { query: { readMask: LOCATION_READ_MASK } }))
      .catch(asHttp);
    try {
      await this.prisma.$transaction(async (tx) => {
        const created = await tx.googleBusinessLocation.create({
          data: {
            businessId: auth.businessId,
            locationId: location.id,
            connectionId: connection.id,
            googleAccountName: body.googleAccountName,
            googleLocationName: body.googleLocationName,
            title: (google.title ?? body.googleLocationName).slice(0, 200),
            placeId: google.metadata?.placeId ?? null,
            mapsUri: google.metadata?.mapsUri ?? null,
            newReviewUri: google.metadata?.newReviewUri ?? null,
            latitude: google.latlng?.latitude ?? null,
            longitude: google.latlng?.longitude ?? null,
          },
        });
        await this.audit.record(
          { ...actor, action: 'google_business.location_mapped', businessId: auth.businessId, locationId: location.id, entityType: 'GoogleBusinessLocation', entityId: created.id, metadata: { googleLocationName: body.googleLocationName, title: created.title } },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = String((error.meta as { target?: unknown } | undefined)?.target ?? '');
        throw new ConflictException(target.includes('googleLocationName') || target.includes('google_location') ? 'This Google location is already linked to a CloudMyHotel location.' : `${location.name} is already linked to a Google location. Unlink it first.`);
      }
      throw error;
    }
    return this.status(auth);
  }

  /** Unlinks a mapping. CloudMyHotel's own history (reply history, posts, notifications, sync log) is kept with its link
   *  cleared; the copies of Google's data (reviews, media, daily metrics) are removed, since they can be read from Google
   *  again. Nothing is changed on Google. */
  async unmap(auth: BusinessAuthContext, mappingId: string, actor: AuditActor): Promise<GoogleBusinessStatus> {
    const mapping = await this.prisma.googleBusinessLocation.findFirst({ where: { id: mappingId, businessId: auth.businessId } });
    if (!mapping) throw new NotFoundException('Link not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.googleBusinessReviewReplyHistory.updateMany({ where: { review: { googleLocationId: mapping.id } }, data: { reviewId: null } });
      await tx.googleBusinessReview.deleteMany({ where: { googleLocationId: mapping.id } });
      await tx.googleBusinessMedia.deleteMany({ where: { googleLocationId: mapping.id } });
      await tx.googleBusinessPost.updateMany({ where: { googleLocationId: mapping.id }, data: { googleLocationId: null } });
      await tx.googleBusinessPerformance.deleteMany({ where: { googleLocationId: mapping.id } });
      await tx.googleBusinessNotification.updateMany({ where: { googleLocationId: mapping.id }, data: { googleLocationId: null } });
      await tx.googleBusinessSyncLog.updateMany({ where: { googleLocationId: mapping.id }, data: { googleLocationId: null } });
      await tx.googleBusinessLocation.delete({ where: { id: mapping.id } });
      await this.audit.record(
        { ...actor, action: 'google_business.location_unmapped', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessLocation', entityId: mapping.id, metadata: { googleLocationName: mapping.googleLocationName, title: mapping.title } },
        tx,
      );
    });
    return this.status(auth);
  }

  // ───────────── Notification preferences and registration ─────────────

  async preferences(businessId: string): Promise<GoogleNotificationPreferences> {
    const connection = await this.prisma.googleBusinessConnection.findUnique({ where: { businessId }, select: { notificationTypes: true } });
    return { types: (connection?.notificationTypes ?? ['NEW_REVIEW', 'UPDATED_REVIEW', 'GOOGLE_UPDATE']).filter((t): t is GoogleNotificationType => (GOOGLE_NOTIFICATION_TYPES as readonly string[]).includes(t)) };
  }

  async savePreferences(businessId: string, types: GoogleNotificationType[], actor: AuditActor): Promise<GoogleNotificationPreferences> {
    const connection = await this.core.activeConnection(businessId);
    await this.prisma.$transaction(async (tx) => {
      await tx.googleBusinessConnection.update({ where: { id: connection.id }, data: { notificationTypes: [...new Set(types)] } });
      await this.audit.record({ ...actor, action: 'google_business.notification_preferences_updated', businessId, entityType: 'GoogleBusinessConnection', entityId: connection.id, metadata: { types } }, tx);
    });
    return this.preferences(businessId);
  }

  /** Registers CloudMyHotel's Pub/Sub topic on each Google account of the business's mapped locations (Notifications API). */
  async registerNotifications(businessId: string, actor: AuditActor): Promise<GoogleBusinessStatus['connection']> {
    const topic = this.config.get('GOOGLE_PUBSUB_TOPIC', { infer: true });
    if (!topic || !this.pubsub.configured()) throw googleHttpError('GOOGLE_NOT_CONFIGURED', 'Real-time notifications are not set up on this CloudMyHotel server (Pub/Sub topic and push audience). Reviews are still synchronized on a schedule.');
    const connection = await this.core.activeConnection(businessId);
    const accounts = [...new Set((await this.core.mappings(businessId)).map((m) => m.googleAccountName))];
    if (accounts.length === 0) throw new ConflictException('Link at least one Google location first.');
    await this.core
      .withConnection(connection, async ({ token }) => {
        for (const account of accounts) {
          await this.core.client.call(token, 'PATCH', 'notifications', `/v1/${account}/notificationSetting`, {
            query: { updateMask: 'pubsubTopic,notificationTypes' },
            body: { name: `${account}/notificationSetting`, pubsubTopic: topic, notificationTypes: [...GOOGLE_NOTIFICATION_TYPES] },
          });
        }
      })
      .catch(asHttp);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.googleBusinessConnection.update({ where: { id: connection.id }, data: { notificationsRegisteredAt: new Date() } });
      await this.audit.record({ ...actor, action: 'google_business.notifications_registered', businessId, entityType: 'GoogleBusinessConnection', entityId: connection.id, metadata: { accounts: accounts.length } }, tx);
      return row;
    });
    return {
      status: updated.status,
      googleEmail: updated.googleEmail,
      connectedByName: updated.connectedByName,
      connectedAt: updated.connectedAt.toISOString(),
      lastError: updated.lastError,
      notificationsRegisteredAt: updated.notificationsRegisteredAt?.toISOString() ?? null,
    };
  }
}
