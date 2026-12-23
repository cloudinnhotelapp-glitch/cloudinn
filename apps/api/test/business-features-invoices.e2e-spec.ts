// Feature switches and invoices per business (owner requests 2026-12-09: "Enable or disable individual features for each
// business through Super Admin" and "Generate and manage invoices for each business through Super Admin").
// Features: every feature starts on; switching one off removes its permissions from every user of that business at once
// (the session's permission list and the API's 403), other businesses are unaffected, switching it back restores it,
// unknown keys are refused, changes are audited, business users cannot reach the switches.
// Invoices: numbered per year in order (also when two are created at once), totals worked out by the server with CGST +
// SGST / IGST / no GST, the draft prefills the business and its subscription's plan price, edit while unpaid, mark paid,
// cancel with a reason, paid and cancelled are final, filters and counters, checks, audit, Super Admin only.
// Invoices from payments (owner request 2026-12-09: "invoice generate from subscription payment"): paid on creation,
// total = amount received with the GST inside it, one per payment (also when two clicks arrive at once) until cancelled,
// shown on the subscription pages; refused for refunded, foreign-currency, and unknown payments and for business users.
// Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  SESSION_COOKIES,
  type BusinessFeatures,
  type BusinessInvoice,
  type BusinessInvoiceList,
  type BusinessRole,
  type BusinessSubscriptionDetail,
  type BusinessSubscriptionRow,
  type InvoiceDraft,
  type Paginated,
  type PaymentInvoiceDraft,
} from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Business features and invoices (e2e)', () => {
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
  const saGet = (path: string) => http().get(`/api/v1/super-admin${path}`).set(sessionHeaders(sa));
  const saPut = (path: string, body: object) => http().put(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);
  const saPost = (path: string, body: object = {}) => http().post(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await http().post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const permissionsOf = async (s: SessionCookies) => ((await http().get('/api/v1/auth/me').set(sessionHeaders(s)).expect(200)).body as { user: { permissions: string[] } }).user.permissions;

  // ───────────── Features ─────────────

  it('switches a feature off and on for one business, at once for signed-in users', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const otherAdmin = await login(other, 'ADMIN');

    const initial = (await saGet(`/businesses/${tenant.businessId}/features`).expect(200)).body as BusinessFeatures;
    expect(initial.features.map((feature) => feature.key)).toEqual(expect.arrayContaining(['enquiries', 'website', 'salary', 'referrals']));
    // The features that existed before 2026-12-12 are shown by default and on; features added later start hidden (owner
    // request 2026-12-12): Refer & Earn, the AI Assistant, and Google Business Profile (in the list from 2026-12-13).
    const older = initial.features.filter((feature) => !['referrals', 'aiAssistant', 'allInOne', 'googleBusiness', 'channelManager', 'websiteBooking'].includes(feature.key));
    expect(older.every((feature) => feature.shownByDefault && feature.enabled)).toBe(true);
    expect(initial.features.find((feature) => feature.key === 'referrals')).toMatchObject({ shownByDefault: false, enabled: false });
    expect(initial.features.find((feature) => feature.key === 'aiAssistant')).toMatchObject({ shownByDefault: false, enabled: false });
    expect(initial.features.find((feature) => feature.key === 'googleBusiness')).toMatchObject({ label: 'Google Business Profile', shownByDefault: false, enabled: false });
    expect(initial.features.find((feature) => feature.key === 'allInOne')).toMatchObject({ label: 'All-in-One QR', shownByDefault: false, enabled: false });
    // The Channel Manager (added 2026-12-18) starts hidden too.
    expect(initial.features.find((feature) => feature.key === 'channelManager')).toMatchObject({ label: 'Channel Manager', shownByDefault: false, enabled: false });
    expect(await permissionsOf(admin)).not.toContain('allInOne.manage');
    expect(await permissionsOf(admin)).not.toContain('googleBusiness.view');
    await http().get('/api/v1/google-business/status').set(sessionHeaders(admin)).expect(403);
    expect(await permissionsOf(admin)).not.toContain('assistant.use');
    expect(await permissionsOf(admin)).not.toContain('referrals.view');
    await http().get('/api/v1/enquiries/reminders').set(sessionHeaders(admin)).expect(200);
    expect(await permissionsOf(admin)).toEqual(expect.arrayContaining(['enquiries.manage', 'website.manage']));

    // Off: the same session loses the permissions and the API refuses the feature; core work is untouched.
    // The request lists every feature to have off; Refer & Earn, the AI Assistant and Google Business Profile are listed
    // too, so they stay hidden.
    const saved = (await saPut(`/businesses/${tenant.businessId}/features`, { disabledFeatures: ['enquiries', 'website', 'referrals', 'aiAssistant', 'googleBusiness', 'allInOne', 'channelManager', 'websiteBooking'] }).expect(200)).body as BusinessFeatures;
    expect(saved.features.filter((feature) => !feature.enabled).map((feature) => feature.key)).toEqual(['enquiries', 'website', 'aiAssistant', 'referrals', 'allInOne', 'websiteBooking', 'channelManager', 'googleBusiness']);
    // Older features are stored as switched off; the hidden new feature is simply not allowed.
    expect(await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId }, select: { disabledFeatures: true, enabledFeatures: true } })).toEqual({ disabledFeatures: ['enquiries', 'website'], enabledFeatures: [] });
    await http().get('/api/v1/enquiries/reminders').set(sessionHeaders(admin)).expect(403);
    const after = await permissionsOf(admin);
    expect(after).not.toContain('enquiries.manage');
    expect(after).not.toContain('website.manage');
    expect(after).toEqual(expect.arrayContaining(['reservations.manage', 'guests.manage', 'dashboard.view']));
    // The session lists the features that are on, for every role, so shared pages leave out the sections of the others
    // (owner request 2026-12-21).
    const featuresOf = async (s: SessionCookies) => ((await http().get('/api/v1/auth/me').set(sessionHeaders(s)).expect(200)).body as { features: string[] }).features;
    for (const session of [admin, await login(tenant, 'RECEPTIONIST')]) {
      const on = await featuresOf(session);
      expect(on).toEqual(expect.arrayContaining(['attendance', 'inventory', 'spinWheel', 'housekeeping']));
      for (const off of ['enquiries', 'website', 'referrals', 'googleBusiness', 'channelManager']) expect(on).not.toContain(off);
    }
    expect(await featuresOf(otherAdmin)).toEqual(expect.arrayContaining(['enquiries', 'website']));
    // The session also lists what the switched-off features took away, so their Pro menus can be shown locked with an
    // upgrade message (owner request 2026-12-22); they are never granted, and another business has none locked.
    const me = async (s: SessionCookies) => ((await http().get('/api/v1/auth/me').set(sessionHeaders(s)).expect(200)).body as { user: { permissions: string[]; lockedPermissions: string[] } }).user;
    const adminMe = await me(admin);
    expect(adminMe.lockedPermissions).toEqual(expect.arrayContaining(['enquiries.manage', 'website.manage', 'channels.view', 'assistant.use', 'allInOne.manage']));
    expect(adminMe.lockedPermissions.filter((permission) => adminMe.permissions.includes(permission))).toEqual([]);
    expect(adminMe.lockedPermissions).not.toContain('reservations.manage');
    await http().get('/api/v1/enquiries/reminders').set(sessionHeaders(admin)).expect(403);
    expect((await me(otherAdmin)).lockedPermissions).not.toContain('enquiries.manage');
    // A Receptionist of the business too; another business keeps everything.
    expect(await permissionsOf(await login(tenant, 'RECEPTIONIST'))).not.toContain('enquiries.manage');
    await http().get('/api/v1/enquiries/reminders').set(sessionHeaders(otherAdmin)).expect(200);

    // Audited with what changed; saving the same again records nothing new.
    const audit = await prisma.auditLog.findMany({ where: { entityId: tenant.businessId, action: 'business.features_changed' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.metadata).toMatchObject({ turnedOff: ['enquiries', 'website'], turnedOn: [] });
    await saPut(`/businesses/${tenant.businessId}/features`, { disabledFeatures: ['website', 'referrals', 'aiAssistant', 'enquiries', 'googleBusiness', 'allInOne', 'channelManager', 'websiteBooking'] }).expect(200);
    expect(await prisma.auditLog.count({ where: { entityId: tenant.businessId, action: 'business.features_changed' } })).toBe(1);

    // On again: restored; leaving Refer & Earn and Google Business Profile out of the list allows them (stored among the
    // allowed new features). The AI Assistant and All-in-One QR stay listed, so they stay hidden.
    // (All-in-One QR has its own switch from 2026-12-13; Create Website off no longer covers it.)
    await saPut(`/businesses/${tenant.businessId}/features`, { disabledFeatures: ['website', 'aiAssistant', 'allInOne', 'channelManager', 'websiteBooking'] }).expect(200);
    await http().get('/api/v1/enquiries/reminders').set(sessionHeaders(admin)).expect(200);
    expect(await permissionsOf(admin)).toContain('enquiries.manage');
    expect(await permissionsOf(admin)).not.toContain('website.manage');
    expect(await permissionsOf(admin)).toContain('referrals.view');
    expect(await permissionsOf(admin)).not.toContain('assistant.use');
    expect(await permissionsOf(admin)).toEqual(expect.arrayContaining(['googleBusiness.view', 'googleBusiness.manage']));
    await http().get('/api/v1/google-business/status').set(sessionHeaders(admin)).expect(200);
    expect(await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId }, select: { disabledFeatures: true, enabledFeatures: true } })).toEqual({ disabledFeatures: ['website'], enabledFeatures: ['referrals', 'googleBusiness'] });
    expect((await prisma.auditLog.findFirstOrThrow({ where: { entityId: tenant.businessId, action: 'business.features_changed' }, orderBy: { createdAt: 'desc' } })).metadata).toMatchObject({ turnedOff: [], turnedOn: ['enquiries', 'referrals', 'googleBusiness'] });
    // An older feature listed among the allowed new features changes nothing: it stays off until switched on.
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['website'] } });
    expect(await permissionsOf(admin)).not.toContain('website.manage');
    expect(((await saGet(`/businesses/${tenant.businessId}/features`).expect(200)).body as BusinessFeatures).features.find((feature) => feature.key === 'website')?.enabled).toBe(false);
  });

  it('refuses unknown features, unknown businesses, and business users', async () => {
    const tenant = await createTenant(prisma);
    await saPut(`/businesses/${tenant.businessId}/features`, { disabledFeatures: ['rooms'] }).expect(400);
    await saPut(`/businesses/${tenant.businessId}/features`, { disabledFeatures: 'website' }).expect(400);
    await saGet('/businesses/00000000-0000-7000-8000-000000000000/features').expect(404);
    const admin = await login(tenant, 'ADMIN');
    await http().get(`/api/v1/super-admin/businesses/${tenant.businessId}/features`).set(sessionHeaders(admin)).expect(401);
    await http().get('/api/v1/super-admin/invoices').set(sessionHeaders(admin)).expect(401);
  });

  // ───────────── Invoices ─────────────

  const invoiceBody = (overrides: object = {}) => ({
    invoiceDate: '2091-03-15',
    dueDate: '2091-03-22',
    subscriptionId: null,
    issuer: { name: 'CloudMyHotel', address: 'Kochi, Kerala', gstin: '32ABCDE1234F1Z5', phone: null, email: 'billing@cloudinn.test' },
    billTo: { name: 'Green Valley Resort', address: 'Munnar', gstin: null, phone: '+91 98450 11223', email: null },
    lines: [
      { description: 'CloudMyHotel subscription – Yearly plan', quantity: '1', unitPrice: '12000' },
      { description: 'Setup and training', quantity: '2', unitPrice: '500.50' },
    ],
    taxMode: 'CGST_SGST',
    taxPercent: '18',
    notes: 'Pay by UPI or bank transfer.',
    ...overrides,
  });

  it('creates numbered invoices with server-side totals, edits, pays, and cancels them', async () => {
    const tenant = await createTenant(prisma);
    // The draft: the business's details and a subscription priced from the plan list.
    const subscription = await prisma.businessSubscription.create({ data: { businessId: tenant.businessId, plan: 'YEARLY', startDate: new Date('2091-03-15T00:00:00Z'), endDate: new Date('2092-03-14T00:00:00Z') } });
    const draft = (await saGet(`/businesses/${tenant.businessId}/invoice-draft`).expect(200)).body as InvoiceDraft;
    expect(draft.billTo.name).toBeTruthy();
    expect(draft.subscriptions).toEqual(expect.arrayContaining([expect.objectContaining({ id: subscription.id, plan: 'YEARLY', listPrice: '12000.00' })]));

    // Totals come from the server only: a total sent by the client is refused as an unknown field.
    await saPost(`/businesses/${tenant.businessId}/invoices`, { ...invoiceBody(), total: '1.00' }).expect(400);
    // 12000 + 2 × 500.50 = 13001.00; 18% GST = 2340.18; total 15341.18.
    const created = (await saPost(`/businesses/${tenant.businessId}/invoices`, invoiceBody({ subscriptionId: subscription.id })).expect(201)).body as BusinessInvoice;
    expect(created.invoiceNumber).toMatch(/^INV-2091-\d{4}$/);
    expect(created).toMatchObject({ status: 'ISSUED', subtotal: '13001.00', taxAmount: '2340.18', total: '15341.18', taxPercent: '18.00', subscriptionId: subscription.id, businessId: tenant.businessId });
    expect(created.lines.map((line) => line.amount)).toEqual(['12000.00', '1001.00']);
    expect(created.issuer.gstin).toBe('32ABCDE1234F1Z5');
    // The next one in the same year is the next number; two at once both get their own.
    const next = (await saPost(`/businesses/${tenant.businessId}/invoices`, invoiceBody({ taxMode: 'IGST' })).expect(201)).body as BusinessInvoice;
    expect(Number(next.invoiceNumber.slice(-4))).toBe(Number(created.invoiceNumber.slice(-4)) + 1);
    expect(next.total).toBe('15341.18');
    const [a, b] = await Promise.all([saPost(`/businesses/${tenant.businessId}/invoices`, invoiceBody({ taxMode: 'NONE' })), saPost(`/businesses/${tenant.businessId}/invoices`, invoiceBody({ taxMode: 'NONE' }))]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.invoiceNumber).not.toBe(b.body.invoiceNumber);
    expect(a.body).toMatchObject({ taxAmount: '0.00', total: '13001.00', taxPercent: '0.00' });

    // Edit while unpaid: new lines and totals, same number.
    const edited = (await saPut(`/invoices/${created.id}`, invoiceBody({ lines: [{ description: 'Yearly plan', quantity: '1', unitPrice: '10000' }] })).expect(200)).body as BusinessInvoice;
    expect(edited).toMatchObject({ invoiceNumber: created.invoiceNumber, subtotal: '10000.00', taxAmount: '1800.00', total: '11800.00' });
    expect(edited.lines).toHaveLength(1);

    // Paid: final.
    await saPost(`/invoices/${created.id}/paid`, { paidOn: '2091-03-14' }).expect(400);
    const paid = (await saPost(`/invoices/${created.id}/paid`, { paidOn: '2091-03-18', paymentReference: 'UPI 123' }).expect(200)).body as BusinessInvoice;
    expect(paid).toMatchObject({ status: 'PAID', paidOn: '2091-03-18', paymentReference: 'UPI 123' });
    await saPut(`/invoices/${created.id}`, invoiceBody()).expect(409);
    await saPost(`/invoices/${created.id}/cancel`, { reason: 'Wrong business' }).expect(409);

    // Cancelled: kept with its reason, final.
    await saPost(`/invoices/${next.id}/cancel`, { reason: 'x' }).expect(400);
    const cancelled = (await saPost(`/invoices/${next.id}/cancel`, { reason: 'Issued twice' }).expect(200)).body as BusinessInvoice;
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Issued twice' });
    await saPost(`/invoices/${next.id}/paid`, { paidOn: '2091-03-18' }).expect(409);

    // The business's list and counters.
    const list = (await saGet(`/invoices?businessId=${tenant.businessId}`).expect(200)).body as BusinessInvoiceList;
    expect(list.total).toBe(4);
    expect(list.counts).toEqual({ unpaid: 2, paid: 1, cancelled: 1, unpaidAmount: '26002.00' });
    const onlyPaid = (await saGet(`/invoices?businessId=${tenant.businessId}&status=PAID`).expect(200)).body as BusinessInvoiceList;
    expect(onlyPaid.items.map((invoice) => invoice.id)).toEqual([created.id]);
    const searched = (await saGet(`/invoices?search=${created.invoiceNumber}`).expect(200)).body as BusinessInvoiceList;
    expect(searched.items.map((invoice) => invoice.id)).toEqual([created.id]);
    expect(((await saGet(`/invoices/${created.id}`).expect(200)).body as BusinessInvoice).lines).toHaveLength(1);

    // Audited, without the invoice contents.
    const actions = (await prisma.auditLog.findMany({ where: { entityId: created.id } })).map((entry) => entry.action).sort();
    expect(actions).toEqual(['business_invoice.created', 'business_invoice.paid', 'business_invoice.updated']);
  });

  it('refuses bad invoices', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const foreign = await prisma.businessSubscription.create({ data: { businessId: other.businessId, plan: 'QUARTERLY', startDate: new Date('2091-01-01T00:00:00Z'), endDate: new Date('2091-03-31T00:00:00Z') } });
    const post = (body: object) => saPost(`/businesses/${tenant.businessId}/invoices`, body);
    await post(invoiceBody({ lines: [] })).expect(400);
    await post(invoiceBody({ lines: [{ description: 'x', quantity: '0', unitPrice: '10' }] })).expect(400);
    await post(invoiceBody({ lines: [{ description: 'x', quantity: '1', unitPrice: '-5' }] })).expect(400);
    await post(invoiceBody({ lines: [{ description: ' ', quantity: '1', unitPrice: '5' }] })).expect(400);
    await post(invoiceBody({ taxPercent: '101' })).expect(400);
    await post(invoiceBody({ taxMode: 'VAT' })).expect(400);
    await post(invoiceBody({ dueDate: '2091-03-01' })).expect(400);
    await post(invoiceBody({ issuer: { name: 'CloudMyHotel', gstin: 'NOT-A-GSTIN' } })).expect(400);
    await post(invoiceBody({ billTo: { name: '' } })).expect(400);
    await post(invoiceBody({ subscriptionId: foreign.id })).expect(400);
    await saPost('/businesses/00000000-0000-7000-8000-000000000000/invoices', invoiceBody()).expect(404);
    await saGet('/invoices/00000000-0000-7000-8000-000000000000').expect(404);
    expect(await prisma.businessInvoice.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });

  // ───────────── Invoices from subscription payments (owner request 2026-12-09) ─────────────

  it('generates the invoice of a subscription payment: paid, total = amount received, GST included, one per payment', async () => {
    // Without the fixture's own subscription, so the list row shows the one made here.
    const tenant = await createTenant(prisma, { subscribed: false });
    const subscription = await prisma.businessSubscription.create({ data: { businessId: tenant.businessId, plan: 'YEARLY', startDate: new Date('2091-03-15T00:00:00Z'), endDate: new Date('2092-03-14T00:00:00Z') } });
    const payment = await prisma.subscriptionPayment.create({
      data: { businessId: tenant.businessId, subscriptionId: subscription.id, amount: '12000.00', currency: 'INR', paymentDate: new Date('2091-03-15T00:00:00Z'), method: 'UPI', referenceNumber: 'UPI 991' },
    });
    const paymentBody = (overrides: object = {}) => ({
      invoiceDate: '2091-03-15',
      description: 'CloudMyHotel subscription – Yearly plan',
      issuer: { name: 'CloudMyHotel', address: 'Kochi, Kerala', gstin: '32ABCDE1234F1Z5', phone: null, email: null },
      billTo: { name: 'Green Valley Resort', address: 'Munnar', gstin: null, phone: null, email: null },
      taxMode: 'CGST_SGST',
      taxPercent: '18',
      notes: null,
      ...overrides,
    });

    // The draft: the payment, its subscription, the business, no invoice yet.
    const draft = (await saGet(`/subscription-payments/${payment.id}/invoice-draft`).expect(200)).body as PaymentInvoiceDraft;
    expect(draft).toMatchObject({ paymentId: payment.id, businessId: tenant.businessId, amount: '12000.00', paymentDate: '2091-03-15', method: 'UPI', referenceNumber: 'UPI 991', invoice: null });
    expect(draft.subscription).toMatchObject({ id: subscription.id, plan: 'YEARLY', startDate: '2091-03-15', endDate: '2092-03-14' });
    expect(draft.billTo.name).toBeTruthy();

    // Amounts come from the payment only.
    await saPost(`/subscription-payments/${payment.id}/invoice`, { ...paymentBody(), total: '1.00' }).expect(400);
    // Two clicks at the same moment: one invoice.
    const [first, second] = await Promise.all([saPost(`/subscription-payments/${payment.id}/invoice`, paymentBody()), saPost(`/subscription-payments/${payment.id}/invoice`, paymentBody())]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const invoice = (first.status === 201 ? first.body : second.body) as BusinessInvoice;
    // ₹12,000 includes 18% GST: 12000 × 18 ÷ 118 = 1830.51; before GST 10169.49.
    expect(invoice).toMatchObject({ status: 'PAID', paymentId: payment.id, subscriptionId: subscription.id, paidOn: '2091-03-15', paymentReference: 'UPI 991', subtotal: '10169.49', taxAmount: '1830.51', total: '12000.00', taxMode: 'CGST_SGST', taxPercent: '18.00' });
    expect(invoice.invoiceNumber).toMatch(/^INV-2091-\d{4}$/);
    expect(invoice.lines).toEqual([{ description: 'CloudMyHotel subscription – Yearly plan', quantity: '1.00', unitPrice: '10169.49', amount: '10169.49' }]);
    expect((await saGet(`/subscription-payments/${payment.id}/invoice-draft`).expect(200)).body.invoice).toEqual({ id: invoice.id, invoiceNumber: invoice.invoiceNumber });
    await saPost(`/subscription-payments/${payment.id}/invoice`, paymentBody()).expect(409);
    // Already paid: not marked paid again, not edited.
    await saPost(`/invoices/${invoice.id}/paid`, { paidOn: '2091-03-20' }).expect(409);
    const audit = await prisma.auditLog.findFirst({ where: { entityId: invoice.id, action: 'business_invoice.created' } });
    expect(audit?.metadata).toMatchObject({ invoiceNumber: invoice.invoiceNumber, total: '12000.00', paymentId: payment.id });

    // The subscription pages show the payment's invoice.
    const detail = (await saGet(`/subscriptions/businesses/${tenant.businessId}`).expect(200)).body as BusinessSubscriptionDetail;
    expect(detail.payments.find((p) => p.id === payment.id)?.invoice).toEqual({ id: invoice.id, invoiceNumber: invoice.invoiceNumber });
    const rows = (await saGet(`/subscriptions?search=${tenant.businessId}`).expect(200)).body as Paginated<BusinessSubscriptionRow>;
    expect(rows.items[0]?.latestPayment).toEqual({ id: payment.id, invoice: { id: invoice.id, invoiceNumber: invoice.invoiceNumber } });

    // Cancelled (with a reason), then generated again with IGST: a new number; the payment shows the new one.
    await saPost(`/invoices/${invoice.id}/cancel`, { reason: 'Wrong GST type' }).expect(200);
    expect((await saGet(`/subscription-payments/${payment.id}/invoice-draft`).expect(200)).body.invoice).toBeNull();
    const again = (await saPost(`/subscription-payments/${payment.id}/invoice`, paymentBody({ taxMode: 'IGST' })).expect(201)).body as BusinessInvoice;
    expect(again).toMatchObject({ status: 'PAID', taxMode: 'IGST', subtotal: '10169.49', taxAmount: '1830.51', total: '12000.00' });
    expect(again.invoiceNumber).not.toBe(invoice.invoiceNumber);
    const reloaded = (await saGet(`/subscriptions/businesses/${tenant.businessId}`).expect(200)).body as BusinessSubscriptionDetail;
    expect(reloaded.payments.find((p) => p.id === payment.id)?.invoice).toEqual({ id: again.id, invoiceNumber: again.invoiceNumber });
    // No GST: the whole amount.
    await saPost(`/invoices/${again.id}/cancel`, { reason: 'Customer is not GST registered' }).expect(200);
    const noGst = (await saPost(`/subscription-payments/${payment.id}/invoice`, paymentBody({ taxMode: 'NONE', taxPercent: '18' })).expect(201)).body as BusinessInvoice;
    expect(noGst).toMatchObject({ subtotal: '12000.00', taxAmount: '0.00', total: '12000.00', taxPercent: '0.00' });
    expect(await prisma.businessInvoice.count({ where: { paymentId: payment.id } })).toBe(3);
    expect(await prisma.businessInvoice.count({ where: { paymentId: payment.id, status: { not: 'CANCELLED' } } })).toBe(1);
  });

  it('refuses invoices for refunded, foreign-currency, and unknown payments, bad input, and business users', async () => {
    // Without the fixture's own subscription, so the list row shows the one made here.
    const tenant = await createTenant(prisma, { subscribed: false });
    const subscription = await prisma.businessSubscription.create({ data: { businessId: tenant.businessId, plan: 'QUARTERLY', startDate: new Date('2091-06-01T00:00:00Z'), endDate: new Date('2091-08-31T00:00:00Z') } });
    const pay = (data: object) => prisma.subscriptionPayment.create({ data: { businessId: tenant.businessId, subscriptionId: subscription.id, amount: '4000.00', currency: 'INR', paymentDate: new Date('2091-06-01T00:00:00Z'), method: 'CASH', ...data } });
    const usd = await pay({ currency: 'USD' });
    const refunded = await pay({ refundedAt: new Date(), refundReason: 'Duplicate' });
    const ok = await pay({});
    const body = { invoiceDate: '2091-06-01', description: 'Quarterly plan', issuer: { name: 'CloudMyHotel' }, billTo: { name: 'Green Valley Resort' }, taxMode: 'CGST_SGST', taxPercent: '18', notes: null };

    await saGet(`/subscription-payments/${usd.id}/invoice-draft`).expect(409);
    await saPost(`/subscription-payments/${usd.id}/invoice`, body).expect(409);
    await saGet(`/subscription-payments/${refunded.id}/invoice-draft`).expect(409);
    await saPost(`/subscription-payments/${refunded.id}/invoice`, body).expect(409);
    await saGet('/subscription-payments/00000000-0000-7000-8000-000000000000/invoice-draft').expect(404);
    await saPost('/subscription-payments/00000000-0000-7000-8000-000000000000/invoice', body).expect(404);
    await saPost(`/subscription-payments/${ok.id}/invoice`, { ...body, description: '' }).expect(400);
    await saPost(`/subscription-payments/${ok.id}/invoice`, { ...body, taxPercent: '101' }).expect(400);
    await saPost(`/subscription-payments/${ok.id}/invoice`, { ...body, invoiceDate: '2091-13-01' }).expect(400);
    await saPost(`/subscription-payments/${ok.id}/invoice`, { ...body, billTo: { name: 'Green Valley Resort', gstin: 'NOT-A-GSTIN' } }).expect(400);
    // The list row offers the latest rupee payment that was not refunded.
    const rows = (await saGet(`/subscriptions?search=${tenant.businessId}`).expect(200)).body as Paginated<BusinessSubscriptionRow>;
    expect(rows.items[0]?.latestPayment).toEqual({ id: ok.id, invoice: null });

    // Business users cannot reach it.
    const admin = await login(tenant, 'ADMIN');
    await http().get(`/api/v1/super-admin/subscription-payments/${ok.id}/invoice-draft`).set(sessionHeaders(admin)).expect(401);
    await http().post(`/api/v1/super-admin/subscription-payments/${ok.id}/invoice`).set(sessionHeaders(admin, true)).send(body).expect(401);
    expect(await prisma.businessInvoice.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });
});
