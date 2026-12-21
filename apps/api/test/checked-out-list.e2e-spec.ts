// Integration tests for the checked-out list (owner request 2026-11-29: "checkin only checked in list, checkout checked out
// list"): GET /check-out/checked-out lists only checked-out stays of the active location, newest first, with each bill,
// searchable and paged; another business sees none. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type CheckedOutStay, type Paginated } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('Checked-out list (e2e)', () => {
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

  it('lists only checked-out stays, newest first, with their bills', async () => {
    const tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    const receptionist = await login(tenant, 'RECEPTIONIST');
    const rooms = tenant.locations[0]!.roomIds;
    const walkIn = async (roomId: string) => {
      const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Out Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `O${uniqueSuffix().toUpperCase()}` } });
      const done = (await post(receptionist, '/check-in/walk-in', { guestId: guest.id, checkOutDate: d(1), adults: 1, room: { roomId }, noPaymentReceived: true }).expect(201)).body as { stays: { stayId: string }[] };
      return { stayId: done.stays[0]!.stayId, guestName: guest.fullName };
    };
    const a = await walkIn(rooms[0]!);
    const b = await walkIn(rooms[1]!);
    await walkIn(rooms[2]!); // stays in house
    await post(receptionist, `/check-out/stays/${a.stayId}`, { payments: [{ amount: '3360', method: 'CASH' }] }).expect(201);
    await post(receptionist, `/check-out/stays/${b.stayId}`, { payments: [{ amount: '3360', method: 'CASH' }] }).expect(201);

    const list = (await get(receptionist, '/check-out/checked-out').expect(200)).body as Paginated<CheckedOutStay>;
    expect(list.total).toBe(2);
    expect(list.items.map((s) => s.roomNumber)).toEqual(['102', '101']);
    expect(list.items[0]).toMatchObject({ guest: { fullName: b.guestName }, walkIn: true, bill: { total: '3360.00', balance: '0.00' } });
    expect(list.items[0]!.bill!.billNumber).toMatch(/-B\d{6}$/);
    expect(list.items[0]!.checkedOutBy).toBeTruthy();

    // Search by room number and by guest name; paging.
    expect(((await get(receptionist, '/check-out/checked-out?search=101').expect(200)).body as Paginated<CheckedOutStay>).items.map((s) => s.roomNumber)).toEqual(['101']);
    expect(((await get(receptionist, `/check-out/checked-out?search=${encodeURIComponent(a.guestName)}`).expect(200)).body as Paginated<CheckedOutStay>).total).toBe(1);
    const page2 = (await get(receptionist, '/check-out/checked-out?page=2&pageSize=1').expect(200)).body as Paginated<CheckedOutStay>;
    expect([page2.total, page2.items.map((s) => s.roomNumber)]).toEqual([2, ['101']]);

    // From and To (owner request 2026-12-21) are whole hotel days, both included: 101 left at 11:59 pm on 9 March and 102
    // at midnight starting 10 March in India (both 9 March in UTC).
    await prisma.stay.update({ where: { id: a.stayId }, data: { checkedInAt: new Date('2026-03-08T06:00:00Z'), checkedOutAt: new Date('2026-03-09T18:29:00Z') } });
    await prisma.stay.update({ where: { id: b.stayId }, data: { checkedInAt: new Date('2026-03-08T06:00:00Z'), checkedOutAt: new Date('2026-03-09T18:30:00Z') } });
    const roomsOf = async (query: string) => ((await get(receptionist, `/check-out/checked-out?${query}`).expect(200)).body as Paginated<CheckedOutStay>).items.map((s) => s.roomNumber);
    expect(await roomsOf('from=2026-03-09&to=2026-03-09')).toEqual(['101']);
    expect(await roomsOf('from=2026-03-10&to=2026-03-10')).toEqual(['102']);
    expect(await roomsOf('from=2026-03-09&to=2026-03-10')).toEqual(['102', '101']);
    expect(await roomsOf('from=2026-03-10')).toEqual(['102']);
    expect(await roomsOf('to=2026-03-09')).toEqual(['101']);
    expect(await roomsOf('to=2026-03-08')).toEqual([]);
    expect(await roomsOf('from=2026-03-09&to=2026-03-10&search=101')).toEqual(['101']);
    expect(await roomsOf('from=&to=')).toEqual(['102', '101']);
    expect(JSON.stringify((await get(receptionist, '/check-out/checked-out?from=2026-03-10&to=2026-03-09').expect(400)).body)).toContain('The From date must not be after the To date.');
    for (const bad of ['from=10-03-2026', 'to=2026-13-01', 'from=0002-03-10']) await get(receptionist, `/check-out/checked-out?${bad}`).expect(400);

    // Another business sees none.
    const other = await createTenant(prisma, { roomsPerLocation: 1 });
    expect(((await get(await login(other, 'ADMIN'), '/check-out/checked-out').expect(200)).body as Paginated<CheckedOutStay>).total).toBe(0);
    await request(app.getHttpServer()).get('/api/v1/check-out/checked-out').expect(401);
  });
});
