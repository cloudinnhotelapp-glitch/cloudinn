// Integration tests for payouts (owner request 2026-11-27: "payout menu for business admin only"): Admin-only access,
// expense types and payees ("+"), recording with and without GST (half-up GST, total = amount + GST), validation,
// filters and totals, edit, delete → Archived list → delete permanently, location and business isolation, and audit.
// Runs only against hotel_management_test.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type ArchivedList, type PaymentAccount, type PayoutList, type PayoutOption, type PayoutOptions, type PayoutView } from '@hms/shared';
import { FILE_STORAGE, type FileStorage } from '../src/file-storage/file-storage.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A tiny but valid PDF and PNG for the bill.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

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
  // Sends the payout form as the page does: a multipart form with the bill (null: without one).
  function form(call: request.Test, body: object, bill: Buffer | null, name: string) {
    for (const [key, value] of Object.entries(body)) call.field(key, String(value));
    return bill ? call.attach('bill', bill, name) : call;
  }
  const record = (s: SessionCookies, body: object, bill: Buffer | null = PDF, name = 'bill.pdf') => form(request(app.getHttpServer()).post('/api/v1/payouts').set(sessionHeaders(s, true)), body, bill, name);
  const change = (s: SessionCookies, path: string, body: object, bill: Buffer | null = null, name = 'bill.pdf') => form(request(app.getHttpServer()).patch(`/api/v1${path}`).set(sessionHeaders(s, true)), body, bill, name);
  const del = (s: SessionCookies, path: string) => request(app.getHttpServer()).delete(`/api/v1${path}`).set(sessionHeaders(s, true));

  // Sets up an Admin with one expense type and one payee; returns a valid payout body.
  async function setup() {
    const tenant = await createTenant(prisma);
    const admin = await login(tenant.users.ADMIN);
    const expense = (await post(admin, '/payouts/expense-types', { name: 'Electricity' }).expect(201)).body as PayoutOption;
    const payee = (await post(admin, '/payouts/payees', { name: 'City Power Board' }).expect(201)).body as PayoutOption;
    const gpay = (await post(admin, '/payouts/accounts', { kind: 'UPI', name: 'Hotel GPay', number: '98450 22222' }).expect(201)).body as PaymentAccount;
    const options = (await get(admin, '/payouts/options').expect(200)).body as PayoutOptions;
    const body = { payoutDate: options.today, name: 'Ravi Kumar', mobile: '+91 98450 11111', expenseTypeId: expense.id, payeeId: payee.id, description: 'November bill', withGst: true, gstRatePercent: '18', amount: '1000.50', method: 'UPI', accountId: gpay.id };
    return { tenant, admin, expense, payee, gpay, options, body };
  }

  // Proves only Admins reach payouts; Managers and Receptionists get 403 on every route.
  it('is for business Admins only', async () => {
    const { tenant, admin, body } = await setup();
    const created = (await record(admin, body).expect(201)).body as PayoutView;
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      const session = await login(tenant.users[role]);
      await get(session, '/payouts').expect(403);
      await get(session, '/payouts/options').expect(403);
      await record(session, body).expect(403);
      await post(session, '/payouts/payees', { name: 'Someone' }).expect(403);
      await post(session, '/payouts/accounts', { kind: 'UPI', name: 'Someone', number: '9845012345' }).expect(403);
      await get(session, `/payouts/${created.id}/bill`).expect(403);
      await change(session, `/payouts/${created.id}`, body).expect(403);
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

    const withGst = (await record(admin, body).expect(201)).body as PayoutView;
    // 1000.50 × 18% = 180.09
    expect(withGst).toMatchObject({ amount: '1000.50', gstRatePercent: '18.00', gstAmount: '180.09', total: '1180.59', withGst: true, method: 'UPI', name: 'Ravi Kumar', expenseType: expense, payee });
    const without = (await record(admin, { ...body, withGst: false, gstRatePercent: '18', amount: '250', mobile: '', description: '' }).expect(201)).body as PayoutView;
    expect(without).toMatchObject({ gstAmount: '0.00', gstRatePercent: '0.00', total: '250.00', mobile: null, description: null });

    const bad = await record(admin, { ...body, name: 'R', amount: '0', payoutDate: '2999-01-01', withGst: true, gstRatePercent: '150', method: 'CHEQUE', expenseTypeId: randomUUID() }).expect(400);
    const messages = (bad.body.message as string[]).join(' ');
    for (const text of ['Enter the recipient’s name', 'GST %', 'payment mode']) expect(messages).toContain(text);
    const semantic = (await record(admin, { ...body, amount: '0', payoutDate: '2999-01-01', expenseTypeId: randomUUID() }).expect(400)).body.message as string[];
    expect(semantic).toEqual(expect.arrayContaining(['The payout date cannot be in the future.', 'Amount: enter an amount above 0.', 'Choose an expense of this location.']));
    expect(await prisma.auditLog.count({ where: { entityId: withGst.id, action: 'payout.created' } })).toBe(1);
  });

  // Proves every new payout needs a bill, which is stored privately, viewed, replaced, and removed with the payout; payouts
  // from before bills were required can still be edited (owner request 2026-12-21).
  it('requires the bill, shows it, replaces it, and removes it with the payout', async () => {
    const { tenant, admin, body } = await setup();
    const storage = app.get<FileStorage>(FILE_STORAGE);
    const keyOf = async (id: string) => (await prisma.payout.findUniqueOrThrow({ where: { id } })).billStorageKey;
    expect((await record(admin, body, null).expect(400)).body.message).toEqual(['Upload the bill (JPG, PNG, or PDF).']);
    await record(admin, body, Buffer.from('not a bill'), 'bill.pdf').expect(400);
    expect((await get(admin, '/payouts').expect(200)).body.totals.count).toBe(0);

    const saved = (await record(admin, body).expect(201)).body as PayoutView;
    expect(saved.bill).toEqual({ fileName: 'bill.pdf', contentType: 'application/pdf', sizeBytes: PDF.length });
    expect(JSON.stringify(saved)).not.toContain('payout-bills');
    const shown = await get(admin, `/payouts/${saved.id}/bill`).expect(200);
    expect(shown.headers['content-type']).toContain('application/pdf');
    expect(shown.headers['cache-control']).toContain('no-store');

    // Saving without a file keeps the bill; a new file replaces it and the old file goes.
    const first = (await keyOf(saved.id))!;
    expect(((await change(admin, `/payouts/${saved.id}`, body).expect(200)).body as PayoutView).bill!.fileName).toBe('bill.pdf');
    expect(await keyOf(saved.id)).toBe(first);
    expect(((await change(admin, `/payouts/${saved.id}`, body, PNG, 'photo.png').expect(200)).body as PayoutView).bill).toMatchObject({ fileName: 'photo.webp', contentType: 'image/webp' });
    const second = (await keyOf(saved.id))!;
    expect(await storage.read(first)).toBeNull();
    expect(await storage.read(second)).not.toBeNull();

    // Archived: the file stays; deleted permanently: it goes.
    await del(admin, `/payouts/${saved.id}`).expect(200);
    await get(admin, `/payouts/${saved.id}/bill`).expect(404);
    expect(await storage.read(second)).not.toBeNull();
    await del(admin, `/archived/payouts/${saved.id}`).expect(200);
    expect(await storage.read(second)).toBeNull();

    // An older payout without a bill.
    const old = await prisma.payout.create({
      data: { businessId: tenant.businessId, locationId: tenant.locations[0]!.id, payoutDate: new Date('2026-12-01T00:00:00Z'), name: 'Older', expenseTypeId: body.expenseTypeId, payeeId: body.payeeId, amount: '100', total: '100', method: 'CASH', createdByUserId: tenant.users.ADMIN.id },
    });
    await get(admin, `/payouts/${old.id}/bill`).expect(404);
    expect(((await change(admin, `/payouts/${old.id}`, { ...body, name: 'Older name' }).expect(200)).body as PayoutView).bill).toBeNull();
  });

  // Proves bank transfers and UPI payments name an account of the right kind and location, and other modes none.
  it('takes the bank account or GPay number it was paid from', async () => {
    const { admin, body, gpay, options } = await setup();
    expect(options.accounts).toEqual([gpay]);
    const bank = (await post(admin, '/payouts/accounts', { kind: 'BANK', name: 'HDFC Bank', number: '50100123456789' }).expect(201)).body as PaymentAccount;
    expect((await post(admin, '/payouts/accounts', { kind: 'BANK', name: 'Again', number: '50100123456789' }).expect(409)).body.message).toBe('This bank account is already in the list.');
    await post(admin, '/payouts/accounts', { kind: 'BANK', name: 'HDFC Bank', number: '1' }).expect(400);
    await post(admin, '/payouts/accounts', { kind: 'UPI', name: 'GPay', number: 'hotel' }).expect(400);
    await post(admin, '/payouts/accounts', { kind: 'UPI', name: 'GPay ID', number: 'hotel@okhdfcbank' }).expect(201);
    // The audit log keeps only the end of the number.
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: bank.id, action: 'payment_account.created' } });
    expect(JSON.stringify(audit.metadata)).not.toContain('50100123456789');

    expect(((await record(admin, body).expect(201)).body as PayoutView).account).toEqual(gpay);
    expect(((await record(admin, { ...body, method: 'BANK_TRANSFER', accountId: bank.id }).expect(201)).body as PayoutView).account).toEqual(bank);
    expect(((await record(admin, { ...body, method: 'CASH' }).expect(201)).body as PayoutView).account).toBeNull();
    expect((await record(admin, { ...body, accountId: bank.id }).expect(400)).body.message).toEqual(['Choose the GPay number it was paid from.']);
    expect((await record(admin, { ...body, method: 'BANK_TRANSFER', accountId: '' }).expect(400)).body.message).toEqual(['Choose the bank account it was paid from.']);
    const other = await setup();
    await record(other.admin, { ...other.body, accountId: gpay.id }).expect(400);
  });

  // Proves filters, totals, edit, and delete → Archived → delete permanently.
  it('lists, totals, edits, archives, and purges payouts', async () => {
    const { tenant, admin, body, options } = await setup();
    const laundry = (await post(admin, '/payouts/expense-types', { name: 'Laundry' }).expect(201)).body as PayoutOption;
    const a = (await record(admin, body).expect(201)).body as PayoutView;
    const b = (await record(admin, { ...body, expenseTypeId: laundry.id, withGst: false, amount: '300', method: 'CASH', name: 'Suresh' }).expect(201)).body as PayoutView;

    const all = (await get(admin, '/payouts').expect(200)).body as PayoutList;
    expect(all.items.map((item) => item.id).sort()).toEqual([a.id, b.id].sort());
    expect(all.totals).toEqual({ amount: '1300.50', gstAmount: '180.09', total: '1480.59', count: 2 });
    expect(((await get(admin, `/payouts?expenseTypeId=${laundry.id}`).expect(200)).body as PayoutList).items.map((item) => item.id)).toEqual([b.id]);
    expect(((await get(admin, '/payouts?method=UPI').expect(200)).body as PayoutList).items.map((item) => item.id)).toEqual([a.id]);
    expect(((await get(admin, '/payouts?search=sures').expect(200)).body as PayoutList).items.map((item) => item.id)).toEqual([b.id]);
    expect(((await get(admin, `/payouts?from=${options.today}&to=${options.today}`).expect(200)).body as PayoutList).totals.count).toBe(2);
    await get(admin, '/payouts?from=2026-12-02&to=2026-12-01').expect(400);

    const edited = (await change(admin, `/payouts/${b.id}`, { ...body, expenseTypeId: laundry.id, withGst: true, gstRatePercent: '5', amount: '300', method: 'CASH', name: 'Suresh' }).expect(200)).body as PayoutView;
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
    const payout = (await record(mine.admin, mine.body).expect(201)).body as PayoutView;
    const other = await setup();
    await get(other.admin, `/payouts/${payout.id}`).expect(404);
    await change(other.admin, `/payouts/${payout.id}`, other.body).expect(404);
    await get(other.admin, `/payouts/${payout.id}/bill`).expect(404);
    await del(other.admin, `/payouts/${payout.id}`).expect(404);
    expect(((await get(other.admin, '/payouts').expect(200)).body as PayoutList).items.map((item) => item.id)).not.toContain(payout.id);
    // Using my expense type and payee from the other business is refused.
    const refused = (await record(other.admin, { ...other.body, expenseTypeId: mine.expense.id, payeeId: mine.payee.id }).expect(400)).body.message as string[];
    expect(refused).toEqual(expect.arrayContaining(['Choose an expense of this location.']));
    expect((await get(mine.admin, '/payouts').expect(200)).body.totals.count).toBe(1);
  });
});
