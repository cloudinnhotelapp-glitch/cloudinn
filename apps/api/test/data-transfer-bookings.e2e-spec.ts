// Integration tests for the Reservations and Check-in list imports and exports (owner request 2026-12-22 "import and
// export data to these list tables") against the test database: future bookings from an old system become confirmed
// reservations (checked first, nothing saved by the check), rows that must be skipped or refused, the export and
// re-importing it; guests already staying become checked-in stays with the room occupied, without a GRC; and access.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type DataImportResult } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Today at the test hotel (Asia/Kolkata) and a day relative to it, as YYYY-MM-DD.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const d = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

describe('Reservations and Check-in list import and export (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  const s = uniqueSuffix();

  // Logs one business user in on the tenant's first location.
  async function login(role: BusinessRole): Promise<SessionCookies> {
    const user = tenant.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (!response.body.activeLocationId) await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: tenant.locations[0]!.id }).expect(200);
    return session;
  }

  // GET as a session, reading the body as text.
  const getText = (session: SessionCookies, url: string) =>
    request(app.getHttpServer())
      .get(`/api/v1${url}`)
      .set(sessionHeaders(session))
      .buffer(true)
      .parse((res, done) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (text += chunk));
        res.on('end', () => done(null, text));
      });

  // Uploads a CSV file to check (dryRun) or import it.
  const upload = (session: SessionCookies, kind: string, csv: string, dryRun: boolean) =>
    request(app.getHttpServer())
      .post(`/api/v1/data-transfer/${kind}/import?dryRun=${dryRun}`)
      .set(sessionHeaders(session, true))
      .attach('file', Buffer.from(csv, 'utf8'), { filename: 'old.csv', contentType: 'text/csv' });

  const where = () => ({ businessId: tenant.businessId, locationId: tenant.locations[0]!.id });

  // Boots the app with one business of four rooms (101-104, two guests each, 3000.00 a night) and logs its roles in.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 4 });
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(role);
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Proves future bookings are checked, then imported as confirmed reservations, and repeated or impossible rows are not.
  it('imports future bookings as confirmed reservations', async () => {
    const csv = [
      'Booking ID,Guest Name,Mobile,Room No,Arrival,Departure,Pax,Tariff,Booked Via,Remarks',
      `MMT-1,Asha ${s},+91 98765 43210,101,${dmy(d(5))},${dmy(d(7))},2,2500,MakeMyTrip,Late arrival`,
      `,Ravi ${s},,102,${d(5)},${d(6)},,,Phone,`,
      `MMT-1,Asha ${s},+91 98765 43210,101,${dmy(d(5))},${dmy(d(7))},2,2500,MakeMyTrip,Late arrival`,
      `MMT-3,Clash ${s},,101,${d(6)},${d(8)},,,,`,
      `MMT-4,Past ${s},,103,${d(-3)},${d(-1)},,,,`,
      `MMT-5,Nowhere ${s},,999,${d(5)},${d(6)},,,,`,
      `MMT-6,Crowd ${s},,103,${d(5)},${d(6)},5,,,`,
    ].join('\r\n');
    const before = await prisma.reservation.count({ where: where() });

    const check = (await upload(sessions.MANAGER, 'reservations', csv, true).expect(200)).body as DataImportResult;
    expect(check.dryRun).toBe(true);
    expect(check.created).toBe(2);
    expect(check.newGuests).toBe(2);
    expect(check.skipped.map((p) => p.row)).toEqual([4]);
    expect(check.failed.map((p) => p.row)).toEqual([5, 6, 7, 8]);
    expect(check.failed.find((p) => p.row === 6)!.messages[0]).toContain('is in the past');
    expect(check.failed.find((p) => p.row === 7)!.messages[0]).toContain('Room 999 is not in CloudMyHotel');
    expect(check.failed.find((p) => p.row === 8)!.messages[0]).toContain('sleeps at most 2');
    expect(await prisma.reservation.count({ where: where() })).toBe(before);

    const done = (await upload(sessions.MANAGER, 'reservations', csv, false).expect(200)).body as DataImportResult;
    expect({ created: done.created, failed: done.failed.map((p) => p.row), skipped: done.skipped.map((p) => p.row) }).toEqual({ created: 2, failed: [5, 6, 7, 8], skipped: [4] });
    const asha = await prisma.reservation.findFirstOrThrow({ where: { ...where(), guest: { fullName: `Asha ${s}` } }, include: { rooms: true } });
    expect(asha.status).toBe('CONFIRMED');
    expect(asha.source).toBe('OTA');
    expect(asha.adults).toBe(2);
    expect(asha.notes).toBe('Imported booking (old booking no. MMT-1). Late arrival');
    expect(asha.rooms[0]!.nightlyRate.toFixed(2)).toBe('2500.00');
    expect(asha.rooms[0]!.rateOverridden).toBe(true);
    const ravi = await prisma.reservation.findFirstOrThrow({ where: { ...where(), guest: { fullName: `Ravi ${s}` } }, include: { rooms: true } });
    expect(ravi.source).toBe('PHONE');
    expect(ravi.rooms[0]!.nightlyRate.toFixed(2)).toBe('3000.00');

    // Both are on the Reservations list.
    const list = (await request(app.getHttpServer()).get('/api/v1/reservations').query({ kind: 'BOOKED', pageSize: 100 }).set(sessionHeaders(sessions.MANAGER)).expect(200)).body as { items: { reservationNumber: string }[] };
    expect(list.items.map((r) => r.reservationNumber)).toEqual(expect.arrayContaining([asha.reservationNumber, ravi.reservationNumber]));

    // The export lists them; importing it again adds nothing.
    const exported = (await getText(sessions.ADMIN, '/data-transfer/reservations/export').expect(200)).body as string;
    const lines = exported.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines[0]).toBe('Booking no.,Guest name,Phone,Email,Room,Room type,Check-in date,Check-out date,Adults,Children,Rate per night,Source,Advance paid,Notes');
    expect(lines.find((line) => line.includes(`Asha ${s}`))).toBe(`${asha.reservationNumber},Asha ${s},+91 98765 43210,,101,Deluxe,${d(5)},${d(7)},2,0,2500.00,Online travel agency,0.00,Imported booking (old booking no. MMT-1). Late arrival`);
    const again = (await upload(sessions.ADMIN, 'reservations', exported, true).expect(200)).body as DataImportResult;
    expect(again.created).toBe(0);
    expect(again.skipped).toHaveLength(lines.length - 1);
  });

  // Proves guests already staying are imported as checked-in stays (room occupied, no GRC), and impossible rows are not.
  it('imports guests in house onto the Check-in list', async () => {
    const csv = [
      'Folio No,Guest Name,Mobile,Room No,Arrival,Departure,Pax,Tariff',
      `F-1,Meena ${s},+91 90000 11111,103,${dmy(d(-2))} 2:30 pm,${dmy(d(2))},1,2800`,
      `F-2,Second ${s},,103,${d(-1)},${d(1)},,`,
      `F-3,Later ${s},,104,${d(1)},${d(3)},,`,
      `F-4,Gone ${s},,104,${d(-4)},${d(-1)},,`,
      `F-1,Meena ${s},+91 90000 11111,103,${dmy(d(-2))} 2:30 pm,${dmy(d(2))},1,2800`,
    ].join('\r\n');
    const check = (await upload(sessions.ADMIN, 'in-house', csv, true).expect(200)).body as DataImportResult;
    expect({ created: check.created, failed: check.failed.map((p) => p.row), skipped: check.skipped.map((p) => p.row) }).toEqual({ created: 1, failed: [3, 4, 5], skipped: [6] });
    expect(check.failed.find((p) => p.row === 4)!.messages[0]).toContain('is in the future');
    expect(check.failed.find((p) => p.row === 5)!.messages[0]).toContain('is before today');
    expect(await prisma.stay.count({ where: { ...where(), status: 'IN_HOUSE' } })).toBe(0);

    const done = (await upload(sessions.ADMIN, 'in-house', csv, false).expect(200)).body as DataImportResult;
    expect(done.created).toBe(1);
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { ...where(), guest: { fullName: `Meena ${s}` } }, include: { rooms: { include: { stay: { include: { registrationCard: true } }, room: true } } } });
    expect(reservation.status).toBe('CHECKED_IN');
    expect(reservation.source).toBe('WALK_IN');
    const room = reservation.rooms[0]!;
    expect(room.status).toBe('CHECKED_IN');
    expect(room.nightlyRate.toFixed(2)).toBe('2800.00');
    expect(room.room.occupancyStatus).toBe('OCCUPIED');
    expect(room.stay!.status).toBe('IN_HOUSE');
    expect(room.stay!.checkedInAt.toISOString()).toBe(new Date(`${d(-2)}T14:30:00+05:30`).toISOString());
    expect(room.stay!.expectedCheckOutDate.toISOString().slice(0, 10)).toBe(d(2));
    expect(room.stay!.registrationCard).toBeNull();

    // On the Check-in list (in house), and in its export; importing the same file again adds nothing.
    const inHouse = (await request(app.getHttpServer()).get('/api/v1/reservations').query({ status: 'CHECKED_IN', pageSize: 100 }).set(sessionHeaders(sessions.ADMIN)).expect(200)).body as { items: { reservationNumber: string }[] };
    expect(inHouse.items.map((r) => r.reservationNumber)).toContain(reservation.reservationNumber);
    const exported = (await getText(sessions.ADMIN, '/data-transfer/in-house/export').expect(200)).body as string;
    expect(exported).toContain(`${reservation.reservationNumber},,Meena ${s},+91 90000 11111,103,Deluxe,${d(-2)} 14:30,${d(2)},1,0,2800.00,Walk-in,In house`);
    const again = (await upload(sessions.ADMIN, 'in-house', csv, true).expect(200)).body as DataImportResult;
    expect(again.created).toBe(0);
    expect(again.skipped.map((p) => p.row)).toEqual([2, 6]);
  });

  // Proves Receptionists can neither export nor import these lists.
  it('keeps the imports for Admins and Managers', async () => {
    await getText(sessions.RECEPTIONIST, '/data-transfer/reservations/export').expect(403);
    await upload(sessions.RECEPTIONIST, 'reservations', 'Guest name,Room,Check-in date,Check-out date\nA,101,2030-01-01,2030-01-02', true).expect(403);
    await upload(sessions.RECEPTIONIST, 'in-house', 'Guest name,Room,Checked in,Due out\nA,101,2030-01-01,2030-01-02', true).expect(403);
    const template = (await getText(sessions.MANAGER, '/data-transfer/reservations/template').expect(200)).body as string;
    expect(template.replace(/^﻿/, '').split('\r\n')[0]).toBe('Booking no.,Guest name,Phone,Email,Room,Room type,Check-in date,Check-out date,Adults,Children,Rate per night,Source,Advance paid,Notes');
  });
});
