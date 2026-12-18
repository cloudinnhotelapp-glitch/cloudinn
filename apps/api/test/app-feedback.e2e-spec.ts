// Integration tests for the CloudMyHotel rating (owner request 2026-12-11: a popup every month from the 15th, "How's your
// experience? 😔😐🙂😍 Anything we can improve? (Optional)", also from the account menu): when the popup asks (from the
// 15th, hotel date; not for accounts younger than a week; once a month until answered or dismissed; again next month),
// submitting from the popup and the menu, input checks, one rating a minute, sign-in required, and the Super Admin's
// overview. The date rule is checked through the service with fixed dates. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type AppFeedbackOverview, type AppFeedbackPrompt, type BusinessRole } from '@hms/shared';
import { AppFeedbackService } from '../src/app-feedback/app-feedback.service.js';
import type { BusinessAuthContext } from '../src/auth/auth-context.js';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const TZ = 'Asia/Kolkata';
// Noon at the hotel on a date.
const noon = (date: string) => new Date(`${date}T06:30:00.000Z`);

describe('CloudMyHotel rating (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let service: AppFeedbackService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    service = app.get(AppFeedbackService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const post = (s: SessionCookies, path: string, body: object = {}) => request(app.getHttpServer()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));
  // Lets the user rate again (the one-rating-a-minute rule).
  const ageRatings = (userId: string) => prisma.appFeedback.updateMany({ where: { businessUserId: userId }, data: { createdAt: new Date(Date.now() - 120_000) } });

  async function tenant() {
    const t = await createTenant(prisma, { roomsPerLocation: 1 });
    await prisma.location.updateMany({ where: { businessId: t.businessId }, data: { timezone: TZ } });
    // Accounts older than a week are asked.
    await prisma.businessUser.updateMany({ where: { businessId: t.businessId }, data: { createdAt: new Date('2026-01-01T00:00:00Z') } });
    return t;
  }
  const authOf = (t: TestTenant, role: BusinessRole | 'STAFF'): BusinessAuthContext =>
    ({ sessionId: 'x', userId: role === 'STAFF' ? t.users.ADMIN.id : t.users[role].id, businessId: t.businessId, role, permissions: [], email: null, name: 'x', mustChangePassword: false, activeLocationId: t.locations[0]!.id, sessionToken: 'x' }) as BusinessAuthContext;

  it('asks from the 15th, once a month until answered or dismissed, and not new accounts or staff', async () => {
    const t = await tenant();
    const admin = authOf(t, 'ADMIN');
    expect(await service.prompt(admin, noon('2030-03-14'))).toEqual({ show: false, period: '2030-03' });
    expect(await service.prompt(admin, noon('2030-03-15'))).toEqual({ show: true, period: '2030-03' });
    expect(await service.prompt(admin, noon('2030-03-31'))).toEqual({ show: true, period: '2030-03' });
    // The hotel date counts: 14 Mar 20:00 UTC is already the 15th in India.
    expect((await service.prompt(admin, new Date('2030-03-14T20:00:00Z'))).show).toBe(true);
    // Answered (or dismissed) this month: no popup until next month.
    await prisma.appFeedbackPrompt.create({ data: { businessUserId: t.users.ADMIN.id, period: '2030-03', outcome: 'ANSWERED' } });
    expect((await service.prompt(admin, noon('2030-03-20'))).show).toBe(false);
    expect((await service.prompt(admin, noon('2030-04-15'))).show).toBe(true);
    await prisma.appFeedbackPrompt.create({ data: { businessUserId: t.users.ADMIN.id, period: '2030-04', outcome: 'DISMISSED' } });
    expect((await service.prompt(admin, noon('2030-04-16'))).show).toBe(false);
    // Managers and Receptionists are asked too; a week-old account at the earliest; Staff never.
    expect((await service.prompt(authOf(t, 'RECEPTIONIST'), noon('2030-03-15'))).show).toBe(true);
    await prisma.businessUser.update({ where: { id: t.users.MANAGER.id }, data: { createdAt: new Date('2030-03-12T00:00:00Z') } });
    expect((await service.prompt(authOf(t, 'MANAGER'), noon('2030-03-15'))).show).toBe(false);
    expect((await service.prompt(authOf(t, 'MANAGER'), noon('2030-03-20'))).show).toBe(true);
    expect((await service.prompt(authOf(t, 'STAFF'), noon('2030-03-20'))).show).toBe(false);
  });

  it('saves ratings from the popup and the menu, checks the input, and closes the popup for the month', async () => {
    const t = await tenant();
    const receptionist = await login(t, 'RECEPTIONIST');
    const period = todayInTimeZone(TZ).slice(0, 7);
    const prompt = (await get(receptionist, '/app-feedback/prompt').expect(200)).body as AppFeedbackPrompt;
    expect(prompt.period).toBe(period);

    await post(receptionist, '/app-feedback', { rating: 5, source: 'MONTHLY_POPUP' }).expect(400);
    await post(receptionist, '/app-feedback', { rating: 3 }).expect(400);
    await post(receptionist, '/app-feedback', { rating: 3, source: 'ACCOUNT_MENU', comment: 'x'.repeat(1001) }).expect(400);
    await post(receptionist, '/app-feedback', { rating: 3, source: 'ACCOUNT_MENU', experience: 'x'.repeat(1001) }).expect(400);

    await post(receptionist, '/app-feedback', { rating: 4, experience: '  Easy to train new staff  ', comment: '  Faster check-in please  ', source: 'MONTHLY_POPUP' }).expect(201);
    const saved = await prisma.appFeedback.findFirstOrThrow({ where: { businessUserId: t.users.RECEPTIONIST.id } });
    expect(saved).toMatchObject({ rating: 4, experience: 'Easy to train new staff', comment: 'Faster check-in please', source: 'MONTHLY_POPUP', role: 'RECEPTIONIST', period, businessId: t.businessId });
    expect(await prisma.appFeedbackPrompt.findUnique({ where: { businessUserId_period: { businessUserId: t.users.RECEPTIONIST.id, period } } })).toMatchObject({ outcome: 'ANSWERED' });
    expect(((await get(receptionist, '/app-feedback/prompt').expect(200)).body as AppFeedbackPrompt).show).toBe(false);

    // One rating a minute; the popup once a month; the menu any time.
    await post(receptionist, '/app-feedback', { rating: 3, source: 'ACCOUNT_MENU' }).expect(429);
    await ageRatings(t.users.RECEPTIONIST.id);
    await post(receptionist, '/app-feedback', { rating: 2, source: 'MONTHLY_POPUP' }).expect(409);
    await post(receptionist, '/app-feedback', { rating: 3, source: 'ACCOUNT_MENU' }).expect(201);
    expect(await prisma.appFeedback.count({ where: { businessUserId: t.users.RECEPTIONIST.id } })).toBe(2);

    // "Not now" closes it for the month without a rating.
    const manager = await login(t, 'MANAGER');
    expect(((await post(manager, '/app-feedback/prompt/dismiss').expect(200)).body as AppFeedbackPrompt).show).toBe(false);
    expect(await prisma.appFeedbackPrompt.findUnique({ where: { businessUserId_period: { businessUserId: t.users.MANAGER.id, period } } })).toMatchObject({ outcome: 'DISMISSED' });
    expect(((await get(manager, '/app-feedback/prompt').expect(200)).body as AppFeedbackPrompt).show).toBe(false);
    // After dismissing, the popup can no longer be answered this month, but the menu still works.
    await post(manager, '/app-feedback', { rating: 1, source: 'ACCOUNT_MENU', comment: 'Reports are slow' }).expect(201);

    // Signed out: refused.
    await request(app.getHttpServer()).get('/api/v1/app-feedback/prompt').expect(401);
    await request(app.getHttpServer()).post('/api/v1/app-feedback').send({ rating: 4, source: 'ACCOUNT_MENU' }).expect(401);
  });

  it('shows the Super Admin the ratings, the comments, and the monthly average', async () => {
    const t = await tenant();
    const period = todayInTimeZone(TZ).slice(0, 7);
    const sa = await createSuperAdmin(prisma, false);
    const saSession = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: sa.email, password: sa.password }).expect(200), SESSION_COOKIES.superAdmin);
    const overview = async (query = '') => (await request(app.getHttpServer()).get(`/api/v1/super-admin/app-feedback${query}`).set(sessionHeaders(saSession)).expect(200)).body as AppFeedbackOverview;
    const before = await overview(`?period=${period}`);

    await post(await login(t, 'ADMIN'), '/app-feedback', { rating: 4, comment: 'Love the room board', source: 'ACCOUNT_MENU' }).expect(201);
    await post(await login(t, 'MANAGER'), '/app-feedback', { rating: 2, experience: 'Slow on my phone', source: 'MONTHLY_POPUP' }).expect(201);

    const after = await overview(`?period=${period}`);
    expect(after.summary.count - before.summary.count).toBe(2);
    expect(after.summary.byRating[4] - before.summary.byRating[4]).toBe(1);
    expect(after.summary.byRating[2] - before.summary.byRating[2]).toBe(1);
    expect(after.summary.withComment - before.summary.withComment).toBe(2);
    expect(after.months.find((m) => m.period === period)?.count).toBe(after.summary.count);
    const adminName = (await prisma.businessUser.findUniqueOrThrow({ where: { id: t.users.ADMIN.id } })).name;
    const mine = after.items.filter((item) => item.business.id === t.businessId);
    expect(mine).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rating: 4, experience: null, comment: 'Love the room board', source: 'ACCOUNT_MENU', role: 'ADMIN', user: { name: adminName } }),
        expect.objectContaining({ rating: 2, experience: 'Slow on my phone', comment: null, source: 'MONTHLY_POPUP', role: 'MANAGER' }),
      ]),
    );
    const loved = await overview(`?period=${period}&rating=4`);
    expect(loved.items.every((item) => item.rating === 4)).toBe(true);
    await request(app.getHttpServer()).get('/api/v1/super-admin/app-feedback?period=2026-13').set(sessionHeaders(saSession)).expect(400);

    // The red count on the menu: everything before the first visit, 0 after opening the page, then only newer ratings.
    const unseen = async () => ((await request(app.getHttpServer()).get('/api/v1/super-admin/app-feedback/unseen').set(sessionHeaders(saSession)).expect(200)).body as { count: number }).count;
    expect(await unseen()).toBe(await prisma.appFeedback.count());
    await request(app.getHttpServer()).post('/api/v1/super-admin/app-feedback/seen').set(sessionHeaders(saSession, true)).expect(200);
    expect(await unseen()).toBe(0);
    await post(await login(t, 'RECEPTIONIST'), '/app-feedback', { rating: 3, source: 'ACCOUNT_MENU' }).expect(201);
    expect(await unseen()).toBe(1);
    // Each Super Admin has their own count.
    const other = await createSuperAdmin(prisma, false);
    const otherSession = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: other.email, password: other.password }).expect(200), SESSION_COOKIES.superAdmin);
    expect(((await request(app.getHttpServer()).get('/api/v1/super-admin/app-feedback/unseen').set(sessionHeaders(otherSession)).expect(200)).body as { count: number }).count).toBe(await prisma.appFeedback.count());

    // A business user cannot read it.
    const business = await login(t, 'ADMIN');
    const refused = await request(app.getHttpServer()).get('/api/v1/super-admin/app-feedback').set(sessionHeaders(business));
    expect([401, 403]).toContain(refused.status);
    const refusedCount = await request(app.getHttpServer()).get('/api/v1/super-admin/app-feedback/unseen').set(sessionHeaders(business));
    expect([401, 403]).toContain(refusedCount.status);
  });
});
