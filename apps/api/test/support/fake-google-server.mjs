// A local stand-in for Google's OAuth endpoints and Business Profile APIs, for automated tests only (owner request
// 2026-12-11): no request ever leaves the machine and no real Google credentials are used. It implements just enough of
// the documented behaviour for CloudMyHotel: OAuth consent (redirect with a code), the token endpoint (authorization code
// and refresh), revocation, Google's signing keys (JWKS) for Pub/Sub OIDC tokens, Account Management, Business
// Information, v4 reviews / media / local posts, the media upload endpoint, Lodging, Performance, and Notifications.
//
// Two Google users exist: "owner1" manages accounts/101 (locations/1001 and locations/1002) and "owner2" manages
// accounts/202 (locations/2001). A token only reaches locations of its own user (403 otherwise), like Google.
//
// Control (tests): POST /control/reset, POST /control/mode {"mode": "normal" | "unapproved" | "rate-limited" | "down"},
// POST /control/next-login {"user": "owner2", "omitRefresh": false, "scope": "..."}, POST /control/expire-access,
// POST /control/revoke-all, POST /control/sign {"aud", "email", "expiresIn"} → {"token"}, GET /control/requests.
//
// Run directly (Playwright): node test/support/fake-google-server.mjs [port] [location-id-suffix]
// Locations are then locations/1001<suffix> and so on.
import { createServer } from 'node:http';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const DAILY = ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', 'BUSINESS_CONVERSATIONS', 'BUSINESS_DIRECTION_REQUESTS', 'CALL_CLICKS', 'WEBSITE_CLICKS', 'BUSINESS_BOOKINGS', 'BUSINESS_FOOD_ORDERS'];

