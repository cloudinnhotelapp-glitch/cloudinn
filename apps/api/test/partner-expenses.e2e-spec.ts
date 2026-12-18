// Partner expenses (owner request 2026-12-09 "Partner-wise expense management in Super Admin"): a Super Admin records,
// edits, and deletes CloudMyHotel's own expenses with the partner who paid each, filters them, and sees per partner what they
// paid and what subscription payments they received (refunds left out). Every change is audited; bad input is refused.
// Unique partner names keep these figures apart from other tests' data.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, subscriptionToday, type PartnerExpenseList, type PartnerExpenseRow, type PartnerSummary } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A date some days from today (YYYY-MM-DD).
function day(offset: number): string {
  const date = new Date(`${subscriptionToday()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

describe('Partner expenses (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  let period = 0;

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
  const base = '/api/v1/super-admin/partner-expenses';
  const create = (body: object) => http().post(base).set(sessionHeaders(sa, true)).send(body);
  const list = (query: string) => http().get(`${base}${query}`).set(sessionHeaders(sa));
  const summary = (query = '') => http().get(`${base}/summary${query}`).set(sessionHeaders(sa));
  const expense = (paidBy: string, overrides: object = {}) => ({
    expenseDate: day(-1),
    description: 'Server for the month',
    amount: '1500.00',
    currency: 'INR',
    paidBy,
    method: 'UPI',
    referenceNumber: null,
    notes: null,
    ...overrides,
  });

  // Records a subscription payment received by the partner, through the Super Admin's subscription flow.
  async function pay(businessId: string, amount: string, receivedBy: string, paymentDate = day(0)): Promise<string> {
    period += 1;
    const response = await http()
      .post(`/api/v1/super-admin/subscriptions/businesses/${businessId}`)
      .set(sessionHeaders(sa, true))
      .send({
        payment: { amount, currency: 'INR', paymentDate, method: 'BANK_TRANSFER', referenceNumber: null, notes: null, receivedBy },
        subscription: { plan: 'CUSTOM', startDate: day(600 + period * 20), endDate: day(600 + period * 20 + 10), status: 'PENDING', addedBy: receivedBy },
      })
      .expect(201);
    return response.body.paymentId as string;
  }

  it('records, lists, edits, and deletes an expense, with an audit entry for each change', async () => {
    const partner = `Partner ${uniqueSuffix()}`;
    const created = (await create(expense(`  ${partner.toUpperCase()}  `, { description: ' Domain renewal ', amount: '899.5', referenceNumber: 'UPI-77' })).expect(201)).body as PartnerExpenseRow;
    // Extra spaces are tidied; the amount has two decimals.
    expect(created).toMatchObject({ paidBy: partner.toUpperCase(), description: 'Domain renewal', amount: '899.50', currency: 'INR', method: 'UPI', referenceNumber: 'UPI-77', expenseDate: day(-1) });
    expect(created.recordedByName).toBeTruthy();
    await create(expense(partner, { amount: '100.00', description: 'Train tickets', expenseDate: day(-40) })).expect(201);

    // The partner filter ignores capitals; the totals cover every matching expense.
    const all = (await list(`?partner=${encodeURIComponent(partner.toLowerCase())}`).expect(200)).body as PartnerExpenseList;
    expect(all.total).toBe(2);
    expect(all.totals).toEqual([{ currency: 'INR', amount: '999.50' }]);
    expect(all.items[0]!.id).toBe(created.id); // newest date first

    // No category (owner request 2026-12-09 "remove category no need"): none is shown, and none is accepted.
    expect(created).not.toHaveProperty('category');
    await create(expense(partner, { category: 'TRAVEL' })).expect(400);
    const recent = (await list(`?partner=${encodeURIComponent(partner)}&from=${day(-7)}&to=${day(0)}`).expect(200)).body as PartnerExpenseList;
    expect(recent.items.map((row) => row.id)).toEqual([created.id]);
    const searched = (await list(`?partner=${encodeURIComponent(partner)}&search=upi-77`).expect(200)).body as PartnerExpenseList;
    expect(searched.items.map((row) => row.id)).toEqual([created.id]);

    const edited = (await http().put(`${base}/${created.id}`).set(sessionHeaders(sa, true)).send(expense(partner, { amount: '950.00', description: 'Domain renewal', referenceNumber: 'UPI-77' })).expect(200)).body as PartnerExpenseRow;
    expect(edited).toMatchObject({ amount: '950.00', paidBy: partner });
    const audit = await prisma.auditLog.findFirst({ where: { entityType: 'PartnerExpense', entityId: created.id, action: 'partner_expense.updated' } });
    expect(audit?.metadata).toMatchObject({ changedFields: expect.arrayContaining(['amount', 'paidBy']), before: { amount: '899.50' }, after: { amount: '950.00' } });

    await http().delete(`${base}/${created.id}`).set(sessionHeaders(sa, true)).expect(200).expect({ deleted: true });
    const after = (await list(`?partner=${encodeURIComponent(partner)}`).expect(200)).body as PartnerExpenseList;
    expect(after.items.map((row) => row.id)).not.toContain(created.id);
    expect(after.totals).toEqual([{ currency: 'INR', amount: '100.00' }]);
    // The row is kept, marked deleted, and cannot be changed or deleted again.
    expect((await prisma.partnerExpense.findUnique({ where: { id: created.id } }))?.deletedAt).not.toBeNull();
    await http().put(`${base}/${created.id}`).set(sessionHeaders(sa, true)).send(expense(partner)).expect(404);
    await http().delete(`${base}/${created.id}`).set(sessionHeaders(sa, true)).expect(404);
    expect(await prisma.auditLog.count({ where: { entityType: 'PartnerExpense', entityId: created.id } })).toBe(3);
  });

  it('shows per partner the expenses paid, the payments received (refunds left out), and the balance', async () => {
    const tenant = await createTenant(prisma, { subscribed: false, roomsPerLocation: 1 });
    const anu = `Anu ${uniqueSuffix()}`;
    const ben = `Ben ${uniqueSuffix()}`;
    await create(expense(anu, { amount: '1000.00' })).expect(201);
    await create(expense(anu.toLowerCase(), { amount: '250.25', description: 'Ads' })).expect(201);
    await create(expense(ben, { amount: '75.00', currency: 'USD' })).expect(201);
    await pay(tenant.businessId, '4000.00', anu);
    await pay(tenant.businessId, '7000.00', ben);
    const refunded = await pay(tenant.businessId, '12000.00', ben);
    await http().post(`/api/v1/super-admin/subscriptions/payments/${refunded}/refund`).set(sessionHeaders(sa, true)).send({ reason: 'Paid twice' }).expect(200);

    const body = (await summary().expect(200)).body as PartnerSummary;
    const rowOf = (name: string) => body.partners.find((row) => row.partner.toLowerCase() === name.toLowerCase());
    // "Anu x" and "anu x" are one partner.
    expect(body.partners.filter((row) => row.partner.toLowerCase() === anu.toLowerCase())).toHaveLength(1);
    expect(rowOf(anu)).toMatchObject({ expensesPaid: [{ currency: 'INR', amount: '1250.25' }], expenseCount: 2, paymentsReceived: [{ currency: 'INR', amount: '4000.00' }], paymentCount: 1, balance: [{ currency: 'INR', amount: '2749.75' }] });
    // Currencies are kept apart; the refunded payment is left out.
    expect(rowOf(ben)).toMatchObject({
      expensesPaid: [{ currency: 'USD', amount: '75.00' }],
      paymentsReceived: [{ currency: 'INR', amount: '7000.00' }],
      paymentCount: 1,
      balance: [
        { currency: 'INR', amount: '7000.00' },
        { currency: 'USD', amount: '-75.00' },
      ],
    });

    // A period before these records shows neither partner.
    const earlier = (await summary(`?from=${day(-400)}&to=${day(-300)}`).expect(200)).body as PartnerSummary;
    expect(earlier.partners.find((row) => [anu, ben].some((name) => row.partner.toLowerCase() === name.toLowerCase()))).toBeUndefined();
    await summary(`?from=${day(0)}&to=${day(-1)}`).expect(400);

    // Both names are offered as partners.
    const names = (await http().get(`${base}/partners`).set(sessionHeaders(sa)).expect(200)).body as string[];
    expect(names.filter((name) => name.toLowerCase() === anu.toLowerCase())).toHaveLength(1);
    expect(names.some((name) => name.toLowerCase() === ben.toLowerCase())).toBe(true);
  });

  it('refuses missing or invalid details', async () => {
    const response = await create({ expenseDate: 'soon', description: '  ', amount: '-5', currency: 'EUR', paidBy: 'A', method: 'CHEQUE' }).expect(400);
    const messages = (response.body as { message: string[] }).message.join(' | ');
    for (const text of ['Enter the expense date.', 'Enter what the expense was for.', 'Enter the amount as a number with at most two decimals.', 'Choose a currency.', 'Enter who paid it (at least 2 characters).', 'Choose how it was paid.']) {
      expect(messages).toContain(text);
    }
    const zero = await create(expense('Zero Partner', { amount: '0.00' })).expect(400);
    expect((zero.body as { message: string[] }).message).toContain('The amount must be greater than zero.');
    const future = await create(expense('Future Partner', { expenseDate: day(5) })).expect(400);
    expect((future.body as { message: string[] }).message).toContain('The expense date cannot be in the future.');
  });

  it('keeps partner expenses for Super Admins only', async () => {
    await http().get(base).expect(401);
    await http().get(`${base}/summary`).expect(401);
    await http().get(`${base}/partners`).expect(401);
    await http().post(base).send(expense('Nobody')).expect(401);
    await http().delete(`${base}/${crypto.randomUUID()}`).expect(401);
  });
});
