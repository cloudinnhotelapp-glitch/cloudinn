// Integration tests for payouts (owner request 2026-11-27: "payout menu for business admin only"): Admin-only access,
// expense types and payees ("+"), recording with and without GST (half-up GST, total = amount + GST), validation,
// filters and totals, edit, delete → Archived list → delete permanently, location and business isolation, and audit.
// Runs only against hotel_management_test.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type ArchivedList, type PayoutList, type PayoutOption, type PayoutOptions, type PayoutView } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Payouts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  // Logs a business user in (single-location tenants select the location automatically).
  async function login(user: TestUser): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));
  const post = (s: SessionCookies, path: string, body: object) => request(app.getHttpServer()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const patch = (s: SessionCookies, path: string, body: object) => request(app.getHttpServer()).patch(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const del = (s: SessionCookies, path: string) => request(app.getHttpServer()).delete(`/api/v1${path}`).set(sessionHeaders(s, true));

  // Sets up an Admin with one expense type and one payee; returns a valid payout body.
  async function setup() {
    const tenant = await createTenant(prisma);
    const admin = await login(tenant.users.ADMIN);
    const expense = (await post(admin, '/payouts/expense-types', { name: 'Electricity' }).expect(201)).body as PayoutOption;
    const payee = (await post(admin, '/payouts/payees', { name: 'City Power Board' }).expect(201)).body as PayoutOption;
    const options = (await get(admin, '/payouts/options').expect(200)).body as PayoutOptions;
    const body = { payoutDate: options.today, name: 'Ravi Kumar', mobile: '+91 98450 11111', expenseTypeId: expense.id, payeeId: payee.id, description: 'November bill', withGst: true, gstRatePercent: '18', amount: '1000.50', method: 'UPI' };
    return { tenant, admin, expense, payee, options, body };
  }

  // Proves only Admins reach payouts; Managers and Receptionists get 403 on every route.
  it('is for business Admins only', async () => {
    const { tenant, admin, body } = await setup();
    const created = (await post(admin, '/payouts', body).expect(201)).body as PayoutView;
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      const session = await login(tenant.users[role]);
      await get(session, '/payouts').expect(403);
      await get(session, '/payouts/options').expect(403);
      await post(session, '/payouts', body).expect(403);
      await post(session, '/payouts/payees', { name: 'Someone' }).expect(403);
      await patch(session, `/payouts/${created.id}`, body).expect(403);
      await del(session, `/payouts/${created.id}`).expect(403);
    }
    await request(app.getHttpServer()).get('/api/v1/payouts').expect(401);
    await request(app.getHttpServer()).post('/api/v1/payouts').set(sessionHeaders(admin)).send(body).expect(403);
  });

  // Proves GST is worked out half up, totals add up, options are listed, duplicates and bad values are refused.
  it('records payouts with and without GST and validates them', async () => {
    const { admin, options, body, expense, payee } = await setup();
    expect(options.expenseTypes).toEqual([expense]);
    expect(options.payees).toEqual([payee]);
    expect(options.taxRatePercent).toMatch(/^\d+\.\d{2}$/);
    expect((await post(admin, '/payouts/expense-types', { name: 'Electricity' }).expect(409)).body.message).toContain('already exists');

    const withGst = (await post(admin, '/payouts', body).expect(201)).body as PayoutView;
    // 1000.50 × 18% = 180.09
    expect(withGst).toMatchObject({ amount: '1000.50', gstRatePercent: '18.00', gstAmount: '180.09', total: '1180.59', withGst: true, method: 'UPI', name: 'Ravi Kumar', expenseType: expense, payee });
    const without = (await post(admin, '/payouts', { ...body, withGst: false, gstRatePercent: '18', amount: '250', mobile: '', description: '' }).expect(201)).body as PayoutView;
    expect(without).toMatchObject({ gstAmount: '0.00', gstRatePercent: '0.00', total: '250.00', mobile: null, description: null });

    const bad = await post(admin, '/payouts', { ...body, name: 'R', amount: '0', payoutDate: '2999-01-01', withGst: true, gstRatePercent: '150', method: 'CHEQUE', expenseTypeId: randomUUID() }).expect(400);
    const messages = (bad.body.message as string[]).join(' ');
    for (const text of ['Enter the name of the person paid', 'GST %', 'payment mode']) expect(messages).toContain(text);
    const semantic = (await post(admin, '/payouts', { ...body, amount: '0', payoutDate: '2999-01-01', expenseTypeId: randomUUID() }).expect(400)).body.message as string[];
    expect(semantic).toEqual(expect.arrayContaining(['The payout date cannot be in the future.', 'Amount: enter an amount above 0.', 'Choose an expense of this location.']));
    expect(await prisma.auditLog.count({ where: { entityId: withGst.id, action: 'payout.created' } })).toBe(1);
  });

  // Proves filters, totals, edit, and delete → Archived → delete permanently.
  it('lists, totals, edits, archives, and purges payouts', async () => {
    const { tenant, admin, body, options } = await setup();
    const laundry = (await post(admin, '/payouts/expense-types', { name: 'Laundry' }).expect(201)).body as PayoutOption;
    const a = (await post(admin, '/payouts', body).expect(201)).body as PayoutView;
    const b = (await post(admin, '/payouts', { ...body, expenseTypeId: laundry.id, withGst: false, amount: '300', method: 'CASH', name: 'Suresh' }).expect(201)).body as PayoutView;

    const all = (await get(admin, '/payouts').expect(200)).body as PayoutList;
    expect(all.items.map((item) => item.id).sort()).toEqual([a.id, b.id].sort());
    expect(all.totals).toEqual({ amount: '1300.50', gstAmount: '180.09', total: '1480.59', count: 2 });
    expect(((await get(admin, `/payouts?expenseTypeId=${laundry.id}`).expect(200)).body as PayoutList).items.map((item) => item.id)).toEqual([b.id]);
    expect(((await get(admin, '/payouts?method=UPI').expect(200)).body as PayoutList).items.map((item) => item.id)).toEqual([a.id]);
    expect(((await get(admin, '/payouts?search=sures').expect(200)).body as PayoutList).items.map((item) => item.id)).toEqual([b.id]);
    expect(((await get(admin, `/payouts?from=${options.today}&to=${options.today}`).expect(200)).body as PayoutList).totals.count).toBe(2);
    await get(admin, '/payouts?from=2026-12-02&to=2026-12-01').expect(400);

    const edited = (await patch(admin, `/payouts/${b.id}`, { ...body, expenseTypeId: laundry.id, withGst: true, gstRatePercent: '5', amount: '300', method: 'CASH', name: 'Suresh' }).expect(200)).body as PayoutView;
    expect(edited).toMatchObject({ gstAmount: '15.00', total: '315.00' });

    expect((await get(admin, `/payouts/${b.id}/deletion-check`).expect(200)).body).toMatchObject({ action: 'ARCHIVE' });
    expect((await del(admin, `/payouts/${b.id}`).expect(200)).body).toMatchObject({ outcome: 'ARCHIVED' });
    await get(admin, `/payouts/${b.id}`).expect(404);
    expect(((await get(admin, '/payouts').expect(200)).body as PayoutList).totals.count).toBe(1);
    const archived = (await get(admin, '/archived?kind=PAYOUT').expect(200)).body as ArchivedList;
    expect(archived.items.map((item) => item.id)).toEqual([b.id]);
    expect(archived.items[0]!.details).toEqual(expect.arrayContaining(['Laundry', 'Paid to City Power Board']));
    await del(admin, `/archived/payouts/${b.id}`).expect(200);
    expect(await prisma.payout.count({ where: { id: b.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { entityId: b.id, action: { in: ['payout.updated', 'payout.archived', 'payout.purged'] } } })).toBe(3);

    // The remaining payout still names the Admin who recorded it (a user purge is refused while it does).
    expect(await prisma.payout.count({ where: { createdByUserId: tenant.users.ADMIN.id } })).toBe(1);
  });

  // Proves another business's Admin cannot see, use, or change payouts, expense types, or payees.
  it('keeps payouts inside their business and location', async () => {
    const mine = await setup();
    const payout = (await post(mine.admin, '/payouts', mine.body).expect(201)).body as PayoutView;
    const other = await setup();
    await get(other.admin, `/payouts/${payout.id}`).expect(404);
    await patch(other.admin, `/payouts/${payout.id}`, other.body).expect(404);
    await del(other.admin, `/payouts/${payout.id}`).expect(404);
    expect(((await get(other.admin, '/payouts').expect(200)).body as PayoutList).items.map((item) => item.id)).not.toContain(payout.id);
    // Using my expense type and payee from the other business is refused.
    const refused = (await post(other.admin, '/payouts', { ...other.body, expenseTypeId: mine.expense.id, payeeId: mine.payee.id }).expect(400)).body.message as string[];
    expect(refused).toEqual(expect.arrayContaining(['Choose an expense of this location.']));
    expect((await get(mine.admin, '/payouts').expect(200)).body.totals.count).toBe(1);
  });
});
