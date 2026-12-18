// Integration tests against the test database for configurable GRC numbering (owner request 2026-12-11: "Implement
// configurable GRC numbering for each CloudMyHotel business"): the standard numbers by default; only Admins (and the Super
// Admin) read and change the configuration; validation; custom numbers with prefix, starting number, and digits; simultaneous
// check-ins never sharing a number; no number ever issued twice (lower starting numbers refused, prefixes changed and
// changed back); issued cards left unchanged; an independent series per business; audit entries; database constraints.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole } from '@hms/shared';
import { nextCustomGrcValue } from '../src/common/database/number-sequence.js';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import { financialYear } from '../src/stays/check-in-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const year = financialYear(today);

describe('Configurable GRC numbering (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  let superAdmin: SessionCookies;
  const sessions = new Map<string, SessionCookies>();
  let nextRoom = 0;

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const key = `${t.businessId}:${role}`;
    if (sessions.has(key)) return sessions.get(key)!;
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (!response.body.activeLocationId) {
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: t.locations[0]!.id }).expect(200);
    }
    sessions.set(key, session);
    return session;
  }

  // Signs in first, then builds the request (a request created before another one finishes would lose its server).
  async function getAs(t: TestTenant, role: BusinessRole) {
    const session = await login(t, role);
    return request(app.getHttpServer()).get('/api/v1/grc-numbering').set(sessionHeaders(session));
  }
  async function putAs(t: TestTenant, role: BusinessRole, body: object) {
    const session = await login(t, role);
    return request(app.getHttpServer()).put('/api/v1/grc-numbering').set(sessionHeaders(session, true)).send(body);
  }

  // Starts a walk-in check-in in the next free room of a tenant (not awaited, so several can run at once).
  async function startCheckIn(t: TestTenant, roomIndex: number) {
    const session = await login(t, 'RECEPTIONIST');
    const guest = await prisma.guest.create({ data: { businessId: t.businessId, fullName: `GRC Config Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `C${uniqueSuffix().toUpperCase()}` } });
    return request(app.getHttpServer())
      .post('/api/v1/check-in/walk-in')
      .set(sessionHeaders(session, true))
      .send({ guestId: guest.id, checkOutDate: addDays(today, 1), adults: 1, room: { roomId: t.locations[0]!.roomIds[roomIndex] }, noPaymentReceived: true });
  }

  // Checks a guest into the tenant's next room; returns the GRC number.
  async function checkIn(t: TestTenant = tenant): Promise<string> {
    const response = await startCheckIn(t, t === tenant ? nextRoom++ : 0);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body.stays[0].grcNumber as string;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 16 });
    other = await createTenant(prisma, { roomsPerLocation: 3 });
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    superAdmin = captureSession(response, SESSION_COOKIES.superAdmin);
  });

  afterAll(async () => {
    await app.close();
  });

  // Proves the standard numbers are used until a custom format is saved, and only Admins may see or change it.
  it('uses standard numbers by default and lets only Admins configure them', async () => {
    const code = (await prisma.location.findUniqueOrThrow({ where: { id: tenant.locations[0]!.id } })).code;
    const settings = (await getAs(tenant, 'ADMIN')).body;
    expect(settings).toMatchObject({ businessId: tenant.businessId, mode: 'STANDARD', prefix: '', startNumber: 1, digits: 4, nextGrcNumber: null, updatedAt: null });
    expect(await checkIn()).toBe(`${code}-${year}/1`);

    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      expect((await getAs(tenant, role)).status).toBe(403);
      expect((await putAs(tenant, role, { mode: 'CUSTOM', prefix: 'X', startNumber: 1, digits: 3 })).status).toBe(403);
    }
    expect((await request(app.getHttpServer()).get('/api/v1/grc-numbering')).status).toBe(401);
    const adminSession = await login(tenant, 'ADMIN');
    expect((await request(app.getHttpServer()).get(`/api/v1/super-admin/businesses/${tenant.businessId}/grc-numbering`).set(sessionHeaders(adminSession))).status).toBe(401);
    expect(await prisma.grcNumberSetting.findUnique({ where: { businessId: tenant.businessId } })).toBeNull();
  });

  // Proves the server checks each field.
  it('refuses invalid configurations', async () => {
    const valid = { mode: 'CUSTOM', prefix: 'GRC-', startNumber: 1, digits: 5 };
    for (const bad of [{ prefix: 'GRC 1' }, { prefix: 'A'.repeat(21) }, { prefix: 'GRC#' }, { startNumber: 0 }, { startNumber: 1_000_000_000 }, { startNumber: 2.5 }, { digits: 0 }, { digits: 10 }, { mode: 'YEARLY' }]) {
      const response = await putAs(tenant, 'ADMIN', { ...valid, ...bad });
      expect(response.status, JSON.stringify(bad)).toBe(400);
    }
    expect(await prisma.grcNumberSetting.findUnique({ where: { businessId: tenant.businessId } })).toBeNull();
  });

  // Proves custom numbers follow the prefix, starting number, and digits; issued cards keep their numbers; a lower starting
  // number is refused; changing only the digits continues the series; a prefix changed and back never repeats a number.
  it('issues custom numbers and never reuses one', async () => {
    const standardCard = await prisma.guestRegistrationCard.findFirstOrThrow({ where: { businessId: tenant.businessId } });
    const saved = (await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: ' grc- ', startNumber: 41, digits: 5 })).body;
    expect(saved).toMatchObject({ mode: 'CUSTOM', prefix: 'GRC-', startNumber: 41, digits: 5, nextNumber: 41, nextGrcNumber: 'GRC-00041' });
    expect(await checkIn()).toBe('GRC-00041');
    expect(await checkIn()).toBe('GRC-00042');
    // The card issued before the change keeps its standard number.
    expect((await prisma.guestRegistrationCard.findUniqueOrThrow({ where: { id: standardCard.id } })).grcNumber).toBe(standardCard.grcNumber);
    // The change was audited with what changed.
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: 'grc_numbering.updated' } });
    expect(entry.metadata).toMatchObject({ changed: ['mode', 'prefix', 'startNumber', 'digits'], after: { prefix: 'GRC-', startNumber: 41 } });

    // Going back below a used number is refused; the series is unchanged.
    const lower = await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: 'GRC-', startNumber: 10, digits: 5 });
    expect(lower.status).toBe(400);
    expect(lower.body.message.join(' ')).toMatch(/enter 43 or more/);
    expect((await getAs(tenant, 'ADMIN')).body).toMatchObject({ startNumber: 41, nextNumber: 43, minimumStart: 43 });

    // Fewer digits only: the series continues.
    await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: 'GRC-', startNumber: 41, digits: 3 }).then((r) => expect(r.status).toBe(200));
    expect(await checkIn()).toBe('GRC-043');

    // Another prefix has its own numbers; back to the first prefix, it must continue after 43.
    await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: 'CC/', startNumber: 1, digits: 4 }).then((r) => expect(r.status).toBe(200));
    expect(await checkIn()).toBe('CC/0001');
    expect((await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: 'GRC-', startNumber: 41, digits: 5 })).status).toBe(400);
    expect((await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: 'GRC-', startNumber: 44, digits: 5 })).body).toMatchObject({ nextGrcNumber: 'GRC-00044' });
    expect(await checkIn()).toBe('GRC-00044');

    // A starting number above the series jumps ahead.
    await putAs(tenant, 'ADMIN', { mode: 'CUSTOM', prefix: 'GRC-', startNumber: 500, digits: 5 }).then((r) => expect(r.status).toBe(200));
    expect(await checkIn()).toBe('GRC-00500');
  });

  // Proves simultaneous check-ins get different, consecutive numbers.
  it('never gives two simultaneous check-ins the same number', async () => {
    const before = (await getAs(tenant, 'ADMIN')).body.nextNumber as number;
    const responses = await Promise.all(Array.from({ length: 6 }, () => startCheckIn(tenant, nextRoom++)));
    for (const response of responses) expect(response.status, JSON.stringify(response.body)).toBe(201);
    const numbers = responses.map((response) => response.body.stays[0].grcNumber as string).sort();
    expect(new Set(numbers).size).toBe(6);
    expect(numbers).toEqual(Array.from({ length: 6 }, (_, index) => `GRC-${String(before + index).padStart(5, '0')}`));
  });

  // Proves another business keeps its own configuration and series, and the Super Admin can set any business's.
  it('keeps each business separate and lets the Super Admin configure it', async () => {
    const otherCode = (await prisma.location.findUniqueOrThrow({ where: { id: other.locations[0]!.id } })).code;
    expect((await getAs(other, 'ADMIN')).body).toMatchObject({ businessId: other.businessId, mode: 'STANDARD' });
    expect(await checkIn(other)).toBe(`${otherCode}-${year}/1`);

    const sa = request(app.getHttpServer());
    const path = `/api/v1/super-admin/businesses/${other.businessId}/grc-numbering`;
    expect((await sa.get(path).set(sessionHeaders(superAdmin))).body).toMatchObject({ mode: 'STANDARD' });
    // The same prefix and starting number as the first business: its own series starts at 41.
    const saved = (await sa.put(path).set(sessionHeaders(superAdmin, true)).send({ mode: 'CUSTOM', prefix: 'GRC-', startNumber: 41, digits: 5 }).expect(200)).body;
    expect(saved).toMatchObject({ businessId: other.businessId, nextGrcNumber: 'GRC-00041' });
    const response = await startCheckIn(other, 1);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body.stays[0].grcNumber).toBe('GRC-00041');
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { businessId: other.businessId, action: 'grc_numbering.updated' } });
    expect(entry.actorType).toBe('SUPER_ADMIN');
    // The first business is unaffected, and its Admin still sees only its own configuration.
    expect((await getAs(tenant, 'ADMIN')).body).toMatchObject({ businessId: tenant.businessId, prefix: 'GRC-', startNumber: 500 });
    await sa.get('/api/v1/super-admin/businesses/00000000-0000-7000-8000-000000000000/grc-numbering').set(sessionHeaders(superAdmin)).expect(404);

    // Back to standard numbers: the financial-year series continues where it was.
    await sa.put(path).set(sessionHeaders(superAdmin, true)).send({ mode: 'STANDARD', prefix: 'GRC-', startNumber: 41, digits: 5 }).expect(200);
    const third = await startCheckIn(other, 2);
    expect(third.status, JSON.stringify(third.body)).toBe(201);
    expect(third.body.stays[0].grcNumber).toBe(`${otherCode}-${year}/2`);
  });

  // Proves the counter never goes back and the database refuses malformed configurations and duplicate card numbers.
  it('guards the numbers in the database', async () => {
    const businessId = other.businessId;
    const prefix = `T${uniqueSuffix().slice(0, 6).toUpperCase()}`;
    expect(await prisma.$transaction((tx) => nextCustomGrcValue(tx, businessId, prefix, 5))).toBe(5);
    expect(await prisma.$transaction((tx) => nextCustomGrcValue(tx, businessId, prefix, 1))).toBe(6);
    expect(await prisma.$transaction((tx) => nextCustomGrcValue(tx, businessId, prefix, 20))).toBe(20);
    expect(await prisma.$transaction((tx) => nextCustomGrcValue(tx, businessId, prefix, 1))).toBe(21);

    const fresh = await createTenant(prisma);
    await expect(prisma.grcNumberSetting.create({ data: { businessId: fresh.businessId, mode: 'CUSTOM', prefix: 'grc', startNumber: 1, digits: 4 } })).rejects.toThrow();
    await expect(prisma.grcNumberSetting.create({ data: { businessId: fresh.businessId, mode: 'CUSTOM', prefix: 'GRC', startNumber: 1, digits: 10 } })).rejects.toThrow();
    await expect(prisma.grcNumberSetting.create({ data: { businessId: fresh.businessId, mode: 'CUSTOM', prefix: 'GRC', startNumber: 0, digits: 4 } })).rejects.toThrow();
    await expect(prisma.grcCustomSequence.create({ data: { businessId: fresh.businessId, prefix: 'GRC', nextValue: 0 } })).rejects.toThrow();
    // Two cards of one business can never share a number.
    const another = await prisma.guestRegistrationCard.findFirstOrThrow({ where: { businessId: tenant.businessId, grcNumber: 'GRC-00044' } });
    await expect(prisma.guestRegistrationCard.update({ where: { id: another.id }, data: { grcNumber: 'GRC-00500' } })).rejects.toThrow();
  });

  // Proves the next number reads the digits after the prefix even when the prefix itself holds a digit. The browser test
  // with prefix "GD83927-" showed 10 instead of 8: the position was sent as text, so SUBSTRING searched for "9".
  it('reads the used numbers correctly for a prefix that contains digits', async () => {
    const fresh = await createTenant(prisma, { roomsPerLocation: 2 });
    // "Q4-" is 3 characters, so the faulty query searched for "4" and found the one in the prefix.
    const saved = await putAs(fresh, 'ADMIN', { mode: 'CUSTOM', prefix: 'Q4-', startNumber: 1, digits: 5 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(await checkIn(fresh)).toBe('Q4-00001');
    expect((await getAs(fresh, 'ADMIN')).body).toMatchObject({ nextNumber: 2, nextGrcNumber: 'Q4-00002', minimumStart: 2 });
  });
});
