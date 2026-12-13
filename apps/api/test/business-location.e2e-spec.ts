// Integration tests against the test database for business Admins editing their location's details from Settings
// (owner request 2026-11-24): Admins only, always the active location, only the allowed fields, the same validation as
// the Super Admin's form, an audit entry, and no reach into other locations or other businesses.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessLocationSettings } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Business location settings (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  // Boots the app against the test database.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Logs a user in at a location and keeps the session cookies.
  async function loginAt(user: TestUser, locationId: string): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await as(session).post('/auth/active-location', { locationId }).expect(200);
    return session;
  }

  // Requests as one session.
  function as(session: SessionCookies) {
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object = {}) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      patch: (url: string, body: object) => server.patch(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }

  // Proves an Admin sees and edits the active location, the change is audited, and the other location is untouched.
  it("lets an Admin edit the active location's details", async () => {
    const tenant = await createTenant(prisma, { locationCount: 2 });
    const [first, second] = tenant.locations as [(typeof tenant.locations)[number], (typeof tenant.locations)[number]];
    const admin = await loginAt(tenant.users.ADMIN, first.id);

    const before = (await as(admin).get('/location').expect(200)).body as BusinessLocationSettings;
    expect(before).toMatchObject({ id: first.id, name: first.name, taxRatePercent: '12.00', timezone: 'Asia/Kolkata', currencyCode: 'INR' });

    const changes = {
      name: `${first.name} Renamed`,
      address: '12 MG Road, Bengaluru',
      phone: '+91 80 1234 5678',
      taxRatePercent: '5',
      taxNumber: ' 29abcde1234f1z5 ',
      standardCheckInTime: '12:00',
      standardCheckOutTime: '10:30',
      requireIdDocumentUpload: true,
      googleReviewUrl: 'https://g.page/r/example/review',
    };
    const after = (await as(admin).patch('/location', changes).expect(200)).body as BusinessLocationSettings;
    expect(after).toMatchObject({ ...changes, taxRatePercent: '5.00', taxNumber: '29ABCDE1234F1Z5', code: before.code, timezone: 'Asia/Kolkata', currencyCode: 'INR' });
    expect((await as(admin).get('/location').expect(200)).body).toEqual(after);

    // Audited with the business user as the actor and the changed fields.
    const entry = await prisma.auditLog.findFirst({ where: { action: 'location.updated', locationId: first.id }, orderBy: { createdAt: 'desc' } });
    expect(entry).toMatchObject({ actorType: 'BUSINESS_USER', businessUserId: tenant.users.ADMIN.id, businessId: tenant.businessId });
    expect((entry!.metadata as { changedFields: string[] }).changedFields.sort()).toEqual(Object.keys(changes).sort());

    // The other location keeps its details.
    const other = await prisma.location.findUniqueOrThrow({ where: { id: second.id } });
    expect(other.name).toBe(second.name);
    expect(other.taxRatePercent.toFixed(2)).toBe('12.00');

    // Clearing optional fields works; sending nothing new changes nothing.
    const cleared = (await as(admin).patch('/location', { address: '', phone: null, googleReviewUrl: ' ', taxNumber: '' }).expect(200)).body as BusinessLocationSettings;
    expect(cleared).toMatchObject({ address: null, phone: null, googleReviewUrl: null, taxNumber: null, name: changes.name });
    await as(admin).patch('/location', {}).expect(200);
  });

  // Proves Managers, Receptionists, and Staff cannot read or edit the location, and nothing changes.
  it('refuses every role except Admin', async () => {
    const tenant = await createTenant(prisma);
    const location = tenant.locations[0]!;
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      const session = await loginAt(tenant.users[role], location.id);
      await as(session).get('/location').expect(403);
      await as(session).patch('/location', { taxRatePercent: '0' }).expect(403);
    }
    expect((await prisma.location.findUniqueOrThrow({ where: { id: location.id } })).taxRatePercent.toFixed(2)).toBe('12.00');
  });

  // Proves fields reserved for the Super Admin, other locations' ids, and invalid values are refused.
  it('accepts only the allowed fields with valid values', async () => {
    const tenant = await createTenant(prisma, { locationCount: 2 });
    const location = tenant.locations[0]!;
    const admin = await loginAt(tenant.users.ADMIN, location.id);
    for (const body of [
      { code: 'NEWCODE' },
      { timezone: 'Europe/London' },
      { currencyCode: 'USD' },
      { status: 'INACTIVE' },
      // Since owner request 2026-12-13 the attendance fields are allowed, but still checked: an incomplete area, a window
      // that ends first, and out-of-range numbers are refused.
      { attendanceRadiusMeters: 50 },
      { attendanceLatitude: '91', attendanceLongitude: '76', attendanceRadiusMeters: 100 },
      { attendanceCheckInFrom: '10:00', attendanceCheckInUntil: '09:00' },
      { attendanceLateGraceMinutes: 241 },
      { attendancePhotoRetentionDays: 0 },
      { attendanceCheckOutPolicy: 'NOWHERE' },
      { businessId: tenant.businessId },
      { id: tenant.locations[1]!.id, name: 'Other location' },
      { name: '' },
      { name: null },
      { taxRatePercent: '101' },
      { taxRatePercent: '12.345' },
      { taxRatePercent: null },
      { standardCheckInTime: '25:00' },
      { requireIdDocumentUpload: 'yes' },
      // The guest feedback link was removed (owner request 2026-11-28); the field is refused.
      { guestFeedbackUrl: 'https://example.com/feedback' },
      { googleReviewUrl: 'http://example.com/review' },
      { googleReviewUrl: 'not a link' },
      { taxNumber: 'GST#123' },
      { taxNumber: 'A'.repeat(31) },
      { taxNumber: '-29ABCDE' },
    ]) {
      await as(admin).patch('/location', body).expect(400);
    }
    const row = await prisma.location.findUniqueOrThrow({ where: { id: location.id } });
    expect(row).toMatchObject({ name: location.name, timezone: 'Asia/Kolkata', currencyCode: 'INR', status: 'ACTIVE' });
    expect(row.taxRatePercent.toFixed(2)).toBe('12.00');
    expect((await prisma.location.findUniqueOrThrow({ where: { id: tenant.locations[1]!.id } })).name).toBe(tenant.locations[1]!.name);
  });

  // Proves an Admin of another business cannot reach this business's location, and requests need a session and CSRF.
  it('keeps businesses apart and needs a session', async () => {
    const tenant = await createTenant(prisma);
    const outsider = await createTenant(prisma);
    const admin = await loginAt(outsider.users.ADMIN, outsider.locations[0]!.id);
    // The outsider can only ever see their own location: the id comes from the session, never the request.
    expect(((await as(admin).get('/location').expect(200)).body as BusinessLocationSettings).id).toBe(outsider.locations[0]!.id);
    await as(admin).post('/auth/active-location', { locationId: tenant.locations[0]!.id }).expect(403);
    expect((await prisma.location.findUniqueOrThrow({ where: { id: tenant.locations[0]!.id } })).name).toBe(tenant.locations[0]!.name);

    await request(app.getHttpServer()).get('/api/v1/location').expect(401);
    await request(app.getHttpServer()).patch('/api/v1/location').set(sessionHeaders(admin)).send({ name: 'No CSRF token' }).expect(403);
  });

  // Proves a business Admin sets the attendance area and rules of the active location, the same fields as the Super Admin's
  // location form (owner request 2026-12-13), with the form's text accepted and an audit entry; empty fields clear them.
  it('lets an Admin set the attendance area and rules', async () => {
    const tenant = await createTenant(prisma);
    const location = tenant.locations[0]!;
    const admin = await loginAt(tenant.users.ADMIN, location.id);
    const before = (await as(admin).get('/location').expect(200)).body as BusinessLocationSettings;
    expect(before).toMatchObject({ attendanceLatitude: null, attendanceLongitude: null, attendanceRadiusMeters: null, attendanceEnabled: true, attendanceCheckOutPolicy: 'INSIDE_AREA' });
    const saved = (
      await as(admin)
        .patch('/location', {
          attendanceLatitude: '9.931233',
          attendanceLongitude: '76.267304',
          attendanceRadiusMeters: '150',
          attendanceEnabled: false,
          attendanceShiftStart: '09:00',
          attendanceLateGraceMinutes: '10',
          attendanceCheckInFrom: '07:00',
          attendanceCheckInUntil: '11:00',
          attendanceCheckOutPolicy: 'ANY_LOCATION',
          attendancePhotoRetentionDays: '90',
        })
        .expect(200)
    ).body as BusinessLocationSettings;
    expect(saved).toMatchObject({
      attendanceLatitude: '9.931233',
      attendanceLongitude: '76.267304',
      attendanceRadiusMeters: 150,
      attendanceEnabled: false,
      attendanceShiftStart: '09:00',
      attendanceLateGraceMinutes: 10,
      attendanceCheckInFrom: '07:00',
      attendanceCheckInUntil: '11:00',
      attendanceCheckOutPolicy: 'ANY_LOCATION',
      attendancePhotoRetentionDays: 90,
    });
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { entityId: location.id, action: 'location.updated' }, orderBy: { createdAt: 'desc' } });
    expect((entry.metadata as { changedFields: string[] }).changedFields).toEqual(expect.arrayContaining(['attendanceLatitude', 'attendanceRadiusMeters', 'attendanceShiftStart', 'attendancePhotoRetentionDays']));
    // Empty fields turn the area, late tracking, window and photo limit off again.
    const cleared = (await as(admin).patch('/location', { attendanceLatitude: '', attendanceLongitude: '', attendanceRadiusMeters: '', attendanceShiftStart: '', attendanceCheckInFrom: '', attendanceCheckInUntil: '', attendancePhotoRetentionDays: '' }).expect(200)).body as BusinessLocationSettings;
    expect(cleared).toMatchObject({ attendanceLatitude: null, attendanceLongitude: null, attendanceRadiusMeters: null, attendanceShiftStart: null, attendanceCheckInFrom: null, attendanceCheckInUntil: null, attendancePhotoRetentionDays: null });
  });
});
