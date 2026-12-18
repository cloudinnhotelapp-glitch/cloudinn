// Integration tests for customer business onboarding (owner request 2026-12-18): the public registration form (saved with
// a reference number, the Super Admins told, bad input refused with readable messages, the bot trap), the Super Admin's
// list with counts, review, setup (suggested from the form, checked with the platform's rules, Admin email must be free),
// approval, rejection and reopening, and activation: the business, first location, room types, and Admin login are
// created with the platform's own services, the Admin can sign in with the one-time password, an activation stopped
// part-way continues without creating anything twice, and every step is audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessActivationResult, type BusinessApplicationCounts, type BusinessApplicationDetail, type BusinessApplicationRow, type Paginated } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Business onboarding (e2e)', () => {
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
  const submit = (body: object) => http().post('/api/v1/public/business-applications').send(body);
  const get = (path: string) => http().get(`/api/v1/super-admin/business-applications${path}`).set(sessionHeaders(sa));
  const post = (path: string, body: object = {}) => http().post(`/api/v1/super-admin/business-applications${path}`).set(sessionHeaders(sa, true)).send(body);
  const put = (path: string, body: object) => http().put(`/api/v1/super-admin/business-applications${path}`).set(sessionHeaders(sa, true)).send(body);
  const patch = (path: string, body: object) => http().patch(`/api/v1/super-admin/business-applications${path}`).set(sessionHeaders(sa, true)).send(body);

  // A complete, valid registration.
  function form(suffix: string, overrides: object = {}) {
    return {
      businessName: `Green Valley Residency ${suffix}`,
      legalName: 'Green Valley Hospitality Pvt Ltd',
      propertyType: 'RESORT',
      gstin: '32abcde1234f1z5',
      pan: 'abcde1234f',
      ownerName: ' Anita Menon ',
      designation: 'Managing Director',
      email: `Owner.${suffix}@GreenValley.TEST`,
      phone: '+91 98470 12345',
      whatsapp: '+91 98470 12345',
      propertyName: `Green Valley Munnar ${suffix}`,
      addressLine: 'Pothamedu, Chithirapuram Road',
      city: 'Munnar',
      state: 'Kerala',
      postalCode: '685612',
      country: 'India',
      propertyPhone: '+91 4865 230000',
      propertyEmail: null,
      websiteUrl: 'www.greenvalley.test',
      locationsCount: 1,
      totalRooms: 24,
      floors: 3,
      roomTypes: [
        { name: 'Deluxe', rooms: 16, rate: '3500', capacity: 2 },
        { name: 'Family Suite', rooms: 8, rate: '6200.50', capacity: 4 },
      ],
      checkInTime: '12:00',
      checkOutTime: '11:00',
      gstRatePercent: '12',
      staffCount: 14,
      hasRestaurant: true,
      conferenceHalls: 1,
      interestedPlan: 'YEARLY',
      modules: ['FRONT_DESK', 'BILLING_GST', 'HOUSEKEEPING', 'FRONT_DESK'],
      goLiveDate: null,
      currentSoftware: 'Excel',
      referralCode: null,
      notes: 'Please call after 4 pm',
      acceptTerms: true,
      ...overrides,
    };
  }

  async function findApplication(search: string): Promise<BusinessApplicationRow> {
    const page = (await get(`?search=${encodeURIComponent(search)}`).expect(200)).body as Paginated<BusinessApplicationRow>;
    expect(page.total).toBe(1);
    return page.items[0]!;
  }

  it('saves a registration, lets the Super Admin review, configure, approve, and activate it', async () => {
    const suffix = uniqueSuffix();
    const sent = (await submit(form(suffix)).expect(201)).body as { referenceNumber: string };
    expect(sent.referenceNumber).toMatch(/^ONB-\d{8}-[A-Z2-9]{4}$/);

    const row = await findApplication(sent.referenceNumber);
    expect(row).toMatchObject({ status: 'SUBMITTED', businessName: `Green Valley Residency ${suffix}`, ownerName: 'Anita Menon', email: `owner.${suffix}@greenvalley.test`, totalRooms: 24, interestedPlan: 'YEARLY', propertyType: 'RESORT' });
    expect(await prisma.resellerNotification.count({ where: { recipient: 'SUPER_ADMIN', link: `/super-admin/onboarding/${row.id}` } })).toBe(1);
    const counts = ((await get('').expect(200)).body as { counts: BusinessApplicationCounts }).counts;
    expect(counts.SUBMITTED).toBeGreaterThanOrEqual(1);

    // The detail: the form as sent (capitals for tax numbers, modules without repeats) and a suggested setup.
    let detail = (await get(`/${row.id}`).expect(200)).body as BusinessApplicationDetail;
    expect(detail.form).toMatchObject({ gstin: '32ABCDE1234F1Z5', pan: 'ABCDE1234F', gstRatePercent: '12', modules: ['FRONT_DESK', 'BILLING_GST', 'HOUSEKEEPING'] });
    expect(detail.form.roomTypes).toEqual([
      { name: 'Deluxe', rooms: 16, rate: '3500.00', capacity: 2 },
      { name: 'Family Suite', rooms: 8, rate: '6200.50', capacity: 4 },
    ]);
    expect(detail.setupSaved).toBe(false);
    expect(detail.setup).toMatchObject({
      businessName: `Green Valley Residency ${suffix}`,
      locationName: `Green Valley Munnar ${suffix}`,
      timezone: 'Asia/Kolkata',
      currencyCode: 'INR',
      taxRatePercent: '12',
      taxNumber: '32ABCDE1234F1Z5',
      checkInTime: '12:00',
      checkOutTime: '11:00',
      adminName: 'Anita Menon',
      adminEmail: `owner.${suffix}@greenvalley.test`,
    });
    expect(detail.setup.locationCode).toMatch(/^[A-Z0-9-]{2,12}$/);
    expect(detail.setup.roomTypes).toEqual([
      { name: 'Deluxe', capacity: 2, rate: '3500.00', extraBedRate: '0.00' },
      { name: 'Family Suite', capacity: 4, rate: '6200.50', extraBedRate: '0.00' },
    ]);

    // Review.
    detail = (await patch(`/${row.id}`, { status: 'IN_REVIEW', internalRemarks: 'Called the owner; wants to start in January.' }).expect(200)).body as BusinessApplicationDetail;
    expect(detail).toMatchObject({ status: 'IN_REVIEW', internalRemarks: 'Called the owner; wants to start in January.' });
    expect(detail.reviewedBy).not.toBeNull();

    // Approval needs a saved setup, and the setup is checked.
    await post(`/${row.id}/approve`).expect(400);
    const bad = await put(`/${row.id}/setup`, { ...detail.setup, locationCode: 'no spaces!', timezone: 'Mars/Base', roomTypes: [...detail.setup.roomTypes, { ...detail.setup.roomTypes[0]!, rate: 'free' }] }).expect(400);
    const badText = (bad.body as { message: string[] }).message.join(' | ');
    expect(badText).toContain('The location code must be 2-12 letters, digits, or dashes.');
    expect(badText).toContain('Each room type needs a price per night');
    // An Admin email that is already a login is refused.
    const other = await createTenant(prisma);
    const taken = await put(`/${row.id}/setup`, { ...detail.setup, adminEmail: other.users.ADMIN.email }).expect(400);
    expect((taken.body as { message: string[] }).message.join(' ')).toContain('is already used by another login');

    const setup = { ...detail.setup, locationCode: `GV${suffix.slice(-6)}`.toUpperCase().slice(0, 12), roomTypes: detail.setup.roomTypes.map((type) => ({ ...type, extraBedRate: '800' })) };
    detail = (await put(`/${row.id}/setup`, setup).expect(200)).body as BusinessApplicationDetail;
    expect(detail.setupSaved).toBe(true);
    expect(detail.setup.roomTypes[0]!.extraBedRate).toBe('800.00');

    // Activation needs approval first.
    await post(`/${row.id}/activate`).expect(409);
    detail = (await post(`/${row.id}/approve`).expect(200)).body as BusinessApplicationDetail;
    expect(detail.status).toBe('APPROVED');
    expect(detail.approvedAt).not.toBeNull();

    const result = (await post(`/${row.id}/activate`).expect(200)).body as BusinessActivationResult;
    expect(result.application.status).toBe('ACTIVATED');
    expect(result.adminEmail).toBe(`owner.${suffix}@greenvalley.test`);
    expect(result.temporaryPassword).toEqual(expect.any(String));
    const { businessId, locationId, adminUserId } = result.application.created;
    expect(businessId && locationId && adminUserId).toBeTruthy();

    const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId! }, include: { locations: true, users: true } });
    expect(business).toMatchObject({ name: `Green Valley Residency ${suffix}`, status: 'ACTIVE', contactEmail: `owner.${suffix}@greenvalley.test` });
    expect(business.locations).toHaveLength(1);
    expect(business.locations[0]).toMatchObject({ name: `Green Valley Munnar ${suffix}`, code: setup.locationCode, timezone: 'Asia/Kolkata', currencyCode: 'INR', taxNumber: '32ABCDE1234F1Z5', standardCheckInTime: '12:00', standardCheckOutTime: '11:00' });
    expect(business.locations[0]!.taxRatePercent.toString()).toBe('12');
    const types = await prisma.roomType.findMany({ where: { locationId: locationId! }, orderBy: { name: 'asc' } });
    expect(types.map((type) => [type.name, type.defaultCapacity, type.defaultStandardRate.toFixed(2), type.defaultExtraBedRate.toFixed(2)])).toEqual([
      ['Deluxe', 2, '3500.00', '800.00'],
      ['Family Suite', 4, '6200.50', '800.00'],
    ]);
    expect(business.users.map((user) => [user.email, user.role])).toEqual([[`owner.${suffix}@greenvalley.test`, 'ADMIN']]);

    // The Admin signs in with the one-time password.
    await http().post('/api/v1/auth/login').send({ role: 'ADMIN', email: result.adminEmail, password: result.temporaryPassword }).expect(200);

    // Done: no second activation, no rejection.
    await post(`/${row.id}/activate`).expect(409);
    await post(`/${row.id}/reject`, { reason: 'Too late' }).expect(409);
    const actions = (await prisma.auditLog.findMany({ where: { entityType: 'BusinessApplication', entityId: row.id }, select: { action: true } })).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['business_application.reviewed', 'business_application.setup_saved', 'business_application.approved', 'business_application.activated']));
    expect(await prisma.auditLog.count({ where: { businessId: businessId!, action: 'business.created' } })).toBe(1);
  });

  // The public page sends only the basic details (owner request 2026-12-18 "NO NEED STEPS JUST BASIC DETAILS ONLY"); the
  // rest is left empty and the suggested setup uses the usual defaults, which the Super Admin can save and activate.
  it('accepts the basic details only and suggests a setup with defaults', async () => {
    const suffix = uniqueSuffix();
    const basic = {
      businessName: `Lake View Homestay ${suffix}`,
      propertyType: 'HOMESTAY',
      ownerName: 'Ravi Kumar',
      phone: '+91 94470 55555',
      email: `ravi.${suffix}@lakeview.test`,
      city: 'Alappuzha',
      state: 'Kerala',
      totalRooms: 6,
      gstin: null,
      interestedPlan: null,
      notes: 'Call in the morning',
      referralCode: null,
      acceptTerms: true,
    };
    const sent = (await submit(basic).expect(201)).body as { referenceNumber: string };
    const row = await findApplication(sent.referenceNumber);
    const detail = (await get(`/${row.id}`).expect(200)).body as BusinessApplicationDetail;
    expect(detail.form).toMatchObject({
      businessName: `Lake View Homestay ${suffix}`,
      propertyName: `Lake View Homestay ${suffix}`,
      addressLine: null,
      postalCode: null,
      country: 'India',
      locationsCount: 1,
      totalRooms: 6,
      roomTypes: [],
      checkInTime: null,
      checkOutTime: null,
      gstRatePercent: null,
      hasRestaurant: false,
      conferenceHalls: 0,
      modules: [],
      notes: 'Call in the morning',
    });
    expect(detail.setup).toMatchObject({
      locationName: `Lake View Homestay ${suffix}`,
      locationAddress: 'Alappuzha, Kerala, India',
      timezone: 'Asia/Kolkata',
      currencyCode: 'INR',
      taxRatePercent: '0',
      taxNumber: null,
      checkInTime: '14:00',
      checkOutTime: '11:00',
      adminName: 'Ravi Kumar',
      roomTypes: [],
    });
    const saved = (await put(`/${row.id}/setup`, { ...detail.setup, locationCode: `LV${suffix.slice(-6)}`.toUpperCase().slice(0, 12) }).expect(200)).body as BusinessApplicationDetail;
    expect(saved.setupSaved).toBe(true);

    // The basic fields are still required.
    const missing = await submit({ ...basic, city: '', state: '', totalRooms: undefined }).expect(400);
    const missingText = (missing.body as { message: string[] }).message.join(' | ');
    expect(missingText).toContain('Enter the city or town.');
    expect(missingText).toContain('Choose the state.');
    expect(missingText).toContain('Total rooms must be a whole number.');
  });

  // The full form (owner request 2026-12-18): business contact number, every location with its rooms, floors, and room
  // types, tax rate, GRC number format, check-out type, business users, and features.
  it('saves every location, the users, the GRC format, and the check-out type', async () => {
    const suffix = uniqueSuffix();
    const full = {
      businessName: `Hill Breeze Hotels ${suffix}`,
      propertyType: 'HOTEL',
      businessPhone: '+91 484 2300000',
      gstin: '32abcde1234f1z5',
      city: 'Kochi',
      state: 'Kerala',
      ownerName: 'Meera Joseph',
      phone: '+91 98470 22222',
      email: `meera.${suffix}@hillbreeze.test`,
      gstRatePercent: '12.5',
      grcMode: 'CUSTOM',
      grcPrefix: 'hb-',
      grcStartNumber: 101,
      grcDigits: 5,
      stayTimingPolicy: 'TWENTY_FOUR_HOURS',
      checkInTime: null,
      checkOutTime: null,
      branches: [
        { name: `Hill Breeze Kochi ${suffix}`, address: 'MG Road, Ernakulam', rooms: 20, floors: 4, roomTypes: [{ name: 'Deluxe', rooms: 12, rate: '3200', capacity: 2 }, { name: 'Suite', rooms: 8, rate: '5600', capacity: 3 }] },
        { name: 'Hill Breeze Munnar', address: 'Old Munnar, Idukki', rooms: 10, floors: null, roomTypes: [{ name: 'Cottage', rooms: 4, rate: '2000' }] },
      ],
      totalRooms: 30,
      businessUsers: [
        { name: 'Arun Das', email: 'Arun.Das@HillBreeze.test', role: 'MANAGER' },
        { name: 'Sara K', email: 'sara@hillbreeze.test', role: 'RECEPTIONIST' },
      ],
      modules: ['FRONT_DESK', 'HOUSEKEEPING'],
      interestedPlan: 'YEARLY',
      notes: null,
      referralCode: null,
      acceptTerms: true,
    };
    const sent = (await submit(full).expect(201)).body as { referenceNumber: string };
    const row = await findApplication(sent.referenceNumber);
    expect(row.totalRooms).toBe(30);
    const detail = (await get(`/${row.id}`).expect(200)).body as BusinessApplicationDetail;
    expect(detail.form).toMatchObject({
      businessPhone: '+91 484 2300000',
      gstRatePercent: '12.5',
      grcMode: 'CUSTOM',
      grcPrefix: 'HB-',
      grcStartNumber: 101,
      grcDigits: 5,
      stayTimingPolicy: 'TWENTY_FOUR_HOURS',
      locationsCount: 2,
      totalRooms: 30,
      propertyName: `Hill Breeze Kochi ${suffix}`,
      addressLine: 'MG Road, Ernakulam',
      floors: 4,
      businessUsers: [
        { name: 'Arun Das', email: 'arun.das@hillbreeze.test', role: 'MANAGER' },
        { name: 'Sara K', email: 'sara@hillbreeze.test', role: 'RECEPTIONIST' },
      ],
    });
    expect(detail.form.branches).toEqual([
      { name: `Hill Breeze Kochi ${suffix}`, address: 'MG Road, Ernakulam', rooms: 20, floors: 4, roomTypes: [{ name: 'Deluxe', rooms: 12, rate: '3200.00', capacity: 2 }, { name: 'Suite', rooms: 8, rate: '5600.00', capacity: 3 }] },
      // Guests per room is no longer asked (2026-12-18): 2 when left out.
      { name: 'Hill Breeze Munnar', address: 'Old Munnar, Idukki', rooms: 10, floors: null, roomTypes: [{ name: 'Cottage', rooms: 4, rate: '2000.00', capacity: 2 }] },
    ]);
    // The first location is the one the setup suggests.
    expect(detail.setup).toMatchObject({ locationName: `Hill Breeze Kochi ${suffix}`, taxRatePercent: '12.5', checkInTime: '14:00', checkOutTime: '11:00' });
    expect(detail.setup.roomTypes.map((type) => type.name)).toEqual(['Deluxe', 'Suite']);

    // Location and user checks.
    const bad = await submit({
      ...full,
      grcDigits: 12,
      stayTimingPolicy: 'SOMETIMES',
      branches: [
        { name: 'Same', address: 'Road 1, Kochi', rooms: 5, roomTypes: [{ name: 'Deluxe', rooms: 6, rate: '100', capacity: 2 }] },
        { name: 'same', address: 'x', rooms: 0, roomTypes: [] },
      ],
      businessUsers: [
        { name: 'A B', email: 'a@hillbreeze.test', role: 'OWNER' },
        { name: 'C D', email: 'not-an-email', role: 'STAFF' },
      ],
    }).expect(400);
    const badText = (bad.body as { message: string[] }).message.join(' | ');
    for (const message of ['GRC digits must be 1 to 9.', 'Choose the check-out type.', 'Enter each location address.', 'Each location needs at least 1 room.', 'Choose each user’s role.', 'Enter a valid email for each user.']) {
      expect(badText).toContain(message);
    }
    const mixed = await submit({
      ...full,
      branches: [
        { name: 'Same', address: 'Road 1, Kochi', rooms: 5, roomTypes: [{ name: 'Deluxe', rooms: 6, rate: '100', capacity: 2 }] },
        { name: 'same', address: 'Road 2, Kochi', rooms: 3, roomTypes: [] },
      ],
      businessUsers: [
        { name: 'A B', email: 'a@hillbreeze.test', role: 'STAFF' },
        { name: 'C D', email: 'A@hillbreeze.test', role: 'STAFF' },
      ],
    }).expect(400);
    const mixedText = (mixed.body as { message: string[] }).message.join(' | ');
    expect(mixedText).toContain('Location 1: The room types add up to 6 rooms, more than the 5 total rooms.');
    expect(mixedText).toContain('Each location needs a different name.');
    expect(mixedText).toContain('Each user needs a different email.');
  });

  it('continues an activation that stopped part-way without creating anything twice', async () => {
    const suffix = uniqueSuffix();
    const sent = (await submit(form(suffix)).expect(201)).body as { referenceNumber: string };
    const row = await findApplication(sent.referenceNumber);
    const detail = (await get(`/${row.id}`).expect(200)).body as BusinessApplicationDetail;
    await put(`/${row.id}/setup`, { ...detail.setup, locationCode: `CT${suffix.slice(-6)}`.toUpperCase() }).expect(200);
    await post(`/${row.id}/approve`).expect(200);

    // The Admin email is taken by someone else after approval: the business, location, and room types are created, then
    // the login fails.
    const other = await createTenant(prisma);
    await prisma.businessUser.update({ where: { id: other.users.MANAGER.id }, data: { email: `owner.${suffix}@greenvalley.test` } });
    const failed = await post(`/${row.id}/activate`);
    expect(failed.status).toBeGreaterThanOrEqual(400);
    let current = (await get(`/${row.id}`).expect(200)).body as BusinessApplicationDetail;
    expect(current.status).toBe('APPROVED');
    expect(current.created.businessId).not.toBeNull();
    expect(current.created.locationId).not.toBeNull();
    expect(current.created.adminUserId).toBeNull();
    // It cannot go back to review or be rejected once the business exists.
    await post(`/${row.id}/unapprove`).expect(409);
    await post(`/${row.id}/reject`, { reason: 'Changed mind' }).expect(409);

    // A new Admin email, then activation continues.
    await put(`/${row.id}/setup`, { ...current.setup, adminEmail: `admin.${suffix}@greenvalley.test` }).expect(200);
    const result = (await post(`/${row.id}/activate`).expect(200)).body as BusinessActivationResult;
    expect(result.application.created.businessId).toBe(current.created.businessId);
    current = result.application;
    expect(await prisma.business.count({ where: { name: `Green Valley Residency ${suffix}` } })).toBe(1);
    expect(await prisma.location.count({ where: { businessId: current.created.businessId! } })).toBe(1);
    expect(await prisma.roomType.count({ where: { locationId: current.created.locationId! } })).toBe(2);
    expect(result.adminEmail).toBe(`admin.${suffix}@greenvalley.test`);
  });

  it('rejects with a reason, reopens, and moves an approval back to review', async () => {
    const suffix = uniqueSuffix();
    const sent = (await submit(form(suffix)).expect(201)).body as { referenceNumber: string };
    const row = await findApplication(sent.referenceNumber);
    await post(`/${row.id}/reject`, { reason: '' }).expect(400);
    let detail = (await post(`/${row.id}/reject`, { reason: 'Duplicate of an earlier registration' }).expect(200)).body as BusinessApplicationDetail;
    expect(detail).toMatchObject({ status: 'REJECTED', rejectionReason: 'Duplicate of an earlier registration' });
    await patch(`/${row.id}`, { status: 'IN_REVIEW' }).expect(409);
    detail = (await post(`/${row.id}/reopen`).expect(200)).body as BusinessApplicationDetail;
    expect(detail).toMatchObject({ status: 'IN_REVIEW', rejectionReason: null });

    await put(`/${row.id}/setup`, { ...detail.setup, locationCode: `RJ${suffix.slice(-6)}`.toUpperCase() }).expect(200);
    await post(`/${row.id}/approve`).expect(200);
    detail = (await post(`/${row.id}/unapprove`).expect(200)).body as BusinessApplicationDetail;
    expect(detail).toMatchObject({ status: 'IN_REVIEW', approvedAt: null });

    // Another registration with the same email is shown as a match.
    const again = (await submit(form(`${suffix}b`, { email: `owner.${suffix}@greenvalley.test` })).expect(201)).body as { referenceNumber: string };
    const second = await findApplication(again.referenceNumber);
    const matches = ((await get(`/${second.id}`).expect(200)).body as BusinessApplicationDetail).matches;
    expect(matches.some((match) => match.kind === 'APPLICATION' && match.label.startsWith(sent.referenceNumber))).toBe(true);
  });

  it('refuses bad input with readable messages, keeps bots out, and is Super Admin only', async () => {
    const suffix = uniqueSuffix();
    const response = await submit(
      form(suffix, {
        businessName: '',
        propertyType: 'CASTLE',
        gstin: '12345',
        email: 'not-an-email',
        phone: 'call me',
        postalCode: '!',
        totalRooms: 0,
        roomTypes: [],
        checkInTime: '25:00',
        gstRatePercent: '150',
        acceptTerms: false,
      }),
    ).expect(400);
    const text = (response.body as { message: string[] }).message.join(' | ');
    for (const message of [
      'Enter the business name.',
      'Choose the type of property.',
      'Enter a valid GSTIN',
      'Enter a valid email address.',
      'Enter a valid mobile number.',
      'Enter a valid PIN code.',
      'Total rooms must be at least 1.',
      'Choose the check-in time.',
      'Enter the tax rate as a number from 0 to 100.',
      'Accept the terms to send the registration.',
    ]) {
      expect(text).toContain(message);
    }

    // Room types adding up to more than the total, repeated names, and the same check-in and check-out time.
    const mixed = await submit(form(suffix, { totalRooms: 10, roomTypes: [{ name: 'Deluxe', rooms: 8, rate: '100', capacity: 2 }, { name: 'deluxe', rooms: 8, rate: '100', capacity: 2 }], checkOutTime: '12:00' })).expect(400);
    const mixedText = (mixed.body as { message: string[] }).message.join(' | ');
    expect(mixedText).toContain('more than the 10 total rooms');
    expect(mixedText).toContain('Each room type needs a different name.');
    expect(mixedText).toContain('The check-in and check-out times must be different.');

    // The bot trap: answered, nothing saved.
    const name = `Bot Hotel ${suffix}`;
    await submit(form(suffix, { businessName: name, website: 'http://spam.test' })).expect(201);
    expect(await prisma.businessApplication.count({ where: { businessName: name } })).toBe(0);

    // Super Admin only.
    await http().get('/api/v1/super-admin/business-applications').expect(401);
    const tenant = await createTenant(prisma);
    const login = await http().post('/api/v1/auth/login').send({ role: 'ADMIN', email: tenant.users.ADMIN.email, password: tenant.users.ADMIN.password }).expect(200);
    const business = captureSession(login, SESSION_COOKIES.businessUser);
    await http().get('/api/v1/super-admin/business-applications').set(sessionHeaders(business)).expect(401);
  });
});
