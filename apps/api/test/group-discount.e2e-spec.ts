// Integration tests for group check-in discounts (owner request 2026-11-29: "Group check-in discount options with both
// percentage-based and fixed-amount discounts"): a percentage applies to each room's room nights and extra beds before
// tax; a fixed amount for the group is shared between the rooms by their charges (to the cent); each room's bill shows a
// "Group discount" line at checkout with tax on the discounted amount; only Admins and Managers may give one, with a
// reason, on group check-ins only, within the limits. Fixture rooms: 3000.00 a night, extra bed 500.00, tax 12%.
// Runs only against hotel_management_test.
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

describe('Group check-in discounts (e2e)', () => {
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

  // A hotel with four rooms, its Manager and Receptionist, and a group leader with an ID.
  async function setup() {
    const tenant = await createTenant(prisma, { roomsPerLocation: 4 });
    const manager = await login(tenant, 'MANAGER');
    const leader = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Group Leader ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `G${uniqueSuffix().toUpperCase()}` } });
    const rooms = tenant.locations[0]!.roomIds;
    // The second room may take one extra bed (500.00 a night), so discounts are shown to cover extra beds too.
    await prisma.room.update({ where: { id: rooms[1] }, data: { maxExtraBeds: 1 } });
    const groupBody = (discount?: object, extra: object = {}) => ({
      guestId: leader.id,
      checkOutDate: d(2),
      rooms: [
        { roomId: rooms[0], adults: 2 },
        { roomId: rooms[1], adults: 2, extraBeds: 1 },
      ],
      noPaymentReceived: true,
      ...(discount ? { discount } : {}),
      ...extra,
    });
    return { tenant, manager, leader, rooms, groupBody };
  }

  // Proves a percentage discount: the estimate, what is stored, and each room's bill at checkout.
  it('takes a percentage off each room before tax', async () => {
    const { tenant, manager, groupBody } = await setup();
    const done = (await post(manager, '/check-in/walk-in', groupBody({ type: 'PERCENT', value: '10', reason: 'Corporate group' })).expect(201)).body as { reservationId: string; estimate: Record<string, string>; stays: { stayId: string; roomNumber: string }[] };
    // 2 nights: room A 6000.00, room B 6000.00 + extra bed 1000.00 = 13000.00; 10% = 1300.00; 11700.00 + 12% tax 1404.00.
    expect(done.estimate).toMatchObject({ roomCharges: '12000.00', extraBedCharges: '1000.00', discount: '1300.00', subtotal: '11700.00', tax: '1404.00', total: '13104.00' });
    const reservation = await prisma.reservation.findUniqueOrThrow({ where: { id: done.reservationId }, include: { rooms: true } });
    expect([reservation.discountType, reservation.discountValue?.toFixed(2), reservation.discountReason]).toEqual(['PERCENT', '10.00', 'Corporate group']);
    expect(reservation.rooms.map((room) => [room.discountPercent?.toFixed(2), room.discountAmount])).toEqual([
      ['10.00', null],
      ['10.00', null],
    ]);

    // Checkout today (1 night charged): room B 3000.00 + extra bed 500.00 = 3500.00, less 10% = 350.00 → 3150.00, tax 378.00.
    const roomB = done.stays[1]!;
    const preview = (await get(manager, `/check-out/stays/${roomB.stayId}`).expect(200)).body as CheckOutPreview & { lines: { type: string; description: string; amount: string }[]; subtotal: string; tax: string; total: string };
    expect(preview.lines.map((line) => [line.type, line.amount])).toEqual([
      ['ROOM', '3000.00'],
      ['EXTRA_BED', '500.00'],
      ['DISCOUNT', '-350.00'],
      ['TAX', '378.00'],
    ]);
    expect(preview.lines.find((line) => line.type === 'DISCOUNT')!.description).toBe('Group discount (10%)');
    expect([preview.subtotal, preview.tax, preview.total]).toEqual(['3150.00', '378.00', '3528.00']);
    const checkedOut = (await post(manager, `/check-out/stays/${roomB.stayId}`, { payments: [{ amount: '3528.00', method: 'CASH' }] }).expect(201)).body as { billId: string };
    const bill = (await get(manager, `/bills/${checkedOut.billId}`).expect(200)).body as { lines: { type: string; amount: string }[]; total: string; balance: string };
    expect(bill.lines.map((line) => line.type)).toEqual(['ROOM', 'EXTRA_BED', 'DISCOUNT', 'TAX']);
    expect([bill.total, bill.balance]).toEqual(['3528.00', '0.00']);

    // The audit entry records the discount.
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: 'reservation.created', entityId: done.reservationId } });
    expect(audit.metadata).toMatchObject({ discount: { type: 'PERCENT', value: '10', reason: 'Corporate group', total: '1300.00' } });
  });

  // Proves a fixed amount is shared by the rooms' charges, to the cent, and capped by the room's charges on its bill.
  it('shares a fixed amount between the rooms', async () => {
    const { manager, groupBody } = await setup();
    const done = (await post(manager, '/check-in/walk-in', groupBody({ type: 'FIXED', value: '1000', reason: 'Wedding party' })).expect(201)).body as { reservationId: string; estimate: Record<string, string>; stays: { stayId: string }[] };
    // 13000.00 of room charges less 1000.00 = 12000.00, tax 1440.00.
    expect(done.estimate).toMatchObject({ discount: '1000.00', subtotal: '12000.00', tax: '1440.00', total: '13440.00' });
    // Shares by charges 6000.00 : 7000.00 → 461.54 and 538.46 (adding up to exactly 1000.00).
    const rooms = await prisma.reservationRoom.findMany({ where: { reservationId: done.reservationId } });
    const shares = rooms.map((room) => room.discountAmount!.toFixed(2)).sort();
    expect(shares).toEqual(['461.54', '538.46']);
    expect(rooms.every((room) => room.discountPercent === null)).toBe(true);
    // Room B's bill (1 night): 3500.00 less its 538.46 share = 2961.54, tax 355.38.
    const preview = (await get(manager, `/check-out/stays/${done.stays[1]!.stayId}`).expect(200)).body as { lines: { type: string; description: string; amount: string }[]; subtotal: string; tax: string };
    expect(preview.lines.find((line) => line.type === 'DISCOUNT')).toMatchObject({ description: 'Group discount', amount: '-538.46' });
    expect([preview.subtotal, preview.tax]).toEqual(['2961.54', '355.38']);
  });

  // Proves who may give a discount, where, and the limits.
  it('allows discounts only to Admins and Managers, on groups, within limits', async () => {
    const { tenant, manager, leader, rooms, groupBody } = await setup();
    const receptionist = await login(tenant, 'RECEPTIONIST');
    const refused = await post(receptionist, '/check-in/walk-in', groupBody({ type: 'PERCENT', value: '10', reason: 'Friends' })).expect(403);
    expect(JSON.stringify(refused.body)).toContain('permission to give discounts');
    // A single-room walk-in cannot have one.
    const single = await post(manager, '/check-in/walk-in', { guestId: leader.id, checkOutDate: d(1), adults: 1, room: { roomId: rooms[2] }, noPaymentReceived: true, discount: { type: 'FIXED', value: '100', reason: 'Regular guest' } }).expect(400);
    expect(single.body.message.join(' ')).toContain('only be given on a group check-in');
    const message = async (discount: object) => ((await post(manager, '/check-in/walk-in', groupBody(discount)).expect(400)).body as { message: string[] }).message.join(' ');
    expect(await message({ type: 'PERCENT', value: '150', reason: 'Too much' })).toContain('at most 100%');
    expect(await message({ type: 'PERCENT', value: '0', reason: 'Nothing' })).toContain('above 0');
    expect(await message({ type: 'FIXED', value: '13000.01', reason: 'Too much' })).toContain('cannot be more than the room charges');
    expect(await message({ type: 'FIXED', value: '100', reason: '' })).toContain('reason');
    expect(await message({ type: 'HALF', value: '100', reason: 'Unknown' })).toContain('percentage or a fixed-amount');
    // Nothing was checked in by the refused requests.
    expect(await prisma.reservation.count({ where: { guestId: leader.id } })).toBe(0);
    // The whole room charges may be given as a fixed discount.
    await post(manager, '/check-in/walk-in', groupBody({ type: 'FIXED', value: '13000.00', reason: 'Complimentary' })).expect(201);
  });
});
