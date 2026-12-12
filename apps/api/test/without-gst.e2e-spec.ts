// Integration tests for the removal of "Without GST" (added 2026-11-29, removed site-wide at the owner's request
// 2026-12-10): every room is billed with GST; asking for Without GST at a walk-in, a reservation check-in, or a checkout is
// refused for every role; a room checked in without GST before the removal keeps it at checkout (and can go back to With
// GST). Fixture rooms: 3000.00 a night, tax 12%. Runs only against hotel_management_test.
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

describe('Without GST removed (e2e)', () => {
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

  const REMOVED = 'Billing without GST is no longer available';

  // Proves no one can choose Without GST any more, at check-in or checkout, and the normal bill has GST.
  it('refuses Without GST at check-in and checkout for every role, and bills with GST', async () => {
    const { tenant, manager, receptionist, guest, rooms, walkIn } = await setup();
    const admin = await login(tenant, 'ADMIN');
    for (const session of [admin, manager, receptionist]) {
      const refused = await post(session, '/check-in/walk-in', walkIn(rooms[0]!, { withoutGst: true, withoutGstReason: 'Government guest, exempt' })).expect(400);
      expect(refused.body.message.join(' ')).toContain(REMOVED);
    }
    expect(await prisma.reservation.count({ where: { guestId: guest.id } })).toBe(0);
    const made = (await post(manager, '/reservations', { guestId: guest.id, checkInDate: d(0), checkOutDate: d(1), adults: 1, rooms: [{ roomId: rooms[2] }] }).expect(201)).body as { id: string };
    await post(admin, `/check-in/reservations/${made.id}`, { noPaymentReceived: true, withoutGst: true, withoutGstReason: 'SEZ unit' }).expect(400);

    const done = (await post(receptionist, '/check-in/walk-in', walkIn(rooms[0]!)).expect(201)).body as Done;
    expect(done.estimate).toMatchObject({ subtotal: '3000.00', tax: '360.00', total: '3360.00' });
    const stayId = done.stays[0]!.stayId;
    const preview = (await get(manager, `/check-out/stays/${stayId}`).expect(200)).body as Preview;
    expect([preview.withoutGst, preview.tax]).toEqual([false, '360.00']);
    await post(admin, `/check-out/stays/${stayId}`, { withoutGst: true, withoutGstReason: 'Diplomatic guest', payments: [{ amount: '3000', method: 'CASH' }] }).expect(400);
    const out = (await post(receptionist, `/check-out/stays/${stayId}`, { payments: [{ amount: '3360', method: 'CASH' }] }).expect(201)).body as { billId: string };
    const bill = await prisma.bill.findUniqueOrThrow({ where: { id: out.billId } });
    expect([bill.taxRatePercent.toFixed(2), bill.taxTotal.toFixed(2), bill.grandTotal.toFixed(2)]).toEqual(['12.00', '360.00', '3360.00']);
  });

  // Proves a room checked in without GST before the removal keeps it at checkout, or goes back to With GST.
  it('keeps Without GST on rooms checked in before the removal', async () => {
    const { manager, receptionist, rooms, walkIn } = await setup();
    // Two rooms checked in, then marked as they would be from before the removal.
    const first = (await post(manager, '/check-in/walk-in', walkIn(rooms[0]!)).expect(201)).body as Done;
    const second = (await post(manager, '/check-in/walk-in', walkIn(rooms[1]!)).expect(201)).body as Done;
    for (const done of [first, second]) await prisma.reservationRoom.updateMany({ where: { reservationId: done.reservationId }, data: { taxExempt: true, taxExemptReason: 'Exempt at check-in' } });

    const preview = (await get(receptionist, `/check-out/stays/${first.stays[0]!.stayId}`).expect(200)).body as Preview;
    expect([preview.withoutGst, preview.withoutGstReason, preview.tax, preview.total]).toEqual([true, 'Exempt at check-in', '0.00', '3000.00']);
    // Nothing sent about GST (what the checkout page does now): the stored choice is kept.
    const outA = (await post(receptionist, `/check-out/stays/${first.stays[0]!.stayId}`, { payments: [{ amount: '3000', method: 'CASH' }] }).expect(201)).body as { billId: string };
    const billA = await prisma.bill.findUniqueOrThrow({ where: { id: outA.billId }, include: { charges: true } });
    expect([billA.taxRatePercent.toFixed(2), billA.grandTotal.toFixed(2)]).toEqual(['0.00', '3000.00']);
    expect(billA.charges.some((charge) => charge.type === 'TAX')).toBe(false);
    // Going back to With GST is still allowed.
    const outB = (await post(receptionist, `/check-out/stays/${second.stays[0]!.stayId}`, { withoutGst: false, payments: [{ amount: '3360', method: 'CASH' }] }).expect(201)).body as { billId: string };
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: outB.billId } })).grandTotal.toFixed(2)).toBe('3360.00');
    expect((await prisma.reservationRoom.findFirstOrThrow({ where: { reservationId: second.reservationId } })).taxExempt).toBe(false);
  });
});
