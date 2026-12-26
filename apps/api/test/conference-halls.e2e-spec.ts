// Integration tests for conference halls (owner request 2026-11-27) against the test database: hall setup and who may do
// it, booking with tax and totals, the overlap check (cancelled bookings free the time), seats, past dates, editing,
// completing with the amount paid, cancelling with a reason (Admins and Managers only), list filters, the hall bill
// details, deactivation while bookings are ahead, the Super Admin's hall setup, and isolation between locations and
// businesses.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type ConferenceHallView, type HallBookingDetail, type HallBookingList } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Conference halls (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let secondLocation: SessionCookies;
  let otherAdmin: SessionCookies;
  let superAdmin: SessionCookies;

  // Logs one business user in at the given location of their business.
  async function login(t: TestTenant, role: BusinessRole, locationIndex = 0): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (response.body.activeLocationId !== t.locations[locationIndex]!.id) {
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: t.locations[locationIndex]!.id }).expect(200);
    }
    return session;
  }

  // Requests as a role or session.
  function as(who: BusinessRole | SessionCookies) {
    const session = typeof who === 'string' ? sessions[who] : who;
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      patch: (url: string, body: object) => server.patch(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }

  // Adds a hall through the Super Admin, who alone adds halls (owner request 2026-12-24), at a location of the business.
  function addHall(body: object, locationIndex = 0) {
    return as(superAdmin).post(`/super-admin/locations/${tenant.locations[locationIndex]!.id}/conference-halls`, body);
  }

  // Adds a hall (30 seats; 1000 an hour, 3500 a half day, 6000 a full day).
  async function hall(name = 'Board Room'): Promise<ConferenceHallView> {
    return (await addHall({ name: `${name} ${uniqueSuffix()}`, capacity: 30, hourlyRate: '1000', halfDayRate: '3500', fullDayRate: '6000' }).expect(201)).body;
  }

  // A valid booking body for a hall.
  function booking(hallId: string, overrides: Record<string, unknown> = {}) {
    return { hallId, date: d(3), startTime: '09:00', endTime: '13:00', rateType: 'HALF_DAY', guestName: 'Asha Rao', companyName: 'Rao Traders', phone: '+91 98450 12345', attendees: 20, purpose: 'Sales meeting', amount: '3500', paidAmount: '1000', ...overrides };
  }

  // A business with two locations, and another business.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { locationCount: 2, assignments: { RECEPTIONIST: [0] } });
    other = await createTenant(prisma);
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    secondLocation = await login(tenant, 'ADMIN', 1);
    otherAdmin = await login(other, 'ADMIN');
    const admin = await createSuperAdmin(prisma, false);
    superAdmin = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200), SESSION_COOKIES.superAdmin);
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Hall setup: Admins and Managers add and edit halls; Receptionists only see them; names are unique per location.
  it('sets up halls with seats and rates', async () => {
    // Halls are optional: the session says whether the location has one (the app shows the menu only then).
    const hasHalls = async () => ((await as('RECEPTIONIST').get('/auth/me').expect(200)).body.locations as { id: string; hasConferenceHalls: boolean }[]).find((l) => l.id === tenant.locations[0]!.id)!.hasConferenceHalls;
    expect(await hasHalls()).toBe(false);
    const name = `Banquet ${uniqueSuffix()}`;
    // Only the Super Admin adds halls (owner request 2026-12-24): business Admins and Managers are refused.
    for (const role of ['ADMIN', 'MANAGER'] as const) {
      const refused = await as(role).post('/conference-halls', { name: `Mine ${uniqueSuffix()}`, capacity: 10, hourlyRate: '1', halfDayRate: '1', fullDayRate: '1' }).expect(403);
      expect(refused.body.message).toBe('Only the Super Admin can add conference halls. Contact CloudMyHotel support to add a hall.');
    }
    expect(await hasHalls()).toBe(false);
    const created = (await addHall({ name: `  ${name} `, capacity: 120, hourlyRate: 2500, halfDayRate: '8000', fullDayRate: '15000.50', notes: 'Projector' }).expect(201))
      .body as ConferenceHallView;
    expect(created).toMatchObject({ name, capacity: 120, hourlyRate: '2500.00', halfDayRate: '8000.00', fullDayRate: '15000.50', notes: 'Projector', isActive: true, upcomingBookings: 0 });
    expect(await hasHalls()).toBe(true);
    // Only active halls count.
    await as('ADMIN').post(`/conference-halls/${created.id}/deactivate`, {}).expect(200);
    expect(await hasHalls()).toBe(false);
    await as('ADMIN').post(`/conference-halls/${created.id}/activate`, {}).expect(200);

    const invalid = await addHall({ name: 'X', capacity: 0, hourlyRate: '-1', halfDayRate: 'abc', fullDayRate: '1.234' }).expect(400);
    expect(invalid.body.message).toEqual(
      expect.arrayContaining([expect.stringContaining('hall name'), expect.stringContaining('Seats must be'), expect.stringContaining('Hourly rate'), expect.stringContaining('Half-day rate'), expect.stringContaining('Full-day rate')]),
    );
    await addHall({ name, capacity: 10, hourlyRate: '1', halfDayRate: '1', fullDayRate: '1' }).expect(409);

    const edited = (await as('MANAGER').patch(`/conference-halls/${created.id}`, { capacity: 150, notes: '' }).expect(200)).body as ConferenceHallView;
    expect(edited).toMatchObject({ capacity: 150, notes: null });

    // Receptionists see the halls (to book) but cannot change them.
    const seen = (await as('RECEPTIONIST').get('/conference-halls').expect(200)).body as ConferenceHallView[];
    expect(seen.map((h) => h.id)).toContain(created.id);
    await as('RECEPTIONIST').post('/conference-halls', { name: 'Not allowed', capacity: 5, hourlyRate: '1', halfDayRate: '1', fullDayRate: '1' }).expect(403);
    await as('RECEPTIONIST').patch(`/conference-halls/${created.id}`, { capacity: 5 }).expect(403);
    await as('RECEPTIONIST').post(`/conference-halls/${created.id}/deactivate`, {}).expect(403);

    // Halls are per location and per business.
    expect(((await as(secondLocation).get('/conference-halls').expect(200)).body as ConferenceHallView[]).map((h) => h.id)).not.toContain(created.id);
    await as(secondLocation).patch(`/conference-halls/${created.id}`, { capacity: 5 }).expect(404);
    await as(otherAdmin).patch(`/conference-halls/${created.id}`, { capacity: 5 }).expect(404);
  });

  // Booking: tax at the location's rate (12%), totals and balance, the booking number, and the hall bill details.
  it('books a hall with tax, totals, and the hall bill details', async () => {
    const room = await hall();
    const created = (await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id)).expect(201)).body as HallBookingDetail;
    expect(created).toMatchObject({
      status: 'CONFIRMED',
      hallId: room.id,
      hallName: room.name,
      date: d(3),
      startTime: '09:00',
      endTime: '13:00',
      rateType: 'HALF_DAY',
      guestName: 'Asha Rao',
      companyName: 'Rao Traders',
      attendees: 20,
      amount: '3500.00',
      taxRatePercent: '12.00',
      taxAmount: '420.00',
      total: '3920.00',
      paidAmount: '1000.00',
      balance: '2920.00',
      currencyCode: 'INR',
    });
    expect(created.bookingNumber).toMatch(/^CH-\d{4,}$/);
    expect(created.property.locationName).toBe(tenant.locations[0]!.name);
    // No logo uploaded, so the hall bill prints none (owner request 2026-12-22 "add business logo to all invoices").
    expect(created.property.logoUpdatedAt).toBeNull();
    expect(created.createdBy).toBeTruthy();
    expect((await as('RECEPTIONIST').get('/conference-hall-bookings/pricing').expect(200)).body).toEqual({ taxRatePercent: '12.00', currencyCode: 'INR', today });

    // The next booking of the location gets the next number.
    const next = (await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { startTime: '14:00', endTime: '16:00', rateType: 'HOURLY', amount: '2000', paidAmount: '0' })).expect(201))
      .body as HallBookingDetail;
    expect(Number(next.bookingNumber.slice(3))).toBe(Number(created.bookingNumber.slice(3)) + 1);
    expect(next).toMatchObject({ taxAmount: '240.00', total: '2240.00', balance: '2240.00' });

    // The detail and the list show it; other locations and businesses cannot.
    expect((await as('MANAGER').get(`/conference-hall-bookings/${created.id}`).expect(200)).body).toMatchObject({ id: created.id, total: '3920.00' });
    await as(secondLocation).get(`/conference-hall-bookings/${created.id}`).expect(404);
    await as(otherAdmin).get(`/conference-hall-bookings/${created.id}`).expect(404);
    const listed = (await as('RECEPTIONIST').get(`/conference-hall-bookings?from=${d(3)}&to=${d(3)}&hallId=${room.id}`).expect(200)).body as HallBookingList;
    expect(listed.items.map((b) => b.id)).toEqual([created.id, next.id]);
    expect(listed.truncated).toBe(false);
    expect(((await as(secondLocation).get(`/conference-hall-bookings?from=${d(3)}&to=${d(3)}`).expect(200)).body as HallBookingList).items).toHaveLength(0);
  });

  // The overlap check, seats, times, past dates, inactive halls, and paid amounts.
  it('refuses overlapping, oversized, past, and invalid bookings', async () => {
    const room = await hall();
    const first = (await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { startTime: '10:00', endTime: '12:00', rateType: 'HOURLY', amount: '2000' })).expect(201))
      .body as HallBookingDetail;

    const clash = await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { startTime: '11:30', endTime: '13:00' })).expect(409);
    expect(clash.body.message).toContain(`already booked from 10:00 am to 12:00 pm on this day (${first.bookingNumber})`);
    await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { startTime: '09:00', endTime: '15:00' })).expect(409);
    // Back to back is fine; another hall at the same time is fine.
    await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { startTime: '12:00', endTime: '13:00', rateType: 'HOURLY', amount: '1000', paidAmount: '0' })).expect(201);
    const otherHall = await hall('Seminar');
    await as('RECEPTIONIST').post('/conference-hall-bookings', booking(otherHall.id, { startTime: '10:00', endTime: '12:00' })).expect(201);

    const tooMany = await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { date: d(4), attendees: 31 })).expect(400);
    expect(tooMany.body.message.join(' ')).toContain('seats 30');
    const backwards = await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { date: d(4), startTime: '13:00', endTime: '09:00' })).expect(400);
    expect(backwards.body.message.join(' ')).toContain('end time must be later');
    const past = await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { date: d(-1) })).expect(400);
    expect(past.body.message.join(' ')).toContain('cannot be in the past');
    const overpaid = await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { date: d(4), paidAmount: '5000' })).expect(400);
    expect(overpaid.body.message.join(' ')).toContain('cannot be more than the total of 3920.00');
    const invalid = await as('RECEPTIONIST').post('/conference-hall-bookings', { hallId: room.id, date: 'soon', startTime: '9am', endTime: '25:00', rateType: 'WEEKLY', guestName: '', phone: 'x', attendees: 0, amount: '-5' }).expect(400);
    expect(invalid.body.message.length).toBeGreaterThanOrEqual(7);

    // A hall of another location cannot be booked here.
    const elsewhere = (await addHall({ name: `Far ${uniqueSuffix()}`, capacity: 10, hourlyRate: '1', halfDayRate: '1', fullDayRate: '1' }, 1).expect(201)).body as ConferenceHallView;
    await as('RECEPTIONIST').post('/conference-hall-bookings', booking(elsewhere.id)).expect(400);

    // A hall with bookings ahead cannot be deactivated; an inactive hall cannot be booked.
    const blocked = await as('MANAGER').post(`/conference-halls/${room.id}/deactivate`, {}).expect(409);
    expect(blocked.body.message).toContain('upcoming booking');
    const spare = await hall('Spare');
    expect((await as('MANAGER').post(`/conference-halls/${spare.id}/deactivate`, {}).expect(200)).body).toMatchObject({ isActive: false });
    const inactive = await as('RECEPTIONIST').post('/conference-hall-bookings', booking(spare.id)).expect(400);
    expect(inactive.body.message.join(' ')).toContain('inactive');
    await as('MANAGER').post(`/conference-halls/${spare.id}/activate`, {}).expect(200);
  });

  // Editing, completing with the amount paid, and cancelling with a reason (Admins and Managers only).
  it('edits, completes, and cancels bookings', async () => {
    const room = await hall();
    const created = (await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id)).expect(201)).body as HallBookingDetail;

    // Editing recalculates with the agreed tax rate and checks the overlap again (not with itself).
    const edited = (await as('RECEPTIONIST').patch(`/conference-hall-bookings/${created.id}`, booking(room.id, { startTime: '09:00', endTime: '18:00', rateType: 'FULL_DAY', amount: '6000', attendees: 25 })).expect(200))
      .body as HallBookingDetail;
    expect(edited).toMatchObject({ endTime: '18:00', rateType: 'FULL_DAY', attendees: 25, taxAmount: '720.00', total: '6720.00', paidAmount: '1000.00', balance: '5720.00' });

    // Cancelling: Receptionists cannot; a reason is needed; the time is free again.
    await as('RECEPTIONIST').post(`/conference-hall-bookings/${created.id}/cancel`, { reason: 'Client postponed' }).expect(403);
    await as('MANAGER').post(`/conference-hall-bookings/${created.id}/cancel`, { reason: 'x' }).expect(400);
    const cancelled = (await as('MANAGER').post(`/conference-hall-bookings/${created.id}/cancel`, { reason: 'Client postponed' }).expect(200)).body as HallBookingDetail;
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelReason: 'Client postponed', balance: '0.00' });
    expect(cancelled.cancelledBy).toBeTruthy();
    await as('MANAGER').post(`/conference-hall-bookings/${created.id}/cancel`, { reason: 'Again' }).expect(409);
    await as('RECEPTIONIST').patch(`/conference-hall-bookings/${created.id}`, booking(room.id)).expect(409);

    const rebooked = (await as('RECEPTIONIST').post('/conference-hall-bookings', booking(room.id, { startTime: '10:00', endTime: '17:00', rateType: 'FULL_DAY', amount: '6000', paidAmount: '0' })).expect(201))
      .body as HallBookingDetail;

    // Completing records the amount paid in all (never more than the total); then it cannot be changed.
    await as('RECEPTIONIST').post(`/conference-hall-bookings/${rebooked.id}/complete`, { paidAmount: '9999' }).expect(400);
    const completed = (await as('RECEPTIONIST').post(`/conference-hall-bookings/${rebooked.id}/complete`, { paidAmount: '6720' }).expect(200)).body as HallBookingDetail;
    expect(completed).toMatchObject({ status: 'COMPLETED', paidAmount: '6720.00', balance: '0.00' });
    expect(completed.completedAt).toBeTruthy();
    await as('RECEPTIONIST').patch(`/conference-hall-bookings/${rebooked.id}`, booking(room.id)).expect(409);
    await as('MANAGER').post(`/conference-hall-bookings/${rebooked.id}/cancel`, { reason: 'Too late' }).expect(409);

    // Filters: status and search (guest, company, phone, booking number).
    const byStatus = (await as('RECEPTIONIST').get(`/conference-hall-bookings?hallId=${room.id}&status=CANCELLED`).expect(200)).body as HallBookingList;
    expect(byStatus.items.map((b) => b.id)).toEqual([created.id]);
    const byNumber = (await as('RECEPTIONIST').get(`/conference-hall-bookings?search=${rebooked.bookingNumber.toLowerCase()}`).expect(200)).body as HallBookingList;
    expect(byNumber.items.map((b) => b.id)).toEqual([rebooked.id]);
    const byCompany = (await as('RECEPTIONIST').get(`/conference-hall-bookings?hallId=${room.id}&search=rao trad`).expect(200)).body as HallBookingList;
    expect(byCompany.items).toHaveLength(2);
    await as('RECEPTIONIST').get(`/conference-hall-bookings?from=${d(5)}&to=${d(1)}`).expect(400);

    // Every change is audited.
    const actions = (await prisma.auditLog.findMany({ where: { entityId: { in: [created.id, rebooked.id] } }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['hall_booking.created', 'hall_booking.updated', 'hall_booking.cancelled', 'hall_booking.completed']));
  });

  // The Super Admin sets up halls of any location; business users cannot use those routes.
  it('lets the Super Admin manage halls of a location', async () => {
    const locationId = tenant.locations[1]!.id;
    const admin = await createSuperAdmin(prisma, false);
    const saLogin = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    const sa = as(captureSession(saLogin, SESSION_COOKIES.superAdmin));
    const base = `/super-admin/locations/${locationId}/conference-halls`;
    const created = (await sa.post(base, { name: `Sky Hall ${uniqueSuffix()}`, capacity: 60, hourlyRate: '1800', halfDayRate: '6000', fullDayRate: '11000' }).expect(201)).body as ConferenceHallView;
    expect((await sa.patch(`${base}/${created.id}`, { hourlyRate: '2000' }).expect(200)).body).toMatchObject({ hourlyRate: '2000.00' });
    expect((await sa.post(`${base}/${created.id}/deactivate`, {}).expect(200)).body).toMatchObject({ isActive: false });
    expect(((await sa.get(base).expect(200)).body as ConferenceHallView[]).map((h) => h.id)).toContain(created.id);
    // The business sees it at that location.
    expect(((await as(secondLocation).get('/conference-halls').expect(200)).body as ConferenceHallView[]).map((h) => h.id)).toContain(created.id);
    await as('ADMIN').get(base).expect(401);
  });
});
