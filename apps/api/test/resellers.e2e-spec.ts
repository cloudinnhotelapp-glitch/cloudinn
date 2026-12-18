// Integration tests for Reseller Management (owner request 2026-12-07): coupons and their limits, the public referral form
// (Pending Review, duplicates, no business account created), Super Admin review and reseller accounts, separate reseller
// sign-in (no access to the console or the hotel app, and the other way round), commissions on subscription payments
// (fixed or percentage, first or every payment, no duplicates, cancelled or reversed on refund, kept per currency), the
// wallet ledger, and withdrawals (balance checks, concurrent requests, reject, pay). Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  type BusinessLocationSubscriptions,
  type CurrentSubscriptionPricing,
  resellerCommissionAmount,
  SESSION_COOKIES,
  type Paginated,
  type ResellerAccountDetail,
  type ResellerApplicationDetail,
  type ResellerAccountRow,
  type ResellerApplicationRow,
  type ResellerCommissionRow,
  type ResellerCouponCheck,
  type ResellerCouponView,
  type ResellerDashboard,
  type ResellerNotificationFeed,
  type ResellerOwnReferral,
  type ResellerPricing,
  type ResellerTransactionRow,
  type ResellerWalletView,
  type ResellerWithdrawalRow,
  type SuperAdminResellerDashboard,
} from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, randomPassword, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { useLocationPricing } from './support/location-pricing.js';
import { createTestApp } from './support/test-app.js';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const code = (prefix: string) => `${prefix}${uniqueSuffix()}`.toUpperCase().replace(/[^A-Z0-9]/g, '');

// Up to 12 rooms for INR 12,000 a year; INR 900 for each room above 12.
const PRICING = { currency: 'INR', billingPeriod: 'YEARLY', packageRooms: 12, packagePrice: '12000', extraRoomPrice: '900' };

