// Integration tests for the Google Business Profile integration (owner request 2026-12-11), against the test database and a
// local stand-in for Google (test/support/fake-google-server.mjs): no request reaches Google and no real credentials are
// used. Covers permissions, the OAuth flow (state, completion by the same user, refresh token and scope checks), encrypted
// tokens that never reach responses, account and location mapping with tenant isolation, profile / hours / hotel
// information / maps, reviews and replies with history, photo upload checks, posts, performance, scheduled and manual
// synchronization, token refresh and revoked access, "API access not approved", Pub/Sub push verification and
// de-duplication, notifications, Super Admin monitoring, unmapping, and disconnecting.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type GoogleBusinessMonitor, type GoogleBusinessStatus, type GooglePerformanceView, type GooglePostRow, type GoogleReviewList } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { GoogleSyncService } from '../src/google-business/google-sync.service.js';
// @ts-expect-error: plain JavaScript test helper (also run by Playwright).
import { startFakeGoogle } from './support/fake-google-server.mjs';
import { createSuperAdmin, createTenant, type TestTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

interface FakeGoogle {
  url: string;
  requests: { method: string; path: string; query: Record<string, string>; token: string; body: Record<string, unknown> | null }[];
  sign(claims: Record<string, unknown>): string;
  forge(claims: Record<string, unknown>): string;
  control(path: string, payload?: object): Promise<unknown>;
  close(): Promise<void>;
}

const AUDIENCE = 'https://api.cloudinn.test/api/v1/public/google-business/pubsub';
const PUSH_ACCOUNT = 'gbp-push@cloudinn-test.iam.gserviceaccount.com';
const ENV_KEYS = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URI',
  'GOOGLE_TOKEN_ENCRYPTION_KEY',
  'GOOGLE_PUBSUB_TOPIC',
  'GOOGLE_PUBSUB_AUDIENCE',
  'GOOGLE_PUBSUB_SERVICE_ACCOUNT',
  'GOOGLE_MAPS_API_KEY',
  'GOOGLE_API_BASE_URL',
  'GOOGLE_OAUTH_AUTH_URL',
  'GOOGLE_OAUTH_TOKEN_URL',
  'GOOGLE_OAUTH_REVOKE_URL',
  'GOOGLE_OAUTH_CERTS_URL',
];

/** A PNG header for a width × height image, padded to `bytes` (the API only reads the header). */
function png(width: number, height: number, bytes: number): Buffer {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'ascii');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, bytes - head.length))]);
}

/** The CloudMyHotel page the OAuth callback sends the browser to (a same-site meta refresh, not a 302). */
function landing(response: { text: string; headers: Record<string, string> }): string {
  expect(response.headers['content-type']).toContain('text/html');
  expect(response.headers['cache-control']).toBe('no-store');
  const href = /<meta http-equiv="refresh" content="0;url=([^"]+)">/.exec(response.text)?.[1];
  expect(href).toBeTruthy();
  return href!.replace(/&amp;/g, '&');
}

