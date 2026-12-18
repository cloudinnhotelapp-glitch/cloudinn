// Integration tests for the Business Referral & Cashback Program (owner request 2026-12-12), against hotel_management_test:
// the feature hidden until allowed and limited to Admins; program settings and their checks; the referral code and the
// public link; an enquiry from the link; the new business linked when the Super Admin creates it; self, duplicate, and
// limit checks; nothing earned at registration or for an ineligible payment; the joining offer (discount on the invoice,
// or free days) and the cashback on the first eligible payment, only once; approval, rejection, manual adjustments;
// refunds; expiry; and each business seeing only its own referrals and wallet. The program is switched off at the end.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, subscriptionPlanEndDate, type BusinessDetail, type OwnReferralDashboard, type PaymentInvoiceDraft, type ReferralRecordRow, type UpdateReferralProgramRequest } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { ReferralProgramService } from '../src/referrals/referral-program.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const BASE: UpdateReferralProgramRequest = {
  enabled: true,
  cashbackType: 'FIXED',
  cashbackValue: '500.00',
  cashbackCurrency: 'INR',
  cashbackMaxAmount: null,
  offerType: 'PERCENT',
  offerValue: '10.00',
  offerCurrency: 'INR',
  minTermMonths: 12,
  eligiblePlans: ['YEARLY'],
  minPaymentAmount: '1000.00',
  requireApproval: true,
  cashbackExpiryDays: 30,
  maxReferralsPerBusiness: 3,
  referralValidityDays: 60,
};

