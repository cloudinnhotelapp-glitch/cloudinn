// Integration tests against the test database for the reservation, bill, and conference hall booking number formats (owner
// request 2026-12-24 "business admin can set grc number, reservation no, bill no, conference hall booking no format"):
// standard numbers by default; only Admins (and the Super Admin) read and change a format; custom numbers with prefix,
// starting number, and digits at walk-in check-in, for bills, and for hall bookings; a lower starting number refused; an
// independent series per business; audit entries.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type HallBookingDetail, type HallBookingList } from '@hms/shared';
import { issueCustomNumber } from '../src/grc-numbering/document-numbering.js';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');

describe('Reservation, bill, and hall booking number formats (e2e)', () => {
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
  async function getAs(t: TestTenant, role: BusinessRole, path: string) {
    const session = await login(t, role);
    return request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(session));
  }
  async function sendAs(t: TestTenant, role: BusinessRole, method: 'put' | 'post', path: string, body: object) {
    const session = await login(t, role);
    return request(app.getHttpServer())[method](`/api/v1${path}`).set(sessionHeaders(session, true)).send(body);
  }

  // Checks a guest into the tenant's next room as a walk-in; returns the new reservation's number.
  async function walkIn(t: TestTenant = tenant): Promise<string> {
    const guest = await prisma.guest.create({ data: { businessId: t.businessId, fullName: `Number Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `N${uniqueSuffix().toUpperCase()}` } });
    const response = await sendAs(t, 'RECEPTIONIST', 'post', '/check-in/walk-in', {
      guestId: guest.id,
      checkOutDate: addDays(today, 1),
      adults: 1,
      room: { roomId: t.locations[0]!.roomIds[t === tenant ? nextRoom++ : 0] },
      noPaymentReceived: true,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return (await prisma.reservation.findFirstOrThrow({ where: { businessId: t.businessId, guestId: guest.id } })).reservationNumber;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 6 });
    other = await createTenant(prisma, { roomsPerLocation: 2 });
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    superAdmin = captureSession(response, SESSION_COOKIES.superAdmin);
  });

  afterAll(async () => {
    await app.close();
  });

  // Proves standard numbers by default, and only Admins may see or change a format.
  it('uses standard numbers by default and lets only Admins configure them', async () => {
    const code = (await prisma.location.findUniqueOrThrow({ where: { id: tenant.locations[0]!.id } })).code;
    for (const path of ['reservation', 'bill', 'hall-booking']) {
      expect((await getAs(tenant, 'ADMIN', `/number-formats/${path}`)).body).toMatchObject({ businessId: tenant.businessId, mode: 'STANDARD', prefix: '', nextGrcNumber: null, updatedAt: null });
      for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
        expect((await getAs(tenant, role, `/number-formats/${path}`)).status).toBe(403);
        expect((await sendAs(tenant, role, 'put', `/number-formats/${path}`, { mode: 'CUSTOM', prefix: 'X', startNumber: 1, digits: 3 })).status).toBe(403);
      }
    }
    expect((await getAs(tenant, 'ADMIN', '/number-formats/guest')).status).toBe(404);
    expect((await sendAs(tenant, 'ADMIN', 'put', '/number-formats/reservation', { mode: 'CUSTOM', prefix: 'RES 1', startNumber: 1, digits: 3 })).status).toBe(400);
    expect(await walkIn()).toMatch(new RegExp(`^${code}-R\\d+$`));
    expect(await prisma.documentNumberSetting.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });

  // Proves custom reservation numbers at check-in, a lower starting number refused, and the change audited.
  it('issues custom reservation numbers', async () => {
    const saved = (await sendAs(tenant, 'ADMIN', 'put', '/number-formats/reservation', { mode: 'CUSTOM', prefix: ' res- ', startNumber: 7, digits: 3 })).body;
    expect(saved).toMatchObject({ mode: 'CUSTOM', prefix: 'RES-', startNumber: 7, digits: 3, nextNumber: 7, nextGrcNumber: 'RES-007' });
    expect(await walkIn()).toBe('RES-007');
    expect(await walkIn()).toBe('RES-008');
    const lower = await sendAs(tenant, 'ADMIN', 'put', '/number-formats/reservation', { mode: 'CUSTOM', prefix: 'RES-', startNumber: 5, digits: 3 });
    expect(lower.status).toBe(400);
    expect(JSON.stringify(lower.body)).toContain('Starting number: enter 9 or more.');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: 'number_format.updated' }, orderBy: { createdAt: 'desc' } });
    expect(audit.metadata).toMatchObject({ kind: 'RESERVATION', changed: ['mode', 'prefix', 'startNumber', 'digits'] });
    // The other business keeps its standard numbers.
    expect(await walkIn(other)).toMatch(/-R\d+$/);
  });

  // Proves custom bill numbers (taken the way check-out takes them) and the Super Admin's access.
  it('issues custom bill numbers, set by the Super Admin', async () => {
    const path = `/api/v1/super-admin/businesses/${tenant.businessId}/number-formats/bill`;
    expect((await request(app.getHttpServer()).get(path).set(sessionHeaders(superAdmin))).body).toMatchObject({ mode: 'STANDARD' });
    const saved = await request(app.getHttpServer()).put(path).set(sessionHeaders(superAdmin, true)).send({ mode: 'CUSTOM', prefix: 'INV-', startNumber: 100, digits: 5 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ nextGrcNumber: 'INV-00100' });
    expect(await prisma.$transaction((tx) => issueCustomNumber(tx, tenant.businessId, 'BILL'))).toBe('INV-00100');
    expect(await prisma.$transaction((tx) => issueCustomNumber(tx, tenant.businessId, 'BILL'))).toBe('INV-00101');
    expect(await prisma.$transaction((tx) => issueCustomNumber(tx, other.businessId, 'BILL'))).toBeNull();
    // A business user's session cannot reach the Super Admin route.
    expect((await request(app.getHttpServer()).get(path).set(sessionHeaders(await login(tenant, 'ADMIN')))).status).toBe(401);
  });

  // Proves custom hall booking numbers on the booking and in the search.
  it('issues custom hall booking numbers', async () => {
    const hall = await request(app.getHttpServer())
      .post(`/api/v1/super-admin/locations/${tenant.locations[0]!.id}/conference-halls`)
      .set(sessionHeaders(superAdmin, true))
      .send({ name: `Number Hall ${uniqueSuffix()}`, capacity: 30, hourlyRate: '1000', halfDayRate: '3500', fullDayRate: '6000' });
    expect(hall.status, JSON.stringify(hall.body)).toBe(201);
    expect((await sendAs(tenant, 'ADMIN', 'put', '/number-formats/hall-booking', { mode: 'CUSTOM', prefix: 'HALL-', startNumber: 1, digits: 3 })).status).toBe(200);
    const body = { hallId: hall.body.id, date: addDays(today, 3), startTime: '09:00', endTime: '13:00', rateType: 'HALF_DAY', guestName: 'Asha Rao', phone: '+91 98450 12345', attendees: 20, amount: '3500', paidAmount: '0' };
    const created = await sendAs(tenant, 'RECEPTIONIST', 'post', '/conference-hall-bookings', body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((created.body as HallBookingDetail).bookingNumber).toBe('HALL-001');
    const found = (await getAs(tenant, 'RECEPTIONIST', '/conference-hall-bookings?search=hall-001')).body as HallBookingList;
    expect(found.items.map((item) => item.bookingNumber)).toEqual(['HALL-001']);
  });
});