describe('Google Business Profile (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: FakeGoogle;
  const tenants: TestTenant[] = [];

  beforeAll(async () => {
    fake = (await startFakeGoogle()) as FakeGoogle;
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/v1/public/google-business/oauth/callback',
      GOOGLE_TOKEN_ENCRYPTION_KEY: 'test-only-google-token-key-0123456789abcdef',
      GOOGLE_PUBSUB_TOPIC: 'projects/cloudinn-test/topics/gbp-notifications',
      GOOGLE_PUBSUB_AUDIENCE: AUDIENCE,
      GOOGLE_PUBSUB_SERVICE_ACCOUNT: PUSH_ACCOUNT,
      GOOGLE_MAPS_API_KEY: 'test-maps-key',
      GOOGLE_API_BASE_URL: fake.url,
      GOOGLE_OAUTH_AUTH_URL: `${fake.url}/oauth/auth`,
      GOOGLE_OAUTH_TOKEN_URL: `${fake.url}/oauth/token`,
      GOOGLE_OAUTH_REVOKE_URL: `${fake.url}/oauth/revoke`,
      GOOGLE_OAUTH_CERTS_URL: `${fake.url}/oauth/certs`,
    });
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app?.close();
    await fake?.close();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  beforeEach(async () => {
    await fake.control('reset');
    // Google locations are unique across CloudMyHotel: earlier tests' mappings would block these.
    const ids = (await prisma.googleBusinessLocation.findMany({ select: { id: true } })).map((r) => r.id);
    if (ids.length) {
      await prisma.googleBusinessReviewReplyHistory.updateMany({ where: { review: { googleLocationId: { in: ids } } }, data: { reviewId: null } });
      await prisma.googleBusinessPost.updateMany({ where: { googleLocationId: { in: ids } }, data: { googleLocationId: null } });
      await prisma.googleBusinessReview.deleteMany({ where: { googleLocationId: { in: ids } } });
      await prisma.googleBusinessMedia.deleteMany({ where: { googleLocationId: { in: ids } } });
      await prisma.googleBusinessPerformance.deleteMany({ where: { googleLocationId: { in: ids } } });
      await prisma.googleBusinessLocation.deleteMany({ where: { id: { in: ids } } });
    }
  });

  const server = () => request(app.getHttpServer());
  async function login(user: TestUser): Promise<SessionCookies> {
    const response = await server().post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const api = (s: SessionCookies) => ({
    get: (path: string) => server().get(`/api/v1${path}`).set(sessionHeaders(s)),
    post: (path: string, body: object = {}) => server().post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body),
    put: (path: string, body: object) => server().put(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body),
    patch: (path: string, body: object) => server().patch(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body),
    delete: (path: string) => server().delete(`/api/v1${path}`).set(sessionHeaders(s, true)),
  });

  async function tenant(): Promise<{ t: TestTenant; admin: SessionCookies }> {
    const t = await createTenant(prisma);
    tenants.push(t);
    // Google Business Profile is a feature the Super Admin allows per business (owner request 2026-12-13).
    await prisma.business.update({ where: { id: t.businessId }, data: { enabledFeatures: ['googleBusiness'] } });
    const admin = await login(t.users.ADMIN);
    await api(admin).post('/auth/active-location', { locationId: t.locations[0]!.id }).expect(200);
    return { t, admin };
  }

  /** Runs the whole OAuth flow for a signed-in Admin; returns the final redirect target. */
  async function oauth(admin: SessionCookies): Promise<string> {
    const { url } = (await api(admin).post('/google-business/connect').expect(201)).body as { url: string };
    const consent = await fetch(url, { redirect: 'manual' });
    const back = new URL(consent.headers.get('location')!);
    return landing(await server().get(`/api/v1/public/google-business/oauth/callback${back.search}`).expect(200));
  }

  async function connect(admin: SessionCookies, user = 'owner1'): Promise<GoogleBusinessStatus> {
    await fake.control('next-login', { user });
    const target = new URL(await oauth(admin));
    expect(target.searchParams.get('google')).toBe('connect');
    return (await api(admin).post('/google-business/oauth/complete', { ref: target.searchParams.get('ref') }).expect(200)).body as GoogleBusinessStatus;
  }

  async function connectAndMap(googleLocation = 'locations/1001', user = 'owner1', account = 'accounts/101') {
    const { t, admin } = await tenant();
    await connect(admin, user);
    const status = (await api(admin).post('/google-business/locations', { cloudInnLocationId: t.locations[0]!.id, googleAccountName: account, googleLocationName: googleLocation }).expect(201)).body as GoogleBusinessStatus;
    return { t, admin, status };
  }

  it('is for Admins and Managers to view and Admins to manage; receptionists and visitors are refused', async () => {
    const { t, admin } = await tenant();
    const manager = await login(t.users.MANAGER);
    const receptionist = await login(t.users.RECEPTIONIST);
    await server().get('/api/v1/google-business/status').expect(401);
    await api(receptionist).get('/google-business/status').expect(403);
    const status = (await api(manager).get('/google-business/status').expect(200)).body as GoogleBusinessStatus;
    expect(status).toMatchObject({ configured: true, pubsubConfigured: true, mapsEmbedAvailable: true, connection: null, locations: [], unreadNotifications: 0 });
    await api(manager).post('/google-business/connect').expect(403);
    await api(manager).post('/google-business/disconnect').expect(403);
    await api(manager).get('/google-business/accounts').expect(403);
    await api(admin).get('/google-business/accounts').expect(409);
  });

  it('connects through OAuth: state checked, completed only by the same user, tokens encrypted and never returned', async () => {
    const { t, admin } = await tenant();
    const { url } = (await api(admin).post('/google-business/connect').expect(201)).body as { url: string };
    const consent = new URL(url);
    expect(consent.origin + consent.pathname).toBe(`${fake.url}/oauth/auth`);
    expect(consent.searchParams.get('scope')).toContain('https://www.googleapis.com/auth/business.manage');
    expect(consent.searchParams.get('access_type')).toBe('offline');
    expect(consent.searchParams.get('client_id')).toBe('test-client.apps.googleusercontent.com');
    const state = consent.searchParams.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(32);
    // Only a hash of the state is stored.
    expect(await prisma.googleOAuthState.count({ where: { stateHash: state } })).toBe(0);

    const back = new URL((await fetch(url, { redirect: 'manual' })).headers.get('location')!);
    const target = new URL(landing(await server().get(`/api/v1/public/google-business/oauth/callback${back.search}`).expect(200)));
    expect(target.pathname).toBe('/google-business/settings');
    expect(target.searchParams.get('google')).toBe('connect');
    const ref = target.searchParams.get('ref')!;
    // The same Google redirect cannot be used twice.
    const replay = new URL(landing(await server().get(`/api/v1/public/google-business/oauth/callback${back.search}`).expect(200)));
    expect(replay.searchParams.get('reason')).toBe('invalid_state');

    // Another business's Admin (or another user) cannot complete it.
    const other = await tenant();
    await api(other.admin).post('/google-business/oauth/complete', { ref }).expect(409);
    const status = (await api(admin).post('/google-business/oauth/complete', { ref }).expect(200)).body as GoogleBusinessStatus;
    expect(status.connection).toMatchObject({ status: 'ACTIVE', googleEmail: 'owner1@example.test' });
    await api(admin).post('/google-business/oauth/complete', { ref }).expect(409);

    const row = await prisma.googleBusinessConnection.findUniqueOrThrow({ where: { businessId: t.businessId } });
    expect(row.encryptedRefreshToken).toBeTruthy();
    expect(row.encryptedRefreshToken).not.toContain('fake-refresh');
    expect(row.encryptedAccessToken).not.toContain('fake-access');
    expect(JSON.stringify(status)).not.toMatch(/fake-(refresh|access)/);
    // The state row no longer holds tokens.
    expect(await prisma.googleOAuthState.count({ where: { businessId: t.businessId, encryptedRefreshToken: { not: null } } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { businessId: t.businessId, action: 'google_business.connected' } })).toBe(1);
  });

  it('refuses bad states, denied consent, missing refresh tokens, and missing scopes', async () => {
    const { admin } = await tenant();
    const reason = (location: string) => new URL(location).searchParams.get('reason');
    expect(reason(landing(await server().get('/api/v1/public/google-business/oauth/callback?code=x&state=not-a-real-state').expect(200)))).toBe('invalid_state');

    const { url } = (await api(admin).post('/google-business/connect').expect(201)).body as { url: string };
    const state = new URL(url).searchParams.get('state')!;
    expect(reason(landing(await server().get(`/api/v1/public/google-business/oauth/callback?error=access_denied&state=${state}`).expect(200)))).toBe('access_denied');

    await fake.control('next-login', { user: 'owner1', omitRefresh: true });
    expect(reason(await oauth(admin))).toBe('no_refresh_token');
    await fake.control('next-login', { user: 'owner1', scope: 'openid email' });
    expect(reason(await oauth(admin))).toBe('scope_missing');
    // The token CloudMyHotel could not use was revoked at Google.
    expect(fake.requests.some((r) => r.path === '/oauth/revoke')).toBe(true);
  });

  it('lists accounts and locations, maps one, and keeps Google locations to one business (tenant isolation)', async () => {
    const { t, admin } = await tenant();
    await connect(admin);
    const accounts = (await api(admin).get('/google-business/accounts').expect(200)).body as { name: string }[];
    expect(accounts.map((a) => a.name)).toEqual(['accounts/101']);
    const locations = (await api(admin).get('/google-business/available-locations?account=accounts/101').expect(200)).body as { name: string; title: string; unavailable: boolean }[];
    expect(locations.map((l) => l.name)).toEqual(['locations/1001', 'locations/1002']);
    // Another Google user's account is refused by Google.
    await api(admin).get('/google-business/available-locations?account=accounts/202').expect(502);
    await api(admin).get('/google-business/available-locations?account=../../etc').expect(400);

    const mapped = (await api(admin).post('/google-business/locations', { cloudInnLocationId: t.locations[0]!.id, googleAccountName: 'accounts/101', googleLocationName: 'locations/1001' }).expect(201)).body as GoogleBusinessStatus;
    expect(mapped.locations).toHaveLength(1);
    expect(mapped.activeMapping).toMatchObject({ googleLocationName: 'locations/1001', title: 'Seaside Test Hotel' });

    // A second business connected to another Google user cannot map a location it does not manage.
    const other = await tenant();
    await connect(other.admin, 'owner2');
    await api(other.admin).post('/google-business/locations', { cloudInnLocationId: other.t.locations[0]!.id, googleAccountName: 'accounts/101', googleLocationName: 'locations/1001' }).expect(502);
    // Nor a CloudMyHotel location of another business.
    await api(other.admin).post('/google-business/locations', { cloudInnLocationId: t.locations[0]!.id, googleAccountName: 'accounts/202', googleLocationName: 'locations/2001' }).expect(404);
    // A third business with the same Google user sees the location as unavailable and cannot map it.
    const third = await tenant();
    await connect(third.admin, 'owner1');
    const seen = (await api(third.admin).get('/google-business/available-locations?account=accounts/101').expect(200)).body as { name: string; unavailable: boolean; mappedTo: unknown }[];
    expect(seen.find((l) => l.name === 'locations/1001')).toMatchObject({ unavailable: true, mappedTo: null });
    await api(third.admin).post('/google-business/locations', { cloudInnLocationId: third.t.locations[0]!.id, googleAccountName: 'accounts/101', googleLocationName: 'locations/1001' }).expect(409);
    // Business-level data never crosses: the third business has no mapping and cannot read the first's reviews.
    await api(third.admin).get('/google-business/reviews').expect(409);
  });

  it('reads and updates the profile, hours, hotel information, and maps (only supported fields)', async () => {
    const { admin } = await connectAndMap();
    const profile = (await api(admin).get('/google-business/profile').expect(200)).body as { title: string; description: string | null; stale: string | null };
    expect(profile).toMatchObject({ title: 'Seaside Test Hotel', description: 'Seaside Test Hotel is a test hotel.', stale: null });

    // validateOnly checks with Google without saving.
    await api(admin).patch('/google-business/profile', { description: 'Checked only', validateOnly: true }).expect(200);
    expect(((await api(admin).get('/google-business/profile').expect(200)).body as { description: string }).description).toBe('Seaside Test Hotel is a test hotel.');
    const saved = (await api(admin).patch('/google-business/profile', { description: 'Sea-view rooms in Kochi.', websiteUri: 'https://seaside.example.com' }).expect(200)).body as { description: string; websiteUri: string };
    expect(saved).toMatchObject({ description: 'Sea-view rooms in Kochi.', websiteUri: 'https://seaside.example.com' });
    const patch = fake.requests.filter((r) => r.method === 'PATCH' && r.path === '/businessInformation/v1/locations/1001').at(-1)!;
    expect(patch.query.updateMask.split(',').sort()).toEqual(['profile.description', 'websiteUri']);
    await api(admin).patch('/google-business/profile', { description: 'x'.repeat(751) }).expect(400);

    const hours = (await api(admin).get('/google-business/hours').expect(200)).body as { regular: { day: string; periods: unknown[] }[]; openStatus: string };
    expect(hours.openStatus).toBe('OPEN');
    expect(hours.regular).toHaveLength(7);
    const regular = hours.regular.map((d) => (d.day === 'SUNDAY' ? { day: d.day, closed: true, periods: [] } : { day: d.day, closed: false, periods: [{ open: '07:00', close: '12:00' }, { open: '14:00', close: '22:00' }] }));
    const savedHours = (await api(admin).patch('/google-business/hours', { regular, special: [{ date: '2026-12-25', closed: true, periods: [] }], openStatus: 'OPEN' }).expect(200)).body as { regular: { day: string; closed: boolean; periods: unknown[] }[]; special: unknown[] };
    expect(savedHours.regular.find((d) => d.day === 'MONDAY')!.periods).toHaveLength(2);
    expect(savedHours.regular.find((d) => d.day === 'SUNDAY')!.closed).toBe(true);
    expect(savedHours.special).toEqual([{ date: '2026-12-25', closed: true, periods: [] }]);
    // Overlapping periods are refused before reaching Google.
    await api(admin).patch('/google-business/hours', { regular: [{ day: 'MONDAY', closed: false, periods: [{ open: '07:00', close: '12:00' }, { open: '11:00', close: '13:00' }] }], special: [], openStatus: 'OPEN' }).expect(400);
    await api(admin).patch('/google-business/hours', { regular: null, special: [], openStatus: 'CLOSED_TEMPORARILY' }).expect(200);
    expect(((await api(admin).get('/google-business/hours').expect(200)).body as { openStatus: string }).openStatus).toBe('CLOSED_TEMPORARILY');

    const lodging = (await api(admin).get('/google-business/lodging').expect(200)).body as { checkinTime: string; checkoutTime: string; groups: { key: string }[] };
    expect(lodging).toMatchObject({ checkinTime: '14:00', checkoutTime: '11:00' });
    expect(lodging.groups.length).toBeGreaterThan(0);
    const savedLodging = (await api(admin).patch('/google-business/lodging', { checkinTime: '12:30', checkoutTime: '10:00' }).expect(200)).body as { checkinTime: string };
    expect(savedLodging.checkinTime).toBe('12:30');

    const maps = (await api(admin).get('/google-business/maps').expect(200)).body as { placeId: string; mapsUri: string; embedUrl: string; latitude: number };
    expect(maps).toMatchObject({ placeId: 'ChIJ-test-1001', latitude: 9.97 });
    expect(maps.embedUrl).toContain('place_id:ChIJ-test-1001');
  });

  it('copies reviews, filters them, replies only when asked, keeps reply history, and checks the 4096-byte limit', async () => {
    const { t, admin } = await connectAndMap();
    const manager = await login(t.users.MANAGER);
    await api(manager).post('/auth/active-location', { locationId: t.locations[0]!.id }).expect(200);
    const list = (await api(admin).post('/google-business/reviews/refresh').expect(200)).body as GoogleReviewList;
    expect(list).toMatchObject({ total: 3, averageRating: 3.7, totalReviewCount: 3 });
    // Nothing is ever replied automatically.
    expect(fake.requests.filter((r) => r.method === 'PUT')).toHaveLength(0);
    const filter = async (f: string) => ((await api(admin).get(`/google-business/reviews?filter=${f}`).expect(200)).body as GoogleReviewList).items;
    expect(await filter('NOT_REPLIED')).toHaveLength(2);
    expect(await filter('REPLIED')).toHaveLength(1);
    expect((await filter('5')).map((r) => r.reviewerName)).toEqual(['Asha Menon']);
    expect(((await api(admin).get('/google-business/reviews?search=noisy').expect(200)).body as GoogleReviewList).items).toHaveLength(1);
    const anonymous = (await filter('4'))[0]!;
    expect(anonymous).toMatchObject({ reviewerIsAnonymous: true, comment: null, reply: { comment: 'Thank you!' } });

    const noisy = (await filter('2'))[0]!;
    // Managers can read but not reply.
    await api(manager).get('/google-business/reviews').expect(200);
    await api(manager).put(`/google-business/reviews/${noisy.id}/reply`, { comment: 'Sorry' }).expect(403);
    // 1366 three-byte characters = 4098 bytes: over Google's limit although under 4096 characters.
    await api(admin).put(`/google-business/reviews/${noisy.id}/reply`, { comment: '₹'.repeat(1366) }).expect(400);
    const replied = (await api(admin).put(`/google-business/reviews/${noisy.id}/reply`, { comment: 'Sorry about the noise. We have moved you to a quieter wing next time.' }).expect(200)).body as { reply: { comment: string } };
    expect(replied.reply.comment).toContain('quieter wing');
    expect(fake.requests.filter((r) => r.method === 'PUT' && r.path.endsWith('/reviews/r2/reply'))).toHaveLength(1);
    await api(admin).put(`/google-business/reviews/${noisy.id}/reply`, { comment: 'Updated reply.' }).expect(200);
    await api(admin).delete(`/google-business/reviews/${noisy.id}/reply`).expect(200);
    const history = (await api(admin).get(`/google-business/reviews/${noisy.id}/history`).expect(200)).body as { action: string }[];
    expect(history.map((h) => h.action).sort()).toEqual(['REPLIED', 'REPLY_DELETED', 'REPLY_UPDATED']);
    expect(await prisma.auditLog.count({ where: { businessId: t.businessId, action: { startsWith: 'google_business.review' } } })).toBe(3);

    // Another business cannot touch these reviews.
    const other = await tenant();
    await api(other.admin).put(`/google-business/reviews/${noisy.id}/reply`, { comment: 'Hijack' }).expect(409);
  });

  it('uploads photos only when they meet Google’s limits', async () => {
    const { admin } = await connectAndMap();
    const upload = (file: Buffer, type: string, category = 'ROOMS') => server().post('/api/v1/google-business/media').set(sessionHeaders(admin, true)).field('category', category).attach('file', file, { filename: 'photo.png', contentType: type });
    await upload(png(300, 300, 4000), 'image/png').expect(400);
    await upload(png(200, 400, 20_000), 'image/png').expect(400);
    await upload(Buffer.from('GIF89a-not-allowed'.padEnd(20_000, 'x')), 'image/gif').expect(400);
    await upload(png(800, 600, 20_000), 'image/png', 'SELFIE').expect(400);
    const created = (await upload(png(800, 600, 20_000), 'image/png').expect(201)).body as { category: string; googleUrl: string };
    expect(created).toMatchObject({ category: 'ROOMS' });
    // Google's documented flow: start the upload, send the bytes, then create the media item. Rejected photos never reach Google.
    expect(fake.requests.filter((r) => r.method === 'POST' && !r.path.startsWith('/oauth/')).map((r) => r.path.replace(/upload-ref-\d+/, 'REF'))).toEqual([
      '/v4/v4/accounts/101/locations/1001/media:startUpload',
      '/upload/v1/media/REF',
      '/v4/v4/accounts/101/locations/1001/media',
    ]);
    const media = (await api(admin).post('/google-business/media/refresh').expect(200)).body as { items: unknown[] };
    expect(media.items).toHaveLength(2);
  });

  it('publishes, updates, and deletes posts with type-specific checks', async () => {
    const { admin } = await connectAndMap();
    await api(admin).post('/google-business/posts', { topicType: 'EVENT', summary: 'Christmas dinner' }).expect(400);
    await api(admin).post('/google-business/posts', { topicType: 'STANDARD', summary: 'Book direct', actionType: 'BOOK' }).expect(400);
    const post = (await api(admin).post('/google-business/posts', { topicType: 'STANDARD', summary: 'Book direct and save 10%.', actionType: 'BOOK', actionUrl: 'https://seaside.example.com/book' }).expect(201)).body as GooglePostRow;
    expect(post).toMatchObject({ topicType: 'STANDARD', state: 'LIVE', actionType: 'BOOK' });
    const offer = (await api(admin).post('/google-business/posts', { topicType: 'OFFER', title: 'Monsoon offer', summary: '20% off', startDate: '2026-12-15', endDate: '2027-01-15', couponCode: 'RAIN20' }).expect(201)).body as GooglePostRow;
    expect(offer.couponCode).toBe('RAIN20');
    const sent = fake.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/localPosts')).at(-1)!;
    expect(sent.body).toMatchObject({ topicType: 'OFFER', offer: { couponCode: 'RAIN20' }, event: { title: 'Monsoon offer' } });

    const updated = (await api(admin).patch(`/google-business/posts/${post.id}`, { topicType: 'STANDARD', summary: 'Book direct and save 15%.', actionType: 'BOOK', actionUrl: 'https://seaside.example.com/book' }).expect(200)).body as GooglePostRow;
    expect(updated.summary).toBe('Book direct and save 15%.');
    await api(admin).patch(`/google-business/posts/${post.id}`, { topicType: 'OFFER', title: 'x', summary: 'y', startDate: '2026-12-15', endDate: '2026-12-16' }).expect(400);
    const deleted = (await api(admin).delete(`/google-business/posts/${post.id}`).expect(200)).body as GooglePostRow;
    expect(deleted.state).toBe('DELETED');
    const listed = (await api(admin).get('/google-business/posts').expect(200)).body as { items: GooglePostRow[] };
    expect(listed.items.map((p) => p.id)).toEqual(expect.arrayContaining([post.id, offer.id]));
  });

  it('shows only the performance metrics Google returned, with the previous period', async () => {
    const { admin } = await connectAndMap();
    const empty = (await api(admin).get('/google-business/performance?from=2026-11-01&to=2026-11-14').expect(200)).body as GooglePerformanceView;
    expect(empty.metrics).toEqual([]);
    const view = (await api(admin).post('/google-business/performance/refresh?from=2026-11-01&to=2026-11-14').expect(200)).body as GooglePerformanceView;
    expect(view.metrics.map((m) => m.metric)).not.toContain('BUSINESS_FOOD_ORDERS');
    const calls = view.metrics.find((m) => m.metric === 'CALL_CLICKS')!;
    expect(calls.daily).toHaveLength(14);
    expect(calls.total).toBe(calls.daily.reduce((s, d) => s + d.value, 0));
    expect(typeof calls.previousTotal).toBe('number');
    expect(view.monthly.map((m) => m.month)).toEqual(['2026-11']);
    await api(admin).get('/google-business/performance?from=2026-11-14&to=2026-11-01').expect(400);
  });

  it('synchronizes on schedule and on demand, with logs, a lease, and a cool-down', async () => {
    const { t, admin, status } = await connectAndMap();
    const sync = app.get(GoogleSyncService);
    expect(await sync.syncDue('test')).toBeGreaterThanOrEqual(1);
    const mapping = await prisma.googleBusinessLocation.findUniqueOrThrow({ where: { id: status.locations[0]!.id } });
    expect(mapping).toMatchObject({ syncStatus: 'OK', lastError: null, totalReviewCount: 3 });
    const logs = await prisma.googleBusinessSyncLog.findMany({ where: { businessId: t.businessId, trigger: 'test' } });
    expect(logs.map((l) => l.operation).sort()).toEqual(['media', 'performance', 'posts', 'profile', 'reviews']);
    expect(logs.every((l) => l.status === 'OK')).toBe(true);
    expect(await prisma.googleBusinessReview.count({ where: { googleLocationId: mapping.id } })).toBe(3);
    expect(await prisma.googleBusinessPerformance.count({ where: { googleLocationId: mapping.id } })).toBeGreaterThan(0);
    // Just synchronized: not due, and "Sync now" waits for the cool-down.
    await api(admin).post('/google-business/sync').expect(429);
    // A running sync holds the lease.
    await prisma.googleBusinessLocation.update({ where: { id: mapping.id }, data: { syncStatus: 'RUNNING', lastSyncedAt: new Date(Date.now() - 86_400_000) } });
    expect(await sync.syncLocation(mapping.id, 'test')).toBe(false);
    await prisma.googleBusinessLocation.update({ where: { id: mapping.id }, data: { syncStatus: 'OK' } });
    expect((await api(admin).post('/google-business/sync').expect(200)).body).toMatchObject({ ok: true });
  });

  it('refreshes expired access, asks to reconnect when Google revokes it, and explains unapproved API access', async () => {
    const { t, admin } = await connectAndMap();
    await fake.control('expire-access');
    await api(admin).post('/google-business/reviews/refresh').expect(200);
    expect(fake.requests.some((r) => r.path === '/oauth/token')).toBe(true);

    // A first read keeps a copy of the profile.
    await api(admin).get('/google-business/profile').expect(200);
    await fake.control('mode', { mode: 'unapproved' });
    const refused = await api(admin).post('/google-business/reviews/refresh').expect(502);
    expect(refused.body).toMatchObject({ code: 'GOOGLE_ACCESS_NOT_APPROVED' });
    // The profile falls back to the last copy and says so.
    const stale = (await api(admin).get('/google-business/profile').expect(200)).body as { title: string; stale: string };
    expect(stale.title).toBe('Seaside Test Hotel');
    expect(stale.stale).toBeTruthy();
    await fake.control('mode', { mode: 'normal' });

    await fake.control('revoke-all');
    const reconnect = await api(admin).post('/google-business/reviews/refresh').expect(409);
    expect(reconnect.body).toMatchObject({ code: 'GOOGLE_RECONNECT_REQUIRED' });
    const status = (await api(admin).get('/google-business/status').expect(200)).body as GoogleBusinessStatus;
    expect(status.connection?.status).toBe('NEEDS_RECONNECT');
    // Reconnecting restores access and keeps the mapping.
    const again = await connect(admin);
    expect(again.connection?.status).toBe('ACTIVE');
    expect(again.locations).toHaveLength(1);
    expect(await prisma.googleBusinessConnection.count({ where: { businessId: t.businessId } })).toBe(1);
  });

  it('verifies Pub/Sub pushes, stores each message once, and manages notifications', async () => {
    const { t, admin } = await connectAndMap();
    const subscribed = (await api(admin).post('/google-business/notifications/subscribe').expect(200)).body as { notificationsRegisteredAt: string };
    expect(subscribed.notificationsRegisteredAt).toBeTruthy();
    const registration = fake.requests.find((r) => r.method === 'PATCH' && r.path === '/notifications/v1/accounts/101/notificationSetting')!;
    expect(registration.body).toMatchObject({ pubsubTopic: 'projects/cloudinn-test/topics/gbp-notifications' });

    const message = (id: string, payload: object) => ({ message: { messageId: id, data: Buffer.from(JSON.stringify(payload)).toString('base64') }, subscription: 'projects/cloudinn-test/subscriptions/gbp' });
    const push = (token: string | null, body: object) => {
      const r = server().post('/api/v1/public/google-business/pubsub');
      return (token ? r.set('Authorization', `Bearer ${token}`) : r).send(body);
    };
    const review = { type: 'NEW_REVIEW', location: 'accounts/101/locations/1001', review: 'accounts/101/locations/1001/reviews/r9' };
    const id = `msg-${Date.now()}`;
    await push(null, message(id, review)).expect(401);
    await push(fake.forge({ aud: AUDIENCE, email: PUSH_ACCOUNT }), message(id, review)).expect(401);
    await push(fake.sign({ aud: 'https://elsewhere.example', email: PUSH_ACCOUNT }), message(id, review)).expect(401);
    await push(fake.sign({ aud: AUDIENCE, email: 'someone@else.iam.gserviceaccount.com' }), message(id, review)).expect(401);
    await push(fake.sign({ aud: AUDIENCE, email: PUSH_ACCOUNT, exp: Math.floor(Date.now() / 1000) - 600 }), message(id, review)).expect(401);
    expect(await prisma.googleBusinessNotification.count({ where: { businessId: t.businessId } })).toBe(0);

    const good = fake.sign({ aud: AUDIENCE, email: PUSH_ACCOUNT });
    await fake.control('add-review', { location: 'locations/1001', reviewer: 'Pushed Guest', starRating: 'FIVE' });
    await push(good, message(id, review)).expect(204);
    await push(good, message(id, review)).expect(204);
    // Unknown locations and unreadable payloads are acknowledged and ignored.
    await push(good, message(`${id}-x`, { type: 'NEW_REVIEW', location: 'locations/999999' })).expect(204);
    await push(good, { message: { messageId: `${id}-y`, data: 'not-base64-json' } }).expect(204);
    expect(await prisma.googleBusinessNotification.count({ where: { businessId: t.businessId } })).toBe(1);
    // A review notification triggers a review sync (in the background).
    await vi.waitFor(async () => expect(await prisma.googleBusinessReview.count({ where: { businessId: t.businessId, reviewerName: 'Pushed Guest' } })).toBe(1), { timeout: 5000 });

    const status = (await api(admin).get('/google-business/status').expect(200)).body as GoogleBusinessStatus;
    expect(status.unreadNotifications).toBe(1);
    const list = (await api(admin).get('/google-business/notifications').expect(200)).body as { items: { id: string; type: string; link: string; read: boolean }[] };
    expect(list.items[0]).toMatchObject({ type: 'NEW_REVIEW', link: '/google-business/reviews', read: false });
    const other = await tenant();
    await api(other.admin).post(`/google-business/notifications/${list.items[0]!.id}/read`).expect(404);
    await api(admin).post(`/google-business/notifications/${list.items[0]!.id}/read`).expect(204);
    await api(admin).post('/google-business/notifications/read-all').expect(204);
    expect(((await api(admin).get('/google-business/status').expect(200)).body as GoogleBusinessStatus).unreadNotifications).toBe(0);

    // Preferences hide unwanted types.
    await api(admin).put('/google-business/notification-preferences', { types: ['GOOGLE_UPDATE'] }).expect(200);
    expect(((await api(admin).get('/google-business/notifications').expect(200)).body as { total: number }).total).toBe(0);
    await api(admin).put('/google-business/notification-preferences', { types: ['NOT_A_TYPE'] }).expect(400);
  });

  it('shows the Super Admin integration health without tokens', async () => {
    const { t } = await connectAndMap();
    const superAdmin = await createSuperAdmin(prisma, false);
    const loginResponse = await server().post('/api/v1/super-admin/auth/login').send({ email: superAdmin.email, password: superAdmin.password }).expect(200);
    const session = captureSession(loginResponse, SESSION_COOKIES.superAdmin);
    const overview = (await server().get('/api/v1/super-admin/google-business/overview').set(sessionHeaders(session)).expect(200)).body as GoogleBusinessMonitor;
    expect(overview.configured).toBe(true);
    expect(overview.businesses.find((b) => b.businessId === t.businessId)).toMatchObject({ status: 'ACTIVE', locations: 1 });
    expect(JSON.stringify(overview)).not.toMatch(/fake-(refresh|access)|encrypted/i);
    // Business users cannot open it.
    const { admin } = await tenant();
    await api(admin).get('/super-admin/google-business/overview').expect(401);
  });

  it('unmaps a location keeping reply history, and disconnects by revoking and wiping tokens', async () => {
    const { t, admin, status } = await connectAndMap();
    const list = (await api(admin).post('/google-business/reviews/refresh').expect(200)).body as GoogleReviewList;
    await api(admin).put(`/google-business/reviews/${list.items[0]!.id}/reply`, { comment: 'Thanks for staying!' }).expect(200);
    await api(admin).post('/google-business/posts', { topicType: 'STANDARD', summary: 'Hello' }).expect(201);
    await api(admin).delete(`/google-business/locations/${status.locations[0]!.id}`).expect(200);
    expect(await prisma.googleBusinessReviewReplyHistory.count({ where: { businessId: t.businessId } })).toBe(1);
    expect(await prisma.googleBusinessPost.count({ where: { businessId: t.businessId } })).toBe(1);
    expect(await prisma.googleBusinessReview.count({ where: { businessId: t.businessId } })).toBe(0);
    await api(admin).get('/google-business/reviews').expect(409);

    const revokesBefore = fake.requests.filter((r) => r.path === '/oauth/revoke').length;
    const disconnected = (await api(admin).post('/google-business/disconnect').expect(200)).body as GoogleBusinessStatus;
    expect(disconnected.connection?.status).toBe('DISCONNECTED');
    expect(fake.requests.filter((r) => r.path === '/oauth/revoke').length).toBe(revokesBefore + 1);
    const row = await prisma.googleBusinessConnection.findUniqueOrThrow({ where: { businessId: t.businessId } });
    expect(row).toMatchObject({ encryptedRefreshToken: null, encryptedAccessToken: null });
    const notConnected = await api(admin).get('/google-business/accounts').expect(409);
    expect(notConnected.body).toMatchObject({ code: 'GOOGLE_NOT_CONNECTED' });
  });
});