describe('Reseller Management (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  // Each recorded payment gets its own future period, so the subscriptions never overlap.
  let period = 0;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    // The landing page pricing (owner request 2026-12-07), and the price per location referrals are quoted from (2026-12-11).
    await saPatch('/pricing', PRICING).expect(200);
    await useLocationPricing(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const saGet = (path: string) => http().get(`/api/v1/super-admin/resellers${path}`).set(sessionHeaders(sa));
  const saPost = (path: string, body: object = {}) => http().post(`/api/v1/super-admin/resellers${path}`).set(sessionHeaders(sa, true)).send(body);
  const saPatch = (path: string, body: object = {}) => http().patch(`/api/v1/super-admin/resellers${path}`).set(sessionHeaders(sa, true)).send(body);
  const rGet = (session: SessionCookies, path: string) => http().get(`/api/v1/reseller${path}`).set(sessionHeaders(session));
  const rPost = (session: SessionCookies, path: string, body: object = {}) => http().post(`/api/v1/reseller${path}`).set(sessionHeaders(session, true)).send(body);

  function couponBody(overrides: Record<string, unknown> = {}) {
    return { name: 'Partner coupon', code: code('CP'), description: null, commissionType: 'PERCENTAGE', commissionValue: '10', fixedCurrency: null, commissionBasis: 'EVERY_PAYMENT', startDate: day(0), expiryDate: null, maxUsage: null, status: 'ACTIVE', ...overrides };
  }

  async function createCoupon(overrides: Record<string, unknown> = {}): Promise<ResellerCouponView> {
    const response = await saPost('/coupons', couponBody(overrides)).expect(201);
    return response.body as ResellerCouponView;
  }

  function application(couponCode: string, overrides: Record<string, unknown> = {}) {
    const suffix = uniqueSuffix();
    return { couponCode, businessName: `Referred Hotel ${suffix}`, contactName: 'Anil Kumar', email: `owner.${suffix}@hotel.test`, phone: '+91 98470 11111', country: 'India', city: `Kochi ${suffix}`, address: 'MG Road, Kochi', remarks: null, locations: [{ name: 'Main building', rooms: 10 }], quotedAmount: '12000.00', ...overrides };
  }

  async function submit(couponCode: string, overrides: Record<string, unknown> = {}): Promise<string> {
    const response = await http().post('/api/v1/public/reseller-applications').send(application(couponCode, overrides)).expect(201);
    expect(response.body.status).toBe('PENDING_REVIEW');
    return response.body.id as string;
  }

  // A reseller account made the real way: referral → approve → account with the Super Admin's password → sign in.
  async function createReseller(couponCode: string): Promise<{ id: string; username: string; password: string; session: SessionCookies; applicationId: string }> {
    const applicationId = await submit(couponCode);
    await saPost(`/applications/${applicationId}/approve`, { internalRemarks: 'Known partner' }).expect(200);
    const username = `res.${uniqueSuffix()}`;
    const password = randomPassword();
    const created = await saPost(`/applications/${applicationId}/account`, { name: 'Reseller Partner', email: `${username}@reseller.test`, phone: null, username, status: 'ACTIVE', password }).expect(201);
    const login = await http().post('/api/v1/reseller/auth/login').send({ login: username, password }).expect(200);
    const session = captureSession(login, SESSION_COOKIES.reseller);
    return { id: (created.body as ResellerAccountDetail).id, username, password, session, applicationId };
  }

  // Links a fresh approved public referral to an existing business for the reseller, so its business-wide payments earn
  // commission. (A referral sent from the reseller app now creates its own business when approved, owner request
  // 2026-12-11; linking an existing business stays for public referrals whose reseller is chosen at link time.)
  async function referBusiness(reseller: { id: string }, couponCode: string, tenant: TestTenant): Promise<void> {
    const id = await submit(couponCode);
    await saPost(`/applications/${id}/approve`).expect(200);
    await saPost(`/applications/${id}/link`, { businessId: tenant.businessId, resellerId: reseller.id }).expect(200);
  }

  // Records a subscription payment through the existing Super Admin flow; returns the payment ID.
  async function pay(businessId: string, amount: string, currency: string): Promise<string> {
    period += 1;
    const start = day(400 + period * 20);
    const response = await http()
      .post(`/api/v1/super-admin/subscriptions/businesses/${businessId}`)
      .set(sessionHeaders(sa, true))
      .send({
        payment: { amount, currency, paymentDate: day(0), method: 'BANK_TRANSFER', referenceNumber: `TXN-${uniqueSuffix()}`, notes: null, receivedBy: 'Tini' },
        subscription: { plan: 'CUSTOM', startDate: start, endDate: day(400 + period * 20 + 10), status: 'PENDING', addedBy: 'Ziyad' },
      })
      .expect(201);
    return response.body.paymentId as string;
  }

  // Records the payment of every location of a business that waits for payment (amounts from the server).
  async function payLocations(businessId: string): Promise<string[]> {
    const view = (await http().get(`/api/v1/super-admin/subscriptions/${businessId}/locations`).set(sessionHeaders(sa)).expect(200)).body as BusinessLocationSubscriptions;
    const subscriptionIds = view.locations.filter((l) => l.current?.status === 'PENDING').map((l) => l.current!.id);
    const paid = await http().post(`/api/v1/super-admin/subscriptions/${businessId}/locations/payments`).set(sessionHeaders(sa, true)).send({ subscriptionIds, paymentDate: day(0), method: 'UPI', referenceNumber: `UPI-${uniqueSuffix()}`, receivedBy: 'Tini' }).expect(201);
    return paid.body.paymentIds as string[];
  }

  const refund = (paymentId: string, reason = 'Customer cancelled') => http().post(`/api/v1/super-admin/subscriptions/payments/${paymentId}/refund`).set(sessionHeaders(sa, true)).send({ reason });

  async function wallet(session: SessionCookies, currency: string): Promise<ResellerWalletView | undefined> {
    const response = await rGet(session, '/wallets').expect(200);
    return (response.body as ResellerWalletView[]).find((w) => w.currency === currency);
  }

  async function commissionsOf(resellerId: string): Promise<ResellerCommissionRow[]> {
    const response = await saGet(`/commissions?resellerId=${resellerId}&pageSize=100`).expect(200);
    return (response.body as Paginated<ResellerCommissionRow>).items;
  }

  it('calculates commissions in cents, rounding half up', () => {
    expect(resellerCommissionAmount('PERCENTAGE', '10', '2500.00')).toBe('250.00');
    expect(resellerCommissionAmount('PERCENTAGE', '12.5', '999.99')).toBe('125.00');
    expect(resellerCommissionAmount('PERCENTAGE', '7.5', '0.10')).toBe('0.01');
    expect(resellerCommissionAmount('FIXED', '500', '12.00')).toBe('500.00');
  });

  it('creates coupons with checked rules, and refuses expired, inactive, future, used-up, and unknown codes', async () => {
    // Rules are checked.
    await saPost('/coupons', couponBody({ commissionType: 'FIXED', fixedCurrency: null })).expect(400);
    await saPost('/coupons', couponBody({ commissionValue: '150' })).expect(400);
    await saPost('/coupons', couponBody({ startDate: day(5), expiryDate: day(1) })).expect(400);
    const coupon = await createCoupon();
    await saPost('/coupons', couponBody({ code: coupon.code })).expect(409);
    // Lower-case codes are stored upper-case.
    const lower = await createCoupon({ code: code('lc').toLowerCase() });
    expect(lower.code).toBe(lower.code.toUpperCase());

    const check = async (value: string) => (await http().get(`/api/v1/public/reseller-coupons/${encodeURIComponent(value)}`).expect(200)).body as ResellerCouponCheck;
    expect((await check(coupon.code.toLowerCase())).valid).toBe(true);
    expect(await check('NOPE-NOT-A-CODE')).toMatchObject({ valid: false, reason: 'This coupon code is not valid.' });

    const inactive = await createCoupon({ status: 'INACTIVE' });
    expect(await check(inactive.code)).toMatchObject({ valid: false, reason: 'This coupon is no longer active.' });
    const expired = await createCoupon({ startDate: day(-10), expiryDate: day(-1) });
    expect(await check(expired.code)).toMatchObject({ valid: false, reason: 'This coupon has expired.' });
    const future = await createCoupon({ startDate: day(3) });
    expect((await check(future.code)).valid).toBe(false);

    // Max usage: one referral uses it up; a rejected referral frees the slot again.
    const once = await createCoupon({ maxUsage: 1 });
    const first = await submit(once.code);
    expect(await check(once.code)).toMatchObject({ valid: false, reason: 'This coupon has reached its usage limit.' });
    await http().post('/api/v1/public/reseller-applications').send(application(once.code)).expect(400);
    await saPost(`/applications/${first}/reject`, { reason: 'Not a hotel' }).expect(200);
    expect((await check(once.code)).valid).toBe(true);

    // Submitting with an unusable coupon is refused.
    for (const bad of [inactive.code, expired.code, future.code, 'NOPE-NOT-A-CODE']) {
      await http().post('/api/v1/public/reseller-applications').send(application(bad)).expect(400);
    }

    // Deactivating and editing are audited; the code cannot change once used.
    await saPatch(`/coupons/${once.id}`, couponBody({ code: code('NEW'), maxUsage: 1 })).expect(409);
    const edited = await saPatch(`/coupons/${once.id}`, couponBody({ code: once.code, status: 'INACTIVE', maxUsage: 1 })).expect(200);
    expect(edited.body.status).toBe('INACTIVE');
    expect(await prisma.auditLog.count({ where: { entityType: 'ResellerCoupon', entityId: once.id } })).toBe(2);
    const listed = (await saGet(`/coupons?search=${coupon.code}`).expect(200)).body as Paginated<ResellerCouponView>;
    expect(listed.items.map((c) => c.id)).toEqual([coupon.id]);
  });

  it('quotes locations × the price per location in force, shows the commission, and refuses a total that is out of date', async () => {
    // The landing page settings (bulk package prices, contact phone) keep their own pricing record; only the Super Admin changes it.
    await http().patch('/api/v1/super-admin/resellers/pricing').send(PRICING).expect(401);
    await saPatch('/pricing', { ...PRICING, packagePrice: '0' }).expect(400);
    await saPatch('/pricing', { ...PRICING, packageRooms: 0 }).expect(400);
    await saPatch('/pricing', { ...PRICING, billingPeriod: 'CUSTOM' }).expect(400);
    await saPatch('/pricing', { ...PRICING, packagePrice: '13000' }).expect(200);
    await saPatch('/pricing', PRICING).expect(200);
    const audits = await prisma.auditLog.findMany({ where: { action: 'reseller_pricing.updated' }, orderBy: { createdAt: 'desc' }, take: 2 });
    expect(audits[1]!.metadata).toMatchObject({ after: { packagePrice: '13000.00' } });

    // Everyone who fills the form can read the prices in force (owner request 2026-12-11: price per location).
    const current = (await http().get('/api/v1/public/subscription-pricing').expect(200)).body as CurrentSubscriptionPricing;
    expect(current.settings).toMatchObject({ currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'NONE', taxPercent: '0.00' });
    expect(current.plans.find((p) => p.plan === 'YEARLY')).toMatchObject({ pricePerLocation: '12000.00', renewalPricePerLocation: '10000.00' });

    // The coupon check tells the commission rule, so the form can show the commission.
    const percent = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '10' });
    const check = (await http().get(`/api/v1/public/reseller-coupons/${percent.code}`).expect(200)).body as ResellerCouponCheck;
    expect(check.commission).toEqual({ commissionType: 'PERCENTAGE', commissionValue: '10.00', fixedCurrency: null, commissionBasis: 'EVERY_PAYMENT', renewalCommissionValue: null });

    // Two locations × 12,000 = 24,000; commission 10% = 2,400. Room counts no longer change the price.
    const locations = [{ name: 'Kochi', rooms: 14 }, { name: 'Munnar', rooms: 6 }];
    // A room-based total (13,800 + 12,000 = 25,800) is not the price.
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations, quotedAmount: '25800.00' })).expect(409);
    const id = (await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations, quotedAmount: '24000' })).expect(201)).body.id as string;
    const detail = (await saGet(`/applications/${id}`).expect(200)).body as ResellerApplicationDetail;
    expect(detail.locations).toEqual(locations);
    expect(detail.totalRooms).toBe(20);
    expect(detail.quote).toMatchObject({ basis: 'PER_LOCATION', currency: 'INR', plan: 'YEARLY', locations: 2, pricePerLocation: '12000.00', subtotal: '24000.00', taxAmount: '0.00', total: '24000.00', commission: { amount: '2400.00', currency: 'INR' } });
    expect(detail.history.find((h) => h.action === 'reseller_application.submitted')).toBeDefined();
    // Room counts are optional now.
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations: [{ name: 'Kovalam' }, { name: 'Varkala' }], quotedAmount: '24000.00' })).expect(201);

    // A fixed commission is its own amount and currency, per location.
    const fixed = await createCoupon({ commissionType: 'FIXED', commissionValue: '2500', fixedCurrency: 'INR', commissionBasis: 'FIRST_PAYMENT' });
    const small = (await http().post('/api/v1/public/reseller-applications').send(application(fixed.code, { locations: [{ name: 'Alleppey', rooms: 12 }], quotedAmount: '12000' })).expect(201)).body.id as string;
    expect(((await saGet(`/applications/${small}`).expect(200)).body as ResellerApplicationDetail).quote).toMatchObject({ total: '12000.00', commission: { amount: '2500.00', currency: 'INR' } });

    // Locations are required, with different names; a room count, when given, is a whole number of at least 1.
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations: [] })).expect(400);
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations: [{ name: 'Kochi', rooms: 0 }] })).expect(400);
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations: [{ name: 'Kochi', rooms: 2.5 }] })).expect(400);
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations: undefined })).expect(400);
    await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { locations: [{ name: 'Kochi' }, { name: 'kochi' }], quotedAmount: '24000' })).expect(400);

    // A price change: a total shown before it is refused, so what was shown is what is saved.
    await useLocationPricing(prisma, { price: '13000.00' });
    try {
      await http().post('/api/v1/public/reseller-applications').send(application(percent.code)).expect(409);
      await http().post('/api/v1/public/reseller-applications').send(application(percent.code, { quotedAmount: '13000.00' })).expect(201);
    } finally {
      await useLocationPricing(prisma);
    }

    // The reseller app sees the prices too, and its own referral lists the quote.
    const reseller = await createReseller(percent.code);
    expect(((await rGet(reseller.session, '/subscription-pricing').expect(200)).body as CurrentSubscriptionPricing).plans.find((p) => p.plan === 'YEARLY')?.pricePerLocation).toBe('12000.00');
    await rPost(reseller.session, '/referrals', application(percent.code, { locations: [{ name: 'Fort Kochi', rooms: 20 }], quotedAmount: '12000' })).expect(201);
    const own = ((await rGet(reseller.session, '/referrals').expect(200)).body as Paginated<ResellerOwnReferral>).items[0]!;
    expect(own).toMatchObject({ totalRooms: 20, locations: [{ name: 'Fort Kochi', rooms: 20 }], quote: { total: '12000.00', commission: { amount: '1200.00' } } });
  });

  it('saves a public referral as Pending Review without creating any account, refuses duplicates, and records the review', async () => {
    const coupon = await createCoupon();
    const body = application(coupon.code);
    const businessesBefore = await prisma.business.count();
    const usersBefore = await prisma.businessUser.count();
    const response = await http().post('/api/v1/public/reseller-applications').send(body).expect(201);
    const id = response.body.id as string;
    expect(await prisma.business.count()).toBe(businessesBefore);
    expect(await prisma.businessUser.count()).toBe(usersBefore);
    expect(await prisma.reseller.count({ where: { sourceApplicationId: id } })).toBe(0);

    // The console header's bell (owner request 2026-12-07): the new referral is listed, unread, with its page; marking
    // read clears the count; only Super Admins see it.
    let feed = (await saGet('/notifications').expect(200)).body as ResellerNotificationFeed;
    const notice = feed.items.find((n) => n.link === `/super-admin/resellers/applications/${id}`);
    expect(notice).toMatchObject({ title: 'New business referral', read: false });
    expect(notice!.body).toContain(body.businessName);
    expect(feed.unread).toBeGreaterThan(0);
    expect(feed.items.length).toBeLessThanOrEqual(15);
    await saPost('/notifications/read').expect(204);
    feed = (await saGet('/notifications').expect(200)).body as ResellerNotificationFeed;
    expect(feed.unread).toBe(0);
    expect(feed.items.find((n) => n.id === notice!.id)?.read).toBe(true);
    await http().get('/api/v1/super-admin/resellers/notifications').expect(401);

    // The same email, or the same business name in the same city, is a duplicate.
    const duplicate = await http().post('/api/v1/public/reseller-applications').send({ ...application(coupon.code), email: body.email.toUpperCase() }).expect(409);
    expect(duplicate.body.message).toContain('already been registered');
    await http().post('/api/v1/public/reseller-applications').send({ ...application(coupon.code), businessName: body.businessName.toUpperCase(), city: body.city }).expect(409);
    // A business that already uses CloudMyHotel is a duplicate too.
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    const contactEmail = `existing.${uniqueSuffix()}@hotel.test`;
    await prisma.business.update({ where: { id: tenant.businessId }, data: { contactEmail } });
    await http().post('/api/v1/public/reseller-applications').send(application(coupon.code, { email: contactEmail })).expect(409);
    // Without city, country, and remarks (the form no longer asks for them, owner request 2026-12-07).
    const bare = { ...application(coupon.code), city: undefined, country: undefined, remarks: undefined };
    const bareId = (await http().post('/api/v1/public/reseller-applications').send(bare).expect(201)).body.id as string;
    expect(((await saGet(`/applications/${bareId}`).expect(200)).body as ResellerApplicationDetail)).toMatchObject({ city: '', country: '', remarks: null });
    // Same business name with the same phone (other formatting, other email) is a duplicate; another phone is not.
    await http().post('/api/v1/public/reseller-applications').send({ ...application(coupon.code), businessName: bare.businessName.toLowerCase(), phone: '+91-9847011111', city: undefined, country: undefined }).expect(409);
    await http().post('/api/v1/public/reseller-applications').send({ ...application(coupon.code), businessName: bare.businessName, phone: '+91 98470 22222', city: undefined, country: undefined }).expect(201);
    // Validation.
    await http().post('/api/v1/public/reseller-applications').send({ ...application(coupon.code), email: 'not-an-email', phone: 'abc' }).expect(400);

    // Review: remarks, then reject with a reason; a rejected referral cannot be approved later.
    const detail = (await saGet(`/applications/${id}`).expect(200)).body as ResellerApplicationDetail;
    expect(detail).toMatchObject({ status: 'PENDING_REVIEW', source: 'PUBLIC_FORM', couponCode: coupon.code, reseller: null, coupon: { id: coupon.id } });
    await saPatch(`/applications/${id}/remarks`, { internalRemarks: 'Called the owner' }).expect(200);
    await saPost(`/applications/${id}/reject`, {}).expect(400);
    const rejected = (await saPost(`/applications/${id}/reject`, { reason: 'Could not verify', internalRemarks: 'Called twice' }).expect(200)).body as ResellerApplicationDetail;
    expect(rejected).toMatchObject({ status: 'REJECTED', rejectionReason: 'Could not verify', internalRemarks: 'Called twice' });
    expect(rejected.reviewedAt).not.toBeNull();
    expect(rejected.history.map((h) => h.action)).toEqual(expect.arrayContaining(['reseller_application.submitted', 'reseller_application.remarks_saved', 'reseller_application.rejected']));
    await saPost(`/applications/${id}/approve`).expect(409);
    await saPost(`/applications/${id}/account`, { name: 'Someone', email: `x.${uniqueSuffix()}@r.test`, username: `x.${uniqueSuffix()}`, status: 'ACTIVE', password: randomPassword() }).expect(409);
    // After a rejection the business may be referred again.
    await submit(coupon.code, { email: body.email, businessName: body.businessName, city: body.city });

    const pending = (await saGet(`/applications?status=PENDING_REVIEW&search=${encodeURIComponent(body.businessName)}`).expect(200)).body as Paginated<{ id: string }>;
    expect(pending.items).toHaveLength(1);
  });

  it('creates the reseller account once, with the password the Super Admin sets (no forced change), and keeps reseller, console, and hotel sessions apart', async () => {
    const coupon = await createCoupon();
    const applicationId = await submit(coupon.code);
    // Not before approval.
    const username = `res.${uniqueSuffix()}`;
    const password = randomPassword();
    const account = { name: 'Priya Nair', email: `${username}@reseller.test`, phone: '+91 98470 33333', username, status: 'ACTIVE', password };
    await saPost(`/applications/${applicationId}/account`, account).expect(409);
    await saPost(`/applications/${applicationId}/approve`).expect(200);
    await saPost(`/applications/${applicationId}/account`, { ...account, username: 'Bad Name!' }).expect(400);
    // The password policy applies to the Super Admin's choice.
    for (const weak of ['short1!', 'password12345', `Priya Nair ${uniqueSuffix()}!`]) {
      await saPost(`/applications/${applicationId}/account`, { ...account, password: weak }).expect(400);
    }
    await saPost(`/applications/${applicationId}/account`, { ...account, password: undefined }).expect(400);
    const created = (await saPost(`/applications/${applicationId}/account`, account).expect(201)).body as ResellerAccountDetail;
    expect(created).toMatchObject({ username, mustChangePassword: false, status: 'ACTIVE', referrals: 1 });
    expect(JSON.stringify(created)).not.toContain(password);
    expect(await prisma.reseller.findUniqueOrThrow({ where: { id: created.id }, select: { mustChangePassword: true } })).toEqual({ mustChangePassword: false });
    // Only once per application; email and username stay unique.
    await saPost(`/applications/${applicationId}/account`, { ...account, username: `other.${uniqueSuffix()}` }).expect(409);
    const second = await submit(coupon.code);
    await saPost(`/applications/${second}/approve`).expect(200);
    await saPost(`/applications/${second}/account`, { ...account, email: `other.${uniqueSuffix()}@r.test` }).expect(409);
    await saPost(`/applications/${second}/account`, { ...account, username: `other.${uniqueSuffix()}` }).expect(409);
    // The password hash is never returned.
    expect(JSON.stringify(created)).not.toContain('argon2');

    // Sign-in: wrong password refused; the Super Admin's password opens everything at once (no forced change).
    await http().post('/api/v1/reseller/auth/login').send({ login: username, password: 'Wrong-password-123' }).expect(401);
    const login = await http().post('/api/v1/reseller/auth/login').send({ login: account.email.toUpperCase(), password }).expect(200);
    expect(login.body).toMatchObject({ username, mustChangePassword: false });
    let session = captureSession(login, SESSION_COOKIES.reseller);
    await rGet(session, '/dashboard').expect(200);
    // Changing it later is optional; CSRF is required.
    const ownPassword = randomPassword();
    await http().post('/api/v1/reseller/auth/change-password').set(sessionHeaders(session)).send({ currentPassword: password, newPassword: ownPassword }).expect(403);
    const changed = await http().post('/api/v1/reseller/auth/change-password').set(sessionHeaders(session, true)).send({ currentPassword: password, newPassword: ownPassword }).expect(200);
    session = captureSession(changed, SESSION_COOKIES.reseller);
    const dashboard = (await rGet(session, '/dashboard').expect(200)).body as ResellerDashboard;
    expect(dashboard.referrals).toMatchObject({ total: 1, approved: 1 });
    expect(dashboard.notifications.map((n) => n.title)).toContain('Welcome to CloudMyHotel');

    // Separate authentication: the reseller cookie opens neither the console nor the hotel app, and their cookies do not open the reseller app.
    await http().get('/api/v1/super-admin/resellers/dashboard').set(sessionHeaders(session)).expect(401);
    await http().get('/api/v1/super-admin/subscriptions/summary').set(sessionHeaders(session)).expect(401);
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(401);
    await http().get('/api/v1/reseller/dashboard').set(sessionHeaders(sa)).expect(401);
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    const admin = tenant.users.ADMIN;
    const business = captureSession(await http().post('/api/v1/auth/login').send({ role: 'ADMIN', email: admin.email, password: admin.password }).expect(200), SESSION_COOKIES.businessUser);
    await http().get('/api/v1/reseller/dashboard').set(sessionHeaders(business)).expect(401);
    await http().get('/api/v1/super-admin/resellers/accounts').set(sessionHeaders(business)).expect(401);
    await http().get('/api/v1/reseller/dashboard').expect(401);

    // Profile: the reseller edits only phone, address, and payout details.
    const profile = await http().patch('/api/v1/reseller/profile').set(sessionHeaders(session, true)).send({ phone: '+91 98470 44444', address: 'Kochi', payoutDetails: 'UPI priya@upi', name: 'Hacker', email: 'h@x.test' }).expect(400);
    expect(profile.body.message.join(' ')).toMatch(/should not exist/);
    const updated = await http().patch('/api/v1/reseller/profile').set(sessionHeaders(session, true)).send({ phone: '+91 98470 44444', address: 'Kochi', payoutDetails: 'UPI priya@upi' }).expect(200);
    expect(updated.body).toMatchObject({ name: 'Priya Nair', payoutDetails: 'UPI priya@upi' });

    // Disabling signs the reseller out and blocks sign-in; the Super Admin sets a new password, which signs them out too.
    await saPatch(`/accounts/${created.id}`, { name: 'Priya Nair', email: account.email, phone: null, status: 'DISABLED' }).expect(200);
    await rGet(session, '/dashboard').expect(401);
    await http().post('/api/v1/reseller/auth/login').send({ login: username, password: ownPassword }).expect(403);
    await saPatch(`/accounts/${created.id}`, { name: 'Priya Nair', email: account.email, phone: null, status: 'ACTIVE' }).expect(200);
    session = captureSession(await http().post('/api/v1/reseller/auth/login').send({ login: username, password: ownPassword }).expect(200), SESSION_COOKIES.reseller);
    await saPost(`/accounts/${created.id}/reset-password`, { password: 'short' }).expect(400);
    await saPost(`/accounts/${created.id}/reset-password`).expect(400);
    const newPassword = randomPassword();
    const reset = (await saPost(`/accounts/${created.id}/reset-password`, { password: newPassword }).expect(200)).body as ResellerAccountDetail;
    expect(reset.mustChangePassword).toBe(false);
    await rGet(session, '/dashboard').expect(401);
    await http().post('/api/v1/reseller/auth/login').send({ login: username, password: ownPassword }).expect(401);
    const again = captureSession(await http().post('/api/v1/reseller/auth/login').send({ login: username, password: newPassword }).expect(200), SESSION_COOKIES.reseller);
    await rGet(again, '/dashboard').expect(200);
    expect(await prisma.auditLog.count({ where: { entityType: 'Reseller', entityId: created.id } })).toBeGreaterThanOrEqual(5);
  });

  it('earns percentage commission on every payment, credits it on approval, and reverses or cancels it on refund', async () => {
    const coupon = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '10', commissionBasis: 'EVERY_PAYMENT' });
    const reseller = await createReseller(coupon.code);
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    // A payment before the business was linked earns nothing.
    await pay(tenant.businessId, '1000.00', 'AED');
    await referBusiness(reseller, coupon.code, tenant);
    // The rules were copied: changing the coupon later does not change this referral.
    await saPatch(`/coupons/${coupon.id}`, couponBody({ code: coupon.code, commissionValue: '50' })).expect(200);

    const first = await pay(tenant.businessId, '2500.00', 'AED');
    const second = await pay(tenant.businessId, '1999.99', 'AED');
    let rows = await commissionsOf(reseller.id);
    expect(rows.map((r) => [r.paymentId, r.amount, r.currency, r.status]).sort()).toEqual(
      [
        [first, '250.00', 'AED', 'PENDING'],
        [second, '200.00', 'AED', 'PENDING'],
      ].sort(),
    );
    expect(await wallet(reseller.session, 'AED')).toMatchObject({ pending: '450.00', available: '0.00', totalEarned: '0.00' });

    // Approve: pending → available. Approving twice is refused.
    const firstRow = rows.find((r) => r.paymentId === first)!;
    await saPost(`/commissions/${firstRow.id}/approve`).expect(204);
    await saPost(`/commissions/${firstRow.id}/approve`).expect(409);
    expect(await wallet(reseller.session, 'AED')).toMatchObject({ pending: '200.00', available: '250.00', totalEarned: '250.00' });

    // Refund of the approved payment reverses the credit; refund of the pending one cancels it; a second refund is refused.
    await refund(first).expect(200);
    await refund(first).expect(409);
    await refund(second).expect(200);
    rows = await commissionsOf(reseller.id);
    expect(rows.find((r) => r.paymentId === first)!.status).toBe('REVERSED');
    expect(rows.find((r) => r.paymentId === second)!.status).toBe('CANCELLED');
    expect(await wallet(reseller.session, 'AED')).toMatchObject({ pending: '0.00', available: '0.00', totalEarned: '0.00' });
    await saPost(`/commissions/${rows.find((r) => r.paymentId === second)!.id}/approve`).expect(409);

    // The ledger shows every step with a running balance, and it cannot be changed.
    const ledger = ((await rGet(reseller.session, '/transactions?pageSize=50').expect(200)).body as Paginated<ResellerTransactionRow>).items;
    expect(ledger.map((t) => t.type).sort()).toEqual(['COMMISSION_CANCELLED', 'COMMISSION_CREDITED', 'COMMISSION_PENDING', 'COMMISSION_PENDING', 'COMMISSION_REVERSED'].sort());
    expect(ledger.every((t) => /^RT-\d{6,}$/.test(t.number))).toBe(true);
    await expect(prisma.resellerWalletTransaction.update({ where: { id: ledger[0]!.id }, data: { description: 'changed' } })).rejects.toThrow();
    await expect(prisma.resellerWalletTransaction.delete({ where: { id: ledger[0]!.id } })).rejects.toThrow();

    // The payment shows as refunded in the subscription page.
    const detail = (await http().get(`/api/v1/super-admin/subscriptions/businesses/${tenant.businessId}`).set(sessionHeaders(sa)).expect(200)).body as { payments: { id: string; refundedAt: string | null; refundReason: string | null }[] };
    expect(detail.payments.find((p) => p.id === first)).toMatchObject({ refundReason: 'Customer cancelled' });
    expect(detail.payments.find((p) => p.id === first)!.refundedAt).not.toBeNull();
  });

  it('earns a fixed commission only on the first payment, in the coupon currency, and keeps currencies apart', async () => {
    const coupon = await createCoupon({ commissionType: 'FIXED', commissionValue: '500', fixedCurrency: 'INR', commissionBasis: 'FIRST_PAYMENT' });
    const percent = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '5', commissionBasis: 'EVERY_PAYMENT' });
    const reseller = await createReseller(coupon.code);
    const fixedTenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await referBusiness(reseller, coupon.code, fixedTenant);
    const firstPayment = await pay(fixedTenant.businessId, '300.00', 'USD');
    await pay(fixedTenant.businessId, '300.00', 'USD');
    let rows = await commissionsOf(reseller.id);
    expect(rows.map((r) => [r.paymentId, r.amount, r.currency, r.paymentCurrency])).toEqual([[firstPayment, '500.00', 'INR', 'USD']]);

    // If the first payment is refunded, the next payment is the first successful one and earns.
    await refund(firstPayment).expect(200);
    const third = await pay(fixedTenant.businessId, '300.00', 'USD');
    rows = await commissionsOf(reseller.id);
    expect(rows.filter((r) => r.status === 'PENDING').map((r) => r.paymentId)).toEqual([third]);

    // A second business on a percentage coupon in USD: wallets stay per currency.
    const usdTenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await referBusiness(reseller, percent.code, usdTenant);
    await pay(usdTenant.businessId, '1000.00', 'USD');
    expect(await wallet(reseller.session, 'INR')).toMatchObject({ pending: '500.00' });
    expect(await wallet(reseller.session, 'USD')).toMatchObject({ pending: '50.00' });

    // A business can be linked only once.
    const again = await submit(percent.code);
    await saPost(`/applications/${again}/approve`).expect(200);
    await saPost(`/applications/${again}/link`, { businessId: usdTenant.businessId, resellerId: reseller.id }).expect(409);

    // The commission row is unique per payment, so a payment can never earn twice.
    const one = rows.find((r) => r.paymentId === third)!;
    await expect(
      prisma.resellerCommission.create({
        data: { resellerId: reseller.id, referralId: (await prisma.resellerReferral.findUniqueOrThrow({ where: { businessId: fixedTenant.businessId } })).id, businessId: fixedTenant.businessId, subscriptionPaymentId: third, paymentAmount: '300', paymentCurrency: 'USD', commissionType: 'FIXED', commissionValue: '500', amount: '500', currency: 'INR' },
      }),
    ).rejects.toThrow();
    expect(one.status).toBe('PENDING');

    const consoleDashboard = (await saGet('/dashboard').expect(200)).body as SuperAdminResellerDashboard;
    expect(consoleDashboard.totals.map((t) => t.currency)).toEqual(expect.arrayContaining(['INR', 'USD']));
  });

  it('earns 20% on the first payment and 10% on each renewal, with the renewal value copied when the business is linked', async () => {
    // Owner request 2026-12-10: "20% commission (first time), yearly renewal 10%".
    const coupon = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '20', renewalCommissionValue: '10', commissionBasis: 'EVERY_PAYMENT' });
    expect(coupon).toMatchObject({ commissionValue: '20.00', renewalCommissionValue: '10.00' });
    const check = (await http().get(`/api/v1/public/reseller-coupons/${coupon.code}`).expect(200)).body as ResellerCouponCheck;
    expect(check.commission).toEqual({ commissionType: 'PERCENTAGE', commissionValue: '20.00', fixedCurrency: null, commissionBasis: 'EVERY_PAYMENT', renewalCommissionValue: '10.00' });
    const reseller = await createReseller(coupon.code);
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await referBusiness(reseller, coupon.code, tenant);
    // Changing the coupon later does not change the linked referral's rates.
    await saPatch(`/coupons/${coupon.id}`, couponBody({ code: coupon.code, commissionValue: '20', renewalCommissionValue: '2' })).expect(200);

    const first = await pay(tenant.businessId, '12000.00', 'INR');
    const renewal = await pay(tenant.businessId, '12000.00', 'INR');
    let rows = await commissionsOf(reseller.id);
    expect(rows.map((r) => [r.paymentId, r.commissionValue, r.renewal, r.amount]).sort()).toEqual(
      [
        [first, '20.00', false, '2400.00'],
        [renewal, '10.00', true, '1200.00'],
      ].sort(),
    );

    // A refunded first payment does not count: the next payment is the first successful one again and earns 20%.
    await refund(first).expect(200);
    await refund(renewal).expect(200);
    const again = await pay(tenant.businessId, '10000.00', 'INR');
    rows = await commissionsOf(reseller.id);
    expect(rows.find((r) => r.paymentId === again)).toMatchObject({ renewal: false, amount: '2000.00', status: 'PENDING' });

    // A renewal value is kept only when renewals earn; a first-payment-only coupon stores none; empty means "the same".
    const firstOnly = await createCoupon({ commissionBasis: 'FIRST_PAYMENT', renewalCommissionValue: '10' });
    expect(firstOnly.renewalCommissionValue).toBeNull();
    const same = await createCoupon({ renewalCommissionValue: '' });
    expect(same.renewalCommissionValue).toBeNull();
    await saPost('/coupons', couponBody({ renewalCommissionValue: '101' })).expect(400);
    await saPost('/coupons', couponBody({ renewalCommissionValue: 'ten' })).expect(400);
  });

  it('keeps bulk package prices and the contact phone with the pricing, shown publicly', async () => {
    // Owner request 2026-12-10: packages of 5, 10, 20, and 50 units on the reseller landing page; prices may be left unset.
    const saved = await saPatch('/pricing', { ...PRICING, bulkPackages: [{ units: 5, price: '55000' }, { units: 20, price: '200000.5' }], contactPhone: '+91 98470 12345' }).expect(200);
    expect((saved.body as ResellerPricing).bulkPackages).toEqual([
      { units: 5, price: '55000.00' },
      { units: 10, price: null },
      { units: 20, price: '200000.50' },
      { units: 50, price: null },
    ]);
    const shown = (await http().get('/api/v1/public/reseller-pricing').expect(200)).body as { pricing: ResellerPricing };
    expect(shown.pricing).toMatchObject({ contactPhone: '+91 98470 12345', bulkPackages: (saved.body as ResellerPricing).bulkPackages });
    await saPatch('/pricing', { ...PRICING, bulkPackages: [{ units: 7, price: '100' }] }).expect(400);
    await saPatch('/pricing', { ...PRICING, bulkPackages: [{ units: 5, price: '0' }] }).expect(400);
    await saPatch('/pricing', { ...PRICING, contactPhone: 'call me' }).expect(400);
    // Saving without them clears them (the form always sends the full pricing).
    const cleared = (await saPatch('/pricing', PRICING).expect(200)).body as ResellerPricing;
    expect(cleared.contactPhone).toBeNull();
    expect(cleared.bulkPackages.every((entry) => entry.price === null)).toBe(true);
  });

  it('handles withdrawals: balance checks, concurrent requests, reject, approve, and pay', async () => {
    const coupon = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '10' });
    const reseller = await createReseller(coupon.code);
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await referBusiness(reseller, coupon.code, tenant);
    await pay(tenant.businessId, '10000.00', 'INR');
    const [row] = await commissionsOf(reseller.id);
    // Pending commission cannot be withdrawn.
    const request = (amount: string, currency = 'INR') => rPost(reseller.session, '/withdrawals', { amount, currency, method: 'UPI', paymentDetails: 'priya@upi', remarks: null });
    await request('100.00').expect(400);
    await saPost(`/commissions/${row!.id}/approve`).expect(204);

    await request('1000.01').expect(400);
    await request('0').expect(400);
    await request('10.00', 'AED').expect(400);

    // Two requests at once, each for 600 of the 1000 available: only one is accepted.
    const results = await Promise.all([request('600.00'), request('600.00')]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await wallet(reseller.session, 'INR')).toMatchObject({ available: '400.00', reserved: '600.00' });
    const accepted = results.find((r) => r.status === 201)!.body as ResellerWithdrawalRow;
    expect(accepted.status).toBe('REQUESTED');

    // Reject: the amount returns to the available balance.
    await saPost(`/withdrawals/${accepted.id}/reject`, { reason: 'Wrong UPI ID' }).expect(200);
    await saPost(`/withdrawals/${accepted.id}/approve`).expect(409);
    expect(await wallet(reseller.session, 'INR')).toMatchObject({ available: '1000.00', reserved: '0.00' });

    // Approve, then mark paid with the reference.
    const next = (await request('750.00').expect(201)).body as ResellerWithdrawalRow;
    await saPost(`/withdrawals/${next.id}/paid`, { paymentReference: 'UTR123' }).expect(409);
    await saPost(`/withdrawals/${next.id}/approve`).expect(200);
    const paid = (await saPost(`/withdrawals/${next.id}/paid`, { paymentReference: 'UTR123456' }).expect(200)).body as ResellerWithdrawalRow;
    expect(paid).toMatchObject({ status: 'PAID', paymentReference: 'UTR123456' });
    expect(await wallet(reseller.session, 'INR')).toMatchObject({ available: '250.00', reserved: '0.00', totalWithdrawn: '750.00', totalEarned: '1000.00' });
    await saPost(`/withdrawals/${next.id}/reject`, { reason: 'late' }).expect(409);

    // A manual adjustment needs a reason and is recorded in the ledger.
    await saPost('/wallets/adjustments', { resellerId: reseller.id, currency: 'INR', amount: '-50.00', reason: '' }).expect(400);
    const adjusted = (await saPost('/wallets/adjustments', { resellerId: reseller.id, currency: 'INR', amount: '-50.00', reason: 'Bank charges' }).expect(201)).body as ResellerWalletView;
    expect(adjusted.available).toBe('200.00');

    const own = ((await rGet(reseller.session, '/withdrawals').expect(200)).body as Paginated<ResellerWithdrawalRow>).items;
    expect(own.map((w) => w.status).sort()).toEqual(['PAID', 'REJECTED']);
    const ledger = ((await rGet(reseller.session, '/transactions?pageSize=50').expect(200)).body as Paginated<ResellerTransactionRow>).items;
    expect(ledger.map((t) => t.type)).toEqual(expect.arrayContaining(['WITHDRAWAL_REQUESTED', 'WITHDRAWAL_REJECTED', 'WITHDRAWAL_APPROVED', 'WITHDRAWAL_PAID', 'MANUAL_ADJUSTMENT']));
    // The latest entry's balance matches the wallet.
    expect(ledger[0]!.balanceAfter).toBe('200.00');
  });

  it('unlinks a business while it has no commission under the link, and refuses once it has', async () => {
    const coupon = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '10' });
    const reseller = await createReseller(coupon.code);
    const wrong = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    const right = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });

    // A public referral linked to the wrong business, choosing the reseller at link time.
    const id = await submit(coupon.code);
    await saPost(`/applications/${id}/approve`).expect(200);
    await saPost(`/applications/${id}/unlink`).expect(409);
    const linked = (await saPost(`/applications/${id}/link`, { businessId: wrong.businessId, resellerId: reseller.id }).expect(200)).body as ResellerApplicationDetail;
    expect(linked).toMatchObject({ business: { id: wrong.businessId }, reseller: { id: reseller.id }, referral: { commissions: 0 } });

    // Unlink: the referral is approved and unlinked again, the reseller chosen at link time is cleared, and it is audited.
    const unlinked = (await saPost(`/applications/${id}/unlink`).expect(200)).body as ResellerApplicationDetail;
    expect(unlinked).toMatchObject({ status: 'APPROVED', business: null, referral: null, reseller: null });
    expect(unlinked.history.map((h) => h.action)).toContain('reseller_application.unlinked');
    await saPost(`/applications/${id}/unlink`).expect(409);
    // A payment of the unlinked business earns nothing.
    await pay(wrong.businessId, '1000.00', 'INR');
    expect(await commissionsOf(reseller.id)).toHaveLength(0);

    // Linked again to the right business; its payment earns commission, and then the link can no longer be removed.
    await saPost(`/applications/${id}/link`, { businessId: right.businessId, resellerId: reseller.id }).expect(200);
    await pay(right.businessId, '1000.00', 'INR');
    expect((await commissionsOf(reseller.id)).map((c) => [c.business.id, c.amount])).toEqual([[right.businessId, '100.00']]);
    const refused = await saPost(`/applications/${id}/unlink`).expect(409);
    expect(refused.body.message).toContain('cannot be unlinked');
    expect(((await saGet(`/applications/${id}`).expect(200)).body as ResellerApplicationDetail).referral).toMatchObject({ commissions: 1 });

    // A referral submitted by the reseller (approval creates and links its business) keeps its reseller after unlinking,
    // and the reseller is told.
    const own = await rPost(reseller.session, '/referrals', application(coupon.code)).expect(201);
    expect(((await saPost(`/applications/${own.body.id}/approve`).expect(200)).body as ResellerApplicationDetail).business).not.toBeNull();
    const ownUnlinked = (await saPost(`/applications/${own.body.id}/unlink`).expect(200)).body as ResellerApplicationDetail;
    expect(ownUnlinked).toMatchObject({ business: null, reseller: { id: reseller.id } });
    const notices = (await rGet(reseller.session, '/notifications').expect(200)).body as { title: string }[];
    expect(notices.map((n) => n.title)).toContain('Business unlinked');
    // The reseller app cannot unlink.
    await rPost(reseller.session, `/applications/${own.body.id}/unlink`).expect(404);
  });

  it('deletes a referral, removing a link without commission and keeping a reseller account made from it, but refuses once commission exists', async () => {
    const coupon = await createCoupon({ commissionType: 'PERCENTAGE', commissionValue: '10', maxUsage: 3 });
    const saDelete = (id: string) => http().delete(`/api/v1/super-admin/resellers/applications/${id}`).set(sessionHeaders(sa, true));

    // A pending referral: deleted, gone from the list and detail, the coupon slot is free again, and the audit keeps a copy.
    const pending = await submit(coupon.code);
    expect(((await saGet(`/applications?search=${coupon.code}`).expect(200)).body as Paginated<ResellerApplicationRow>).items.find((r) => r.id === pending)?.canDelete).toBe(true);
    await http().delete(`/api/v1/super-admin/resellers/applications/${pending}`).expect(401);
    await saDelete(pending).expect(204);
    await saGet(`/applications/${pending}`).expect(404);
    await saDelete(pending).expect(404);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'reseller_application.deleted', entityId: pending } });
    expect(audit?.metadata).toMatchObject({ couponCode: coupon.code, status: 'PENDING_REVIEW', source: 'PUBLIC_FORM' });

    // A referral whose reseller account was created from it, linked to a business without commission: the link is removed
    // and the account stays (signed in, it still works); the business can be referred and linked again.
    const reseller = await createReseller(coupon.code);
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await saPost(`/applications/${reseller.applicationId}/link`, { businessId: tenant.businessId }).expect(200);
    await saDelete(reseller.applicationId).expect(204);
    expect(await prisma.resellerReferral.count({ where: { businessId: tenant.businessId } })).toBe(0);
    expect(await prisma.reseller.findUnique({ where: { id: reseller.id }, select: { sourceApplicationId: true } })).toEqual({ sourceApplicationId: null });
    await rGet(reseller.session, '/dashboard').expect(200);
    await saGet(`/accounts/${reseller.id}`).expect(200);

    // Once a payment earned commission under the link, the referral cannot be deleted; the reseller app cannot delete at all.
    const own = (await rPost(reseller.session, '/referrals', application(coupon.code)).expect(201)).body.id as string;
    await http().delete(`/api/v1/reseller/referrals/${own}`).set(sessionHeaders(reseller.session, true)).expect(404);
    // Approval creates and links the business; paying its location earns the commission.
    const created = ((await saPost(`/applications/${own}/approve`).expect(200)).body as ResellerApplicationDetail).business!;
    await payLocations(created.id);
    const refused = await saDelete(own).expect(409);
    expect(refused.body.message).toContain('cannot be deleted');
    expect(((await saGet(`/applications?search=${coupon.code}`).expect(200)).body as Paginated<ResellerApplicationRow>).items.find((r) => r.id === own)?.canDelete).toBe(false);
    expect(await commissionsOf(reseller.id)).toHaveLength(1);
    // The reseller is told when their own referral is deleted.
    const another = (await rPost(reseller.session, '/referrals', application(coupon.code)).expect(201)).body.id as string;
    await saDelete(another).expect(204);
    const notices = (await rGet(reseller.session, '/notifications').expect(200)).body as { title: string }[];
    expect(notices.map((n) => n.title)).toContain('Referral removed');
  });

  it('deletes a reseller account with no linked business or money history, releasing its sign-in and referrals, and refuses otherwise', async () => {
    const coupon = await createCoupon();
    const saDelete = (id: string) => http().delete(`/api/v1/super-admin/resellers/accounts/${id}`).set(sessionHeaders(sa, true));
    const reseller = await createReseller(coupon.code);
    const email = `${reseller.username}@reseller.test`;
    const own = (await rPost(reseller.session, '/referrals', application(coupon.code)).expect(201)).body.id as string;
    const row = () => saGet(`/accounts?search=${reseller.username}`).expect(200).then((r) => (r.body as Paginated<ResellerAccountRow>).items.find((item) => item.id === reseller.id));
    expect((await row())?.canDelete).toBe(true);

    await http().delete(`/api/v1/super-admin/resellers/accounts/${reseller.id}`).expect(401);
    await saDelete(reseller.id).expect(204);
    // Hidden from the list and details, signed out, and unable to sign in with the old username or email.
    expect(await row()).toBeUndefined();
    await saGet(`/accounts/${reseller.id}`).expect(404);
    await saDelete(reseller.id).expect(404);
    await rGet(reseller.session, '/dashboard').expect(401);
    await http().post('/api/v1/reseller/auth/login').send({ login: reseller.username, password: reseller.password }).expect(401);
    await http().post('/api/v1/reseller/auth/login').send({ login: email, password: reseller.password }).expect(401);
    // Its referrals are released; the audit keeps the details.
    expect(((await saGet(`/applications/${own}`).expect(200)).body as ResellerApplicationDetail).reseller).toBeNull();
    const source = (await saGet(`/applications/${reseller.applicationId}`).expect(200)).body as ResellerApplicationDetail;
    expect(source).toMatchObject({ reseller: null, createdReseller: null });
    const audit = await prisma.auditLog.findFirst({ where: { action: 'reseller.deleted', entityId: reseller.id } });
    expect(audit?.metadata).toMatchObject({ email, username: reseller.username, referralsReleased: 2 });
    // A new account can be made from the same referral, with the same email and username.
    const again = await saPost(`/applications/${reseller.applicationId}/account`, { name: 'Reseller Partner', email, phone: null, username: reseller.username, status: 'ACTIVE', password: reseller.password }).expect(201);
    expect((again.body as ResellerAccountDetail).id).not.toBe(reseller.id);
    await http().post('/api/v1/reseller/auth/login').send({ login: reseller.username, password: reseller.password }).expect(200);

    // A reseller with a linked business cannot be deleted (it would keep earning commission); disabling is the way.
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    const linkedId = (again.body as ResellerAccountDetail).id;
    await saPost(`/applications/${reseller.applicationId}/link`, { businessId: tenant.businessId }).expect(200);
    expect(((await saGet(`/accounts?search=${reseller.username}`).expect(200)).body as Paginated<ResellerAccountRow>).items[0]?.canDelete).toBe(false);
    const refused = await saDelete(linkedId).expect(409);
    expect(refused.body.message).toContain('1 linked business');
    await saGet(`/accounts/${linkedId}`).expect(200);
  });

  it('shows each reseller only their own referrals, commissions, wallets, and withdrawals', async () => {
    const coupon = await createCoupon();
    const one = await createReseller(coupon.code);
    const two = await createReseller(coupon.code);
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await referBusiness(one, coupon.code, tenant);
    await pay(tenant.businessId, '1000.00', 'AED');

    const referralsOfTwo = ((await rGet(two.session, '/referrals').expect(200)).body as Paginated<ResellerOwnReferral>).items;
    expect(referralsOfTwo).toHaveLength(1);
    expect(referralsOfTwo[0]!.id).toBe(two.applicationId);
    expect(((await rGet(two.session, '/commissions').expect(200)).body as Paginated<ResellerCommissionRow>).items).toHaveLength(0);
    expect((await rGet(two.session, '/wallets').expect(200)).body).toEqual([]);
    expect(((await rGet(one.session, '/commissions').expect(200)).body as Paginated<ResellerCommissionRow>).items).toHaveLength(1);
    // Query parameters cannot widen the scope.
    expect(((await rGet(two.session, `/commissions?resellerId=${one.id}`).expect(200)).body as Paginated<ResellerCommissionRow>).items).toHaveLength(0);
    // The reseller app has no endpoint for another reseller's data or for the console's actions.
    await rPost(two.session, `/commissions/${randomUuid()}/approve`).expect(404);

    const account = (await saGet(`/accounts/${one.id}`).expect(200)).body as ResellerAccountDetail;
    expect(account.wallets.map((w) => w.currency)).toEqual(['AED']);
  });
});

function randomUuid(): string {
  return '00000000-0000-4000-8000-000000000000';
}
