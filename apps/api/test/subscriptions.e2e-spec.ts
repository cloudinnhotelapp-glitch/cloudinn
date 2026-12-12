// Integration tests for business subscriptions (owner request 2026-12-04): the server blocks every business role (Staff
// included) on every protected route unless an Active subscription covers today; the Super Admin records payments and
// subscriptions, renews, suspends, and reactivates them; history is kept; one business never affects another. Runs only
// against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  ACCOUNT_KIND_HEADER,
  daysBetween,
  nextDay,
  SESSION_COOKIES,
  SUBSCRIPTION_BLOCKED_MESSAGES,
  SUBSCRIPTION_INACTIVE_CODE,
  subscriptionPlanEndDate,
  type BusinessSessionInfo,
  type BusinessSubscriptionDetail,
  type BusinessSubscriptionRow,
  type CreateSubscriptionResult,
  type OwnSubscriptionHistory,
  type Paginated,
  type StaffSessionInfo,
  type SubscriptionSummary,
} from '@hms/shared';
import { hashPassword } from '../src/auth/password/argon2id.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, randomPassword, subscribeBusiness, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A small real PNG file (1×1 pixel).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Receipt pictures are stored as compressed WebP (owner request 2026-12-08).
const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';

// A date some days from today (UTC), YYYY-MM-DD.
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = () => day(0);

