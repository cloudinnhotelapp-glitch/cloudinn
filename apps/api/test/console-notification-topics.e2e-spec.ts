// The console's notifications by topic (owner request 2026-12-09: "seperate notofication for each one"): sales leads
// (they link to the Leads page) and reseller notifications (all the others, with or without a link) are listed and
// counted apart; marking one topic read leaves the other unread; no topic still means all; an unknown topic is refused;
// the Reseller Dashboard lists reseller notifications only. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type ResellerNotificationFeed, type SuperAdminResellerDashboard } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Console notification topics (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
  });

  afterAll(async () => {
    await app.close();
  });

  const saGet = (path: string) => request(app.getHttpServer()).get(`/api/v1/super-admin/resellers${path}`).set(sessionHeaders(sa));
  const saPost = (path: string) => request(app.getHttpServer()).post(`/api/v1/super-admin/resellers${path}`).set(sessionHeaders(sa, true));
  const ids = (feed: ResellerNotificationFeed) => feed.items.map((n) => n.id);

  it('lists, counts, and marks read sales leads and reseller notifications apart', async () => {
    const tag = Date.now().toString(36);
    const notify = (title: string, link: string | null) => prisma.resellerNotification.create({ data: { recipient: 'SUPER_ADMIN', title: `${title} ${tag}`, body: 'Topic test', link } });
    const lead = await notify('New sales lead', `/super-admin/sales-leads?lead=${tag}`);
    const referral = await notify('New business referral', `/super-admin/resellers/applications/${tag}`);
    const plain = await notify('Reseller note', null);

    const leads = (await saGet('/notifications?topic=leads').expect(200)).body as ResellerNotificationFeed;
    expect(ids(leads)).toContain(lead.id);
    expect(ids(leads)).not.toContain(referral.id);
    expect(ids(leads)).not.toContain(plain.id);
    expect(leads.items.every((n) => n.link?.startsWith('/super-admin/sales-leads'))).toBe(true);
    expect(leads.unread).toBeGreaterThanOrEqual(1);

    const reseller = (await saGet('/notifications?topic=reseller').expect(200)).body as ResellerNotificationFeed;
    expect(ids(reseller)).toEqual(expect.arrayContaining([referral.id, plain.id]));
    expect(ids(reseller)).not.toContain(lead.id);
    expect(reseller.items.some((n) => n.link?.startsWith('/super-admin/sales-leads'))).toBe(false);

    // No topic: all of them (the earlier behaviour).
    expect(ids((await saGet('/notifications').expect(200)).body as ResellerNotificationFeed)).toEqual(expect.arrayContaining([lead.id, referral.id, plain.id]));
    await saGet('/notifications?topic=everything').expect(400);

    // The Reseller Dashboard lists reseller notifications only.
    const dashboard = (await saGet('/dashboard').expect(200)).body as SuperAdminResellerDashboard;
    expect(dashboard.notifications.some((n) => n.link?.startsWith('/super-admin/sales-leads'))).toBe(false);

    // Marking the leads read leaves the reseller ones unread, and the other way round.
    await saPost('/notifications/read?topic=leads').expect(204);
    expect((await prisma.resellerNotification.findUniqueOrThrow({ where: { id: lead.id } })).readAt).not.toBeNull();
    expect((await prisma.resellerNotification.findUniqueOrThrow({ where: { id: referral.id } })).readAt).toBeNull();
    expect((await prisma.resellerNotification.findUniqueOrThrow({ where: { id: plain.id } })).readAt).toBeNull();
    expect(((await saGet('/notifications?topic=leads').expect(200)).body as ResellerNotificationFeed).unread).toBe(0);
    await saPost('/notifications/read?topic=reseller').expect(204);
    expect((await prisma.resellerNotification.findUniqueOrThrow({ where: { id: referral.id } })).readAt).not.toBeNull();
    expect((await prisma.resellerNotification.findUniqueOrThrow({ where: { id: plain.id } })).readAt).not.toBeNull();
    await saPost('/notifications/read?topic=other').expect(400);
    await request(app.getHttpServer()).get('/api/v1/super-admin/resellers/notifications?topic=leads').expect(401);
  });
});
