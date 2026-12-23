// Integration tests for check-in and check-out data (owner request 2026-11-19; owner choice "Past stays (history only)")
// against the test database: importing past stays from an old system (check first, then import), the records each stay
// creates (checked-out walk-in booking, stay, finalized bill, payment) and what it must not touch (room board,
// housekeeping, GRC), skipping and refusing rows, Reports including the imported history, exporting every stay and the
// guests in house, re-importing an export, and access.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type DataImportResult, type ReportSummary } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Today at the test hotel (Asia/Kolkata) and a day relative to it, as YYYY-MM-DD.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const d = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
// The same day written the way old systems often do: "21/04/2025" and "21-Apr-2025".
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const dMonY = (iso: string) => `${iso.slice(8, 10)}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;

describe('Check-in and check-out import and export (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;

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
      .attach('file', Buffer.from(csv, 'utf8'), { filename: 'old-stays.csv', contentType: 'text/csv' });

  const s = uniqueSuffix();
  // An old-system file: other column names and date styles, one repeat, and rows that must be refused.
  const csv = [
    'Bill No,Guest Name,Mobile,Room No,Arrival,Departure,Pax,Tariff,GST,Bill Amount,Amount Paid,Mode,Status,Remarks',
    `OLD-1,Asha ${s},+91 98765 43210,101,${dmy(d(-10))},${dmy(d(-8))},2,3000,720,6720,6720,UPI,Checked Out,VIP`,
    `OLD-2,Ravi ${s},,102,${dMonY(d(-10))},${dMonY(d(-7))},,,,"₹5,600",2000,Cash,,`,
    `OLD-1,Asha ${s},+91 98765 43210,101,${dmy(d(-10))},${dmy(d(-8))},2,3000,720,6720,6720,UPI,Checked Out,VIP`,
    `OLD-4,Overlap ${s},,101,${d(-9)},${d(-7)},,3000,,,,,,`,
    `OLD-5,Future ${s},,103,${d(-1)},${d(2)},,3000,,,,,,`,
    `OLD-6,Nowhere ${s},,999,${d(-5)},${d(-4)},,3000,,,,,,`,
    `OLD-7,Staying ${s},,103,${d(-3)},${d(-1)},,3000,,,,,In House,`,
    `OLD-8,Asha ${s},98765 43210,103,${d(-20)},${d(-18)},1,2500,,,5000,Card,,`,
    `OLD-9,No Money ${s},,103,${d(-30)},${d(-29)},,,,,,,,`,
  ].join('\r\n');

  // Boots the app with one business of three rooms (101-103) and logs its roles in.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(role);
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Proves the file is checked first (nothing saved), then the good rows become checked-out stays with finalized bills,
  // without touching the room board, housekeeping, or GRC numbers; and importing it again adds nothing.
  it('imports past stays as history', async () => {
    const check = (await upload(sessions.MANAGER, 'stays', csv, true).expect(200)).body as DataImportResult;
    expect(check).toMatchObject({ kind: 'stays', dryRun: true, total: 9, created: 3, newGuests: 2 });
    expect(check.ignored).toEqual([]);
    expect(check.skipped.map((p) => p.row)).toEqual([4]);
    expect(Object.fromEntries(check.failed.map((p) => [p.row, p.messages.join(' ')]))).toEqual({
      5: `Room 101 already has a stay from ${d(-10)} to ${d(-8)} (line 2 of this file).`,
      6: `Check-out date ${d(2)} is not in the past; only past stays can be imported.`,
      7: 'Room 999 is not in CloudMyHotel. Add it in Property Setup → Rooms (or import rooms) first.',
      8: 'Only past stays that have checked out can be imported (status "In House").',
      10: 'Give the Rate per night or the Total.',
    });
    const location = tenant.locations[0]!.id;
    expect(await prisma.reservation.count({ where: { locationId: location } })).toBe(0);

    const done = (await upload(sessions.MANAGER, 'stays', csv, false).expect(200)).body as DataImportResult;
    expect(done).toMatchObject({ dryRun: false, created: 3, newGuests: 2 });

    const stays = await prisma.reservationRoom.findMany({
      where: { locationId: location },
      include: {
        room: { select: { roomNumber: true, occupancyStatus: true, housekeepingStatus: true } },
        reservation: { include: { guest: true, payments: true } },
        stay: { include: { registrationCard: true, bill: { include: { charges: { orderBy: { type: 'asc' } }, allocations: true } } } },
      },
      orderBy: { startDate: 'asc' },
    });
    expect(stays.map((r) => [r.room.roomNumber, r.reservation.guest.fullName, r.startDate.toISOString().slice(0, 10), r.endDate.toISOString().slice(0, 10)])).toEqual([
      ['103', `Asha ${s}`, d(-20), d(-18)],
      ['101', `Asha ${s}`, d(-10), d(-8)],
      ['102', `Ravi ${s}`, d(-10), d(-7)],
    ]);
    // Both Asha rows use one guest (matched by name and phone); Ravi is a new guest.
    expect(stays[0]!.reservation.guestId).toBe(stays[1]!.reservation.guestId);
    expect(await prisma.guest.count({ where: { businessId: tenant.businessId, fullName: { contains: s } } })).toBe(2);

    const asha = stays[1]!;
    expect(asha.reservation).toMatchObject({ status: 'CHECKED_OUT', source: 'WALK_IN', adults: 2, children: 0 });
    expect(asha.reservation.reservationNumber).toMatch(/-R[1-9]\d*$/);
    expect(asha.reservation.notes).toBe('Imported past stay (old booking no. OLD-1). VIP');
    expect(asha.status).toBe('CHECKED_OUT');
    expect(asha.nightlyRate.toFixed(2)).toBe('3000.00');
    const ashaStay = asha.stay!;
    expect(ashaStay.status).toBe('CHECKED_OUT');
    expect(ashaStay.registrationCard).toBeNull();
    const bill = ashaStay.bill!;
    expect(bill.billNumber).toMatch(/-B\d{6}$/);
    expect([bill.status, bill.subtotal.toFixed(2), bill.taxTotal.toFixed(2), bill.grandTotal.toFixed(2), bill.paidTotal.toFixed(2), bill.balanceDue.toFixed(2)]).toEqual(['FINALIZED', '6000.00', '720.00', '6720.00', '6720.00', '0.00']);
    expect(bill.charges.map((c) => [c.type, c.quantity.toFixed(0), c.unitAmount.toFixed(2), c.amount.toFixed(2)])).toEqual([
      ['ROOM', '2', '3000.00', '6000.00'],
      ['TAX', '1', '720.00', '720.00'],
    ]);
    expect(bill.finalizedAt?.toISOString()).toBe(ashaStay.checkedOutAt?.toISOString());
    expect(asha.reservation.payments.map((p) => [p.method, p.amount.toFixed(2), p.receivedAt.toISOString()])).toEqual([['UPI', '6720.00', ashaStay.checkedOutAt!.toISOString()]]);
    expect(bill.allocations.map((a) => a.amount.toFixed(2))).toEqual(['6720.00']);

    // Ravi: total only, no tax; the nightly rate is worked out from it; 3,600 is still unpaid.
    const ravi = stays[2]!;
    expect(ravi.nightlyRate.toFixed(2)).toBe('1866.67');
    expect([ravi.stay!.bill!.grandTotal.toFixed(2), ravi.stay!.bill!.taxTotal.toFixed(2), ravi.stay!.bill!.paidTotal.toFixed(2), ravi.stay!.bill!.balanceDue.toFixed(2)]).toEqual(['5600.00', '0.00', '2000.00', '3600.00']);
    expect(ravi.stay!.bill!.charges.map((c) => [c.type, c.amount.toFixed(2)])).toEqual([['ROOM', '5600.00']]);
    expect(ravi.reservation.payments.map((p) => p.method)).toEqual(['CASH']);

    // Nothing about today changes: rooms stay vacant and clean, and no housekeeping task or GRC is made.
    expect(stays.map((r) => [r.room.occupancyStatus, r.room.housekeepingStatus])).toEqual([
      ['VACANT', 'CLEAN'],
      ['VACANT', 'CLEAN'],
      ['VACANT', 'CLEAN'],
    ]);
    expect(await prisma.housekeepingTask.count({ where: { locationId: location } })).toBe(0);
    expect(await prisma.guestRegistrationCard.count({ where: { locationId: location } })).toBe(0);

    // One audit entry for the import, with counts only.
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { locationId: location, action: 'data.imported', entityType: 'Stay' } });
    expect(audit.metadata).toEqual({ fileName: 'old-stays.csv', rows: 9, created: 3, skipped: 1, failed: 5, newGuests: 2 });
    expect(JSON.stringify(audit.metadata)).not.toContain(s);

    // The same file again adds nothing.
    const again = (await upload(sessions.MANAGER, 'stays', csv, false).expect(200)).body as DataImportResult;
    expect(again.created).toBe(0);
    expect(again.skipped.map((p) => p.row)).toEqual([2, 3, 4, 9]);
    expect(await prisma.reservation.count({ where: { locationId: location } })).toBe(3);
  });

  // Proves the imported history appears in Reports for its own dates (nights, revenue, payments, bills).
  it('counts imported stays in Reports', async () => {
    const report = (await request(app.getHttpServer()).get('/api/v1/reports/summary').query({ from: d(-20), to: d(-1) }).set(sessionHeaders(sessions.ADMIN)).expect(200)).body as ReportSummary;
    expect(report.occupancy.soldRoomNights).toBe(7);
    expect(report.occupancy.roomRevenue).toBe('16600.01');
    expect(report.payments.total).toBe('13720.00');
    expect(report.bills).toMatchObject({ finalized: 3, billed: '17320.00', outstandingCount: 1, outstanding: '3600.00' });
  });

  // Proves the stays export lists past and current stays, re-imports without adding anything, and the in-house export
  // lists the guests staying now.
  it('exports every stay and the guests in house', async () => {
    const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Now ${s}`, phone: '+91 90000 00009', idDocumentType: 'PASSPORT', idDocumentNumber: `N${s}`.toUpperCase() } });
    const walkIn = await request(app.getHttpServer())
      .post('/api/v1/check-in/walk-in')
      .set(sessionHeaders(sessions.RECEPTIONIST, true))
      .send({ guestId: guest.id, checkOutDate: d(2), adults: 1, room: { roomId: tenant.locations[0]!.roomIds[1]! }, payments: [], noPaymentReceived: true });
    expect(walkIn.status, JSON.stringify(walkIn.body)).toBe(201);

    const exported = (await getText(sessions.ADMIN, '/data-transfer/stays/export').expect(200)).body as string;
    const lines = exported.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines[0]).toBe('Booking no.,Guest name,Phone,Email,ID type,ID number,Room,Check-in date,Check-out date,Adults,Children,Rate per night,Tax,Total,Paid,Payment method,Status,Notes');
    expect(lines).toHaveLength(5);
    expect(lines[2]).toMatch(new RegExp(`^[A-Z0-9]+-R[1-9]\\d*,Asha ${s},\\+91 98765 43210,,,,101,${d(-10)},${d(-8)},2,0,3000\\.00,720\\.00,6720\\.00,6720\\.00,UPI,Checked out,Imported past stay \\(old booking no\\. OLD-1\\)\\. VIP$`));
    expect(lines[4]).toMatch(new RegExp(`^[A-Z0-9]+-R[1-9]\\d*,Now ${s},\\+91 90000 00009,,Passport,N${s.toUpperCase()},102,${today},${d(2)},1,0,3000\\.00,,,,,In house,$`));

    // Re-importing the export adds nothing: past stays are already there, and the stay in house is refused.
    const back = (await upload(sessions.ADMIN, 'stays', exported, true).expect(200)).body as DataImportResult;
    expect(back.created).toBe(0);
    expect(back.skipped).toHaveLength(3);
    expect(back.failed.map((p) => p.messages[0])).toEqual(['Only past stays that have checked out can be imported (status "In house").']);

    const inHouse = (await getText(sessions.MANAGER, '/data-transfer/in-house/export').expect(200)).body as string;
    const rows = inHouse.replace(/^﻿/, '').trim().split('\r\n');
    expect(rows[0]).toBe('Booking no.,GRC no.,Guest name,Phone,Room,Room type,Checked in,Due out,Adults,Children,Rate per night,Type,Status');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatch(new RegExp(`^[A-Z0-9]+-R[1-9]\\d*,[A-Z0-9-]+-\\d{4}-\\d{4}/\\d+,Now ${s},\\+91 90000 00009,102,Deluxe,${today} \\d{2}:\\d{2},${d(2)},1,0,\\d+\\.\\d{2},Walk-in,In house$`));
  });

  // Proves the stays and in-house templates have CloudMyHotel's headers (the in-house list can be imported too, owner
  // request 2026-12-22), and Receptionists have no access.
  it('limits templates, imports, and access', async () => {
    const template = (await getText(sessions.ADMIN, '/data-transfer/stays/template').expect(200)).body as string;
    expect(template.replace(/^﻿/, '').split('\r\n')[0]).toContain('Guest name,Phone,Email,ID type,ID number,Room,Check-in date,Check-out date');
    const inHouseTemplate = (await getText(sessions.ADMIN, '/data-transfer/in-house/template').expect(200)).body as string;
    expect(inHouseTemplate.replace(/^﻿/, '').split('\r\n')[0]).toContain('Guest name,Phone,Room,Room type,Checked in,Due out,Adults,Children,Rate per night');
    await upload(sessions.RECEPTIONIST, 'in-house', 'Guest name\nA', true).expect(403);
    await getText(sessions.RECEPTIONIST, '/data-transfer/stays/export').expect(403);
    await getText(sessions.RECEPTIONIST, '/data-transfer/in-house/export').expect(403);
    await upload(sessions.RECEPTIONIST, 'stays', csv, true).expect(403);
  });
});