describe('Business subscriptions (e2e)', () => {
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

  const http = () => request(app.getHttpServer());
  const saGet = (path: string) => http().get(`/api/v1/super-admin/subscriptions${path}`).set(sessionHeaders(sa));
  const saPost = (path: string, body: object = {}) => http().post(`/api/v1/super-admin/subscriptions${path}`).set(sessionHeaders(sa, true)).send(body);

  // The Add Subscription form body.
  function form(start: string, end: string, overrides: { status?: string; plan?: string; amount?: string; currency?: string; paymentDate?: string; receivedBy?: string; addedBy?: string } = {}) {
    return {
      payment: { amount: overrides.amount ?? '2500.00', currency: overrides.currency ?? 'AED', paymentDate: overrides.paymentDate ?? today(), method: 'BANK_TRANSFER', referenceNumber: `TXN-${uniqueSuffix()}`, notes: 'Paid by wire', receivedBy: overrides.receivedBy ?? 'Tini' },
      subscription: { plan: overrides.plan ?? 'CUSTOM', startDate: start, endDate: end, status: overrides.status ?? 'ACTIVE', addedBy: overrides.addedBy ?? 'Ziyad' },
    };
  }

  // Logs a business user in (management roles) and returns the session and the login answer.
  async function login(tenant: TestTenant, role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST') {
    const user = tenant.users[role];
    const response = await http().post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return { session: captureSession(response, SESSION_COOKIES.businessUser), info: response.body as BusinessSessionInfo };
  }

  // Adds a Staff member with a login to the tenant and logs them in.
  async function staffLogin(tenant: TestTenant) {
    const password = randomPassword();
    const username = `staff.${uniqueSuffix()}`;
    const staff = await prisma.businessUser.create({ data: { businessId: tenant.businessId, username, name: 'Staff Member', role: 'STAFF', passwordHash: await hashPassword(password), mustChangePassword: false } });
    await prisma.userLocationAssignment.create({ data: { businessId: tenant.businessId, userId: staff.id, locationId: tenant.locations[0]!.id } });
    const response = await http().post('/api/v1/staff-auth/login').send({ identifier: username, password }).expect(200);
    return { session: captureSession(response, SESSION_COOKIES.staff), info: response.body as StaffSessionInfo };
  }

  // Expects a 403 that names the subscription problem.
  function expectBlocked(response: request.Response, state: keyof typeof SUBSCRIPTION_BLOCKED_MESSAGES) {
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: SUBSCRIPTION_INACTIVE_CODE, message: SUBSCRIPTION_BLOCKED_MESSAGES[state] });
  }

  it('blocks a new business without a subscription, while the session details and logout stay open', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const { session, info } = await login(tenant, 'ADMIN');
    expect(info.subscription).toMatchObject({ access: false, state: 'NONE', message: SUBSCRIPTION_BLOCKED_MESSAGES.NONE });

    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'NONE');
    expectBlocked(await http().get('/api/v1/favourites').set(sessionHeaders(session)), 'NONE');
    // A change through a direct API call is refused too (the CSRF header is valid, the subscription is not).
    expectBlocked(await http().post('/api/v1/guests').set(sessionHeaders(session, true)).send({ fullName: 'Direct Call' }), 'NONE');
    expect(await prisma.guest.count({ where: { businessId: tenant.businessId, fullName: 'Direct Call' } })).toBe(0);

    const me = await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200);
    expect((me.body as BusinessSessionInfo).subscription.state).toBe('NONE');
    await http().put('/api/v1/auth/theme').set(sessionHeaders(session, true)).send({ theme: 'DARK' }).expect(204);
    await http().post('/api/v1/auth/logout').set(sessionHeaders(session, true)).expect(204);
  });

  it('records a UPI payment (owner request 2026-12-07)', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const body = form(today(), subscriptionPlanEndDate('MONTHLY', today())!, { plan: 'MONTHLY', currency: 'INR' });
    const created = await saPost(`/businesses/${tenant.businessId}`, { ...body, payment: { ...body.payment, method: 'UPI' } }).expect(201);
    expect((created.body as CreateSubscriptionResult).detail.payments[0]).toMatchObject({ method: 'UPI', currency: 'INR' });
    await saPost(`/businesses/${tenant.businessId}`, { ...body, payment: { ...body.payment, method: 'PAYTM' } }).expect(400);
  });

  it('lets the business in once the Super Admin records a payment and activates a subscription', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const { session } = await login(tenant, 'RECEPTIONIST');
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'NONE');

    const end = subscriptionPlanEndDate('MONTHLY', today())!;
    const created = await saPost(`/businesses/${tenant.businessId}`, form(today(), end, { plan: 'MONTHLY', receivedBy: 'Sarafali', addedBy: 'Tini' })).expect(201);
    const result = created.body as CreateSubscriptionResult;
    expect(result.detail).toMatchObject({ state: 'ACTIVE', business: { id: tenant.businessId, contactPerson: 'ADMIN User' } });
    expect(result.detail.subscriptions).toHaveLength(1);
    expect(result.detail.subscriptions[0]).toMatchObject({ id: result.subscriptionId, plan: 'MONTHLY', startDate: today(), endDate: end, status: 'ACTIVE', renewalOfId: null, addedBy: 'Tini', paid: [{ currency: 'AED', amount: '2500.00' }] });
    expect(result.detail.payments[0]).toMatchObject({ id: result.paymentId, amount: '2500.00', currency: 'AED', method: 'BANK_TRANSFER', notes: 'Paid by wire', receivedBy: 'Sarafali', receipt: null });

    // The same session works at once: the check runs on every request.
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);
    const me = (await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200)).body as BusinessSessionInfo;
    expect(me.subscription).toMatchObject({ access: true, state: 'ACTIVE', message: null, startDate: today(), endDate: end });

    const audit = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: { in: ['subscription.created', 'subscription_payment.recorded'] } }, orderBy: { action: 'asc' } });
    expect(audit.map((entry) => entry.action)).toEqual(['subscription.created', 'subscription_payment.recorded']);
    // Who added the subscription and who received the payment are kept with the records and in the audit log.
    expect(audit[0]!.metadata).toMatchObject({ addedBy: 'Tini' });
    expect(audit[1]!.metadata).toMatchObject({ receivedBy: 'Sarafali' });
    expect(await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: result.paymentId } })).toMatchObject({ receivedBy: 'Sarafali' });
    expect(await prisma.businessSubscription.findUniqueOrThrow({ where: { id: result.subscriptionId } })).toMatchObject({ addedBy: 'Tini' });
  });

  it('blocks every role after the end date, marks the subscription Expired without the Super Admin, and shows the last end date', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    // Written straight to the database as Active, as if the end date had just passed overnight.
    const subscriptionId = await subscribeBusiness(prisma, tenant.businessId, { startDate: day(-40), endDate: day(-1) });

    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) {
      const { session, info } = await login(tenant, role);
      expect(info.subscription).toMatchObject({ access: false, state: 'EXPIRED', previousEndDate: day(-1), message: SUBSCRIPTION_BLOCKED_MESSAGES.EXPIRED });
      expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'EXPIRED');
      expectBlocked(await http().get('/api/v1/reservations').set(sessionHeaders(session)), 'EXPIRED');
    }
    const staff = await staffLogin(tenant);
    expect(staff.info.subscription.state).toBe('EXPIRED');
    expectBlocked(await http().get('/api/v1/housekeeping/my-tasks').set({ ...sessionHeaders(staff.session), [ACCOUNT_KIND_HEADER]: 'staff' }), 'EXPIRED');
    await http().get('/api/v1/staff-auth/me').set({ ...sessionHeaders(staff.session), [ACCOUNT_KIND_HEADER]: 'staff' }).expect(200);

    expect((await prisma.businessSubscription.findUniqueOrThrow({ where: { id: subscriptionId } })).status).toBe('EXPIRED');
  });

  it('lets an Active subscription in on its first and last day only', async () => {
    const lastDay = await createTenant(prisma, { subscribed: false });
    await subscribeBusiness(prisma, lastDay.businessId, { startDate: day(-30), endDate: today() });
    const lastDaySession = (await login(lastDay, 'ADMIN')).session;
    await http().get('/api/v1/guests').set(sessionHeaders(lastDaySession)).expect(200);

    const firstDay = await createTenant(prisma, { subscribed: false });
    await subscribeBusiness(prisma, firstDay.businessId, { startDate: today(), endDate: day(30) });
    const firstDaySession = (await login(firstDay, 'ADMIN')).session;
    await http().get('/api/v1/guests').set(sessionHeaders(firstDaySession)).expect(200);
  });

  it('does not let a future subscription in early', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    await saPost(`/businesses/${tenant.businessId}`, form(day(3), day(33))).expect(201);
    const { session, info } = await login(tenant, 'MANAGER');
    expect(info.subscription).toMatchObject({ access: false, state: 'NOT_STARTED', startDate: day(3), message: SUBSCRIPTION_BLOCKED_MESSAGES.NOT_STARTED });
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'NOT_STARTED');
  });

  it('blocks a pending subscription until it is active', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    await saPost(`/businesses/${tenant.businessId}`, form(today(), day(30), { status: 'PENDING' })).expect(201);
    const { session, info } = await login(tenant, 'ADMIN');
    expect(info.subscription.state).toBe('PENDING');
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'PENDING');
  });

  it('blocks a suspended subscription immediately and lets it back in on reactivation', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const created = (await saPost(`/businesses/${tenant.businessId}`, form(day(-5), day(25))).expect(201)).body as CreateSubscriptionResult;
    const { session } = await login(tenant, 'ADMIN');
    const staff = await staffLogin(tenant);
    const staffHeaders = { ...sessionHeaders(staff.session), [ACCOUNT_KIND_HEADER]: 'staff' };
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);
    await http().get('/api/v1/housekeeping/my-tasks').set(staffHeaders).expect(200);

    const suspended = (await saPost(`/${created.subscriptionId}/suspend`, { reason: 'Cheque bounced' }).expect(200)).body as BusinessSubscriptionDetail;
    expect(suspended.state).toBe('SUSPENDED');
    expect(suspended.subscriptions[0]).toMatchObject({ status: 'SUSPENDED', suspensionReason: 'Cheque bounced' });
    // The sessions already open are refused on their very next request.
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'SUSPENDED');
    expectBlocked(await http().get('/api/v1/housekeeping/my-tasks').set(staffHeaders), 'SUSPENDED');
    await saPost(`/${created.subscriptionId}/suspend`).expect(409);

    const back = (await saPost(`/${created.subscriptionId}/reactivate`).expect(200)).body as BusinessSubscriptionDetail;
    expect(back.state).toBe('ACTIVE');
    expect(back.subscriptions[0]).toMatchObject({ status: 'ACTIVE', suspendedAt: null, suspensionReason: null });
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);
    await saPost(`/${created.subscriptionId}/reactivate`).expect(409);
  });

  it('renews an expired subscription and keeps every earlier subscription and payment', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const first = (await saPost(`/businesses/${tenant.businessId}`, form(day(-60), day(-31), { currency: 'INR', amount: '9999.50', paymentDate: day(-60) })).expect(201)).body as CreateSubscriptionResult;
    // Saved as Active with an end date in the past, it is stored as Expired.
    expect(first.detail).toMatchObject({ state: 'EXPIRED', previousEndDate: day(-31), suggestedStartDate: today() });
    expect(first.detail.subscriptions[0]!.status).toBe('EXPIRED');
    const { session } = await login(tenant, 'ADMIN');
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'EXPIRED');

    const renewal = (await saPost(`/businesses/${tenant.businessId}`, form(today(), day(29), { currency: 'INR', amount: '9999.50' })).expect(201)).body as CreateSubscriptionResult;
    expect(renewal.detail.state).toBe('ACTIVE');
    expect(renewal.detail.subscriptions.map((s) => [s.id, s.status, s.renewalOfId])).toEqual([
      [renewal.subscriptionId, 'ACTIVE', first.subscriptionId],
      [first.subscriptionId, 'EXPIRED', null],
    ]);
    expect(renewal.detail.payments.map((p) => [p.id, p.subscriptionId, p.amount])).toEqual([
      [renewal.paymentId, renewal.subscriptionId, '9999.50'],
      [first.paymentId, first.subscriptionId, '9999.50'],
    ]);
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);
    expect(await prisma.auditLog.count({ where: { businessId: tenant.businessId, action: 'subscription.renewed', entityId: renewal.subscriptionId } })).toBe(1);
  });

  it('extends a running subscription from the day after it ends, so no paid day is lost, and refuses overlapping dates', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const current = (await saPost(`/businesses/${tenant.businessId}`, form(day(-20), day(10))).expect(201)).body as CreateSubscriptionResult;
    expect(current.detail).toMatchObject({ expiringSoon: true, suggestedStartDate: day(11) });

    const overlap = await saPost(`/businesses/${tenant.businessId}`, form(day(5), day(40))).expect(409);
    expect(overlap.body.message).toContain(`start the renewal on ${day(11)}`);
    expect(await prisma.subscriptionPayment.count({ where: { businessId: tenant.businessId } })).toBe(1);

    const extended = (await saPost(`/businesses/${tenant.businessId}`, form(day(11), day(375), { plan: 'YEARLY' })).expect(201)).body as CreateSubscriptionResult;
    expect(extended.detail).toMatchObject({ state: 'ACTIVE', expiringSoon: false, currentSubscriptionId: current.subscriptionId, suggestedStartDate: day(376) });
    expect(extended.detail.subscriptions[0]).toMatchObject({ startDate: day(11), renewalOfId: current.subscriptionId });
    expect(nextDay(day(10))).toBe(day(11));
  });

  it('edits a subscription: an end date in the past expires it at once, a later one makes it active again (owner request 2026-12-06)', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const created = (await saPost(`/businesses/${tenant.businessId}`, form(day(-5), day(30), { plan: 'MONTHLY' })).expect(201)).body as CreateSubscriptionResult;
    const id = created.subscriptionId;
    const saPatch = (body: object) => http().patch(`/api/v1/super-admin/subscriptions/${id}`).set(sessionHeaders(sa, true)).send(body);
    const { session } = await login(tenant, 'ADMIN');
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);

    // Ending it yesterday blocks the business on its next request.
    const expired = (await saPatch({ plan: 'CUSTOM', startDate: day(-5), endDate: day(-1) }).expect(200)).body as BusinessSubscriptionDetail;
    expect(expired).toMatchObject({ state: 'EXPIRED', previousEndDate: day(-1) });
    expect(expired.subscriptions[0]).toMatchObject({ id, plan: 'CUSTOM', startDate: day(-5), endDate: day(-1), status: 'EXPIRED' });
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'EXPIRED');

    // Moving the end date forward lets it in again; the payment is unchanged.
    const active = (await saPatch({ plan: 'YEARLY', startDate: day(-5), endDate: day(360) }).expect(200)).body as BusinessSubscriptionDetail;
    expect(active).toMatchObject({ state: 'ACTIVE', currentSubscriptionId: id, expiringSoon: false });
    expect(active.subscriptions[0]).toMatchObject({ plan: 'YEARLY', endDate: day(360), status: 'ACTIVE' });
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);
    expect(active.payments).toHaveLength(1);
    expect(active.payments[0]).toMatchObject({ id: created.paymentId, amount: '2500.00' });

    const audit = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: 'subscription.updated' }, orderBy: { createdAt: 'asc' } });
    expect(audit).toHaveLength(2);
    expect(audit[0]!.metadata).toMatchObject({ before: { plan: 'MONTHLY', endDate: day(30), status: 'ACTIVE' }, after: { plan: 'CUSTOM', endDate: day(-1), status: 'EXPIRED' } });

    // Invalid edits change nothing: end before start, an unknown plan, a bad date, and dates overlapping a renewal.
    expect((await saPatch({ plan: 'YEARLY', startDate: day(10), endDate: day(1) }).expect(400)).body.message).toContain('The end date must be on or after the start date.');
    await saPatch({ plan: 'WEEKLY', startDate: day(-5), endDate: day(30) }).expect(400);
    await saPatch({ plan: 'YEARLY', startDate: '2026-02-30', endDate: day(30) }).expect(400);
    await saPost(`/businesses/${tenant.businessId}`, form(day(361), day(700))).expect(201);
    expect((await saPatch({ plan: 'YEARLY', startDate: day(-5), endDate: day(400) }).expect(409)).body.message).toContain(`overlap the subscription from ${day(361)}`);
    expect(await prisma.businessSubscription.findUniqueOrThrow({ where: { id } })).toMatchObject({ plan: 'YEARLY', status: 'ACTIVE' });

    // Super Admin only, and an unknown subscription is a 404.
    await http().patch(`/api/v1/super-admin/subscriptions/${id}`).set(sessionHeaders(session, true)).send({ plan: 'CUSTOM', startDate: day(-5), endDate: day(-1) }).expect(401);
    await http().patch('/api/v1/super-admin/subscriptions/00000000-0000-7000-8000-000000000000').set(sessionHeaders(sa, true)).send({ plan: 'CUSTOM', startDate: day(-5), endDate: day(1) }).expect(404);
    expect((await prisma.businessSubscription.findUniqueOrThrow({ where: { id } })).status).toBe('ACTIVE');
  });

  it('refuses invalid forms', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const path = `/businesses/${tenant.businessId}`;
    expect((await saPost(path, form(day(5), day(1))).expect(400)).body.message).toContain('The end date must be on or after the start date.');
    await saPost(path, form(today(), day(30), { amount: '0' })).expect(400);
    await saPost(path, form(today(), day(30), { amount: '-5' })).expect(400);
    await saPost(path, form(today(), day(30), { amount: '1.234' })).expect(400);
    await saPost(path, form(today(), day(30), { currency: 'EUR' })).expect(400);
    await saPost(path, form(today(), day(30), { plan: 'WEEKLY' })).expect(400);
    await saPost(path, form(today(), day(30), { paymentDate: day(5) })).expect(400);
    await saPost(path, form('2026-02-30', day(30))).expect(400);
    expect((await saPost(path, form(today(), day(30), { status: 'EXPIRED' })).expect(400)).body.message).toContain('Only a subscription whose end date has passed can be saved as Expired.');
    await saPost(path, { subscription: form(today(), day(30)).subscription }).expect(400);
    // Who received the payment and who added the subscription are required, and only the three partners are accepted.
    // Names are typed in (owner request 2026-12-08): 2–60 characters, any name.
    expect(JSON.stringify((await saPost(path, form(today(), day(30), { receivedBy: 'R' })).expect(400)).body.message)).toContain('Enter who received the payment (at least 2 characters).');
    expect(JSON.stringify((await saPost(path, form(today(), day(30), { addedBy: '   ' })).expect(400)).body.message)).toContain('Enter who is adding this subscription (at least 2 characters).');
    expect(JSON.stringify((await saPost(path, form(today(), day(30), { addedBy: 'x'.repeat(61) })).expect(400)).body.message)).toContain('at most 60 characters');
    const missing = form(today(), day(30));
    await saPost(path, { payment: { ...missing.payment, receivedBy: undefined }, subscription: { ...missing.subscription, addedBy: undefined } }).expect(400);
    expect(await prisma.subscriptionPayment.count({ where: { businessId: tenant.businessId } })).toBe(0);
    await saPost(`/businesses/00000000-0000-7000-8000-000000000000`, form(today(), day(30))).expect(404);
    expect(await prisma.businessSubscription.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });

  it('keeps one business unaffected by another business’s subscription', async () => {
    const expired = await createTenant(prisma, { subscribed: false });
    await subscribeBusiness(prisma, expired.businessId, { startDate: day(-40), endDate: day(-2) });
    const active = await createTenant(prisma);
    const expiredAdmin = (await login(expired, 'ADMIN')).session;
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(expiredAdmin)), 'EXPIRED');
    const activeAdmin = (await login(active, 'ADMIN')).session;
    await http().get('/api/v1/guests').set(sessionHeaders(activeAdmin)).expect(200);

    // Suspending one business's subscription leaves the other's alone.
    const other = await createTenant(prisma, { subscribed: false });
    const otherSub = (await saPost(`/businesses/${other.businessId}`, form(today(), day(30))).expect(201)).body as CreateSubscriptionResult;
    await saPost(`/${otherSub.subscriptionId}/suspend`).expect(200);
    const activeManager = (await login(active, 'MANAGER')).session;
    await http().get('/api/v1/guests').set(sessionHeaders(activeManager)).expect(200);
  });

  it('keeps subscription management for the Super Admin only', async () => {
    const tenant = await createTenant(prisma);
    const { session } = await login(tenant, 'ADMIN');
    const routes: [string, string][] = [
      ['get', '/api/v1/super-admin/subscriptions'],
      ['get', '/api/v1/super-admin/subscriptions/summary'],
      ['get', `/api/v1/super-admin/subscriptions/businesses/${tenant.businessId}`],
      ['post', `/api/v1/super-admin/subscriptions/businesses/${tenant.businessId}`],
    ];
    for (const [method, path] of routes) {
      // Without any session, and with a business session (even the business's own Admin), the answer is 401.
      await (method === 'get' ? http().get(path) : http().post(path).send(form(today(), day(30)))).expect(401);
      await (method === 'get' ? http().get(path).set(sessionHeaders(session)) : http().post(path).set(sessionHeaders(session, true)).send(form(day(400), day(800)))).expect(401);
    }
    expect(await prisma.businessSubscription.count({ where: { businessId: tenant.businessId } })).toBe(1);
  });

  it('keeps the Super Admin console open whatever the businesses’ subscriptions say', async () => {
    await createTenant(prisma, { subscribed: false });
    await saGet('/summary').expect(200);
    await http().get('/api/v1/super-admin/dashboard').set(sessionHeaders(sa)).expect(200);
    await http().get('/api/v1/super-admin/businesses').set(sessionHeaders(sa)).expect(200);
  });

  it('lists businesses by status with search by name or ID, and counts them in the summary', async () => {
    const tag = `Sub ${uniqueSuffix()}`;
    const make = async (label: string) => {
      const tenant = await createTenant(prisma, { subscribed: false });
      await prisma.business.update({ where: { id: tenant.businessId }, data: { name: `${tag} ${label}` } });
      return tenant.businessId;
    };
    const none = await make('None');
    const active = await make('Active');
    await saPost(`/businesses/${active}`, form(day(-10), day(200), { currency: 'USD', amount: '120.00' })).expect(201);
    const expiring = await make('Expiring');
    await saPost(`/businesses/${expiring}`, form(day(-10), day(5))).expect(201);
    const expired = await make('Expired');
    await saPost(`/businesses/${expired}`, form(day(-40), day(-10))).expect(201);
    const suspended = await make('Suspended');
    const s = (await saPost(`/businesses/${suspended}`, form(day(-1), day(60))).expect(201)).body as CreateSubscriptionResult;
    await saPost(`/${s.subscriptionId}/suspend`).expect(200);

    const list = async (filter: string) => ((await saGet(`?filter=${filter}&search=${encodeURIComponent(tag)}&pageSize=100`).expect(200)).body as Paginated<BusinessSubscriptionRow>).items.map((row) => row.businessId).sort();
    expect(await list('ALL')).toEqual([none, active, expiring, expired, suspended].sort());
    expect(await list('ACTIVE')).toEqual([active, expiring].sort());
    expect(await list('EXPIRING')).toEqual([expiring]);
    expect(await list('EXPIRED')).toEqual([expired]);
    expect(await list('SUSPENDED')).toEqual([suspended]);
    expect(await list('NONE')).toEqual([none]);
    await saGet('?filter=SOMETHING').expect(400);

    const row = ((await saGet(`?search=${active}`).expect(200)).body as Paginated<BusinessSubscriptionRow>).items;
    expect(row).toEqual([{ businessId: active, businessName: `${tag} Active`, businessStatus: 'ACTIVE', state: 'ACTIVE', expiringSoon: false, plan: 'CUSTOM', termYears: null, startDate: day(-10), endDate: day(200), daysLeft: 200, paid: [{ currency: 'USD', amount: '120.00' }], latestPayment: null }]);
    expect(((await saGet(`?search=${active.slice(0, 13)}`).expect(200)).body as Paginated<BusinessSubscriptionRow>).items.map((r) => r.businessId)).toContain(active);

    const summary = (await saGet('/summary').expect(200)).body as SubscriptionSummary;
    expect(summary.today).toBe(today());
    expect(summary.totalBusinesses).toBeGreaterThanOrEqual(5);
    for (const key of ['active', 'expired', 'expiringSoon', 'suspended', 'noSubscription'] as const) expect(summary[key]).toBeGreaterThanOrEqual(1);
    expect(Number(summary.received.find((r) => r.currency === 'USD')?.amount)).toBeGreaterThanOrEqual(120);
  });

  it('stores one receipt per payment and serves it to the Super Admin only', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const created = (await saPost(`/businesses/${tenant.businessId}`, form(today(), day(30))).expect(201)).body as CreateSubscriptionResult;
    const upload = () => http().post(`/api/v1/super-admin/subscriptions/payments/${created.paymentId}/receipt`).set(sessionHeaders(sa, true));
    await upload().attach('file', Buffer.from('not a picture'), { filename: 'receipt.txt', contentType: 'text/plain' }).expect(400);
    const saved = await upload().attach('file', PNG, { filename: 'receipt.png', contentType: 'image/png' }).expect(201);
    expect(saved.body).toEqual({ fileName: 'receipt.webp', contentType: 'image/webp', sizeBytes: expect.any(Number) });
    await upload().attach('file', PNG, { filename: 'again.png', contentType: 'image/png' }).expect(409);

    const file = await saGet(`/payments/${created.paymentId}/receipt`).buffer(true).expect(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect(file.headers['cache-control']).toContain('no-store');
    expect(isWebp(file.body as Buffer)).toBe(true);
    await http().get(`/api/v1/super-admin/subscriptions/payments/${created.paymentId}/receipt`).expect(401);

    const detail = (await saGet(`/businesses/${tenant.businessId}`).expect(200)).body as BusinessSubscriptionDetail;
    expect(detail.payments[0]!.receipt).toEqual(saved.body);
  });

  // Owner request 2026-12-04: the renewal notice in the business header reads these from the session.
  it('tells the session how many days are left and whether a renewal is due', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const me = async () => {
      const { session } = await login(tenant, 'ADMIN');
      return ((await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200)).body as BusinessSessionInfo).subscription;
    };
    await saPost(`/businesses/${tenant.businessId}`, form(day(-20), day(10))).expect(201);
    expect(await me()).toMatchObject({ access: true, endDate: day(10), daysLeft: 10, renewalDue: true });
    // The Super Admin records the renewal: no longer due.
    await saPost(`/businesses/${tenant.businessId}`, form(day(11), day(400), { status: 'PENDING' })).expect(201);
    expect(await me()).toMatchObject({ access: true, daysLeft: 10, renewalDue: false });

    const later = await createTenant(prisma, { subscribed: false });
    await saPost(`/businesses/${later.businessId}`, form(today(), day(31))).expect(201);
    const { session } = await login(later, 'MANAGER');
    const info = (await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200)).body as BusinessSessionInfo;
    expect(info.subscription).toMatchObject({ daysLeft: 31, renewalDue: false });

    const expired = await createTenant(prisma, { subscribed: false });
    await subscribeBusiness(prisma, expired.businessId, { startDate: day(-40), endDate: day(-1) });
    const { info: blocked } = await login(expired, 'ADMIN');
    expect(blocked.subscription).toMatchObject({ access: false, daysLeft: null, renewalDue: false });
  });

  // Owner request 2026-12-04: "Business admin & manager can view transaction details".
  it('shows the business its own subscriptions and payments, for Admins and Managers only', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const other = await createTenant(prisma, { subscribed: false });
    const first = (await saPost(`/businesses/${tenant.businessId}`, form(today(), day(30), { plan: 'CUSTOM', amount: '1200.50', receivedBy: 'Sarafali' })).expect(201)).body as CreateSubscriptionResult;
    const renewal = (await saPost(`/businesses/${tenant.businessId}`, form(day(31), day(60), { amount: '800.00', status: 'PENDING', paymentDate: day(-1), receivedBy: 'Ziyad' })).expect(201)).body as CreateSubscriptionResult;
    await saPost(`/businesses/${other.businessId}`, form(today(), day(30), { amount: '9999.00' })).expect(201);

    const { name: businessName } = await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId }, select: { name: true } });
    for (const role of ['ADMIN', 'MANAGER'] as const) {
      const { session } = await login(tenant, role);
      const history = (await http().get('/api/v1/business-subscription').set(sessionHeaders(session)).expect(200)).body as OwnSubscriptionHistory;
      expect(history).toMatchObject({ businessName, subscription: { access: true, state: 'ACTIVE', endDate: day(30) }, totalPaid: [{ currency: 'AED', amount: '2000.50' }] });
      expect(history.subscriptions.map((s) => [s.id, s.status, s.renewal])).toEqual([
        [renewal.subscriptionId, 'PENDING', true],
        [first.subscriptionId, 'ACTIVE', false],
      ]);
      // Newest payment first; only this business's payments; the Super Admin's notes are not shown.
      expect(history.payments.map((p) => [p.id, p.amount, p.receivedBy])).toEqual([
        [first.paymentId, '1200.50', 'Sarafali'],
        [renewal.paymentId, '800.00', 'Ziyad'],
      ]);
      expect(history.payments[0]).toMatchObject({ currency: 'AED', paymentDate: today(), method: 'BANK_TRANSFER', receipt: null });
      expect(history.payments[0]).not.toHaveProperty('notes');
      expect(history.subscriptions[0]).not.toHaveProperty('suspensionReason');
    }

    const { session: receptionist } = await login(tenant, 'RECEPTIONIST');
    await http().get('/api/v1/business-subscription').set(sessionHeaders(receptionist)).expect(403);
    const staff = await staffLogin(tenant);
    const staffAnswer = await http().get('/api/v1/business-subscription').set(sessionHeaders(staff.session)).set(ACCOUNT_KIND_HEADER, 'staff');
    expect([401, 403]).toContain(staffAnswer.status);
    await http().get('/api/v1/business-subscription').expect(401);
  });

  it('keeps the transaction details open to Admins and Managers while the business is blocked', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    await subscribeBusiness(prisma, tenant.businessId, { startDate: day(-40), endDate: day(-10), status: 'ACTIVE' });
    const { session } = await login(tenant, 'MANAGER');
    expectBlocked(await http().get('/api/v1/guests').set(sessionHeaders(session)), 'EXPIRED');
    const history = (await http().get('/api/v1/business-subscription').set(sessionHeaders(session)).expect(200)).body as OwnSubscriptionHistory;
    expect(history.subscription).toMatchObject({ access: false, state: 'EXPIRED', previousEndDate: day(-10) });
    expect(history.subscriptions).toEqual([expect.objectContaining({ status: 'EXPIRED', startDate: day(-40), endDate: day(-10) })]);
    // The fixture records one payment of INR 1,000.00 with the subscription.
    expect(history.payments).toEqual([expect.objectContaining({ amount: '1000.00', currency: 'INR' })]);
    expect(history.totalPaid).toEqual([{ currency: 'INR', amount: '1000.00' }]);
  });

  it("serves a payment receipt to the business's own Admins and Managers, never another business's", async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const other = await createTenant(prisma, { subscribed: false });
    const mine = (await saPost(`/businesses/${tenant.businessId}`, form(today(), day(30))).expect(201)).body as CreateSubscriptionResult;
    const theirs = (await saPost(`/businesses/${other.businessId}`, form(today(), day(30))).expect(201)).body as CreateSubscriptionResult;
    const { session } = await login(tenant, 'ADMIN');
    const receiptOf = (paymentId: string, cookies: SessionCookies) => http().get(`/api/v1/business-subscription/payments/${paymentId}/receipt`).set(sessionHeaders(cookies));
    // No receipt uploaded yet.
    await receiptOf(mine.paymentId, session).expect(404);
    for (const id of [mine.paymentId, theirs.paymentId]) {
      await http().post(`/api/v1/super-admin/subscriptions/payments/${id}/receipt`).set(sessionHeaders(sa, true)).attach('file', PNG, { filename: 'receipt.png', contentType: 'image/png' }).expect(201);
    }
    const history = (await http().get('/api/v1/business-subscription').set(sessionHeaders(session)).expect(200)).body as OwnSubscriptionHistory;
    expect(history.payments[0]!.receipt).toMatchObject({ fileName: 'receipt.webp', contentType: 'image/webp' });

    const file = await receiptOf(mine.paymentId, session).buffer(true).expect(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect(file.headers['cache-control']).toContain('no-store');
    expect(isWebp(file.body as Buffer)).toBe(true);
    const { session: manager } = await login(tenant, 'MANAGER');
    await receiptOf(mine.paymentId, manager).expect(200);
    await receiptOf(theirs.paymentId, session).expect(404);
    const { session: receptionist } = await login(tenant, 'RECEPTIONIST');
    await receiptOf(mine.paymentId, receptionist).expect(403);
  });
