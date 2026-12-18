// CloudMyHotel Reseller Management System (owner request 2026-12-11), end to end against the test database:
// subscription pricing with history and GST settings; Single and Bulk resellers; coupons that identify their reseller;
// approval creating the business, its locations, and Pending location subscriptions; per-location access; payments
// activating locations with commission per paid location; Add Location requests under the same referral; renewals;
// Mark as paid; refunds; reseller packages (no over-allocation, even at the same moment); statistics; and isolation.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  SESSION_COOKIES,
  SUBSCRIPTION_BLOCKED_MESSAGES,
  SUBSCRIPTION_INACTIVE_CODE,
  type BusinessLocationSubscriptions,
  type BusinessSessionInfo,
  type Paginated,
  type ResellerAccountDetail,
  type ResellerApplicationDetail,
  type ResellerCommissionRow,
  type ResellerCouponView,
  type ResellerLocationRequestRow,
  type ResellerOwnSummary,
  type ResellerPackagePurchaseView,
  type ResellerPackageView,
  type ResellerReferredBusiness,
  type ResellerWalletView,
  type SubscriptionBillingSettings,
  type SubscriptionPriceRow,
  type SuperAdminResellerDashboard,
} from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, randomPassword, uniqueSuffix } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { TODAY, useLocationPricing } from './support/location-pricing.js';
import { createTestApp } from './support/test-app.js';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const code = (prefix: string) => `${prefix}${uniqueSuffix()}`.toUpperCase().replace(/[^A-Z0-9]/g, '');

type Reseller = { id: string; session: SessionCookies; applicationId: string; username: string };