describe('Business Referral & Cashback Program (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let service: ReferralProgramService;
  let sa: SessionCookies;
  let referrer: TestTenant;
  let other: TestTenant;
  let code = '';

  const http = () => request(app.getHttpServer());
  const saGet = (path: string) => http().get(`/api/v1/super-admin${path}`).set(sessionHeaders(sa));
  const saSend = (method: 'post' | 'put', path: string, body: object = {}) => http()[method](`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);

  async function adminSession(tenant: TestTenant): Promise<SessionCookies> {
    const user = tenant.users.ADMIN;
    const response = await http().post('/api/v1/auth/login').send({ role: 'ADMIN', email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (!response.body.activeLocationId) await http().post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: tenant.locations[0]!.id }).expect(200);
    return session;
  }

  async function dashboard(tenant: TestTenant): Promise<OwnReferralDashboard> {
    const session = await adminSession(tenant);
    const response = await http().get('/api/v1/referrals').set(sessionHeaders(session));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as OwnReferralDashboard;
  }

  // Creates a business the way the Super Admin does, optionally with a referral code or from an enquiry.
  function createBusiness(extra: object = {}) {
    return saSend('post', '/businesses', { name: `Referred Hotel ${uniqueSuffix()}`, contactEmail: `owner.${uniqueSuffix()}@hotel.test`, ...extra });
  }

  // Records a subscription and its payment (INR, received by Tini).
  async function pay(businessId: string, plan: string, startDate: string, endDate: string, amount: string) {
    const response = await saSend('post', `/subscriptions/businesses/${businessId}`, {
      payment: { amount, currency: 'INR', paymentDate: day(0), method: 'BANK_TRANSFER', referenceNumber: `REF-${uniqueSuffix()}`, receivedBy: 'Tini' },
      subscription: { plan, startDate, endDate, status: 'ACTIVE', addedBy: 'Tini' },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { subscriptionId: string; paymentId: string };
  }

  async function referralOf(businessId: string) {
    return prisma.businessReferral.findUniqueOrThrow({ where: { referredBusinessId: businessId }, include: { cashback: true } });
  }

  async function wallet(businessId: string) {
    return prisma.referralWallet.findUnique({ where: { businessId_currency: { businessId, currency: 'INR' } } });
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    service = app.get(ReferralProgramService);
    const admin = await createSuperAdmin(prisma, false);
    const response = await http().post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    referrer = await createTenant(prisma);
    other = await createTenant(prisma);
    await prisma.business.update({ where: { id: referrer.businessId }, data: { contactEmail: `referrer.${uniqueSuffix()}@hotel.test`, contactPhone: '+91 98765 43210' } });
  });

  afterAll(async () => {
    await prisma.referralProgramSettings.update({ where: { id: 1 }, data: { enabled: false } });
    await app.close();
  });

  // Proves Refer & Earn is hidden until the Super Admin allows it for the business, and only Admins use it.
  it('keeps Refer & Earn hidden until allowed, for Admins only', async () => {
    await prisma.referralProgramSettings.update({ where: { id: 1 }, data: { enabled: false } });
    const session = await adminSession(referrer);
    expect((await http().get('/api/v1/referrals').set(sessionHeaders(session))).status).toBe(403);
    await prisma.business.updateMany({ where: { id: { in: [referrer.businessId, other.businessId] } }, data: { enabledFeatures: ['referrals'] } });
    const off = await dashboard(referrer);
    expect(off).toMatchObject({ programEnabled: false, code: null, linkPath: null, unavailableReason: 'The referral program is not running at the moment.' });
    const manager = referrer.users.MANAGER;
    const login = await http().post('/api/v1/auth/login').send({ role: 'MANAGER', email: manager.email, password: manager.password }).expect(200);
    expect((await http().get('/api/v1/referrals').set(sessionHeaders(captureSession(login, SESSION_COOKIES.businessUser)))).status).toBe(403);
    expect((await http().get('/api/v1/super-admin/referrals/settings')).status).toBe(401);
  });

  // Proves the settings are checked, saved, and audited.
  it('lets the Super Admin configure the program', async () => {
    for (const bad of [{ cashbackType: 'PERCENT', cashbackValue: '120' }, { offerType: 'PERCENT', offerValue: '100' }, { offerType: 'FREE_DAYS', offerValue: '2.5' }, { cashbackValue: '0', offerType: 'NONE' }, { minTermMonths: 0 }, { eligiblePlans: ['WEEKLY'] }]) {
      const response = await saSend('put', '/referrals/settings', { ...BASE, ...bad });
      expect(response.status, JSON.stringify(bad)).toBe(400);
    }
    const saved = await saSend('put', '/referrals/settings', BASE);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ enabled: true, cashbackValue: '500.00', offerType: 'PERCENT', offerValue: '10.00', eligiblePlans: ['YEARLY'], requireApproval: true });
    expect(await prisma.auditLog.count({ where: { action: 'referral_program.updated', createdAt: { gte: new Date(Date.now() - 60_000) } } })).toBeGreaterThan(0);
  });

  // Proves a business with an active subscription gets one stable code, and the public link shows it.
  it('gives the business a referral code and link', async () => {
    const first = await dashboard(referrer);
    expect(first.code).toMatch(/^[A-Z2-9]{8}$/);
    code = first.code!;
    expect(first.linkPath).toBe(`/home?ref=${code}`);
    expect(first.offerText).toBe('10% off the first subscription');
    expect(first.cashbackText).toBe('INR 500.00 cashback');
    expect((await dashboard(referrer)).code).toBe(code);
    const info = await http().get(`/api/v1/public/referrals/${code.toLowerCase()}`).expect(200);
    expect(info.body).toMatchObject({ code, valid: true, offerText: '10% off the first subscription' });
    expect(info.body.referrerName).toMatch(/^Test Hotel/);
    expect((await http().get('/api/v1/public/referrals/NOPE1234').expect(200)).body).toMatchObject({ valid: false, referrerName: null });
    // A business without an active subscription gets no code.
    const fresh = await createTenant(prisma, { subscribed: false });
    expect(await service.ensureCode(fresh.businessId)).toBeNull();
  });

  let referredId = '';
  // Proves an enquiry from the link keeps the code, and the business created from it is linked (registration earns nothing).
  it('links the business created from a referred enquiry', async () => {
    const hotel = `Lead Hotel ${uniqueSuffix()}`;
    await http().post('/api/v1/public/sales-leads').send({ contactName: 'Asha Rao', businessName: hotel, phone: '+91 90000 11111', referralCode: code }).expect(201);
    await http().post('/api/v1/public/sales-leads').send({ contactName: 'Bad Code', businessName: `${hotel} B`, phone: '+91 90000 22222', referralCode: 'ZZZZ9999' }).expect(201);
    const leads = (await saGet(`/sales-leads?search=${encodeURIComponent(hotel)}`).expect(200)).body.items as { id: string; businessName: string; referral: { code: string; referrerName: string } | null }[];
    const lead = leads.find((row) => row.businessName === hotel)!;
    expect(lead.referral).toMatchObject({ code });
    expect(leads.find((row) => row.businessName === `${hotel} B`)!.referral).toBeNull();

    const created = await createBusiness({ name: hotel, salesLeadId: lead.id });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    referredId = (created.body as BusinessDetail).id;
    const referral = await referralOf(referredId);
    expect(referral).toMatchObject({ status: 'PENDING', code, referrerBusinessId: referrer.businessId, salesLeadId: lead.id, cashback: null });
    expect(referral.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * 86_400_000);
    const badge = (await saGet(`/referrals/businesses/${referredId}`).expect(200)).body.referral;
    expect(badge).toMatchObject({ status: 'PENDING', code, offer: { type: 'PERCENT', text: '10% off the first subscription' }, conditions: { eligiblePlans: ['YEARLY'], minTermMonths: 12 } });
    expect(await wallet(referrer.businessId)).toBeNull();
  });

  // Proves self-referrals, a second code, an invalid code, and a business that already paid are refused.
  it('refuses self, duplicate, and invalid referrals', async () => {
    const own = await saSend('post', `/referrals/businesses/${referrer.businessId}`, { code });
    expect(own.status).toBe(400);
    expect(own.body.message.join(' ')).toMatch(/its own referral code/);
    const before = await prisma.business.count();
    const sameEmail = await createBusiness({ referralCode: code, contactEmail: (await prisma.business.findUniqueOrThrow({ where: { id: referrer.businessId } })).contactEmail!.toUpperCase() });
    expect(sameEmail.status).toBe(400);
    expect(sameEmail.body.message.join(' ')).toMatch(/same email or phone/);
    const samePhone = await createBusiness({ referralCode: code, contactPhone: '098765 43210' });
    expect(samePhone.status).toBe(400);
    const invalid = await createBusiness({ referralCode: 'ZZZZ9999' });
    expect(invalid.status).toBe(400);
    expect(await prisma.business.count()).toBe(before);
    const again = await saSend('post', `/referrals/businesses/${referredId}`, { code });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/already referred/);
    // A business that already has a subscription payment is not new.
    const paid = await saSend('post', `/referrals/businesses/${other.businessId}`, { code });
    expect(paid.status).toBe(409);
    expect(paid.body.message).toMatch(/without a subscription payment/);
  });

  let qualifying = { subscriptionId: '', paymentId: '' };
  // Proves an ineligible payment earns nothing, and the first eligible one applies the offer and makes the cashback, once.
  it('rewards only the first eligible payment', async () => {
    await pay(referredId, 'MONTHLY', day(0), day(29), '2000.00');
    expect(await referralOf(referredId)).toMatchObject({ status: 'PENDING', cashback: null });
    expect(await prisma.auditLog.count({ where: { action: 'business_referral.payment_not_eligible', businessId: referredId } })).toBe(1);

    const start = day(30);
    qualifying = await pay(referredId, 'YEARLY', start, subscriptionPlanEndDate('YEARLY', start, 1)!, '9000.00');
    const referral = await referralOf(referredId);
    expect(referral).toMatchObject({ status: 'SUCCESSFUL', qualifyingPaymentId: qualifying.paymentId, offerType: 'PERCENT', offerCurrency: 'INR' });
    expect(referral.offerDiscount!.toFixed(2)).toBe('1000.00');
    expect(referral.cashback).toMatchObject({ status: 'PENDING_APPROVAL', currency: 'INR', businessId: referrer.businessId });
    expect(referral.cashback!.amount.toFixed(2)).toBe('500.00');
    expect((await wallet(referrer.businessId))!.pending.toFixed(2)).toBe('500.00');

    // A later payment earns nothing more.
    const later = day(30 + 400);
    await pay(referredId, 'YEARLY', later, subscriptionPlanEndDate('YEARLY', later, 1)!, '9000.00');
    expect(await prisma.referralCashback.count({ where: { referralId: referral.id } })).toBe(1);
    expect((await wallet(referrer.businessId))!.pending.toFixed(2)).toBe('500.00');
  });

  // Proves the invoice of the qualifying payment shows the price before the offer and the discount, totalling the payment.
  it('shows the joining offer on the invoice', async () => {
    const draft = (await saGet(`/subscription-payments/${qualifying.paymentId}/invoice-draft`).expect(200)).body as PaymentInvoiceDraft;
    expect(draft.referralDiscount).toEqual({ amount: '1000.00', code });
    const issuer = { name: 'CloudMyHotel Technologies', address: 'Kochi', gstin: null, phone: null, email: null };
    const response = await saSend('post', `/subscription-payments/${qualifying.paymentId}/invoice`, { invoiceDate: day(0), description: 'CloudMyHotel Yearly subscription', issuer, billTo: draft.billTo, taxMode: 'CGST_SGST', taxPercent: '18', notes: null });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const invoice = response.body as { total: string; subtotal: string; lines: { description: string; amount: string }[] };
    expect(invoice.total).toBe('9000.00');
    expect(invoice.lines).toHaveLength(2);
    expect(invoice.lines[1]!.description).toBe(`Referral joining offer (code ${code})`);
    expect(Number(invoice.lines[1]!.amount)).toBeLessThan(0);
    expect((Number(invoice.lines[0]!.amount) + Number(invoice.lines[1]!.amount)).toFixed(2)).toBe(invoice.subtotal);
  });

  // Proves approval credits the wallet, the business sees its referrals and history, and adjustments are checked and audited.
  it('approves cashback and adjusts the wallet', async () => {
    const referral = await referralOf(referredId);
    const approved = await saSend('post', `/referrals/cashback/${referral.cashback!.id}/approve`);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((approved.body as ReferralRecordRow).cashback).toMatchObject({ status: 'CREDITED' });
    expect((await saSend('post', `/referrals/cashback/${referral.cashback!.id}/approve`)).status).toBe(409);
    const credited = (await wallet(referrer.businessId))!;
    expect([credited.available.toFixed(2), credited.pending.toFixed(2), credited.totalEarned.toFixed(2)]).toEqual(['500.00', '0.00', '500.00']);

    const mine = await dashboard(referrer);
    expect(mine.totals).toEqual({ referrals: 1, pending: 0, successful: 1 });
    expect(mine.wallets[0]).toMatchObject({ currency: 'INR', available: '500.00' });
    expect(mine.referrals[0]).toMatchObject({ status: 'SUCCESSFUL', subscriptionStatus: 'ACTIVE', cashback: { status: 'CREDITED', amount: '500.00' } });
    expect(mine.transactions.map((row) => row.type)).toEqual(['CASHBACK_CREDITED', 'CASHBACK_PENDING']);
    // Another business sees only its own (empty) referrals and wallet.
    const theirs = await dashboard(other);
    expect(theirs).toMatchObject({ totals: { referrals: 0, pending: 0, successful: 0 }, wallets: [], referrals: [], transactions: [] });
    expect(theirs.code).not.toBe(code);

    expect((await saSend('post', `/referrals/wallets/${referrer.businessId}/adjustments`, { type: 'ADJUSTMENT_DEBIT', currency: 'INR', amount: '900', reason: 'Too much' })).status).toBe(409);
    expect((await saSend('post', `/referrals/wallets/${referrer.businessId}/adjustments`, { type: 'REDEEMED', currency: 'INR', amount: '0', reason: 'Nothing' })).status).toBe(400);
    const used = await saSend('post', `/referrals/wallets/${referrer.businessId}/adjustments`, { type: 'REDEEMED', currency: 'INR', amount: '200', reason: 'Used for the renewal' });
    expect(used.status, JSON.stringify(used.body)).toBe(201);
    expect(used.body).toMatchObject({ available: '300.00', totalUsed: '200.00', code });
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: 'referral_wallet.adjusted', businessId: referrer.businessId } });
    expect(entry.metadata).toMatchObject({ type: 'REDEEMED', amount: '200.00', reason: 'Used for the renewal' });
    const history = (await saGet(`/referrals/wallets/${referrer.businessId}/transactions`).expect(200)).body;
    expect(history.items[0]).toMatchObject({ type: 'REDEEMED', amount: '-200.00', balanceAfter: '300.00' });
  });

  // Proves a refund of the qualifying payment reverses credited cashback and closes the referral for good.
  it('reverses the cashback when the qualifying payment is refunded', async () => {
    expect((await saSend('post', `/subscriptions/payments/${qualifying.paymentId}/refund`, { reason: 'Customer cancelled' })).status).toBe(200);
    const referral = await referralOf(referredId);
    expect(referral).toMatchObject({ status: 'CANCELLED', closedReason: 'Payment refunded: Customer cancelled', cashback: { status: 'REVERSED' } });
    const after = (await wallet(referrer.businessId))!;
    expect([after.available.toFixed(2), after.totalEarned.toFixed(2)]).toEqual(['-200.00', '0.00']);
  });

  // Proves free days extend the subscription, cashback without approval is credited at once (capped), and a refund of a
  // waiting cashback removes it from pending.
  it('gives free days and credits capped cashback at once', async () => {
    await saSend('put', '/referrals/settings', { ...BASE, cashbackType: 'PERCENT', cashbackValue: '10', cashbackMaxAmount: '400', offerType: 'FREE_DAYS', offerValue: '30', requireApproval: false }).expect(200);
    const business = (await createBusiness({ referralCode: code }).expect(201)).body as BusinessDetail;
    const start = day(0);
    const end = subscriptionPlanEndDate('YEARLY', start, 1)!;
    const paid = await pay(business.id, 'YEARLY', start, end, '6000.00');
    const referral = await referralOf(business.id);
    expect(referral).toMatchObject({ status: 'SUCCESSFUL', offerType: 'FREE_DAYS', offerFreeDays: 30, offerDiscount: null, cashback: { status: 'CREDITED' } });
    expect(referral.cashback!.amount.toFixed(2)).toBe('400.00');
    expect(referral.cashback!.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    const subscription = await prisma.businessSubscription.findUniqueOrThrow({ where: { id: paid.subscriptionId } });
    expect(subscription.endDate.toISOString().slice(0, 10)).toBe(new Date(Date.parse(`${end}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10));
    expect((await wallet(referrer.businessId))!.available.toFixed(2)).toBe('200.00');

    // Waiting cashback refunded: removed from pending.
    await saSend('put', '/referrals/settings', BASE).expect(200);
    const third = (await createBusiness({ referralCode: code }).expect(201)).body as BusinessDetail;
    const s3 = day(0);
    const p3 = await pay(third.id, 'YEARLY', s3, subscriptionPlanEndDate('YEARLY', s3, 1)!, '9000.00');
    expect((await wallet(referrer.businessId))!.pending.toFixed(2)).toBe('500.00');
    await saSend('post', `/subscriptions/payments/${p3.paymentId}/refund`, { reason: 'Duplicate payment' }).expect(200);
    expect(await referralOf(third.id)).toMatchObject({ status: 'CANCELLED', cashback: { status: 'REVERSED' } });
    expect((await wallet(referrer.businessId))!.pending.toFixed(2)).toBe('0.00');
  });

  // Proves the referral limit, rejection of a pending referral and of waiting cashback, and the status filters.
  it('applies the limit and lets the Super Admin reject', async () => {
    // Three referrals so far (none rejected): the limit of 3 is reached.
    const over = await createBusiness({ referralCode: code });
    expect(over.status).toBe(409);
    expect(over.body.message).toMatch(/limit of 3 referrals/);
    await saSend('put', '/referrals/settings', { ...BASE, maxReferralsPerBusiness: null }).expect(200);
    const pending = (await createBusiness({ referralCode: code }).expect(201)).body as BusinessDetail;
    const referral = await referralOf(pending.id);
    expect((await saSend('post', `/referrals/${referral.id}/reject`, { reason: 'x' })).status).toBe(400);
    const rejected = await saSend('post', `/referrals/${referral.id}/reject`, { reason: 'Same owner as the referrer' });
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ status: 'REJECTED', closedReason: 'Same owner as the referrer' });
    // A rejected referral earns nothing later.
    const start = day(0);
    await pay(pending.id, 'YEARLY', start, subscriptionPlanEndDate('YEARLY', start, 1)!, '9000.00');
    expect(await referralOf(pending.id)).toMatchObject({ status: 'REJECTED', cashback: null });

    // Waiting cashback rejected.
    const fifth = (await createBusiness({ referralCode: code }).expect(201)).body as BusinessDetail;
    await pay(fifth.id, 'YEARLY', start, subscriptionPlanEndDate('YEARLY', start, 1)!, '9000.00');
    const waiting = await referralOf(fifth.id);
    const list = (await saGet(`/referrals?cashback=WAITING&search=${code}`).expect(200)).body;
    expect(list.items.map((row: ReferralRecordRow) => row.id)).toContain(waiting.id);
    expect(list.summary.cashbackWaiting).toBeGreaterThan(0);
    const no = await saSend('post', `/referrals/cashback/${waiting.cashback!.id}/reject`, { reason: 'Payment not confirmed' });
    expect(no.body).toMatchObject({ cashback: { status: 'REJECTED', reason: 'Payment not confirmed' } });
    const filtered = (await saGet(`/referrals?status=REJECTED&search=${code}`).expect(200)).body.items as ReferralRecordRow[];
    expect(filtered.map((row) => row.id)).toEqual([referral.id]);
  });

  // Proves pending referrals past their deadline and unused credited cashback past its expiry date expire.
  it('expires late referrals and old cashback', async () => {
    const late = (await createBusiness({ referralCode: code }).expect(201)).body as BusinessDetail;
    await prisma.businessReferral.update({ where: { referredBusinessId: late.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await saSend('put', '/referrals/settings', { ...BASE, maxReferralsPerBusiness: null, requireApproval: false }).expect(200);
    const fresh = (await createBusiness({ referralCode: code }).expect(201)).body as BusinessDetail;
    const start = day(0);
    await pay(fresh.id, 'YEARLY', start, subscriptionPlanEndDate('YEARLY', start, 1)!, '9000.00');
    const credited = await referralOf(fresh.id);
    expect(credited.cashback).toMatchObject({ status: 'CREDITED' });
    const before = (await wallet(referrer.businessId))!;
    await prisma.referralCashback.update({ where: { id: credited.cashback!.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

    const done = await service.expireDue();
    expect(done.referrals).toBeGreaterThanOrEqual(1);
    expect(done.cashback).toBeGreaterThanOrEqual(1);
    expect(await referralOf(late.id)).toMatchObject({ status: 'EXPIRED' });
    expect(await referralOf(fresh.id)).toMatchObject({ cashback: { status: 'EXPIRED' } });
    const after = (await wallet(referrer.businessId))!;
    expect(after.available.toFixed(2)).toBe(before.available.sub(500).toFixed(2));
    expect(after.totalExpired.toFixed(2)).toBe(before.totalExpired.add(500).toFixed(2));
    // A payment after the deadline does not revive an expired referral.
    await pay(late.id, 'YEARLY', start, subscriptionPlanEndDate('YEARLY', start, 1)!, '9000.00');
    expect(await referralOf(late.id)).toMatchObject({ status: 'EXPIRED', cashback: null });
  });

  // Proves the database refuses self-referrals and a second referral of the same business.
  it('guards referrals in the database', async () => {
    const codeRow = await prisma.businessReferralCode.findUniqueOrThrow({ where: { businessId: referrer.businessId } });
    await expect(prisma.businessReferral.create({ data: { codeId: codeRow.id, code, referrerBusinessId: referrer.businessId, referredBusinessId: referrer.businessId } })).rejects.toThrow();
    await expect(prisma.businessReferral.create({ data: { codeId: codeRow.id, code, referrerBusinessId: referrer.businessId, referredBusinessId: referredId } })).rejects.toThrow();
    await expect(prisma.businessReferralCode.create({ data: { businessId: other.businessId, code: 'bad code' } })).rejects.toThrow();
  });

  // Proves nothing can be linked while the program is off.
  it('refuses new referrals while the program is off', async () => {
    await saSend('put', '/referrals/settings', { ...BASE, enabled: false }).expect(200);
    const response = await createBusiness({ referralCode: code });
    expect(response.status).toBe(400);
    expect(response.body.message.join(' ')).toMatch(/switched off/);
    expect((await http().get(`/api/v1/public/referrals/${code}`).expect(200)).body.valid).toBe(false);
  });
});
