// Integration tests for "With GST / Without GST" at check-in and checkout (owner request 2026-11-29): a room checked in
// without GST has no tax in its estimate or on its bill; the choice needs an Admin or Manager ("billing.taxExempt") and a
// reason, at check-in (walk-in or reservation) or at checkout; going back to With GST needs nothing; and every choice is
// audited. Fixture rooms: 3000.00 a night, tax 12%. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type CheckOutPreview } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('With or without GST (e2e)', () => {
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
  const post = (s: SessionCookies, path: string, body: object) => request(app.getHttpServer()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));

  async function setup() {
    const tenant = await createTenant(prisma, { roomsPerLocation: 4 });
    const manager = await login(tenant, 'MANAGER');
    const receptionist = await login(tenant, 'RECEPTIONIST');
    const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `GST Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `T${uniqueSuffix().toUpperCase()}` } });
    const rooms = tenant.locations[0]!.roomIds;
    const walkIn = (roomId: string, extra: object = {}) => ({ guestId: guest.id, checkOutDate: d(1), adults: 1, room: { roomId }, noPaymentReceived: true, ...extra });
    return { tenant, manager, receptionist, guest, rooms, walkIn };
  }

  type Done = { reservationId: string; estimate: Record<string, string>; stays: { stayId: string }[] };
  type Preview = CheckOutPreview & { lines: { type: string; amount: string }[] };

  // Proves a walk-in without GST: no tax in the estimate, at checkout, or on the bill; the choice is stored and audited.
  it('checks in and out without GST', async () => {
    const { tenant, manager, rooms, walkIn } = await setup();
    const done = (await post(manager, '/check-in/walk-in', walkIn(rooms[0]!, { withoutGst: true, withoutGstReason: 'Government guest, exempt' })).expect(201)).body as Done;
    expect(done.estimate).toMatchObject({ subtotal: '3000.00', tax: '0.00', total: '3000.00' });
    const room = await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: done.reservationId } });
    expect([room.taxExempt, room.taxExemptReason]).toEqual([true, 'Government guest, exempt']);

    const preview = (await get(manager, `/check-out/stays/${done.stays[0]!.stayId}`).expect(200)).body as Preview;
    expect([preview.withoutGst, preview.withoutGstReason, preview.taxRatePercent]).toEqual([true, 'Government guest, exempt', '12.00']);
    expect(preview.lines.map((line) => line.type)).toEqual(['ROOM']);
    expect([preview.tax, preview.total]).toEqual(['0.00', '3000.00']);
    // Checked out by anyone allowed to check out: the choice made at check-in is kept without asking again.
    const receptionist = await login(tenant, 'RECEPTIONIST');
    const out = (await post(receptionist, `/check-out/stays/${done.stays[0]!.stayId}`, { payments: [{ amount: '3000', method: 'CASH' }] }).expect(201)).body as { billId: string };
    const bill = await prisma.bill.findUniqueOrThrow({ where: { id: out.billId }, include: { charges: true } });
    expect([bill.taxRatePercent.toFixed(2), bill.taxTotal.toFixed(2), bill.grandTotal.toFixed(2)]).toEqual(['0.00', '0.00', '3000.00']);
    expect(bill.charges.some((charge) => charge.type === 'TAX')).toBe(false);

    const actions = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: { in: ['reservation.checked_in', 'reservation.checked_out'] }, entityId: done.reservationId } });
    for (const entry of actions) expect(entry.metadata).toMatchObject({ withoutGst: true, withoutGstReason: 'Government guest, exempt' });
    expect(actions).toHaveLength(2);
  });

  // Proves only Admins and Managers may choose Without GST, and only with a reason.
  it('needs an Admin or Manager and a reason', async () => {
    const { manager, receptionist, guest, rooms, walkIn } = await setup();
    const refused = await post(receptionist, '/check-in/walk-in', walkIn(rooms[0]!, { withoutGst: true, withoutGstReason: 'Asked for it' })).expect(403);
    expect(JSON.stringify(refused.body)).toContain('permission to bill without GST');
    const noReason = await post(manager, '/check-in/walk-in', walkIn(rooms[0]!, { withoutGst: true })).expect(400);
    expect(noReason.body.message.join(' ')).toContain('reason for billing without GST');
    expect(await prisma.reservation.count({ where: { guestId: guest.id } })).toBe(0);
    // With GST (the normal check-in) is open to the Receptionist.
    const normal = (await post(receptionist, '/check-in/walk-in', walkIn(rooms[0]!, { withoutGst: false })).expect(201)).body as Done;
    expect(normal.estimate).toMatchObject({ tax: '360.00', total: '3360.00' });
  });

  // Proves the choice can be made or undone at checkout.
  it('changes GST at checkout', async () => {
    const { manager, receptionist, rooms, walkIn } = await setup();
    // Checked in with GST; the Manager checks out without GST, with a reason.
    const withGst = (await post(manager, '/check-in/walk-in', walkIn(rooms[0]!)).expect(201)).body as Done;
    const stayA = withGst.stays[0]!.stayId;
    expect(((await get(manager, `/check-out/stays/${stayA}`).expect(200)).body as Preview).tax).toBe('360.00');
    await post(receptionist, `/check-out/stays/${stayA}`, { withoutGst: true, withoutGstReason: 'Exempt', payments: [{ amount: '3000', method: 'CASH' }] }).expect(403);
    await post(manager, `/check-out/stays/${stayA}`, { withoutGst: true, payments: [{ amount: '3000', method: 'CASH' }] }).expect(400);
    const outA = (await post(manager, `/check-out/stays/${stayA}`, { withoutGst: true, withoutGstReason: 'Diplomatic guest', payments: [{ amount: '3000', method: 'CASH' }] }).expect(201)).body as { billId: string };
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: outA.billId } })).grandTotal.toFixed(2)).toBe('3000.00');
    expect((await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: withGst.reservationId } })).taxExemptReason).toBe('Diplomatic guest');

    // Checked in without GST; the Receptionist checks out with GST again (no permission needed for the normal bill).
    const without = (await post(manager, '/check-in/walk-in', walkIn(rooms[1]!, { withoutGst: true, withoutGstReason: 'Exempt at check-in' })).expect(201)).body as Done;
    const outB = (await post(receptionist, `/check-out/stays/${without.stays[0]!.stayId}`, { withoutGst: false, payments: [{ amount: '3360', method: 'CASH' }] }).expect(201)).body as { billId: string };
    const billB = await prisma.bill.findUniqueOrThrow({ where: { id: outB.billId } });
    expect([billB.taxRatePercent.toFixed(2), billB.grandTotal.toFixed(2)]).toEqual(['12.00', '3360.00']);
    expect((await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: without.reservationId } })).taxExempt).toBe(false);
  });

  // Proves a reservation checked in without GST keeps the choice on its rooms and the reservation's estimate.
  it('checks in a reservation without GST', async () => {
    const { manager, guest, rooms } = await setup();
    const made = (await post(manager, '/reservations', { guestId: guest.id, checkInDate: d(0), checkOutDate: d(1), adults: 1, rooms: [{ roomId: rooms[2] }] }).expect(201)).body as { id: string };
    const done = (await post(manager, `/check-in/reservations/${made.id}`, { noPaymentReceived: true, withoutGst: true, withoutGstReason: 'SEZ unit' }).expect(201)).body as Done;
    expect(done.estimate).toMatchObject({ tax: '0.00', total: '3000.00' });
    expect((await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: made.id } })).taxExempt).toBe(true);
  });
});