// Owner request 2026-12-11: "flexible customer subscriptions for 1 year or more, with renewal and expiry management".
  it('records a Yearly subscription for several whole years, keeps the term on renewal and edit, and refuses bad terms', async () => {
    const tenant = await createTenant(prisma, { subscribed: false });
    const threeYears = subscriptionPlanEndDate('YEARLY', today(), 3)!;
    // Three whole years: it ends the day before the same date three years later.
    if (!today().endsWith('-02-29')) expect(nextDay(threeYears)).toBe(`${Number(today().slice(0, 4)) + 3}${today().slice(4)}`);
    const body = form(today(), threeYears, { plan: 'YEARLY', currency: 'INR', amount: '30000.00' });
    const created = (await saPost(`/businesses/${tenant.businessId}`, { ...body, subscription: { ...body.subscription, termYears: 3 } }).expect(201)).body as CreateSubscriptionResult;
    expect(created.detail.subscriptions[0]).toMatchObject({ plan: 'YEARLY', termYears: 3, startDate: today(), endDate: threeYears, status: 'ACTIVE' });
    expect(created.detail.state).toBe('ACTIVE');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: 'subscription.created' } });
    expect(audit.metadata).toMatchObject({ plan: 'YEARLY', termYears: 3 });
    // The list and the business's own history show the term.
    const row = ((await saGet(`?search=${tenant.businessId}`).expect(200)).body as Paginated<BusinessSubscriptionRow>).items[0]!;
    expect(row).toMatchObject({ plan: 'YEARLY', termYears: 3, endDate: threeYears, daysLeft: daysBetween(today(), threeYears), expiringSoon: false });
    const { session } = await login(tenant, 'ADMIN');
    const own = (await http().get('/api/v1/business-subscription').set(sessionHeaders(session)).expect(200)).body as OwnSubscriptionHistory;
    expect(own.subscriptions[0]).toMatchObject({ plan: 'YEARLY', termYears: 3 });

    // A renewal for 2 more years starts the day after; a Yearly plan without a term counts as one year.
    const renewStart = nextDay(threeYears);
    const renewal = form(renewStart, subscriptionPlanEndDate('YEARLY', renewStart, 2)!, { plan: 'YEARLY', currency: 'INR', amount: '20000.00' });
    const renewed = (await saPost(`/businesses/${tenant.businessId}`, { ...renewal, subscription: { ...renewal.subscription, termYears: 2 } }).expect(201)).body as CreateSubscriptionResult;
    expect(renewed.detail.subscriptions.find((s) => s.id === renewed.subscriptionId)).toMatchObject({ termYears: 2, renewalOfId: created.subscriptionId });
    const oneYearStart = nextDay(subscriptionPlanEndDate('YEARLY', renewStart, 2)!);
    const oneYear = (await saPost(`/businesses/${tenant.businessId}`, form(oneYearStart, subscriptionPlanEndDate('YEARLY', oneYearStart)!, { plan: 'YEARLY' })).expect(201)).body as CreateSubscriptionResult;
    expect(oneYear.detail.subscriptions.find((s) => s.id === oneYear.subscriptionId)).toMatchObject({ plan: 'YEARLY', termYears: 1 });

    // Edit: 3 years becomes 5; changing to a monthly plan drops the term.
    const fiveYears = subscriptionPlanEndDate('YEARLY', today(), 5)!;
    await http().patch(`/api/v1/super-admin/subscriptions/${oneYear.subscriptionId}`).set(sessionHeaders(sa, true)).send({ plan: 'MONTHLY', startDate: oneYearStart, endDate: subscriptionPlanEndDate('MONTHLY', oneYearStart) }).expect(200);
    expect(await prisma.businessSubscription.findUniqueOrThrow({ where: { id: oneYear.subscriptionId } })).toMatchObject({ plan: 'MONTHLY', termYears: null });
    // The 2-year renewal moves after the monthly one, so the first subscription can grow to 5 years without overlapping it
    // (overlapping dates are refused).
    const afterMonthly = nextDay(subscriptionPlanEndDate('MONTHLY', oneYearStart)!);
    const tooLong = subscriptionPlanEndDate('YEARLY', today(), 5)!;
    await http().patch(`/api/v1/super-admin/subscriptions/${created.subscriptionId}`).set(sessionHeaders(sa, true)).send({ plan: 'YEARLY', termYears: 5, startDate: today(), endDate: tooLong }).expect(409);
    await http().patch(`/api/v1/super-admin/subscriptions/${renewed.subscriptionId}`).set(sessionHeaders(sa, true)).send({ plan: 'CUSTOM', startDate: afterMonthly, endDate: afterMonthly }).expect(200);
    const edited = (await http().patch(`/api/v1/super-admin/subscriptions/${created.subscriptionId}`).set(sessionHeaders(sa, true)).send({ plan: 'YEARLY', termYears: 5, startDate: today(), endDate: fiveYears }).expect(200)).body as BusinessSubscriptionDetail;
    expect(edited.subscriptions.find((s) => s.id === created.subscriptionId)).toMatchObject({ termYears: 5, endDate: fiveYears });
    const editAudit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: created.subscriptionId, action: 'subscription.updated' } });
    expect(editAudit.metadata).toMatchObject({ before: { termYears: 3 }, after: { termYears: 5 } });

    // Bad terms: years on a non-Yearly plan, 0, 11, or not a whole number. Nothing is saved.
    const other = await createTenant(prisma, { subscribed: false });
    const bad = (plan: string, termYears: unknown) => {
      const b = form(today(), day(30), { plan });
      return saPost(`/businesses/${other.businessId}`, { ...b, subscription: { ...b.subscription, termYears } }).expect(400);
    };
    expect(JSON.stringify((await bad('MONTHLY', 2)).body)).toContain('The number of years is only for the Yearly plan.');
    await bad('YEARLY', 0);
    await bad('YEARLY', 11);
    await bad('YEARLY', 1.5);
    await bad('YEARLY', 'two');
    expect(await prisma.businessSubscription.count({ where: { businessId: other.businessId } })).toBe(0);
    await http().patch(`/api/v1/super-admin/subscriptions/${created.subscriptionId}`).set(sessionHeaders(sa, true)).send({ plan: 'QUARTERLY', termYears: 2, startDate: today(), endDate: day(90) }).expect(400);
    // The database refuses a term on another plan too.
    await expect(prisma.businessSubscription.update({ where: { id: oneYear.subscriptionId }, data: { termYears: 2 } })).rejects.toThrow();
  });

  it('shows days left, looks 7 to 90 days ahead for upcoming expiry with the soonest first, and lists the latest expiry first', async () => {
    const tag = `Exp ${uniqueSuffix()}`;
    const make = async (label: string, start: string, end: string) => {
      const tenant = await createTenant(prisma, { subscribed: false });
      await prisma.business.update({ where: { id: tenant.businessId }, data: { name: `${tag} ${label}` } });
      await saPost(`/businesses/${tenant.businessId}`, form(start, end)).expect(201);
      return tenant.businessId;
    };
    const in5 = await make('In5', day(-10), day(5));
    const in45 = await make('In45', day(-10), day(45));
    const in80 = await make('In80', day(-10), day(80));
    const in200 = await make('In200', day(-10), day(200));
    const ended3 = await make('Ended3', day(-40), day(-3));
    const ended20 = await make('Ended20', day(-60), day(-20));
    // A renewal recorded after the 45-day one takes it off the upcoming list.
    const renewed = await make('Renewed', day(-10), day(50));
    await saPost(`/businesses/${renewed}`, form(day(51), day(400))).expect(201);

    const rows = async (query: string) => ((await saGet(`?${query}&search=${encodeURIComponent(tag)}&pageSize=100`).expect(200)).body as Paginated<BusinessSubscriptionRow>).items;
    expect((await rows('filter=EXPIRING')).map((r) => r.businessId)).toEqual([in5]);
    expect((await rows('filter=EXPIRING&within=7')).map((r) => r.businessId)).toEqual([in5]);
    expect((await rows('filter=EXPIRING&within=60')).map((r) => r.businessId)).toEqual([in5, in45]);
    expect((await rows('filter=EXPIRING&within=90')).map((r) => r.businessId)).toEqual([in5, in45, in80]);
    const ninety = await rows('filter=EXPIRING&within=90');
    expect(ninety.map((r) => r.daysLeft)).toEqual([5, 45, 80]);
    expect(ninety.every((r) => r.expiringSoon)).toBe(true);
    await saGet('?filter=EXPIRING&within=45').expect(400);
    await saGet('?filter=EXPIRING&within=abc').expect(400);

    // Expired: the most recent first, with how long ago it ended.
    const expired = await rows('filter=EXPIRED');
    expect(expired.map((r) => [r.businessId, r.daysLeft])).toEqual([
      [ended3, -3],
      [ended20, -20],
    ]);
    const all = await rows('filter=ALL');
    expect(all.find((r) => r.businessId === in200)).toMatchObject({ daysLeft: 200, expiringSoon: false });
    // The 30-day rule elsewhere (the summary card, the business's renewal notice) is unchanged by the list's window.
    expect(all.find((r) => r.businessId === in45)).toMatchObject({ daysLeft: 45, expiringSoon: false });
  });
});