describe('Reseller Management System (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    // INR 12,000 per location a year (renewal 10,000), with 18% GST (CGST + SGST).
    await useLocationPricing(prisma, { taxMode: 'CGST_SGST', taxPercent: '18.00' });
  });

  afterAll(async () => {
    // Other suites expect no GST.
    await useLocationPricing(prisma);
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const saGet = (path: string) => http().get(`/api/v1/super-admin${path}`).set(sessionHeaders(sa));
  const saPost = (path: string, body: object = {}) => http().post(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);
  const saPut = (path: string, body: object = {}) => http().put(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);
  const saPatch = (path: string, body: object = {}) => http().patch(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);
  const rGet = (r: Reseller, path: string) => http().get(`/api/v1/reseller${path}`).set(sessionHeaders(r.session));
  const rPost = (r: Reseller, path: string, body: object = {}) => http().post(`/api/v1/reseller${path}`).set(sessionHeaders(r.session, true)).send(body);

  function couponBody(overrides: Record<string, unknown> = {}) {
    return { name: 'Partner coupon', code: code('RM'), description: null, commissionType: 'PERCENTAGE', commissionValue: '10', renewalCommissionValue: '5', fixedCurrency: null, commissionBasis: 'EVERY_PAYMENT', startDate: day(0), expiryDate: null, maxUsage: null, status: 'ACTIVE', ...overrides };
  }

  async function createCoupon(overrides: Record<string, unknown> = {}): Promise<ResellerCouponView> {
    return (await saPost('/resellers/coupons', couponBody(overrides)).expect(201)).body as ResellerCouponView;
  }

  function referral(couponCode: string, overrides: Record<string, unknown> = {}) {
    const suffix = uniqueSuffix();
    return { couponCode, businessName: `RM Hotel ${suffix}`, contactName: 'Owner', email: `rm.${suffix}@hotel.test`, phone: '+91 98470 22222', address: 'Beach Road, Kovalam', remarks: null, locations: [{ name: 'Main' }], plan: 'YEARLY', quotedAmount: '14160.00', ...overrides };
  }

  // A reseller account made the real way (a public referral, approved, then the account), signed in.
  async function createReseller(type: 'SINGLE' | 'BULK'): Promise<Reseller> {
    const seed = await createCoupon();
    const applicationId = (await http().post('/api/v1/public/reseller-applications').send(referral(seed.code)).expect(201)).body.id as string;
    await saPost(`/resellers/applications/${applicationId}/approve`).expect(200);
    const username = `rm.${uniqueSuffix()}`;
    const password = randomPassword();
    const created = (await saPost(`/resellers/applications/${applicationId}/account`, { name: `Reseller ${type}`, email: `${username}@reseller.test`, phone: null, username, status: 'ACTIVE', type, password }).expect(201)).body as ResellerAccountDetail;
    expect(created.type).toBe(type);
    const login = await http().post('/api/v1/reseller/auth/login').send({ login: username, password }).expect(200);
    return { id: created.id, session: captureSession(login, SESSION_COOKIES.reseller), applicationId, username };
  }

  const locationsOf = async (businessId: string) => (await saGet(`/subscriptions/${businessId}/locations`).expect(200)).body as BusinessLocationSubscriptions;
  const pendingIds = (view: BusinessLocationSubscriptions) => view.locations.filter((l) => l.current?.status === 'PENDING').map((l) => l.current!.id);
  const payment = (subscriptionIds: string[]) => ({ subscriptionIds, paymentDate: day(0), method: 'UPI', referenceNumber: `UPI-${uniqueSuffix()}`, notes: null, receivedBy: 'Tini' });
  const commissionsOf = async (resellerId: string) => ((await saGet(`/resellers/commissions?resellerId=${resellerId}&pageSize=100`).expect(200)).body as Paginated<ResellerCommissionRow>).items;
  const walletOf = async (r: Reseller, currency = 'INR') => ((await rGet(r, '/wallets').expect(200)).body as ResellerWalletView[]).find((w) => w.currency === currency);

  it('keeps a price history per duration and currency, and GST in the billing settings (Super Admin only)', async () => {
    await http().get('/api/v1/super-admin/subscription-pricing').expect(401);
    const page = (await saGet('/subscription-pricing').expect(200)).body as { settings: SubscriptionBillingSettings; prices: SubscriptionPriceRow[] };
    expect(page.settings).toMatchObject({ currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'CGST_SGST', taxPercent: '18.00' });
    const today = page.prices.find((p) => p.currency === 'INR' && p.plan === 'YEARLY' && p.effectiveFrom === TODAY())!;
    expect(today).toMatchObject({ pricePerLocation: '12000.00', renewalPricePerLocation: '10000.00', current: true, upcoming: false });

    // A future price takes over from its date; the current one then ends the day before. Past dates and duplicates are refused.
    const future = day(3000 + Math.floor(Math.random() * 3000));
    const body = { currency: 'INR', plan: 'YEARLY', pricePerLocation: '15000', renewalPricePerLocation: '12500', effectiveFrom: future, notes: 'Next price list' };
    const after = (await saPost('/subscription-pricing/prices', body).expect(201)).body as SubscriptionPriceRow[];
    const added = after.find((p) => p.effectiveFrom === future && p.plan === 'YEARLY' && p.currency === 'INR')!;
    expect(added).toMatchObject({ pricePerLocation: '15000.00', renewalPricePerLocation: '12500.00', upcoming: true, current: false, notes: 'Next price list' });
    await saPost('/subscription-pricing/prices', body).expect(409);
    await saPost('/subscription-pricing/prices', { ...body, effectiveFrom: day(-1) }).expect(400);
    await saPost('/subscription-pricing/prices', { ...body, effectiveFrom: day(4), pricePerLocation: '0' }).expect(400);
    await saPost('/subscription-pricing/prices', { ...body, effectiveFrom: day(4), plan: 'CUSTOM' }).expect(400);
    // Today's price is still what referrals are quoted from.
    const current = (await http().get('/api/v1/public/subscription-pricing').expect(200)).body as { plans: { plan: string; pricePerLocation: string }[] };
    expect(current.plans.find((p) => p.plan === 'YEARLY')?.pricePerLocation).toBe('12000.00');
    expect(await prisma.auditLog.count({ where: { action: 'subscription_price.created', entityId: added.id } })).toBe(1);

    // GST is configurable, never hard-coded; a GST mode needs a percentage.
    await saPut('/subscription-pricing/settings', { currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'IGST', taxPercent: '0' }).expect(400);
    await saPut('/subscription-pricing/settings', { currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'IGST', taxPercent: '101' }).expect(400);
    const saved = (await saPut('/subscription-pricing/settings', { currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'NONE', taxPercent: '18' }).expect(200)).body as SubscriptionBillingSettings;
    expect(saved).toMatchObject({ taxMode: 'NONE', taxPercent: '0.00' });
    await saPut('/subscription-pricing/settings', { currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'CGST_SGST', taxPercent: '18' }).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'subscription_billing.updated' } })).toBeGreaterThanOrEqual(2);
  });

  it('runs the Bulk flow: one referral per business, approval creates the business and Pending locations, commission per paid location', async () => {
    const reseller = await createReseller('BULK');
    const other = await createReseller('BULK');
    const coupon = await createCoupon({ resellerId: reseller.id });
    expect(coupon.reseller).toEqual({ id: reseller.id, name: 'Reseller BULK' });

    // The coupon identifies its reseller: another reseller cannot use it; a public referral with it is attributed to its owner.
    await rPost(other, '/referrals', referral(coupon.code)).expect(400);
    const publicId = (await http().post('/api/v1/public/reseller-applications').send(referral(coupon.code)).expect(201)).body.id as string;
    expect(((await saGet(`/resellers/applications/${publicId}`).expect(200)).body as ResellerApplicationDetail).reseller).toMatchObject({ id: reseller.id });
    // Its owner cannot change once it was used.
    await saPatch(`/resellers/coupons/${coupon.id}`, { ...couponBody({ code: coupon.code }), resellerId: other.id }).expect(409);

    // Two locations: 2 × (12,000 + 18% GST 2,160) = 28,320; the backend works the total out again.
    const body = referral(coupon.code, { locations: [{ name: 'Kovalam' }, { name: 'Varkala' }], quotedAmount: '28320.00' });
    await rPost(reseller, '/referrals', { ...body, quotedAmount: '24000.00' }).expect(409);
    const applicationId = (await rPost(reseller, '/referrals', body).expect(201)).body.id as string;
    const pending = (await saGet(`/resellers/applications/${applicationId}`).expect(200)).body as ResellerApplicationDetail;
    expect(pending.quote).toMatchObject({ basis: 'PER_LOCATION', locations: 2, pricePerLocation: '12000.00', perLocation: { amount: '12000.00', taxAmount: '2160.00', total: '14160.00' }, subtotal: '24000.00', taxAmount: '4320.00', total: '28320.00', commission: { amount: '2400.00' } });

    // Approval creates the business, its two locations, the referral, and a Pending subscription per location.
    const approved = (await saPost(`/resellers/applications/${applicationId}/approve`, { timezone: 'Asia/Kolkata', currencyCode: 'INR' }).expect(200)).body as ResellerApplicationDetail;
    expect(approved.status).toBe('APPROVED');
    const businessId = approved.business!.id;
    expect(await prisma.resellerReferral.count({ where: { businessId } })).toBe(1);
    let view = await locationsOf(businessId);
    expect(view.referral).toMatchObject({ resellerId: reseller.id, couponCode: coupon.code });
    expect(view.locations.map((l) => l.name).sort()).toEqual(['Kovalam', 'Varkala']);
    for (const location of view.locations) {
      expect(location.access).toBe(false);
      expect(location.current).toMatchObject({ status: 'PENDING', plan: 'YEARLY', currency: 'INR', amount: '12000.00', taxMode: 'CGST_SGST', taxPercent: '18.00', taxAmount: '2160.00', totalAmount: '14160.00', paid: false, renewal: false });
    }
    // Approving again is refused; no commission before a payment.
    await saPost(`/resellers/applications/${applicationId}/approve`).expect(409);
    expect(await commissionsOf(reseller.id)).toHaveLength(0);

    // Paying one location activates only it, with its own payment of its own total, and earns commission on it alone.
    const kovalam = view.locations.find((l) => l.name === 'Kovalam')!;
    const varkala = view.locations.find((l) => l.name === 'Varkala')!;
    const paid = (await saPost(`/subscriptions/${businessId}/locations/payments`, payment([kovalam.current!.id])).expect(201)).body as { paymentIds: string[]; total: string };
    expect(paid).toMatchObject({ total: '14160.00', currency: 'INR' });
    expect(await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: paid.paymentIds[0]! } })).toMatchObject({ subscriptionId: kovalam.current!.id });
    // The same location cannot be paid twice; another business's subscription is not found here.
    await saPost(`/subscriptions/${businessId}/locations/payments`, payment([kovalam.current!.id])).expect(409);
    await saPost(`/subscriptions/${businessId}/locations/payments`, payment([kovalam.current!.id, kovalam.current!.id])).expect(400);
    view = await locationsOf(businessId);
    expect(view.locations.find((l) => l.id === kovalam.id)).toMatchObject({ access: true, current: { status: 'ACTIVE', paid: true, startDate: day(0) } });
    expect(view.locations.find((l) => l.id === varkala.id)).toMatchObject({ access: false, current: { status: 'PENDING' } });
    let rows = await commissionsOf(reseller.id);
    expect(rows.map((r) => [r.location?.name, r.amount, r.status, r.renewal])).toEqual([['Kovalam', '1200.00', 'PENDING', false]]);

    // Add Location: the same referral, never a new one. Another reseller cannot ask for this business.
    await rPost(other, `/businesses/${businessId}/location-requests`, { locations: [{ name: 'Munnar' }], plan: 'YEARLY', quotedTotal: '14160.00' }).expect(404);
    await rPost(reseller, `/businesses/${businessId}/location-requests`, { locations: [{ name: 'Kovalam' }], plan: 'YEARLY', quotedTotal: '14160.00' }).expect(400);
    await rPost(reseller, `/businesses/${businessId}/location-requests`, { locations: [{ name: 'Munnar' }], plan: 'YEARLY', quotedTotal: '12000.00' }).expect(409);
    const requested = (await rPost(reseller, `/businesses/${businessId}/location-requests`, { locations: [{ name: 'Munnar' }], plan: 'YEARLY', quotedTotal: '14160.00' }).expect(201)).body as ResellerLocationRequestRow;
    expect(requested).toMatchObject({ status: 'PENDING_REVIEW', business: { id: businessId }, quote: { total: '14160.00' } });
    // One open request per business at a time.
    await rPost(reseller, `/businesses/${businessId}/location-requests`, { locations: [{ name: 'Thekkady' }], plan: 'YEARLY', quotedTotal: '14160.00' }).expect(409);
    const listed = (await saGet('/resellers/location-requests?status=PENDING_REVIEW').expect(200)).body as ResellerLocationRequestRow[];
    expect(listed.map((r) => r.id)).toContain(requested.id);
    await saPost(`/resellers/location-requests/${requested.id}/approve`, { timezone: 'Asia/Kolkata', currencyCode: 'INR' }).expect(200);
    await saPost(`/resellers/location-requests/${requested.id}/approve`).expect(409);
    expect(await prisma.resellerReferral.count({ where: { businessId } })).toBe(1);
    view = await locationsOf(businessId);
    const munnar = view.locations.find((l) => l.name === 'Munnar')!;
    expect(munnar.current).toMatchObject({ status: 'PENDING', totalAmount: '14160.00' });

    // Several locations paid together: one payment each, each location's own commission.
    await saPost(`/subscriptions/${businessId}/locations/payments`, payment([varkala.current!.id, munnar.current!.id])).expect(201);
    rows = await commissionsOf(reseller.id);
    expect(rows.map((r) => r.location?.name).sort()).toEqual(['Kovalam', 'Munnar', 'Varkala']);
    expect(new Set(rows.map((r) => r.paymentId)).size).toBe(3);

    // A renewal is priced at the renewal price and earns the renewal commission (5% of 10,000).
    await saPost(`/subscriptions/${businessId}/locations`, { locationId: kovalam.id, plan: 'YEARLY' }).expect(201);
    await saPost(`/subscriptions/${businessId}/locations`, { locationId: kovalam.id, plan: 'YEARLY' }).expect(409);
    view = await locationsOf(businessId);
    const renewal = view.locations.find((l) => l.id === kovalam.id)!.history.find((h) => h.status === 'PENDING')!;
    expect(renewal).toMatchObject({ amount: '10000.00', taxAmount: '1800.00', totalAmount: '11800.00', renewal: true, startDate: day(365) });
    await saPost(`/subscriptions/${businessId}/locations/payments`, payment([renewal.id])).expect(201);
    rows = await commissionsOf(reseller.id);
    expect(rows.find((r) => r.renewal)).toMatchObject({ amount: '500.00', location: { name: 'Kovalam' } });

    // The reseller sees their businesses with each location's standing and commission records (only their own).
    const businesses = (await rGet(reseller, '/businesses').expect(200)).body as ResellerReferredBusiness[];
    const mine = businesses.find((b) => b.business.id === businessId)!;
    expect(mine.locations.map((l) => [l.name, l.status, l.commissions.length]).sort()).toEqual([['Kovalam', 'PAID', 2], ['Munnar', 'PAID', 1], ['Varkala', 'PAID', 1]]);
    expect(((await rGet(other, '/businesses').expect(200)).body as ResellerReferredBusiness[]).find((b) => b.business.id === businessId)).toBeUndefined();
    const summary = (await rGet(reseller, '/summary').expect(200)).body as ResellerOwnSummary;
    expect(summary).toMatchObject({ type: 'BULK', canAddBusiness: true, locations: { total: 3, paid: 3, pending: 0 } });
    expect(summary.coupons.map((c) => c.code)).toEqual([coupon.code]);
    expect(summary.commissions).toEqual([{ currency: 'INR', pending: '4100.00', approved: '0.00', paid: '0.00' }]);
  });

  it('marks an approved commission paid with payout details, and reverses it if the payment is refunded (the location is suspended)', async () => {
    const reseller = await createReseller('BULK');
    const coupon = await createCoupon({ resellerId: reseller.id });
    const applicationId = (await rPost(reseller, '/referrals', referral(coupon.code)).expect(201)).body.id as string;
    const businessId = ((await saPost(`/resellers/applications/${applicationId}/approve`).expect(200)).body as ResellerApplicationDetail).business!.id;
    const view = await locationsOf(businessId);
    const paid = (await saPost(`/subscriptions/${businessId}/locations/payments`, payment(pendingIds(view))).expect(201)).body as { paymentIds: string[] };
    const [commission] = await commissionsOf(reseller.id);

    // Only an approved commission can be marked paid; payout details are required.
    await saPost(`/resellers/commissions/${commission!.id}/paid`, { method: 'BANK_TRANSFER', reference: 'NEFT-1' }).expect(409);
    await saPost(`/resellers/commissions/${commission!.id}/approve`).expect(204);
    await saPost(`/resellers/commissions/${commission!.id}/paid`, { method: 'BANK_TRANSFER', reference: '' }).expect(400);
    await http().post(`/api/v1/super-admin/resellers/commissions/${commission!.id}/paid`).send({ method: 'UPI', reference: 'X' }).expect(401);
    await rPost(reseller, `/commissions/${commission!.id}/paid`, { method: 'UPI', reference: 'X' }).expect(404);
    expect(await walletOf(reseller)).toMatchObject({ available: '1200.00', totalWithdrawn: '0.00' });
    await saPost(`/resellers/commissions/${commission!.id}/paid`, { method: 'BANK_TRANSFER', reference: 'NEFT-778899', notes: 'December payout' }).expect(204);
    await saPost(`/resellers/commissions/${commission!.id}/paid`, { method: 'BANK_TRANSFER', reference: 'NEFT-778899' }).expect(409);
    const [after] = await commissionsOf(reseller.id);
    expect(after).toMatchObject({ status: 'PAID', payout: { method: 'BANK_TRANSFER', reference: 'NEFT-778899', notes: 'December payout' } });
    expect(await walletOf(reseller)).toMatchObject({ available: '0.00', totalWithdrawn: '1200.00' });
    expect(await prisma.resellerWalletTransaction.count({ where: { commissionId: commission!.id, type: 'COMMISSION_PAID' } })).toBe(1);

    // A refund reverses the paid commission (the reseller now owes it) and suspends that location.
    await http().post(`/api/v1/super-admin/subscriptions/payments/${paid.paymentIds[0]}/refund`).set(sessionHeaders(sa, true)).send({ reason: 'Hotel closed' }).expect(200);
    expect((await commissionsOf(reseller.id))[0]).toMatchObject({ status: 'REVERSED', cancelReason: 'Hotel closed' });
    expect(await walletOf(reseller)).toMatchObject({ available: '-1200.00', totalEarned: '0.00' });
    expect((await locationsOf(businessId)).locations[0]).toMatchObject({ access: false, current: { status: 'SUSPENDED' } });
  });

  it('limits a Single business reseller to one business, with more locations added to it', async () => {
    const single = await createReseller('SINGLE');
    const coupon = await createCoupon({ resellerId: single.id });
    // The account came from their own referral, which is their one business.
    expect(((await rGet(single, '/summary').expect(200)).body as ResellerOwnSummary)).toMatchObject({ type: 'SINGLE', canAddBusiness: false });
    const refused = await rPost(single, '/referrals', referral(coupon.code)).expect(409);
    expect(refused.body.message).toContain('Single business reseller');
    // A public referral with their coupon is refused the same way.
    await http().post('/api/v1/public/reseller-applications').send(referral(coupon.code)).expect(409);

    // Their business (linked by the Super Admin) takes more locations through Add Location.
    const tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await saPost(`/resellers/applications/${single.applicationId}/link`, { businessId: tenant.businessId }).expect(200);
    const requested = (await rPost(single, `/businesses/${tenant.businessId}/location-requests`, { locations: [{ name: 'Annex' }, { name: 'Hilltop' }], plan: 'YEARLY', quotedTotal: '28320.00' }).expect(201)).body as ResellerLocationRequestRow;
    await saPost(`/resellers/location-requests/${requested.id}/reject`, { reason: '' }).expect(400);
    const rejected = (await saPost(`/resellers/location-requests/${requested.id}/reject`, { reason: 'Send the owner documents first' }).expect(200)).body as ResellerLocationRequestRow;
    expect(rejected).toMatchObject({ status: 'REJECTED', rejectionReason: 'Send the owner documents first' });
    expect(await prisma.location.count({ where: { businessId: tenant.businessId } })).toBe(1);

    // A Bulk reseller with several referrals cannot be made Single.
    const bulk = await createReseller('BULK');
    const bulkCoupon = await createCoupon({ resellerId: bulk.id });
    await rPost(bulk, '/referrals', referral(bulkCoupon.code)).expect(201);
    const account = (await saGet(`/resellers/accounts/${bulk.id}`).expect(200)).body as ResellerAccountDetail;
    await saPatch(`/resellers/accounts/${bulk.id}`, { name: account.name, email: account.email, phone: null, status: 'ACTIVE', type: 'SINGLE' }).expect(409);
  });

  it('blocks only the locations without an active subscription; an older business-wide subscription still covers every location', async () => {
    const tenant = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 1, subscribed: false });
    const [paidLocation, unpaidLocation] = tenant.locations;
    await saPost(`/subscriptions/${tenant.businessId}/locations`, { locationId: paidLocation!.id, plan: 'YEARLY' }).expect(201);
    await saPost(`/subscriptions/${tenant.businessId}/locations`, { locationId: unpaidLocation!.id, plan: 'YEARLY' }).expect(201);
    await saPost(`/subscriptions/${tenant.businessId}/locations/payments`, payment([(await locationsOf(tenant.businessId)).locations.find((l) => l.id === paidLocation!.id)!.current!.id])).expect(201);

    const user = tenant.users.ADMIN;
    const login = await http().post('/api/v1/auth/login').send({ role: 'ADMIN', email: user.email, password: user.password }).expect(200);
    const session = captureSession(login, SESSION_COOKIES.businessUser);
    const select = (locationId: string) => http().post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId });

    // The paid location works.
    expect((await select(paidLocation!.id).expect(200)).body as BusinessSessionInfo).toMatchObject({ subscription: { access: true, state: 'ACTIVE' } });
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);
    // The unpaid one is blocked, but switching location stays open so the user can go back.
    expect((await select(unpaidLocation!.id).expect(200)).body as BusinessSessionInfo).toMatchObject({ subscription: { access: false, state: 'PENDING' } });
    const blocked = await http().get('/api/v1/guests').set(sessionHeaders(session));
    expect(blocked.status).toBe(403);
    expect(blocked.body).toMatchObject({ code: SUBSCRIPTION_INACTIVE_CODE, message: SUBSCRIPTION_BLOCKED_MESSAGES.PENDING });
    await select(paidLocation!.id).expect(200);
    await http().get('/api/v1/guests').set(sessionHeaders(session)).expect(200);

    // An older business-wide subscription (no location) covers every location, so existing businesses are never locked out.
    const legacy = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 1 });
    const legacyLogin = await http().post('/api/v1/auth/login').send({ role: 'ADMIN', email: legacy.users.ADMIN.email, password: legacy.users.ADMIN.password }).expect(200);
    const legacySession = captureSession(legacyLogin, SESSION_COOKIES.businessUser);
    for (const location of legacy.locations) {
      await http().post('/api/v1/auth/active-location').set(sessionHeaders(legacySession, true)).send({ locationId: location.id }).expect(200);
      await http().get('/api/v1/guests').set(sessionHeaders(legacySession)).expect(200);
    }
  });

  it('assigns packages and uses one unit per location, never over-allocating, with commission only when the package says so', async () => {
    const reseller = await createReseller('BULK');
    const other = await createReseller('BULK');
    const coupon = await createCoupon({ resellerId: reseller.id });
    const applicationId = (await rPost(reseller, '/referrals', referral(coupon.code, { locations: [{ name: 'Wing A' }, { name: 'Wing B' }, { name: 'Wing C' }, { name: 'Wing D' }], quotedAmount: '56640.00' })).expect(201)).body.id as string;
    const businessId = ((await saPost(`/resellers/applications/${applicationId}/approve`).expect(200)).body as ResellerApplicationDetail).business!.id;
    const locationIds = Object.fromEntries((await locationsOf(businessId)).locations.map((l) => [l.name.replace('Wing ', ''), l.id])) as Record<'A' | 'B' | 'C' | 'D', string>;

    // Packages are defined by the Super Admin only; the terms are copied when one is assigned.
    const packageBody = { name: `Two units ${uniqueSuffix()}`, units: 2, price: '20000', currency: 'INR', plan: 'YEARLY', validityDays: 365, commissionEnabled: false, description: null, status: 'ACTIVE' };
    await http().post('/api/v1/super-admin/resellers/packages').send(packageBody).expect(401);
    await saPost('/resellers/packages', { ...packageBody, units: 0 }).expect(400);
    const two = ((await saPost('/resellers/packages', packageBody).expect(201)).body as ResellerPackageView[]).find((p) => p.name === packageBody.name)!;
    const purchase = (await saPost('/resellers/package-purchases', { packageId: two.id, resellerId: reseller.id, purchaseDate: day(0), paymentMethod: 'BANK_TRANSFER', paymentReference: 'PKG-1' }).expect(201)).body as ResellerPackagePurchaseView;
    expect(purchase).toMatchObject({ units: 2, allocatedUnits: 0, remainingUnits: 2, usable: true, expiresOn: day(364) });

    // The reseller uses a unit: the location is Active with no payment and no commission.
    const allocatable = (await rGet(reseller, '/packages/allocatable-locations').expect(200)).body as { locationId: string }[];
    expect(allocatable.map((l) => l.locationId).sort()).toEqual(Object.values(locationIds).sort());
    await rPost(other, '/packages/allocations', { purchaseId: purchase.id, locationId: locationIds.A }).expect(404);
    const outsider = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 1 });
    await rPost(reseller, '/packages/allocations', { purchaseId: purchase.id, locationId: outsider.locations[0]!.id }).expect(404);
    const used = (await rPost(reseller, '/packages/allocations', { purchaseId: purchase.id, locationId: locationIds.A }).expect(201)).body as ResellerPackagePurchaseView;
    expect(used).toMatchObject({ allocatedUnits: 1, remainingUnits: 1 });
    const a = (await locationsOf(businessId)).locations.find((l) => l.id === locationIds.A)!;
    expect(a).toMatchObject({ access: true, current: { status: 'ACTIVE', paid: true, amount: '10000.00', taxAmount: '0.00', package: { purchaseId: purchase.id } } });
    expect(await prisma.subscriptionPayment.count({ where: { businessId } })).toBe(0);
    expect(await commissionsOf(reseller.id)).toHaveLength(0);
    // The same location is not allocated twice (it is paid now), and is no longer offered.
    const twice = await rPost(reseller, '/packages/allocations', { purchaseId: purchase.id, locationId: locationIds.A }).expect(409);
    expect(twice.body.message).toContain('already paid');
    expect(((await rGet(reseller, '/packages/allocatable-locations').expect(200)).body as { locationId: string }[]).map((l) => l.locationId)).not.toContain(locationIds.A);

    // Two allocations at the same moment for the last unit: exactly one succeeds.
    const raced = await Promise.all([locationIds.B, locationIds.C].map((locationId) => rPost(reseller, '/packages/allocations', { purchaseId: purchase.id, locationId })));
    expect(raced.map((r) => r.status).sort()).toEqual([201, 409]);
    const final = await prisma.resellerPackagePurchase.findUniqueOrThrow({ where: { id: purchase.id } });
    expect(final.allocatedUnits).toBe(2);
    expect(await prisma.resellerPackageAllocation.count({ where: { purchaseId: purchase.id } })).toBe(2);

    // A package that earns commission records the unit's value as a package payment (left out of revenue) and earns on it.
    const earning = ((await saPost('/resellers/packages', { ...packageBody, name: `Earning ${uniqueSuffix()}`, units: 1, price: '9000', commissionEnabled: true }).expect(201)).body as ResellerPackageView[]).find((p) => p.commissionEnabled && p.units === 1 && p.price === '9000.00')!;
    const earningPurchase = (await saPost('/resellers/package-purchases', { packageId: earning.id, resellerId: reseller.id, purchaseDate: day(0), paymentMethod: 'UPI' }).expect(201)).body as ResellerPackagePurchaseView;
    await saPost('/resellers/package-allocations', { purchaseId: earningPurchase.id, locationId: locationIds.D }).expect(201);
    const [commission] = await commissionsOf(reseller.id);
    expect(commission).toMatchObject({ amount: '900.00', location: { name: 'Wing D' } });
    expect(await prisma.subscriptionPayment.findFirst({ where: { id: commission!.paymentId } })).toMatchObject({ packagePurchaseId: earningPurchase.id });

    // A cancelled package cannot be used any more.
    const spare = (await saPost('/resellers/package-purchases', { packageId: two.id, resellerId: reseller.id, purchaseDate: day(0), paymentMethod: 'CASH' }).expect(201)).body as ResellerPackagePurchaseView;
    await saPost(`/resellers/package-purchases/${spare.id}/cancel`, { reason: 'Paid by mistake' }).expect(200);
    const leftover = raced[0]!.status === 201 ? locationIds.C : locationIds.B;
    await rPost(reseller, '/packages/allocations', { purchaseId: spare.id, locationId: leftover }).expect(409);

    // Balance and statistics come from the database: the reseller's own, and the console's.
    const summary = (await rGet(reseller, '/summary').expect(200)).body as ResellerOwnSummary;
    expect(summary.packages).toEqual({ purchased: 3, allocated: 3, remaining: 0 });
    expect(summary.locations).toEqual({ total: 4, paid: 3, pending: 1 });
    const dashboard = (await saGet('/resellers/dashboard').expect(200)).body as SuperAdminResellerDashboard;
    expect(dashboard.stats.resellers.bulk).toBeGreaterThanOrEqual(2);
    expect(dashboard.stats.referredBusinesses).toBeGreaterThanOrEqual(1);
    expect(dashboard.stats.packages.allocated).toBeGreaterThanOrEqual(3);
    expect(dashboard.stats.revenue.find((r) => r.currency === 'INR')).toBeDefined();
    expect(dashboard.stats.commissions.find((c) => c.currency === 'INR')).toBeDefined();
    // Another reseller sees none of it.
    expect(((await rGet(other, '/packages').expect(200)).body as ResellerPackagePurchaseView[])).toHaveLength(0);
    expect(((await rGet(other, '/summary').expect(200)).body as ResellerOwnSummary).packages).toEqual({ purchased: 0, allocated: 0, remaining: 0 });
  });
});
