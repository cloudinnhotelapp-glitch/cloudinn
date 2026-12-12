// 1-Day Demo (owner request 2026-12-11): the home and reseller pages' Request demo form starts a sample hotel at once, opened
// from a unique link with the one shared demo login, for 24 hours. The request is a sales lead for the Super Admin; demo
// hotels are not listed as businesses; access stops when the demo ends; the clean-up then removes the demo hotel for good
// and keeps the request as history.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DEMO_LOGIN, SESSION_COOKIES, type DemoInfo, type DemoRequestResult, type Paginated, type SalesLeadRow } from '@hms/shared';
import { DemoCleanupService } from '../src/demos/demo-cleanup.service.js';
import { DEMO_MAX_PER_IP_PER_DAY } from '../src/demos/demos.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, uniqueSuffix } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('1-Day Demo (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
  });

  // The per-network limit counts demos of the last 24 hours, so the test's own demos are taken off the local address
  // afterwards; otherwise running the tests again the same day would hit the limit.
  afterEach(async () => {
    await prisma.demoAccess.updateMany({ where: { ipAddress: { not: null }, phone: { startsWith: '9199' } }, data: { ipAddress: null } });
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  // A phone number no other test run uses (digits only after the +91 9199 prefix the clean-up above matches).
  const newPhone = () => `+91 99${String(Date.now()).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
  const ask = (body: object) => http().post('/api/v1/public/demo-requests').send(body);
  const tokenOf = (result: DemoRequestResult) => result.path.replace('/demo/', '');

  it('starts a sample hotel with a unique link and the shared login, as a lead, and hidden from the businesses list', async () => {
    const hotel = `Palm Grove ${uniqueSuffix()}`;
    const phone = newPhone();
    const result = (await ask({ contactName: 'Nisha Varghese', businessName: hotel, phone, email: 'Nisha@PalmGrove.TEST', city: 'Alleppey', source: 'HOME' }).expect(201)).body as DemoRequestResult;
    expect(result).toMatchObject({ username: DEMO_LOGIN.username, password: DEMO_LOGIN.password, businessName: `${hotel} (Demo)` });
    expect(result.path).toMatch(/^\/demo\/[A-Za-z0-9_-]{20,}$/);
    const hours = (Date.parse(result.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    // Only the hash of the link's token is stored.
    const access = await prisma.demoAccess.findFirstOrThrow({ where: { phone: phone.replace(/\D/g, '') }, include: { business: true } });
    expect(access.tokenHash).not.toContain(tokenOf(result));
    expect(access.business?.demoExpiresAt?.toISOString()).toBe(result.expiresAt);

    // The sample hotel: one location, twelve rooms, guests, bookings, and in-house stays made through the normal services.
    const businessId = access.businessId!;
    expect(await prisma.location.count({ where: { businessId } })).toBe(1);
    expect(await prisma.room.count({ where: { businessId } })).toBe(12);
    expect(await prisma.guest.count({ where: { businessId } })).toBe(8);
    expect(await prisma.reservation.count({ where: { businessId, status: 'CONFIRMED' } })).toBe(4);
    expect(await prisma.reservation.count({ where: { businessId, status: 'CHECKED_IN' } })).toBe(2);
    // No subscription (and so no revenue) is recorded for a demo.
    expect(await prisma.businessSubscription.count({ where: { businessId } })).toBe(0);

    // The Super Admin sees the request as a demo lead, is told about it, and the demo hotel is not listed as a business.
    const leads = (await http().get(`/api/v1/super-admin/sales-leads?source=DEMO_HOME&search=${encodeURIComponent(hotel)}`).set(sessionHeaders(sa)).expect(200)).body as Paginated<SalesLeadRow>;
    expect(leads.total).toBe(1);
    expect(leads.items[0]).toMatchObject({ source: 'DEMO_HOME', email: 'nisha@palmgrove.test', demoExpiresAt: result.expiresAt });
    expect(await prisma.resellerNotification.count({ where: { recipient: 'SUPER_ADMIN', link: `/super-admin/sales-leads?lead=${leads.items[0]!.id}` } })).toBe(1);
    const businesses = (await http().get(`/api/v1/super-admin/businesses?search=${encodeURIComponent(hotel)}`).set(sessionHeaders(sa)).expect(200)).body as Paginated<unknown>;
    expect(businesses.total).toBe(0);

    // The demo page knows the link; a made-up link is refused.
    const info = (await http().get(`/api/v1/public/demos/${tokenOf(result)}`).expect(200)).body as DemoInfo;
    expect(info).toEqual({ businessName: `${hotel} (Demo)`, expiresAt: result.expiresAt, expired: false });
    await http().get(`/api/v1/public/demos/${'x'.repeat(43)}`).expect(404);

    // The shared login opens this demo only through its link.
    await http().post(`/api/v1/public/demos/${tokenOf(result)}/login`).send({ username: 'demo', password: 'wrong' }).expect(401);
    await http().post(`/api/v1/public/demos/${'x'.repeat(43)}/login`).send(DEMO_LOGIN).expect(404);
    const login = await http().post(`/api/v1/public/demos/${tokenOf(result)}/login`).send({ username: ' DEMO ', password: DEMO_LOGIN.password }).expect(200);
    expect(login.body).toMatchObject({ business: { name: `${hotel} (Demo)` }, user: { role: 'ADMIN' } });
    const session = captureSession(login, SESSION_COOKIES.businessUser);
    const reservations = (await http().get('/api/v1/reservations').set(sessionHeaders(session)).expect(200)).body as Paginated<unknown>;
    expect(reservations.total).toBe(6);
    // The session ends with the demo.
    const stored = await prisma.businessUserSession.findFirstOrThrow({ where: { businessId }, orderBy: { createdAt: 'desc' } });
    expect(stored.expiresAt.getTime()).toBeLessThanOrEqual(Date.parse(result.expiresAt));
    expect((await prisma.demoAccess.findUniqueOrThrow({ where: { id: access.id } })).loginCount).toBe(1);

    // Asking again from the same phone gives a fresh link to the same demo; the old link stops working.
    const again = (await ask({ contactName: 'Nisha Varghese', businessName: hotel, phone, source: 'HOME' }).expect(201)).body as DemoRequestResult;
    expect(again.path).not.toBe(result.path);
    expect(again.expiresAt).toBe(result.expiresAt);
    await http().get(`/api/v1/public/demos/${tokenOf(result)}`).expect(404);
    await http().get(`/api/v1/public/demos/${tokenOf(again)}`).expect(200);
    expect(await prisma.business.count({ where: { name: `${hotel} (Demo)` } })).toBe(1);
  });

  it('stops access when the demo ends, then removes the demo hotel and keeps the request as history', async () => {
    const hotel = `Hill View ${uniqueSuffix()}`;
    const result = (await ask({ contactName: 'Ravi Shankar', businessName: hotel, phone: newPhone(), source: 'RESELLER_PAGE' }).expect(201)).body as DemoRequestResult;
    const token = tokenOf(result);
    const login = await http().post(`/api/v1/public/demos/${token}/login`).send(DEMO_LOGIN).expect(200);
    const session = captureSession(login, SESSION_COOKIES.businessUser);
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200);

    const access = await prisma.demoAccess.findFirstOrThrow({ where: { business: { name: `${hotel} (Demo)` } } });
    expect(access.source).toBe('DEMO_RESELLER_PAGE');
    const lead = await prisma.salesLead.findUniqueOrThrow({ where: { id: access.salesLeadId! } });
    expect(lead.source).toBe('DEMO_RESELLER_PAGE');

    // The demo ends: the open session stops, signing in is refused, and the page says it ended.
    const ended = new Date(Date.now() - 60_000);
    await prisma.business.update({ where: { id: access.businessId! }, data: { demoExpiresAt: ended } });
    await prisma.demoAccess.update({ where: { id: access.id }, data: { expiresAt: ended } });
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(401);
    await http().post(`/api/v1/public/demos/${token}/login`).send(DEMO_LOGIN).expect(410);
    expect(((await http().get(`/api/v1/public/demos/${token}`).expect(200)).body as DemoInfo).expired).toBe(true);

    // Kept for an hour after its end, then removed for good; real businesses are never touched.
    const cleanup = app.get(DemoCleanupService);
    await cleanup.cleanUp(new Date(ended.getTime() + 30 * 60_000));
    expect(await prisma.business.count({ where: { id: access.businessId! } })).toBe(1);
    const realBefore = await prisma.business.count({ where: { demoExpiresAt: null } });
    await cleanup.cleanUp(new Date(ended.getTime() + 61 * 60_000));
    expect(await prisma.business.count({ where: { id: access.businessId! } })).toBe(0);
    expect(await prisma.business.count({ where: { demoExpiresAt: null } })).toBe(realBefore);
    const history = await prisma.demoAccess.findUniqueOrThrow({ where: { id: access.id } });
    expect(history.businessId).toBeNull();
    expect(history.purgedAt).not.toBeNull();
    expect(await prisma.salesLead.count({ where: { id: lead.id } })).toBe(1);
    const info = (await http().get(`/api/v1/public/demos/${token}`).expect(200)).body as DemoInfo;
    expect(info.expired).toBe(true);
  });

  it('refuses bad input, bots, and too many demos from one network', async () => {
    const bad = await ask({ contactName: '', businessName: 'X', phone: 'call me', source: 'ELSEWHERE' }).expect(400);
    const messages = (bad.body as { message: string[] }).message.join(' | ');
    expect(messages).toContain('Enter your name.');
    expect(messages).toContain('Enter a valid phone number.');
    await ask({ contactName: 'Bot', businessName: `Bot Inn ${uniqueSuffix()}`, phone: newPhone(), source: 'HOME', website: 'http://spam.test' }).expect(400);

    // Find this test client's address from a real request, then fill its daily allowance.
    const first = (await ask({ contactName: 'Asha', businessName: `Limit Inn ${uniqueSuffix()}`, phone: newPhone(), source: 'HOME' }).expect(201)).body as DemoRequestResult;
    const mine = await prisma.demoAccess.findFirstOrThrow({ where: { tokenHash: { not: '' }, ipAddress: { not: null }, phone: { startsWith: '9199' } }, orderBy: { createdAt: 'desc' } });
    expect(first.path).toBeTruthy();
    for (let i = 1; i < DEMO_MAX_PER_IP_PER_DAY; i++) {
      await prisma.demoAccess.create({ data: { tokenHash: `limit-${uniqueSuffix()}-${i}`.padEnd(40, '0'), source: 'DEMO_HOME', phone: `9199000000${i}`, ipAddress: mine.ipAddress, expiresAt: new Date(Date.now() - 1000) } });
    }
    const name = `Too Many Inn ${uniqueSuffix()}`;
    await ask({ contactName: 'Asha', businessName: name, phone: newPhone(), source: 'HOME' }).expect(429);
    expect(await prisma.business.count({ where: { name: `${name} (Demo)` } })).toBe(0);
  });
});
