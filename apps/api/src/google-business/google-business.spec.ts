// Unit tests for the Google Business Profile building blocks (owner request 2026-12-11): token encryption, Google error
// mapping (including "API access not approved"), conversions between Google's resources and CloudMyHotel's types, photo
// header checks, Pub/Sub payload parsing, and Pub/Sub OIDC verification. No network: the verifier's key fetch is stubbed.
import { createSign, generateKeyPairSync } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { googlePeriodProblems, utf8Bytes } from '@hms/shared';
import type { Env } from '../config/env.validation.js';
import { googleError } from './google-api.client.js';
import { decryptGoogleToken, encryptGoogleToken, randomToken, sha256Hex } from './google-crypto.js';
import {
  addressText,
  dailyRangeQuery,
  hoursFromGoogle,
  imageSize,
  locationResourceName,
  metricRows,
  parseNotification,
  postToGoogle,
  regularHoursToGoogle,
  specialHoursToGoogle,
  starRating,
} from './google-mappers.js';
import { GooglePubSubVerifier } from './google-pubsub-verifier.js';

const SECRET = 'unit-test-google-token-key-0123456789abcdef';

describe('Google token encryption', () => {
  it('round-trips, uses a fresh IV each time, and refuses another key or altered data', () => {
    const a = encryptGoogleToken(SECRET, '1//refresh-token-value');
    const b = encryptGoogleToken(SECRET, '1//refresh-token-value');
    expect(a).not.toBe(b);
    expect(a).not.toContain('refresh-token-value');
    expect(decryptGoogleToken(SECRET, a)).toBe('1//refresh-token-value');
    expect(decryptGoogleToken(`${SECRET}-other`, a)).toBeNull();
    const raw = Buffer.from(a, 'base64');
    raw[raw.length - 1] ^= 0xff;
    expect(decryptGoogleToken(SECRET, raw.toString('base64'))).toBeNull();
    expect(decryptGoogleToken(SECRET, 'short')).toBeNull();
  });

  it('makes long random one-time values and stores only their hash', () => {
    const value = randomToken();
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(value);
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('Google error mapping', () => {
  it('maps Google answers to codes the app explains', () => {
    expect(googleError(401, null).code).toBe('GOOGLE_RECONNECT_REQUIRED');
    expect(googleError(403, { error: { message: 'My Business Business Information API has not been used in project 123 before or it is disabled.', status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } }).code).toBe('GOOGLE_ACCESS_NOT_APPROVED');
    expect(googleError(403, { error: { message: 'The caller does not have permission', status: 'PERMISSION_DENIED' } }).code).toBe('GOOGLE_PERMISSION_DENIED');
    expect(googleError(429, { error: { message: "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute' of service. limit: 0", status: 'RESOURCE_EXHAUSTED' } }).code).toBe('GOOGLE_ACCESS_NOT_APPROVED');
    expect(googleError(429, { error: { message: 'Too many requests', status: 'RESOURCE_EXHAUSTED' } }).code).toBe('GOOGLE_RATE_LIMITED');
    // Google's real quota-0 answer: the message reads like a per-minute limit; the 0 is only in the ErrorInfo metadata.
    const quotaDetail = (value: string) => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute' of service 'mybusinessaccountmanagement.googleapis.com' for consumer 'project_number:1'.", details: [{ reason: 'RATE_LIMIT_EXCEEDED', metadata: { quota_limit: 'DefaultRequestsPerMinutePerProject', quota_limit_value: value, service: 'mybusinessaccountmanagement.googleapis.com' } }] } });
    expect(googleError(429, quotaDetail('0')).code).toBe('GOOGLE_ACCESS_NOT_APPROVED');
    expect(googleError(429, quotaDetail('300')).code).toBe('GOOGLE_RATE_LIMITED');
    expect(googleError(404, null).code).toBe('GOOGLE_NOT_FOUND');
    expect(googleError(503, null).code).toBe('GOOGLE_UNAVAILABLE');
    const invalid = googleError(400, { error: { message: 'Request contains an invalid argument.', details: [{ fieldViolations: [{ field: 'title', description: 'Title must not be empty' }] }] } });
    expect(invalid.code).toBe('GOOGLE_INVALID_ARGUMENT');
    expect(invalid.message).toContain('title: Title must not be empty');
  });
});

describe('Google conversions', () => {
  it('reads hours (24-hour days, closed days, special days, temporary closure) and writes them back', () => {
    const hours = hoursFromGoogle({
      regularHours: { periods: [{ openDay: 'MONDAY', openTime: {}, closeDay: 'MONDAY', closeTime: { hours: 24 } }, { openDay: 'TUESDAY', openTime: { hours: 14 }, closeDay: 'TUESDAY', closeTime: { hours: 22 } }, { openDay: 'TUESDAY', openTime: { hours: 7 }, closeDay: 'TUESDAY', closeTime: { hours: 12, minutes: 30 } }] },
      specialHours: { specialHourPeriods: [{ startDate: { year: 2026, month: 12, day: 25 }, closed: true }] },
      openInfo: { status: 'CLOSED_TEMPORARILY' },
    });
    expect(hours.regular?.find((d) => d.day === 'MONDAY')).toEqual({ day: 'MONDAY', closed: false, periods: [{ open: '00:00', close: '24:00' }] });
    expect(hours.regular?.find((d) => d.day === 'TUESDAY')?.periods).toEqual([{ open: '07:00', close: '12:30' }, { open: '14:00', close: '22:00' }]);
    expect(hours.regular?.find((d) => d.day === 'SUNDAY')?.closed).toBe(true);
    expect(hours.special).toEqual([{ date: '2026-12-25', closed: true, periods: [] }]);
    expect(hours.openStatus).toBe('CLOSED_TEMPORARILY');
    expect(hoursFromGoogle({}).regular).toBeNull();

    expect(regularHoursToGoogle([{ day: 'MONDAY', closed: false, periods: [{ open: '09:30', close: '24:00' }] }, { day: 'SUNDAY', closed: true, periods: [] }])).toEqual({
      periods: [{ openDay: 'MONDAY', openTime: { hours: 9, minutes: 30 }, closeDay: 'MONDAY', closeTime: { hours: 24 } }],
    });
    expect(specialHoursToGoogle([{ date: '2026-12-31', closed: false, periods: [{ open: '18:00', close: '23:00' }] }]).specialHourPeriods[0]).toEqual({
      startDate: { year: 2026, month: 12, day: 31 },
      endDate: { year: 2026, month: 12, day: 31 },
      openTime: { hours: 18 },
      closeTime: { hours: 23 },
    });
  });

  it('finds overlapping or reversed periods and counts reply bytes like Google', () => {
    expect(googlePeriodProblems([{ open: '07:00', close: '12:00' }, { open: '14:00', close: '22:00' }])).toEqual([]);
    expect(googlePeriodProblems([{ open: '07:00', close: '12:00' }, { open: '11:00', close: '13:00' }]).length).toBeGreaterThan(0);
    expect(googlePeriodProblems([{ open: '12:00', close: '07:00' }]).length).toBeGreaterThan(0);
    expect(utf8Bytes('abc')).toBe(3);
    expect(utf8Bytes('₹')).toBe(3);
  });

  it('reads resource names, stars, and addresses', () => {
    expect(locationResourceName('accounts/1/locations/22/reviews/x')).toBe('locations/22');
    expect(locationResourceName('locations/22')).toBe('locations/22');
    expect(locationResourceName('accounts/1')).toBeNull();
    expect(starRating('FOUR')).toBe(4);
    expect(starRating('STAR_RATING_UNSPECIFIED')).toBeNull();
    expect(addressText({ regionCode: 'IN', postalCode: '682001', administrativeArea: 'Kerala', locality: 'Kochi', addressLines: ['1 Marine Drive'] })).toBe('1 Marine Drive, Kochi, Kerala, 682001, IN');
  });

  it('builds posts per type with the matching update mask', () => {
    const standard = postToGoogle({ topicType: 'STANDARD', summary: ' Book direct ', actionType: 'CALL', actionUrl: 'https://ignored.example' });
    expect(standard.post).toEqual({ summary: 'Book direct', topicType: 'STANDARD', callToAction: { actionType: 'CALL' } });
    expect(standard.mask).toEqual(['summary', 'callToAction']);
    const offer = postToGoogle({ topicType: 'OFFER', summary: 'Sale', title: 'Monsoon', startDate: '2026-12-15', endDate: '2027-01-15', couponCode: 'RAIN20', imageUrl: 'https://img.example/x.jpg' });
    expect(offer.post).toMatchObject({ event: { title: 'Monsoon', schedule: { startDate: { year: 2026, month: 12, day: 15 }, endDate: { year: 2027, month: 1, day: 15 } } }, offer: { couponCode: 'RAIN20' }, media: [{ mediaFormat: 'PHOTO', sourceUrl: 'https://img.example/x.jpg' }] });
    expect(offer.mask).toEqual(['summary', 'callToAction', 'event', 'offer']);
  });

  it('reads only the performance values Google returned, and asks for a date range', () => {
    const rows = metricRows({
      multiDailyMetricTimeSeries: [
        {
          dailyMetricTimeSeries: [
            { dailyMetric: 'CALL_CLICKS', timeSeries: { datedValues: [{ date: { year: 2026, month: 11, day: 1 }, value: '4' }, { date: { year: 2026, month: 11, day: 2 } }] } },
            { dailyMetric: 'BUSINESS_FOOD_ORDERS', timeSeries: {} },
            { dailyMetric: 'SOMETHING_NEW', timeSeries: { datedValues: [{ date: { year: 2026, month: 11, day: 1 }, value: '9' }] } },
          ],
        },
      ],
    });
    expect(rows).toEqual([
      { metric: 'CALL_CLICKS', date: '2026-11-01', value: 4 },
      { metric: 'CALL_CLICKS', date: '2026-11-02', value: 0 },
    ]);
    expect(dailyRangeQuery('2026-11-01', '2026-11-30')).toMatchObject({ 'dailyRange.start_date.month': 11, 'dailyRange.end_date.day': 30 });
  });

  it('reads photo sizes from PNG and JPEG headers', () => {
    const png = Buffer.alloc(40);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(640, 16);
    png.writeUInt32BE(480, 20);
    expect(imageSize(png)).toEqual({ width: 640, height: 480, type: 'image/png' });
    // SOI, an APP0 segment, then SOF0 with height 300 and width 400.
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90, 0x03, 0, 0, 0, 0]);
    expect(imageSize(jpeg)).toEqual({ width: 400, height: 300, type: 'image/jpeg' });
    expect(imageSize(Buffer.from('GIF89a................................'))).toBeNull();
  });

  it('parses Pub/Sub payloads defensively', () => {
    const data = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64');
    expect(parseNotification({ data: data({ type: 'NEW_REVIEW', location: 'accounts/1/locations/9', review: 'accounts/1/locations/9/reviews/r' }) })).toMatchObject({ type: 'NEW_REVIEW', locationName: 'locations/9', reviewName: 'accounts/1/locations/9/reviews/r' });
    expect(parseNotification({ data: data({ notificationType: 'GOOGLE_UPDATE', locationName: 'locations/9' }) })).toMatchObject({ type: 'GOOGLE_UPDATE', locationName: 'locations/9' });
    expect(parseNotification({ attributes: { type: 'NEW_CUSTOMER_MEDIA', location_name: 'locations/5' } })).toMatchObject({ type: 'NEW_CUSTOMER_MEDIA', locationName: 'locations/5' });
    expect(parseNotification({ data: 'not json' })).toBeNull();
    expect(parseNotification({ data: data({ location: 'locations/9' }) })).toBeNull();
  });
});

describe('Pub/Sub OIDC verification', () => {
  const AUD = 'https://api.example/pubsub';
  const EMAIL = 'push@project.iam.gserviceaccount.com';
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = (claims: object, key = privateKey, header: object = { alg: 'RS256', kid: 'k1' }) => {
    const unsigned = `${b64(header)}.${b64(claims)}`;
    return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key).toString('base64url')}`;
  };
  const now = () => Math.floor(Date.now() / 1000);
  const good = () => ({ iss: 'https://accounts.google.com', aud: AUD, email: EMAIL, email_verified: true, iat: now(), exp: now() + 3600 });
  const values: Partial<Record<keyof Env, string>> = { GOOGLE_PUBSUB_AUDIENCE: AUD, GOOGLE_PUBSUB_SERVICE_ACCOUNT: EMAIL, GOOGLE_OAUTH_CERTS_URL: 'https://certs.example/keys' };
  const verifier = () => new GooglePubSubVerifier({ get: (key: keyof Env) => values[key] } as unknown as ConfigService<Env, true>);

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('accepts a token signed by Google for this audience and service account', async () => {
    await expect(verifier().verify(`Bearer ${token(good())}`)).resolves.toBeUndefined();
  });

  it('refuses missing, forged, mis-addressed, unverified, expired, and unsupported tokens', async () => {
    const v = verifier();
    await expect(v.verify(undefined)).rejects.toThrow();
    await expect(v.verify('Bearer not.a.jwt')).rejects.toThrow();
    await expect(v.verify(`Bearer ${token(good(), other)}`)).rejects.toThrow('Bad signature.');
    await expect(v.verify(`Bearer ${token({ ...good(), aud: 'https://elsewhere' })}`)).rejects.toThrow('Wrong audience.');
    await expect(v.verify(`Bearer ${token({ ...good(), iss: 'https://evil.example' })}`)).rejects.toThrow('Wrong issuer.');
    await expect(v.verify(`Bearer ${token({ ...good(), email: 'x@y.iam.gserviceaccount.com' })}`)).rejects.toThrow('Wrong service account.');
    await expect(v.verify(`Bearer ${token({ ...good(), email_verified: false })}`)).rejects.toThrow('Wrong service account.');
    await expect(v.verify(`Bearer ${token({ ...good(), exp: now() - 600 })}`)).rejects.toThrow('Expired token.');
    await expect(v.verify(`Bearer ${token(good(), privateKey, { alg: 'none', kid: 'k1' })}`)).rejects.toThrow('Unsupported token.');
    await expect(v.verify(`Bearer ${token(good(), privateKey, { alg: 'RS256', kid: 'unknown' })}`)).rejects.toThrow('Unknown signing key.');
  });

  it('is off without an audience and service account', async () => {
    const off = new GooglePubSubVerifier({ get: () => undefined } as unknown as ConfigService<Env, true>);
    expect(off.configured()).toBe(false);
    await expect(off.verify(`Bearer ${token(good())}`)).rejects.toThrow();
  });
});