const b64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function seedLocation(name, title, city, placeId) {
  return {
    name,
    title,
    phoneNumbers: { primaryPhone: '+91 484 200 0000' },
    categories: { primaryCategory: { name: 'categories/gcid:hotel', displayName: 'Hotel' } },
    storefrontAddress: { regionCode: 'IN', postalCode: '682001', administrativeArea: 'Kerala', locality: city, addressLines: ['1 Marine Drive'] },
    websiteUri: 'https://example.com',
    regularHours: { periods: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'].map((d) => ({ openDay: d, openTime: {}, closeDay: d, closeTime: { hours: 24 } })) },
    specialHours: { specialHourPeriods: [] },
    openInfo: { status: 'OPEN', openingDate: { year: 2015, month: 4, day: 1 } },
    metadata: { mapsUri: `https://maps.google.com/?cid=${placeId}`, newReviewUri: `https://search.google.com/local/writereview?placeid=${placeId}`, placeId },
    profile: { description: `${title} is a test hotel.` },
    latlng: { latitude: 9.97, longitude: 76.28 },
  };
}

function seed(sfx = '') {
  const L1 = `locations/1001${sfx}`;
  const L2 = `locations/1002${sfx}`;
  const L3 = `locations/2001${sfx}`;
  const reviews = (loc) => [
    { name: `accounts/101/${loc}/reviews/r1`, reviewer: { displayName: 'Asha Menon' }, starRating: 'FIVE', comment: 'Lovely stay, great breakfast.', createTime: '2026-11-20T10:00:00Z', updateTime: '2026-11-20T10:00:00Z' },
    { name: `accounts/101/${loc}/reviews/r2`, reviewer: { displayName: 'Rahul K' }, starRating: 'TWO', comment: 'Room was noisy.', createTime: '2026-11-25T10:00:00Z', updateTime: '2026-11-25T10:00:00Z' },
    {
      name: `accounts/101/${loc}/reviews/r3`,
      reviewer: { isAnonymous: true },
      starRating: 'FOUR',
      createTime: '2026-12-01T10:00:00Z',
      updateTime: '2026-12-01T10:00:00Z',
      reviewReply: { comment: 'Thank you!', updateTime: '2026-12-02T10:00:00Z', reviewReplyState: 'PUBLISHED' },
    },
  ];
  return {
    users: { owner1: ['accounts/101'], owner2: ['accounts/202'] },
    accounts: {
      'accounts/101': { name: 'accounts/101', accountName: 'Owner One Hotels', type: 'LOCATION_GROUP', role: 'OWNER', locations: [L1, L2] },
      'accounts/202': { name: 'accounts/202', accountName: 'Owner Two Hotels', type: 'PERSONAL', role: 'OWNER', locations: [L3] },
    },
    locations: {
      [L1]: seedLocation(L1, 'Seaside Test Hotel', 'Kochi', `ChIJ-test-1001${sfx}`),
      [L2]: seedLocation(L2, 'Hillside Test Hotel', 'Munnar', `ChIJ-test-1002${sfx}`),
      [L3]: seedLocation(L3, 'Other Owner Hotel', 'Thrissur', `ChIJ-test-2001${sfx}`),
    },
    reviews: { [L1]: reviews(L1), [L2]: [], [L3]: [] },
    media: { [L1]: [{ name: `accounts/101/${L1}/media/m1`, mediaFormat: 'PHOTO', locationAssociation: { category: 'EXTERIOR' }, googleUrl: 'https://lh3.example.test/m1.jpg', thumbnailUrl: 'https://lh3.example.test/m1-thumb.jpg', createTime: '2026-10-01T00:00:00Z', dimensions: { widthPixels: 1200, heightPixels: 800 } }], [L2]: [], [L3]: [] },
    posts: { [L1]: [], [L2]: [], [L3]: [] },
    lodging: {},
    notificationSettings: {},
    uploads: {},
  };
}

/** Starts the stand-in; port 0 picks a free port. */
export async function startFakeGoogle(port = 0, locationSuffix = '') {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fake-google-key', alg: 'RS256', use: 'sig' };
  let data = seed(locationSuffix);
  let mode = 'normal';
  let nextLogin = { user: 'owner1', omitRefresh: false, scope: `${SCOPE} openid email` };
  // A per-start prefix keeps created names unique across runs (the test database keeps earlier rows), as Google's are.
  let counter = Date.now() % 1_000_000_000;
  /** access token → { user, valid } ; refresh token → { user, valid } */
  const access = new Map();
  const refresh = new Map();
  const codes = new Map();
  const requests = [];

  function sign(claims) {
    const header = b64url({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' });
    const payload = b64url(claims);
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${payload}`);
    return `${header}.${payload}.${signer.sign(privateKey).toString('base64url')}`;
  }

  function issue(user, withRefresh, scope) {
    counter += 1;
    const accessToken = `fake-access-${user}-${counter}`;
    access.set(accessToken, { user, valid: true });
    const out = { access_token: accessToken, expires_in: 3600, scope, token_type: 'Bearer' };
    if (withRefresh) {
      const refreshToken = `fake-refresh-${user}-${counter}`;
      refresh.set(refreshToken, { user, valid: true });
      out.refresh_token = refreshToken;
      out.id_token = `${b64url({ alg: 'none' })}.${b64url({ sub: `sub-${user}`, email: `${user}@example.test` })}.`;
    }
    return out;
  }

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = decodeURIComponent(url.pathname);
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const isJson = (req.headers['content-type'] ?? '').includes('application/json');
    const isForm = (req.headers['content-type'] ?? '').includes('application/x-www-form-urlencoded');
    let body = null;
    if (isJson && raw.length) body = JSON.parse(raw.toString('utf8'));
    if (isForm) body = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
    if (!path.startsWith('/control')) requests.push({ method: req.method, path, query: Object.fromEntries(url.searchParams), token: token ? 'present' : 'absent', body: isJson ? body : null });
    const reply = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(payload === undefined ? '' : JSON.stringify(payload));
    };
    const gerror = (status, message, statusText, details) => reply(status, { error: { code: status, message, status: statusText, ...(details ? { details } : {}) } });

    // ───── Control ─────
    if (path === '/control/reset') {
      data = seed(locationSuffix);
      mode = 'normal';
      nextLogin = { user: 'owner1', omitRefresh: false, scope: `${SCOPE} openid email` };
      access.clear();
      refresh.clear();
      codes.clear();
      requests.length = 0;
      return reply(200, { ok: true });
    }
    if (path === '/control/mode') {
      mode = body?.mode ?? 'normal';
      return reply(200, { mode });
    }
    if (path === '/control/next-login') {
      nextLogin = { user: body?.user ?? 'owner1', omitRefresh: Boolean(body?.omitRefresh), scope: body?.scope ?? `${SCOPE} openid email` };
      return reply(200, nextLogin);
    }
    if (path === '/control/expire-access') {
      for (const entry of access.values()) entry.valid = false;
      return reply(200, { ok: true });
    }
    if (path === '/control/revoke-all') {
      for (const entry of access.values()) entry.valid = false;
      for (const entry of refresh.values()) entry.valid = false;
      return reply(200, { ok: true });
    }
    if (path === '/control/sign') {
      const now = Math.floor(Date.now() / 1000);
      return reply(200, { token: sign({ iss: 'https://accounts.google.com', aud: body?.aud, email: body?.email, email_verified: body?.emailVerified ?? true, iat: now, exp: now + (body?.expiresIn ?? 3600), sub: '1234567890' }) });
    }
    if (path === '/control/requests') return reply(200, requests);
    if (path === '/control/add-review') {
      const loc = body?.location ?? `locations/1001${locationSuffix}`;
      counter += 1;
      const review = { name: `accounts/101/${loc}/reviews/n${counter}`, reviewer: { displayName: body?.reviewer ?? 'New Guest' }, starRating: body?.starRating ?? 'THREE', comment: body?.comment ?? 'New review.', createTime: new Date().toISOString(), updateTime: new Date().toISOString() };
      (data.reviews[loc] ??= []).unshift(review);
      return reply(200, review);
    }

    // ───── OAuth ─────
    if (path === '/oauth/auth') {
      const redirect = url.searchParams.get('redirect_uri');
      const state = url.searchParams.get('state') ?? '';
      if (!redirect) return reply(400, { error: 'invalid_request' });
      if (url.searchParams.get('login_hint') === 'deny') {
        res.writeHead(302, { location: `${redirect}?error=access_denied&state=${encodeURIComponent(state)}` });
        return res.end();
      }
      counter += 1;
      const code = `fake-code-${counter}`;
      codes.set(code, { ...nextLogin });
      res.writeHead(302, { location: `${redirect}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent(nextLogin.scope)}` });
      return res.end();
    }
    if (path === '/oauth/token') {
      if (!body?.client_id || !body?.client_secret) return reply(401, { error: 'invalid_client' });
      if (body.grant_type === 'authorization_code') {
        const login = codes.get(body.code);
        if (!login) return reply(400, { error: 'invalid_grant', error_description: 'Bad code.' });
        codes.delete(body.code);
        return reply(200, issue(login.user, !login.omitRefresh, login.scope));
      }
      if (body.grant_type === 'refresh_token') {
        const entry = refresh.get(body.refresh_token);
        if (!entry || !entry.valid) return reply(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
        const issued = issue(entry.user, false, `${SCOPE} openid email`);
        return reply(200, issued);
      }
      return reply(400, { error: 'unsupported_grant_type' });
    }
    if (path === '/oauth/revoke') {
      const t = body?.token;
      const entry = refresh.get(t) ?? access.get(t);
      if (entry) entry.valid = false;
      return reply(200, {});
    }
    if (path === '/oauth/certs') return reply(200, { keys: [jwk] });

    // ───── APIs ─────
    const match = /^\/(accountManagement|businessInformation|v4|upload|lodging|performance|notifications)(\/.*)$/.exec(path);
    if (!match) return reply(404, { error: { code: 404, message: 'Unknown path', status: 'NOT_FOUND' } });
    const [, service, rest] = match;
    if (mode === 'unapproved') return gerror(429, "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute' of service 'mybusinessbusinessinformation.googleapis.com' for consumer 'project_number:0'. limit: 0", 'RESOURCE_EXHAUSTED');
    if (mode === 'rate-limited') return gerror(429, 'Too many requests.', 'RESOURCE_EXHAUSTED');
    if (mode === 'down') return gerror(503, 'The service is currently unavailable.', 'UNAVAILABLE');
    const session = access.get(token);
    if (!session || !session.valid) return gerror(401, 'Request had invalid authentication credentials.', 'UNAUTHENTICATED');
    const ownAccounts = data.users[session.user] ?? [];
    const ownsLocation = (loc) => ownAccounts.some((a) => data.accounts[a]?.locations.includes(loc));
    const denied = () => gerror(403, 'The caller does not have permission', 'PERMISSION_DENIED');

    if (service === 'accountManagement' && rest === '/v1/accounts' && req.method === 'GET') {
      return reply(200, { accounts: ownAccounts.map((a) => { const { locations, ...account } = data.accounts[a]; void locations; return account; }) });
    }

    if (service === 'businessInformation') {
      let m = /^\/v1\/(accounts\/[^/]+)\/locations$/.exec(rest);
      if (m && req.method === 'GET') {
        if (!url.searchParams.get('readMask')) return gerror(400, 'Request contains an invalid argument.', 'INVALID_ARGUMENT', [{ fieldViolations: [{ field: 'read_mask', description: 'Field is required' }] }]);
        if (!ownAccounts.includes(m[1])) return denied();
        return reply(200, { locations: data.accounts[m[1]].locations.map((l) => data.locations[l]) });
      }
      m = /^\/v1\/(locations\/[^/]+)\/attributes$/.exec(rest);
      if (m) return ownsLocation(m[1]) ? reply(200, { name: `${m[1]}/attributes`, attributes: [] }) : denied();
      m = /^\/v1\/(locations\/[^/:]+)$/.exec(rest);
      if (m) {
        const loc = data.locations[m[1]];
        if (!loc) return gerror(404, 'Requested entity was not found.', 'NOT_FOUND');
        if (!ownsLocation(m[1])) return denied();
        if (req.method === 'GET') return reply(200, loc);
        if (req.method === 'PATCH') {
          const mask = (url.searchParams.get('updateMask') ?? '').split(',').filter(Boolean);
          if (mask.length === 0) return gerror(400, 'Update mask is required.', 'INVALID_ARGUMENT');
          if (mask.includes('title') && !body?.title) return gerror(400, 'Request contains an invalid argument.', 'INVALID_ARGUMENT', [{ fieldViolations: [{ field: 'title', description: 'Title must not be empty' }] }]);
          if (url.searchParams.get('validateOnly') === 'true') return reply(200, { ...loc, ...body });
          const next = structuredClone(loc);
          for (const field of mask) {
            const parts = field.split('.');
            let src = body;
            let dst = next;
            for (let i = 0; i < parts.length - 1; i += 1) {
              src = src?.[parts[i]];
              dst = dst[parts[i]] ??= {};
            }
            const last = parts[parts.length - 1];
            if (src && last in src) dst[last] = src[last];
            else delete dst[last];
          }
          data.locations[m[1]] = next;
          return reply(200, next);
        }
      }
    }

    if (service === 'v4') {
      const m = /^\/v4\/(accounts\/[^/]+)\/(locations\/[^/]+)\/(reviews|media|localPosts|media:startUpload)(?:\/([^/]+))?(?:\/(reply))?$/.exec(rest);
      if (!m) return reply(404, { error: { code: 404, message: 'Unknown v4 path', status: 'NOT_FOUND' } });
      const [, account, loc, kind, id, sub] = m;
      if (!ownAccounts.includes(account) || !ownsLocation(loc)) return denied();
      if (kind === 'reviews' && !id && req.method === 'GET') {
        const list = data.reviews[loc] ?? [];
        const ratings = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
        const avg = list.length ? list.reduce((s, r) => s + ratings[r.starRating], 0) / list.length : 0;
        return reply(200, { reviews: list, averageRating: Math.round(avg * 10) / 10, totalReviewCount: list.length });
      }
      if (kind === 'reviews' && id && sub === 'reply') {
        const review = (data.reviews[loc] ?? []).find((r) => r.name === `${account}/${loc}/reviews/${id}`);
        if (!review) return gerror(404, 'Requested entity was not found.', 'NOT_FOUND');
        if (req.method === 'PUT') {
          if (!body?.comment) return gerror(400, 'Reply comment is required.', 'INVALID_ARGUMENT');
          if (Buffer.byteLength(body.comment, 'utf8') > 4096) return gerror(400, 'Reply is too long.', 'INVALID_ARGUMENT');
          review.reviewReply = { comment: body.comment, updateTime: new Date().toISOString(), reviewReplyState: 'PENDING' };
          return reply(200, review.reviewReply);
        }
        if (req.method === 'DELETE') {
          delete review.reviewReply;
          return reply(200, {});
        }
      }
      if (kind === 'media:startUpload' && req.method === 'POST') {
        counter += 1;
        const resourceName = `upload-ref-${counter}`;
        data.uploads[resourceName] = null;
        return reply(200, { resourceName });
      }
      if (kind === 'media' && !id && req.method === 'GET') return reply(200, { mediaItems: data.media[loc] ?? [], totalMediaItemCount: (data.media[loc] ?? []).length });
      if (kind === 'media' && !id && req.method === 'POST') {
        const ref = body?.dataRef?.resourceName;
        if (!ref || !data.uploads[ref]) return gerror(400, 'The media bytes were not uploaded.', 'INVALID_ARGUMENT');
        counter += 1;
        const item = { name: `${account}/${loc}/media/u${counter}`, mediaFormat: body.mediaFormat, locationAssociation: body.locationAssociation, googleUrl: `https://lh3.example.test/u${counter}.jpg`, thumbnailUrl: `https://lh3.example.test/u${counter}-thumb.jpg`, createTime: new Date().toISOString(), description: body.description, dimensions: { widthPixels: data.uploads[ref].width, heightPixels: data.uploads[ref].height } };
        (data.media[loc] ??= []).unshift(item);
        return reply(200, item);
      }
      if (kind === 'localPosts' && !id && req.method === 'GET') return reply(200, { localPosts: data.posts[loc] ?? [] });
      if (kind === 'localPosts' && !id && req.method === 'POST') {
        if (!body?.summary || !body?.topicType) return gerror(400, 'Summary and topic type are required.', 'INVALID_ARGUMENT');
        if (body.topicType === 'EVENT' && !body.event?.title) return gerror(400, 'Event title is required.', 'INVALID_ARGUMENT');
        counter += 1;
        const post = { ...body, name: `${account}/${loc}/localPosts/p${counter}`, state: 'LIVE', searchUrl: `https://local.google.com/place?id=test&use=posts&lpsid=p${counter}`, createTime: new Date().toISOString(), updateTime: new Date().toISOString() };
        (data.posts[loc] ??= []).unshift(post);
        return reply(200, post);
      }
      if (kind === 'localPosts' && id) {
        const list = data.posts[loc] ?? [];
        const index = list.findIndex((p) => p.name === `${account}/${loc}/localPosts/${id}`);
        if (index < 0) return gerror(404, 'Requested entity was not found.', 'NOT_FOUND');
        if (req.method === 'PATCH') {
          const mask = (url.searchParams.get('updateMask') ?? '').split(',').filter(Boolean);
          if (mask.length === 0) return gerror(400, 'Update mask is required.', 'INVALID_ARGUMENT');
          for (const field of mask) {
            const top = field.split('.')[0];
            if (top in body) list[index][top] = body[top];
            else delete list[index][top];
          }
          list[index].updateTime = new Date().toISOString();
          return reply(200, list[index]);
        }
        if (req.method === 'DELETE') {
          list.splice(index, 1);
          return reply(200, {});
        }
      }
      return reply(404, { error: { code: 404, message: 'Unknown v4 request', status: 'NOT_FOUND' } });
    }

    if (service === 'upload') {
      const m = /^\/v1\/media\/(.+)$/.exec(rest);
      if (!m || !(m[1] in data.uploads) || url.searchParams.get('uploadType') !== 'media') return gerror(400, 'Unknown upload.', 'INVALID_ARGUMENT');
      // Reads PNG/JPEG dimensions like Google would.
      let width = 0;
      let height = 0;
      if (raw.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        width = raw.readUInt32BE(16);
        height = raw.readUInt32BE(20);
      }
      data.uploads[m[1]] = { bytes: raw.length, width, height };
      return reply(200, {});
    }

    if (service === 'lodging') {
      const m = /^\/v1\/(locations\/[^/]+)\/lodging$/.exec(rest);
      if (!m) return reply(404, { error: { code: 404, message: 'Unknown lodging path', status: 'NOT_FOUND' } });
      if (!ownsLocation(m[1])) return denied();
      const current = data.lodging[m[1]] ?? { name: `${m[1]}/lodging`, metadata: { updateTime: '2026-12-01T00:00:00Z' }, policies: { checkinTime: { hours: 14 }, checkoutTime: { hours: 11 } }, property: { builtYear: 2010, roomsCount: 24, floorsCount: 4 }, connectivity: { wifiAvailable: true }, pools: { poolsCount: 1 } };
      if (req.method === 'GET') {
        if (!url.searchParams.get('readMask')) return gerror(400, 'readMask is required.', 'INVALID_ARGUMENT');
        return reply(200, current);
      }
      if (req.method === 'PATCH') {
        const mask = (url.searchParams.get('updateMask') ?? '').split(',').filter(Boolean);
        const next = structuredClone(current);
        for (const field of mask) {
          const [group, key] = field.split('.');
          next[group] ??= {};
          if (body?.[group]?.[key] !== undefined) next[group][key] = body[group][key];
          else delete next[group][key];
        }
        data.lodging[m[1]] = next;
        return reply(200, next);
      }
    }

    if (service === 'performance') {
      const m = /^\/v1\/(locations\/[^/:]+):fetchMultiDailyMetricsTimeSeries$/.exec(rest);
      if (!m || req.method !== 'GET') return reply(404, { error: { code: 404, message: 'Unknown performance path', status: 'NOT_FOUND' } });
      if (!ownsLocation(m[1])) return denied();
      const q = url.searchParams;
      const start = Date.UTC(Number(q.get('dailyRange.start_date.year')), Number(q.get('dailyRange.start_date.month')) - 1, Number(q.get('dailyRange.start_date.day')));
      const end = Date.UTC(Number(q.get('dailyRange.end_date.year')), Number(q.get('dailyRange.end_date.month')) - 1, Number(q.get('dailyRange.end_date.day')));
      const metrics = q.getAll('dailyMetrics').filter((x) => DAILY.includes(x));
      if (!metrics.length || !Number.isFinite(start) || !Number.isFinite(end) || start > end) return gerror(400, 'Request contains an invalid argument.', 'INVALID_ARGUMENT');
      // Hotels have no food orders: Google returns that series without values; everything else gets a deterministic value.
      const series = metrics.map((metric, index) => {
        const datedValues = [];
        if (metric !== 'BUSINESS_FOOD_ORDERS') {
          for (let t = start; t <= end; t += 86_400_000) {
            const d = new Date(t);
            datedValues.push({ date: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }, value: String(((d.getUTCDate() + index) % 7) + 1) });
          }
        }
        return { dailyMetric: metric, timeSeries: { datedValues } };
      });
      return reply(200, { multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: series }] });
    }

    if (service === 'notifications') {
      const m = /^\/v1\/(accounts\/[^/]+)\/notificationSetting$/.exec(rest);
      if (!m) return reply(404, { error: { code: 404, message: 'Unknown notifications path', status: 'NOT_FOUND' } });
      if (!ownAccounts.includes(m[1])) return denied();
      if (req.method === 'PATCH') {
        if (!/^projects\/[^/]+\/topics\/[^/]+$/.test(body?.pubsubTopic ?? '')) return gerror(400, 'Invalid Pub/Sub topic.', 'INVALID_ARGUMENT');
        data.notificationSettings[m[1]] = { name: `${m[1]}/notificationSetting`, pubsubTopic: body.pubsubTopic, notificationTypes: body.notificationTypes ?? [] };
        return reply(200, data.notificationSettings[m[1]]);
      }
      return reply(200, data.notificationSettings[m[1]] ?? { name: `${m[1]}/notificationSetting` });
    }

    return reply(404, { error: { code: 404, message: 'Unknown request', status: 'NOT_FOUND' } });
  });

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const actual = server.address().port;
  const url = `http://127.0.0.1:${actual}`;
  return {
    url,
    requests,
    /** Signs a Pub/Sub-style OIDC token with the stand-in's key. */
    sign: (claims) => {
      const now = Math.floor(Date.now() / 1000);
      return sign({ iss: 'https://accounts.google.com', email_verified: true, iat: now, exp: now + 3600, sub: '1234567890', ...claims });
    },
    /** Signs with a different key (a forged token). */
    forge: (claims) => {
      const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
      const header = b64url({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' });
      const payload = b64url({ iss: 'https://accounts.google.com', email_verified: true, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, ...claims });
      const signer = createSign('RSA-SHA256');
      signer.update(`${header}.${payload}`);
      return `${header}.${payload}.${signer.sign(other).toString('base64url')}`;
    },
    control: async (path, payload = {}) => {
      const response = await fetch(`${url}/control/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      return response.json();
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // A second argument (or a random one) makes location ids unique per run, so mappings kept in the test database never collide.
  const fake = await startFakeGoogle(Number(process.argv[2] ?? 4798), process.argv[3] ?? String(Date.now() % 100_000_000));
  console.log(`Fake Google listening on ${fake.url}`);
}
