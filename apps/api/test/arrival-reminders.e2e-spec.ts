// Integration tests for arrival reminders (owner request 2026-12-09: "for advance booking popup notifications 2 days before
// check-in and click to send WhatsApp reminders to that guest whatsapp"): confirmed bookings checking in 1 or 2 days from
// today are listed (not today's arrivals, not 3 days ahead, not cancelled or deleted); marking
// one as sent takes it off the list and is audited; it cannot be marked twice; another business gets 404; Admins,
// Managers, and Receptionists ("reservations.manage") all see the list. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, arrivalReminderMessage, type ArrivalReminders, type BusinessRole, propertyLabel } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('Arrival reminders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const post = (s: SessionCookies, path: string, body: object = {}) => request(app.getHttpServer()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));

  // Books one room for a new guest with a phone number, checking in `start` days from today.
  async function book(t: TestTenant, session: SessionCookies, roomId: string, start: number, name: string): Promise<{ id: string; reservationNumber: string }> {
    const guest = await prisma.guest.create({ data: { businessId: t.businessId, fullName: `${name} ${uniqueSuffix()}`, phone: '98450 11223' } });
    const response = await post(session, '/reservations', { guestId: guest.id, checkInDate: d(start), checkOutDate: d(start + 2), adults: 2, rooms: [{ roomId }] });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { id: string; reservationNumber: string };
  }

  // Proves which bookings are due, the details the message needs, and that sending takes the booking off the list.
  it('lists bookings 1 or 2 days before check-in and clears one once its WhatsApp reminder is sent', async () => {
    const tenant = await createTenant(prisma, { roomsPerLocation: 6 });
    const reception = await login(tenant, 'RECEPTIONIST');
    const rooms = tenant.locations[0]!.roomIds;
    await book(tenant, reception, rooms[0]!, 0, 'Today');
    const tomorrow = await book(tenant, reception, rooms[1]!, 1, 'Tomorrow');
    const inTwo = await book(tenant, reception, rooms[2]!, 2, 'InTwo');
    await book(tenant, reception, rooms[3]!, 3, 'InThree');
    const cancelled = await book(tenant, reception, rooms[4]!, 2, 'Cancelled');
    await prisma.reservation.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    const deleted = await book(tenant, reception, rooms[5]!, 1, 'Deleted');
    await prisma.reservation.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });

    const due = (await get(reception, '/arrival-reminders').expect(200)).body as ArrivalReminders;
    expect(due.total).toBe(2);
    expect(due.items.map((item) => item.reservationId)).toEqual([tomorrow.id, inTwo.id]);
    expect(due.items[0]).toMatchObject({ reservationNumber: tomorrow.reservationNumber, phone: '98450 11223', checkInDate: d(1), checkOutDate: d(3), daysToCheckIn: 1, adults: 2, children: 0 });
    expect(due.items[1]).toMatchObject({ daysToCheckIn: 2 });
    expect(due.items[0]!.rooms).toHaveLength(1);
    expect(due.items[0]!.rooms[0]).toMatch(/^\S+ \(.+\)$/);
    // The business name with the location (owner request 2026-12-24).
    const business = await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId }, select: { name: true } });
    expect(due.hotelName).toBe(propertyLabel(business.name, tenant.locations[0]!.name));

    // The prepared message names the guest, the hotel, the booking, and the dates.
    const message = arrivalReminderMessage(due.items[0]!, { name: due.hotelName, phone: '+91 484 2000000' });
    expect(message).toContain(`Dear ${due.items[0]!.guestName},`);
    expect(message).toContain(`your stay at ${due.hotelName} tomorrow`);
    expect(message).toContain(`Booking: ${tomorrow.reservationNumber}`);
    expect(message).toContain('Call us: +91 484 2000000');
    expect(arrivalReminderMessage(due.items[1]!, { name: 'H', phone: null })).not.toContain('tomorrow');

    // Sent: off the list, audited, and not again.
    await post(reception, `/arrival-reminders/${tomorrow.id}/sent`).expect(204);
    const after = (await get(reception, '/arrival-reminders').expect(200)).body as ArrivalReminders;
    expect(after.items.map((item) => item.reservationId)).toEqual([inTwo.id]);
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: tomorrow.id } })).arrivalReminderSentAt).toBeInstanceOf(Date);
    expect(await prisma.auditLog.count({ where: { entityId: tomorrow.id, action: 'reservation.arrival_reminder_sent' } })).toBe(1);
    await post(reception, `/arrival-reminders/${tomorrow.id}/sent`).expect(409);
    // A booking that is not due (3 days ahead) cannot be marked.
    const later = (await prisma.reservation.findFirstOrThrow({ where: { locationId: tenant.locations[0]!.id, checkInDate: new Date(`${d(3)}T00:00:00.000Z`) } })).id;
    await post(reception, `/arrival-reminders/${later}/sent`).expect(409);
  });

  // Proves the active business only and the permission.
  it('keeps reminders to the business and to users who handle reservations', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const booking = await book(tenant, admin, tenant.locations[0]!.roomIds[0]!, 2, 'Mine');
    const outsider = await login(other, 'ADMIN');
    expect(((await get(outsider, '/arrival-reminders').expect(200)).body as ArrivalReminders).total).toBe(0);
    await post(outsider, `/arrival-reminders/${booking.id}/sent`).expect(404);
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) {
      expect(((await get(await login(tenant, role), '/arrival-reminders').expect(200)).body as ArrivalReminders).items.map((item) => item.reservationId)).toContain(booking.id);
    }
    await get(admin, '/arrival-reminders/not-a-uuid/sent').expect(404);
    await post(admin, '/arrival-reminders/not-a-uuid/sent').expect(400);
  });
});
