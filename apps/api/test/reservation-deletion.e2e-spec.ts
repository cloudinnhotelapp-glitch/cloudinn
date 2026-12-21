// Integration tests for deleting a reservation, walk-in check-in, or stay from the lists (owner request 2026-11-20)
// against the test database: Admins only, with a reason; the booking leaves every list, count, and report; its rooms are
// freed (a guest in house is taken out and the room becomes vacant); payments and bills stay in the database; audited;
// other businesses cannot touch it.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Fixture locations use Asia/Kolkata; dates are counted from "today" there.
const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Deleting reservations (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  let rooms: string[];
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let otherAdmin: SessionCookies;

  // Logs one business user in.
  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  // Requests as a role or session.
  function as(who: BusinessRole | SessionCookies) {
    const session = typeof who === 'string' ? sessions[who] : who;
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      delete: (url: string, body: object) => server.delete(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }

  // A fresh guest in the tested business.
  async function guest(): Promise<string> {
    return (await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Del Guest ${uniqueSuffix()}` } })).id;
  }

  // The numbers shown in the reservation lists (booked and walk-in).
  async function listed(kind: 'BOOKED' | 'WALK_IN'): Promise<string[]> {
    const page = await as('ADMIN').get('/reservations').query({ kind, pageSize: 100 }).expect(200);
    return page.body.items.map((row: { reservationNumber: string }) => row.reservationNumber);
  }

  // One business with three rooms, and another business.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    other = await createTenant(prisma);
    rooms = tenant.locations[0]!.roomIds;
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(other, 'ADMIN');
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Proves a confirmed reservation with an advance is deleted by an Admin only: gone from the lists, the detail, the
  // dashboard, and the report; the room can be booked again; the payment row stays; the deletion is audited.
  it('deletes a reservation for Admins only and frees its room', async () => {
    const reportBefore = (await as('ADMIN').get('/reports/summary').query({ from: today, to: today }).expect(200)).body;
    const made = await as('RECEPTIONIST')
      .post('/reservations', { guestId: await guest(), checkInDate: d(0), checkOutDate: d(2), adults: 1, rooms: [{ roomId: rooms[0] }], advance: { amount: '1000', method: 'CASH' } })
      .expect(201);
    const { id, reservationNumber } = made.body as { id: string; reservationNumber: string };
    expect(await listed('BOOKED')).toContain(reservationNumber);
    const dashboardBefore = (await as('ADMIN').get('/dashboard').expect(200)).body;

    // Managers and Receptionists may not delete; another business cannot see it.
    await as('RECEPTIONIST').delete(`/reservations/${id}`, { reason: 'Entered by mistake' }).expect(403);
    await as('MANAGER').delete(`/reservations/${id}`, { reason: 'Entered by mistake' }).expect(403);
    await as(otherAdmin).delete(`/reservations/${id}`, { reason: 'Entered by mistake' }).expect(404);

    await as('ADMIN').delete(`/reservations/${id}`, { reason: 'Entered by mistake' }).expect(204);

    // Gone from the lists and the detail; deleting again finds nothing.
    expect(await listed('BOOKED')).not.toContain(reservationNumber);
    await as('ADMIN').get(`/reservations/${id}`).expect(404);
    await as('ADMIN').delete(`/reservations/${id}`, { reason: 'Entered by mistake' }).expect(404);
    const arrivals = (await as('ADMIN').get('/check-in/arrivals').expect(200)).body as { id: string }[];
    expect(arrivals.map((row) => row.id)).not.toContain(id);
    await as('ADMIN').post(`/check-in/reservations/${id}`, { noPaymentReceived: true }).expect(404);

    // Left out of the dashboard counts and the report; the payment row itself is kept (payments are append-only).
    const dashboardAfter = (await as('ADMIN').get('/dashboard').expect(200)).body;
    expect(dashboardAfter.arrivalsToday).toBe(dashboardBefore.arrivalsToday - 1);
    expect(dashboardAfter.currentReservations).toBe(dashboardBefore.currentReservations - 1);
    const reportAfter = (await as('ADMIN').get('/reports/summary').query({ from: today, to: today }).expect(200)).body;
    expect(reportAfter.payments).toEqual(reportBefore.payments);
    expect(reportAfter.reservations).toEqual(reportBefore.reservations);
    expect(reportAfter.occupancy.soldRoomNights).toBe(reportBefore.occupancy.soldRoomNights);
    expect(await prisma.payment.count({ where: { reservationId: id } })).toBe(1);

    // The room is free for the same dates again.
    const again = await as('RECEPTIONIST').post('/reservations', { guestId: await guest(), checkInDate: d(0), checkOutDate: d(2), adults: 1, rooms: [{ roomId: rooms[0] }] }).expect(201);
    // The popup sends no reason (owner request 2026-12-21).
    await request(app.getHttpServer()).delete(`/api/v1/reservations/${again.body.id}`).set(sessionHeaders(sessions.ADMIN, true)).expect(204);
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: again.body.id } })).toMatchObject({ deletionReason: null, deletedByUserId: tenant.users.ADMIN.id });
    await as('RECEPTIONIST').post('/reservations', { guestId: await guest(), checkInDate: d(0), checkOutDate: d(2), adults: 1, rooms: [{ roomId: rooms[0] }] }).expect(201);

    // Stored as deleted with who and why, and audited without personal details.
    const row = await prisma.reservation.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ deletionReason: 'Entered by mistake', deletedByUserId: tenant.users.ADMIN.id, status: 'CONFIRMED' });
    expect(row.deletedAt).toBeInstanceOf(Date);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'reservation.deleted' } });
    expect(audit.metadata).toMatchObject({ reservationNumber, status: 'CONFIRMED', reason: 'Entered by mistake', guestsTakenOut: [] });
  });

  // Proves a walk-in guest still in house is taken out when the walk-in is deleted: the stay is closed, the room becomes
  // vacant and can take the next guest, and the stay leaves the check-out list, its bill, and the walk-in list.
  it('deletes a walk-in check-in and empties the room', async () => {
    const name = `Walk Del ${uniqueSuffix()}`;
    const done = await as('RECEPTIONIST')
      .post('/check-in/walk-in', {
        guest: { fullName: name, phone: '+91 98450 22222', idDocumentType: 'PASSPORT', idDocumentNumber: `D${Date.now().toString().slice(-7)}` },
        checkOutDate: d(1),
        adults: 1,
        room: { roomId: rooms[1] },
        payments: [{ amount: '500', method: 'UPI' }],
      })
      .expect(201);
    const stayId = done.body.stays[0].stayId as string;
    const number = done.body.reservationNumber as string;
    expect(await listed('WALK_IN')).toContain(number);
    expect((await prisma.room.findUniqueOrThrow({ where: { id: rooms[1] } })).occupancyStatus).toBe('OCCUPIED');

    await as('ADMIN').delete(`/reservations/${done.body.reservationId}`, { reason: 'Duplicate walk-in entry' }).expect(204);

    expect(await listed('WALK_IN')).not.toContain(number);
    const inHouse = (await as('ADMIN').get('/check-out/stays').expect(200)).body as { id: string }[];
    expect(inHouse.map((stay) => stay.id)).not.toContain(stayId);
    await as('ADMIN').get(`/check-out/stays/${stayId}`).expect(404);
    expect((await as('ADMIN').get('/bills').query({ reservationId: done.body.reservationId }).expect(200)).body).toEqual([]);
    await as('ADMIN').get('/registration-cards').query({ reservationId: done.body.reservationId }).expect(404);
    expect(await prisma.stay.findUniqueOrThrow({ where: { id: stayId } })).toMatchObject({ status: 'CHECKED_OUT', checkedOutByUserId: tenant.users.ADMIN.id });
    expect((await prisma.room.findUniqueOrThrow({ where: { id: rooms[1] } })).occupancyStatus).toBe('VACANT');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: done.body.reservationId, action: 'reservation.deleted' } });
    expect(audit.metadata).toMatchObject({ status: 'CHECKED_IN', source: 'WALK_IN', guestsTakenOut: ['102'] });
    expect(JSON.stringify(audit.metadata)).not.toContain(name);

    // The room takes the next walk-in at once.
    const next = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Next Guest ${uniqueSuffix()}`, idDocumentType: 'NATIONAL_ID', idDocumentNumber: `N${uniqueSuffix().toUpperCase()}` } });
    await as('RECEPTIONIST').post('/check-in/walk-in', { guestId: next.id, checkOutDate: d(1), adults: 1, room: { roomId: rooms[1] }, noPaymentReceived: true }).expect(201);
  });

  // Proves a stay already checked out can be deleted: its finalized bill and payments leave the report and the bill
  // pages, while the bill and payment rows stay in the database.
  it('deletes a checked-out stay and leaves its bill out of the report', async () => {
    const reportBefore = (await as('ADMIN').get('/reports/summary').query({ from: today, to: today }).expect(200)).body;
    const done = await as('RECEPTIONIST')
      .post('/check-in/walk-in', {
        guest: { fullName: `Out Del ${uniqueSuffix()}`, phone: '+91 98450 33333', idDocumentType: 'PASSPORT', idDocumentNumber: `E${Date.now().toString().slice(-7)}` },
        checkOutDate: d(1),
        adults: 1,
        room: { roomId: rooms[2] },
        noPaymentReceived: true,
      })
      .expect(201);
    const stayId = done.body.stays[0].stayId as string;
    const out = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}`, { payments: [{ amount: '3360', method: 'CASH' }] }).expect(201)).body;
    expect(out).toMatchObject({ total: '3360.00', balance: '0.00' });
    const bill = await prisma.bill.findFirstOrThrow({ where: { stayId } });
    const reportMid = (await as('ADMIN').get('/reports/summary').query({ from: today, to: today }).expect(200)).body;
    expect(reportMid.bills.finalized).toBe(reportBefore.bills.finalized + 1);

    await as('ADMIN').delete(`/reservations/${done.body.reservationId}`, { reason: 'Test stay, not a real guest' }).expect(204);

    const reportAfter = (await as('ADMIN').get('/reports/summary').query({ from: today, to: today }).expect(200)).body;
    expect(reportAfter.bills).toEqual(reportBefore.bills);
    expect(reportAfter.payments).toEqual(reportBefore.payments);
    expect(reportAfter.occupancy.soldRoomNights).toBe(reportBefore.occupancy.soldRoomNights);
    await as('ADMIN').get(`/bills/${bill.id}`).expect(404);
    expect(await listed('WALK_IN')).not.toContain(done.body.reservationNumber);
    // Nothing is physically removed: the bill and payment rows are kept for the audit trail.
    expect(await prisma.bill.count({ where: { id: bill.id, status: 'FINALIZED' } })).toBe(1);
    expect(await prisma.payment.count({ where: { reservationId: done.body.reservationId } })).toBe(1);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: done.body.reservationId, action: 'reservation.deleted' } });
    expect(audit.metadata).toMatchObject({ status: 'CHECKED_OUT', guestsTakenOut: [] });
  });
});
