// Subscriptions ending soon in the Super Admin's bell (owner request 2026-12-09: "expiring soon customer (10 days before)
// also need to show notification"): Active subscriptions ending within 10 days (today included) with no renewal are
// listed, soonest first; ones ending later, renewed ones, suspended businesses, and ended ones are not; business users
// cannot reach it. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, SUBSCRIPTION_ENDING_NOTIFY_DAYS, subscriptionToday, type SubscriptionsEndingSoon } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, subscribeBusiness } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Subscriptions ending soon (e2e)', () => {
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

  // A date some days from today's server date (YYYY-MM-DD).
  const day = (offset: number) => {
    const date = new Date(`${subscriptionToday()}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  // A business whose only subscription runs from 20 days ago to the given day.
  async function endingOn(offset: number, status: 'ACTIVE' | 'EXPIRED' = 'ACTIVE') {
    const tenant = await createTenant(prisma, { subscribed: false });
    const subscriptionId = await subscribeBusiness(prisma, tenant.businessId, { startDate: day(-20), endDate: day(offset), status });
    return { ...tenant, subscriptionId };
  }

  it('lists Active subscriptions ending within 10 days with no renewal, soonest first', async () => {
    expect(SUBSCRIPTION_ENDING_NOTIFY_DAYS).toBe(10);
    const inTen = await endingOn(10);
    const today = await endingOn(0);
    const inThree = await endingOn(3);
    const inEleven = await endingOn(11);
    const renewed = await endingOn(4);
    await subscribeBusiness(prisma, renewed.businessId, { startDate: day(5), endDate: day(100), status: 'PENDING' });
    const suspended = await endingOn(2);
    await prisma.business.update({ where: { id: suspended.businessId }, data: { status: 'SUSPENDED' } });
    const ended = await endingOn(-1, 'EXPIRED');

    const body = (await request(app.getHttpServer()).get('/api/v1/super-admin/subscriptions/ending-soon').set(sessionHeaders(sa)).expect(200)).body as SubscriptionsEndingSoon;
    expect(body.days).toBe(10);
    expect(body.today).toBe(subscriptionToday());
    const ids = body.items.map((item) => item.businessId);
    // Ours, in order (other tests' businesses may be listed too).
    const ours = ids.filter((id) => [today, inThree, inTen].some((t) => t.businessId === id));
    expect(ours).toEqual([today.businessId, inThree.businessId, inTen.businessId]);
    for (const left of [inEleven, renewed, suspended, ended]) expect(ids).not.toContain(left.businessId);
    expect(body.items.find((item) => item.businessId === inThree.businessId)).toMatchObject({ plan: 'CUSTOM', endDate: day(3), daysLeft: 3 });
    expect(body.items.find((item) => item.businessId === today.businessId)?.daysLeft).toBe(0);
    // Sorted by days left across the whole list.
    expect(body.items.map((item) => item.daysLeft)).toEqual(body.items.map((item) => item.daysLeft).sort((a, b) => a - b));
  });

  it('is for the Super Admin only', async () => {
    const tenant = await createTenant(prisma);
    const user = tenant.users.ADMIN;
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: 'ADMIN', email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await request(app.getHttpServer()).get('/api/v1/super-admin/subscriptions/ending-soon').set(sessionHeaders(session)).expect(401);
    await request(app.getHttpServer()).get('/api/v1/super-admin/subscriptions/ending-soon').expect(401);
  });
});
