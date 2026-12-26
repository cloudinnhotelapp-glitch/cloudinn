// Integration tests for hourly room booking and the flexible 24-hour check-in (owner request 2026-12-10: "Flexible
// 24-hour check-in based on actual guest arrival time. Hourly room booking with a minimum 3-hour duration and
// configurable charges.") against the test database: hourly prices on room types and rooms (both or neither), hourly
// availability and estimates, several hourly guests in one room on one day, hourly against nightly bookings by the
// minute, the two database exclusion constraints, an hourly walk-in billed by the hours actually used (with the grace
// minutes), an hourly reservation whose hours start at the actual arrival, and the 24-hour check-in's days, grace, extra
// hours, and full extra day, kept on the stay when the setting changes.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Fixture locations use Asia/Kolkata (UTC+5:30, no daylight saving); rooms are 3000.00 a night with 12% tax.
const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);
const HOUR = 3_600_000;

describe('Hourly booking and 24-hour check-in (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let r: string[];
  let roomTypeId: string;
  const sessions = {} as Record<BusinessRole, SessionCookies>;

  async function login(role: BusinessRole): Promise<SessionCookies> {
    const user = tenant.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (!response.body.activeLocationId) {
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: tenant.locations[0]!.id }).expect(200);
    }
    return session;
  }

  function as(role: BusinessRole) {
    const session = sessions[role];
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      patch: (url: string, body: object) => server.patch(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }

  async function guestId(): Promise<string> {
    const row = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Hourly Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `H${uniqueSuffix().toUpperCase()}` } });
    return row.id;
  }

  // Books one room by the hour on a date; returns the response (status checked by the caller).
  async function bookHours(roomId: string, date: string, startTime: string, hours: number) {
    return as('MANAGER').post('/reservations', { guestId: await guestId(), checkInDate: date, checkOutDate: addDays(date, 1), adults: 1, rooms: [{ roomId }], hourly: { startTime, hours } });
  }

  // Moves a stay's arrival back by some minutes, so a checkout now has been that long.
  async function arrivedMinutesAgo(stayId: string, minutes: number) {
    await prisma.stay.update({ where: { id: stayId }, data: { checkedInAt: new Date(Date.now() - minutes * 60_000) } });
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 10 });
    r = tenant.locations[0]!.roomIds;
    roomTypeId = (await prisma.room.findUniqueOrThrow({ where: { id: r[0]! }, select: { roomTypeId: true } })).roomTypeId;
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(role);
  });

  afterAll(async () => {
    await app.close();
  });

  // Hourly prices: the room type's for every room of the type, a room's own when set; one without the other is refused;
  // a room type without them is not sold by the hour. The search prices the hours asked for.
  it('sets hourly prices and searches rooms by the hour', async () => {
    await as('ADMIN').patch(`/room-types/${roomTypeId}`, { hourlyBaseRate: '800' }).expect(400);
    const type = (await as('ADMIN').patch(`/room-types/${roomTypeId}`, { hourlyBaseRate: '800', hourlyExtraRate: '200' }).expect(200)).body;
    expect(type).toMatchObject({ hourlyBaseRate: '800.00', hourlyExtraRate: '200.00' });
    const own = (await as('ADMIN').patch(`/rooms/${r[1]}`, { hourlyBaseRate: '1000', hourlyExtraRate: '250' }).expect(200)).body;
    expect(own).toMatchObject({ hourlyBaseRate: '1000.00', hourlyExtraRate: '250.00' });
    await as('ADMIN').patch(`/rooms/${r[1]}`, { hourlyExtraRate: null }).expect(400);

    // A room type without hourly prices.
    const plain = (await as('ADMIN').post('/room-types', { name: `No Hourly ${uniqueSuffix()}`, defaultCapacity: 2, defaultStandardRate: '2000' }).expect(201)).body;
    // Rooms are added by the Super Admin (owner request 2026-12-24).
    const admin = await createSuperAdmin(prisma, false);
    const sa = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200), SESSION_COOKIES.superAdmin);
    const spare = (await request(app.getHttpServer()).post(`/api/v1/super-admin/locations/${tenant.locations[0]!.id}/rooms`).set(sessionHeaders(sa, true)).send({ roomNumber: `N${uniqueSuffix().slice(0, 5)}`, roomTypeId: plain.id }).expect(201)).body;

    const search = (await as('RECEPTIONIST').get(`/availability/rooms?checkInDate=${d(1)}&checkOutDate=${d(2)}&hourlyStartTime=14:00&hours=4`).expect(200)).body;
    expect(search).toMatchObject({ nights: 1, checkOutDate: d(2), hourly: { hours: 4, startAt: `${d(1)}T08:30:00.000Z`, endAt: `${d(1)}T12:30:00.000Z` } });
    const byId = (id: string) => search.rooms.find((room: { id: string }) => room.id === id);
    // First 3 hours 800 + 1 more hour 200 = 1000; the room with its own prices: 1000 + 250.
    expect(byId(r[0]!)).toMatchObject({ available: true, hourlyRates: { baseRate: '800.00', extraRate: '200.00' }, estimate: { roomCharges: '1000.00', tax: '120.00', total: '1120.00' } });
    expect(byId(r[1]!)).toMatchObject({ available: true, estimate: { roomCharges: '1250.00' } });
    expect(byId(spare.id)).toMatchObject({ available: false, reason: 'Not sold by the hour', hourlyRates: null });

    // Fewer than 3 or more than 12 hours, or a start time without hours, are refused.
    await as('RECEPTIONIST').get(`/availability/rooms?checkInDate=${d(1)}&checkOutDate=${d(2)}&hourlyStartTime=14:00&hours=2`).expect(400);
    await as('RECEPTIONIST').get(`/availability/rooms?checkInDate=${d(1)}&checkOutDate=${d(2)}&hourlyStartTime=14:00&hours=13`).expect(400);
    await as('RECEPTIONIST').get(`/availability/rooms?checkInDate=${d(1)}&checkOutDate=${d(2)}&hourlyStartTime=14:00`).expect(400);
    // Booking a room that is not sold by the hour is refused.
    const refused = await bookHours(spare.id, d(1), '10:00', 3);
    expect(refused.status).toBe(409);
  });

  // Several hourly guests in one room on one day, back to back; overlapping hours are refused; a nightly booking is
  // compared by the hours too (standard check-in 14:00, or its own arrival time), both ways.
  it('keeps hourly and nightly bookings of one room apart by the minute', async () => {
    const room = r[2]!;
    const first = await bookHours(room, d(1), '10:00', 3);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body).toMatchObject({
      checkInDate: d(1),
      checkOutDate: d(2),
      checkInTime: '10:00',
      checkOutTime: '13:00',
      hourly: { hours: 3, baseRate: '800.00', extraRate: '200.00' },
      rooms: [{ nightlyRate: '800.00' }],
      estimate: { nights: 1, roomCharges: '800.00', tax: '96.00', total: '896.00' },
    });
    expect((await bookHours(room, d(1), '13:00', 4)).status).toBe(201);
    const overlap = await bookHours(room, d(1), '12:00', 3);
    expect(overlap.status).toBe(409);
    expect(overlap.body.message).toMatch(/these hours/);

    // A nightly booking that night: at the standard 14:00 it clashes with the 13:00–17:00 guest; arriving at 18:00 it fits.
    const nightly = { guestId: await guestId(), checkInDate: d(1), checkOutDate: d(2), adults: 1, rooms: [{ roomId: room }] };
    expect((await as('MANAGER').post('/reservations', nightly)).status).toBe(409);
    const evening = await as('MANAGER').post('/reservations', { ...nightly, checkInTime: '18:00' });
    expect(evening.status, JSON.stringify(evening.body)).toBe(201);
    expect(evening.body.hourly).toBeNull();
    // Hourly guests cannot use the room while the nightly guest holds it (18:00 to the standard 11:00 check-out).
    expect((await bookHours(room, d(1), '19:00', 3)).status).toBe(409);
    expect((await bookHours(room, d(2), '09:00', 3)).status).toBe(409);
    expect((await bookHours(room, d(2), '11:00', 3)).status).toBe(201);

    // The database refuses overlapping rows too: hourly against hourly by the minute, nightly against nightly by the night.
    const holder = await as('MANAGER').post('/reservations', { guestId: await guestId(), checkInDate: d(5), checkOutDate: d(6), adults: 1, rooms: [{ roomId: r[3] }] });
    expect(holder.status).toBe(201);
    const firstRow = await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: first.body.id } });
    const base = { businessId: tenant.businessId, locationId: tenant.locations[0]!.id, reservationId: holder.body.id, roomId: room, nightlyRate: '800', extraBedRate: '0' };
    await expect(
      prisma.reservationRoom.create({
        data: { ...base, startDate: firstRow.startDate, endDate: firstRow.endDate, hourly: true, startAt: new Date(firstRow.startAt!.getTime() + HOUR), endAt: new Date(firstRow.startAt!.getTime() + 4 * HOUR), bookedHours: 3, hourlyBaseRate: '800', hourlyExtraRate: '200' },
      }),
    ).rejects.toThrow();
    await expect(prisma.reservationRoom.create({ data: { ...base, startDate: firstRow.startDate, endDate: firstRow.endDate } })).rejects.toThrow();
    // An hourly row must hold its hours: fewer than 3 is refused by the database.
    await expect(
      prisma.reservationRoom.create({
        data: { ...base, roomId: r[9]!, startDate: firstRow.startDate, endDate: firstRow.endDate, hourly: true, startAt: firstRow.startAt!, endAt: new Date(firstRow.startAt!.getTime() + 2 * HOUR), bookedHours: 2, hourlyBaseRate: '800', hourlyExtraRate: '200' },
      }),
    ).rejects.toThrow();

    // The reservation list shows the hours.
    const list = (await as('RECEPTIONIST').get(`/reservations?search=${encodeURIComponent(first.body.reservationNumber)}`).expect(200)).body;
    expect(list.items[0]).toMatchObject({ hourly: { hours: 3 } });
  });

  // An hourly walk-in starts now; checkout charges the booked hours, and each hour (or part) past the grace minutes.
  it('checks an hourly walk-in in now and bills the hours used', async () => {
    const room = r[4]!;
    const body = { guestId: await guestId(), checkOutDate: d(1), adults: 2, room: { roomId: room }, hourly: { hours: 3 }, noPaymentReceived: true };
    // Hourly stays are for one room, without extra beds or a group discount.
    await as('RECEPTIONIST').post('/check-in/walk-in', { ...body, room: { roomId: room, extraBeds: 1 } }).expect(400);
    await as('RECEPTIONIST').post('/check-in/walk-in', { ...body, hourly: { hours: 2 } }).expect(400);
    const done = (await as('RECEPTIONIST').post('/check-in/walk-in', body).expect(201)).body;
    expect(done.estimate).toMatchObject({ total: '896.00' });
    const reservation = (await as('RECEPTIONIST').get(`/reservations/${done.reservationId}`).expect(200)).body;
    expect(reservation).toMatchObject({ source: 'WALK_IN', status: 'CHECKED_IN', hourly: { hours: 3 } });
    const [stay] = done.stays as { stayId: string }[];
    const start = Date.parse(reservation.hourly.startAt);
    expect(Math.abs(start - Date.now())).toBeLessThan(60_000);
    expect(Date.parse(reservation.hourly.endAt) - start).toBe(3 * HOUR);

    // The in-house list marks it hourly.
    const inHouse = (await as('RECEPTIONIST').get('/check-out/stays').expect(200)).body.find((s: { stayId: string }) => s.stayId === stay!.stayId);
    expect(inHouse).toMatchObject({ hourly: { hours: 3 }, twentyFourHour: false, overdue: false });

    // Leaving within the booked hours: the first 3 hours only.
    let preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stay!.stayId}`).expect(200)).body;
    expect(preview).toMatchObject({ nights: 1, lateHours: 0, hourly: { bookedHours: 3, chargedHours: 3, overstayHours: 0 }, subtotal: '800.00', total: '896.00', suggestedExtraHourRate: null });
    // 50 minutes past the hours: inside the 60 grace minutes.
    await arrivedMinutesAgo(stay!.stayId, 3 * 60 + 50);
    preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stay!.stayId}`).expect(200)).body;
    expect(preview.hourly).toMatchObject({ chargedHours: 3 });
    // 90 minutes past: two more hours at 200.
    await arrivedMinutesAgo(stay!.stayId, 4 * 60 + 30);
    preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stay!.stayId}`).expect(200)).body;
    expect(preview).toMatchObject({ hourly: { chargedHours: 5, overstayHours: 2 }, subtotal: '1200.00', tax: '144.00', total: '1344.00' });
    expect(preview.lines.map((line: { type: string; description: string; amount: string }) => [line.type, line.description, line.amount])).toEqual([
      ['ROOM', expect.stringMatching(/hourly, first 3 hours/), '800.00'],
      ['ROOM', expect.stringMatching(/2 more hours/), '400.00'],
      ['TAX', 'Tax 12.00%', '144.00'],
    ]);
    // Its booked hours ended 90 minutes ago: it shows as overdue.
    const row = await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: done.reservationId } });
    const movedStart = new Date(Date.now() - (4 * 60 + 30) * 60_000);
    await prisma.reservationRoom.update({ where: { id: row.id }, data: { startAt: movedStart, endAt: new Date(movedStart.getTime() + 3 * HOUR) } });
    const inHouseLate = (await as('RECEPTIONIST').get('/check-out/stays').expect(200)).body.find((s: { stayId: string }) => s.stayId === stay!.stayId);
    expect(inHouseLate.overdue).toBe(true);

    const bill = (await as('RECEPTIONIST').post(`/check-out/stays/${stay!.stayId}`, { payments: [{ amount: '1344', method: 'CASH' }] }).expect(201)).body;
    expect(bill).toMatchObject({ total: '1344.00', balance: '0.00' });
    // The room is free for the next hourly guest straight away.
    const again = await as('RECEPTIONIST').post('/check-in/walk-in', { ...body, guestId: await guestId() });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
  });

  // An hourly reservation's hours run from the guest's actual arrival (the room must be free for them).
  it('starts an hourly reservation at the actual arrival', async () => {
    const made = await bookHours(r[6]!, d(1), '10:00', 4);
    expect(made.status).toBe(201);
    // The booking is moved to today (as if made for this morning), then the guest arrives now.
    const morning = new Date(`${today}T04:30:00.000Z`);
    await prisma.reservation.update({ where: { id: made.body.id }, data: { checkInDate: new Date(`${today}T00:00:00Z`), checkOutDate: new Date(`${d(1)}T00:00:00Z`) } });
    await prisma.reservationRoom.updateMany({ where: { reservationId: made.body.id }, data: { startDate: new Date(`${today}T00:00:00Z`), endDate: new Date(`${d(1)}T00:00:00Z`), startAt: morning, endAt: new Date(morning.getTime() + 4 * HOUR) } });
    const checked = (await as('MANAGER').post(`/check-in/reservations/${made.body.id}`, { noPaymentReceived: true }).expect(201)).body;
    const after = (await as('MANAGER').get(`/reservations/${made.body.id}`).expect(200)).body;
    expect(after.hourly.hours).toBe(4);
    expect(Math.abs(Date.parse(after.hourly.startAt) - Date.now())).toBeLessThan(60_000);
    expect(Date.parse(after.hourly.endAt) - Date.parse(after.hourly.startAt)).toBe(4 * HOUR);
    const preview = (await as('MANAGER').get(`/check-out/stays/${checked.stays[0].stayId}`).expect(200)).body;
    // 800 + 1 more hour at 200.
    expect(preview).toMatchObject({ hourly: { bookedHours: 4, chargedHours: 4 }, subtotal: '1000.00' });
  });

  // The 24-hour check-in: each 24 hours from the arrival is a day; within the grace minutes nothing more; then extra
  // hours are suggested; beyond the limit a full day is charged. The stay keeps this even when the setting changes.
  it('counts days of 24 hours from the arrival under the 24-hour check-in', async () => {
    await as('ADMIN').patch('/location', { overstayGraceMinutes: 800 }).expect(400);
    await as('ADMIN').patch('/location', { overstayFullDayAfterHours: 0 }).expect(400);
    await as('ADMIN').patch('/location', { stayTimingPolicy: 'NIGHTS' }).expect(400);
    const settings = (await as('ADMIN').patch('/location', { stayTimingPolicy: 'TWENTY_FOUR_HOURS', overstayGraceMinutes: 60, overstayFullDayAfterHours: 6 }).expect(200)).body;
    expect(settings).toMatchObject({ stayTimingPolicy: 'TWENTY_FOUR_HOURS', overstayGraceMinutes: 60, overstayFullDayAfterHours: 6 });
    // Managers and Receptionists cannot change it.
    await as('MANAGER').patch('/location', { stayTimingPolicy: 'FIXED_TIMES' }).expect(403);

    try {
      const done = (await as('RECEPTIONIST').post('/check-in/walk-in', { guestId: await guestId(), checkOutDate: d(1), checkOutTime: '11:00', adults: 1, room: { roomId: r[5] }, noPaymentReceived: true }).expect(201)).body;
      // Due to leave tomorrow at the time of day the guest arrived (the 11:00 asked for is not used).
      const reservation = (await as('RECEPTIONIST').get(`/reservations/${done.reservationId}`).expect(200)).body;
      expect(reservation.checkOutTime).toBe(reservation.checkInTime);
      const stayId = done.stays[0].stayId as string;
      const preview = async () => (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}`).expect(200)).body;

      expect(await preview()).toMatchObject({ nights: 1, lateHours: 0, stay: { twentyFourHour: true }, suggestedExtraHourRate: '200.00' });
      await arrivedMinutesAgo(stayId, 24 * 60 + 30); // 30 minutes past: grace
      expect(await preview()).toMatchObject({ nights: 1, lateHours: 0 });
      await arrivedMinutesAgo(stayId, 26 * 60); // 2 hours past: extra hours suggested
      expect(await preview()).toMatchObject({ nights: 1, lateHours: 2 });
      await arrivedMinutesAgo(stayId, 31 * 60); // 7 hours past (over 6): a second day
      expect(await preview()).toMatchObject({ nights: 2, lateHours: 0, subtotal: '6000.00' });
      await arrivedMinutesAgo(stayId, 49 * 60); // 2 days and 1 hour: inside the grace
      expect(await preview()).toMatchObject({ nights: 2, lateHours: 0 });
      await arrivedMinutesAgo(stayId, 49 * 60 + 30); // 2 days and 90 minutes: 2 extra hours
      expect(await preview()).toMatchObject({ nights: 2, lateHours: 2 });

      // Switching the property back keeps this guest's 24-hour days.
      await as('ADMIN').patch('/location', { stayTimingPolicy: 'FIXED_TIMES' }).expect(200);
      expect(await preview()).toMatchObject({ nights: 2, lateHours: 2, stay: { twentyFourHour: true } });
      const bill = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}`, { extraHours: { hours: 2, ratePerHour: '200' }, payments: [{ amount: '7168', method: 'CASH' }] }).expect(201)).body;
      // 2 days 6000 + 2 extra hours 400 = 6400, tax 768.
      expect(bill).toMatchObject({ total: '7168.00', balance: '0.00' });

      // New guests are counted by night again.
      const fixed = (await as('RECEPTIONIST').post('/check-in/walk-in', { guestId: await guestId(), checkOutDate: d(1), checkOutTime: '11:00', adults: 1, room: { roomId: r[7] }, noPaymentReceived: true }).expect(201)).body;
      const fixedReservation = (await as('RECEPTIONIST').get(`/reservations/${fixed.reservationId}`).expect(200)).body;
      expect(fixedReservation.checkOutTime).toBe('11:00');
      expect((await as('RECEPTIONIST').get(`/check-out/stays/${fixed.stays[0].stayId}`).expect(200)).body.stay.twentyFourHour).toBe(false);
    } finally {
      await prisma.location.update({ where: { id: tenant.locations[0]!.id }, data: { stayTimingPolicy: 'FIXED_TIMES' } });
    }
  });
  // The Super Admin's location form has the same check-in type, grace minutes and full-day limit as the business Admin's
  // Location Details (owner request 2026-12-13): they come back on the location, and the form's number text is accepted.
  it('lets the Super Admin set the check-in type, grace minutes and full-day limit', async () => {
    const own = await createTenant(prisma);
    const admin = await createSuperAdmin(prisma, false);
    const sa = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200), SESSION_COOKIES.superAdmin);
    const url = `/api/v1/super-admin/locations/${own.locations[0]!.id}`;
    const before = (await request(app.getHttpServer()).get(url).set(sessionHeaders(sa)).expect(200)).body;
    expect(before).toMatchObject({ stayTimingPolicy: 'FIXED_TIMES', overstayGraceMinutes: 60, overstayFullDayAfterHours: 6 });
    const patch = (body: object) => request(app.getHttpServer()).patch(url).set(sessionHeaders(sa, true)).send(body);
    await patch({ overstayGraceMinutes: '' }).expect(400);
    await patch({ overstayGraceMinutes: '721' }).expect(400);
    await patch({ overstayFullDayAfterHours: '24' }).expect(400);
    await patch({ overstayFullDayAfterHours: '1.5' }).expect(400);
    const saved = (await patch({ stayTimingPolicy: 'TWENTY_FOUR_HOURS', overstayGraceMinutes: '90', overstayFullDayAfterHours: 8 }).expect(200)).body;
    expect(saved).toMatchObject({ stayTimingPolicy: 'TWENTY_FOUR_HOURS', overstayGraceMinutes: 90, overstayFullDayAfterHours: 8 });
    // The business Admin sees the same values on Settings > Location Details.
    const signedIn = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: 'ADMIN', email: own.users.ADMIN.email, password: own.users.ADMIN.password }).expect(200);
    const owner = captureSession(signedIn, SESSION_COOKIES.businessUser);
    if (!signedIn.body.activeLocationId) await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(owner, true)).send({ locationId: own.locations[0]!.id }).expect(200);
    expect((await request(app.getHttpServer()).get('/api/v1/location').set(sessionHeaders(owner)).expect(200)).body).toMatchObject({ stayTimingPolicy: 'TWENTY_FOUR_HOURS', overstayGraceMinutes: 90, overstayFullDayAfterHours: 8 });
  });
});
