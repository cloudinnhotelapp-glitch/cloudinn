// Integration tests for Food & Services (owner request 2026-11-20) against the test database: restaurant bills, food
// orders, and services added to a guest in house appear on the room's running bill, are billed at checkout with the
// room through the existing bills and charges (tax, earlier payments, balance), never touch the inventory, can be edited
// and voided only by Admins and Managers, cannot be added after checkout, reject invalid amounts, and stay invisible to
// other locations and businesses.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type CheckOutPreview, type StayServicesPanel } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Food & Services (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let secondLocation: SessionCookies;
  let otherAdmin: SessionCookies;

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

  // Checks a walk-in guest into a room of the first location for one night, with an optional payment at check-in.
  async function walkIn(roomIndex: number, paid?: string): Promise<{ stayId: string; reservationId: string }> {
    const done = await as('RECEPTIONIST')
      .post('/check-in/walk-in', {
        guest: { fullName: `Services Guest ${uniqueSuffix()}`, phone: '+91 98450 55555', idDocumentType: 'PASSPORT', idDocumentNumber: `S${uniqueSuffix().toUpperCase()}`.slice(0, 20) },
        checkOutDate: d(1),
        adults: 1,
        room: { roomId: tenant.locations[0]!.roomIds[roomIndex] },
        ...(paid ? { payments: [{ amount: paid, method: 'CASH' }] } : { noPaymentReceived: true }),
      })
      .expect(201);
    return { stayId: done.body.stays[0].stayId, reservationId: done.body.reservationId };
  }

  const restaurant = { type: 'RESTAURANT_BILL', restaurantName: 'ABC Restaurant', billNumber: 'INV-10254', billDate: today, description: 'Dinner for 2', amount: '180.00', tax: '9.00', notes: 'Delivered to the room' };
  const food = { type: 'FOOD_ORDER', description: 'Dinner', quantity: 2, amount: '37.50' };
  const service = { type: 'SERVICE', description: 'Airport Transfer', amount: '50' };

  // A business with two locations (four rooms each; 3000.00 a night, 12% tax), and another business.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 4, assignments: { RECEPTIONIST: [0] } });
    other = await createTenant(prisma);
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    secondLocation = await login(tenant, 'ADMIN', 1);
    otherAdmin = await login(other, 'ADMIN');
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // 1–8, 12: the three kinds of charge go on the room's running bill and onto the final bill at checkout, with the
  // hotel's tax only on its own food and services, earlier payments deducted, and no effect on the inventory.
  it('adds restaurant bills, food orders, and services to the room and bills them at checkout', async () => {
    const water = (await as('MANAGER').post('/inventory/items', { name: `Water ${uniqueSuffix()}`, stockCount: 20, itemType: 'CONSUMABLE', quantityPerAdult: 0 }).expect(201)).body;
    const { stayId, reservationId } = await walkIn(0, '1000');

    // A Receptionist adds all three.
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/services`, restaurant).expect(201);
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/services`, food).expect(201);
    const panel = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/services`, service).expect(201)).body as StayServicesPanel;
    expect(panel).toMatchObject({ stayId, roomNumber: '101', currencyCode: 'INR', editable: true, allowed: { add: true, edit: false, void: false }, unpaidTotal: '314.00' });
    expect(panel.charges.map((c) => [c.type, c.status, c.description, c.quantity, c.unitAmount, c.amount, c.tax, c.total, c.isTaxable])).toEqual([
      ['RESTAURANT_BILL', 'UNPAID', 'Dinner for 2', 1, '180.00', '180.00', '9.00', '189.00', false],
      ['FOOD_ORDER', 'UNPAID', 'Dinner', 2, '37.50', '75.00', '0.00', '75.00', true],
      ['SERVICE', 'UNPAID', 'Airport Transfer', 1, '50.00', '50.00', '0.00', '50.00', true],
    ]);
    expect(panel.charges[0]).toMatchObject({ restaurantName: 'ABC Restaurant', billNumber: 'INV-10254', billDate: today, notes: 'Delivered to the room', createdBy: expect.any(String) });

    // The room's running bill: room 3000 + restaurant 189 + food 75 + service 50 = 3314; the hotel's 12% tax applies to
    // 3000 + 75 + 50 = 3125 (375.00), not to the restaurant's own bill; total 3689.00; the 1000 paid leaves 2689.00.
    const preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}`).expect(200)).body as CheckOutPreview;
    expect(preview.lines.map((l) => [l.type, l.description, l.quantity, l.unitAmount, l.amount])).toEqual([
      ['ROOM', 'Room 101 · Deluxe (1 night)', '1.00', '3000.00', '3000.00'],
      ['RESTAURANT', 'Restaurant · ABC Restaurant — Dinner for 2 (bill INV-10254, incl. tax 9.00)', '1.00', '189.00', '189.00'],
      ['FOOD', 'Food · Dinner', '2.00', '37.50', '75.00'],
      ['SERVICE', 'Service · Airport Transfer', '1.00', '50.00', '50.00'],
      ['TAX', 'Tax 12.00%', '1.00', '375.00', '375.00'],
    ]);
    expect(preview).toMatchObject({ subtotal: '3314.00', tax: '375.00', total: '3689.00', creditToApply: '1000.00', balanceAfterCredit: '2689.00' });

    // Checkout: the bill carries the charges, the earlier payment is applied, and the rest is paid now.
    const done = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}`, { payments: [{ amount: '2689', method: 'UPI' }] }).expect(201)).body;
    expect(done).toMatchObject({ total: '3689.00', paid: '3689.00', balance: '0.00' });
    const bill = await prisma.bill.findFirstOrThrow({ where: { stayId }, include: { charges: true } });
    expect(bill.grandTotal.toFixed(2)).toBe('3689.00');
    expect(bill.charges.map((c) => c.type).sort()).toEqual(['FOOD', 'RESTAURANT', 'ROOM', 'SERVICE', 'TAX']);
    const printed = (await as('RECEPTIONIST').get(`/bills/${bill.id}`).expect(200)).body;
    expect(printed.lines.map((l: { type: string }) => l.type)).toEqual(['ROOM', 'RESTAURANT', 'FOOD', 'SERVICE', 'TAX']);
    const billed = (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}/services`).expect(200)).body as StayServicesPanel;
    expect(billed).toMatchObject({ editable: false, allowed: { add: false, edit: false, void: false }, unpaidTotal: '0.00' });
    expect(billed.charges.every((c) => c.status === 'BILLED' && c.hotelBillNumber === bill.billNumber)).toBe(true);

    // 12: nothing can be added or changed after checkout.
    const late = await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/services`, service).expect(409);
    expect(late.body.message).toContain('already been checked out');
    await as('MANAGER').patch(`/check-out/stays/${stayId}/services/${billed.charges[0]!.id}`, { amount: '1' }).expect(409);
    await as('MANAGER').post(`/check-out/stays/${stayId}/services/${billed.charges[0]!.id}/void`, { reason: 'Too late' }).expect(409);

    // 8: the inventory is untouched (the water is recorded by hand only); the reservation history names the charges.
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: water.id } })).stockCount).toBe(20);
    expect(await prisma.inventoryMovement.count({ where: { itemId: water.id } })).toBe(1);
    const history = (await as('MANAGER').get(`/reservations/${reservationId}`).expect(200)).body.history as { details: string[] }[];
    const lines = history.flatMap((h) => h.details);
    expect(lines).toEqual(expect.arrayContaining(['Room 101: Restaurant bill: ABC Restaurant added (INR 189.00)', 'Room 101: Food order: Dinner × 2 added (INR 75.00)', 'Room 101: Service: Airport Transfer added (INR 50.00)']));
  });

  // 9, 11: invalid input is refused; Receptionists cannot edit or void; Managers edit and void with a reason, and a
  // voided charge stays recorded but leaves the running bill.
  it('validates charges and lets only Admins and Managers edit or void them', async () => {
    const { stayId } = await walkIn(1);
    const url = `/check-out/stays/${stayId}/services`;

    for (const amount of ['-5', '0', '0.00', 'abc', '12.345']) await as('RECEPTIONIST').post(url, { ...service, amount }).expect(400);
    const noName = await as('RECEPTIONIST').post(url, { ...restaurant, restaurantName: '  ' }).expect(400);
    expect(noName.body.message).toContain('Enter the restaurant name.');
    const noDescription = await as('RECEPTIONIST').post(url, { ...food, description: null }).expect(400);
    expect(noDescription.body.message).toContain('Enter a description of the food order.');
    await as('RECEPTIONIST').post(url, { ...service, tax: '5' }).expect(400);
    await as('RECEPTIONIST').post(url, { ...restaurant, tax: '-1' }).expect(400);
    await as('RECEPTIONIST').post(url, { ...food, quantity: 0 }).expect(400);
    await as('RECEPTIONIST').post(url, { ...service, type: 'MINIBAR' }).expect(400);
    await as('RECEPTIONIST').post(url, { ...service, amount: '1000000.01' }).expect(400);
    await as('RECEPTIONIST').post('/check-out/stays/not-a-stay/services', service).expect(400);
    await as('RECEPTIONIST').post('/check-out/stays/00000000-0000-7000-8000-000000000000/services', service).expect(404);
    expect(await prisma.stayServiceCharge.count({ where: { stayId } })).toBe(0);

    // A restaurant bill without the optional fields uses the restaurant name as its description.
    const plain = (await as('RECEPTIONIST').post(url, { type: 'RESTAURANT_BILL', restaurantName: 'XYZ Restaurant', amount: '125' }).expect(201)).body as StayServicesPanel;
    expect(plain.charges[0]).toMatchObject({ description: 'XYZ Restaurant', total: '125.00', tax: '0.00', billNumber: null, billDate: null });
    const laundry = (await as('RECEPTIONIST').post(url, { type: 'SERVICE', description: 'Laundry', amount: '30' }).expect(201)).body as StayServicesPanel;
    const [xyz, wash] = laundry.charges as [StayServicesPanel['charges'][number], StayServicesPanel['charges'][number]];

    // Receptionists may not edit or void.
    await as('RECEPTIONIST').patch(`${url}/${xyz.id}`, { amount: '1' }).expect(403);
    await as('RECEPTIONIST').post(`${url}/${xyz.id}/void`, { reason: 'Wrong room' }).expect(403);

    // A Manager edits the amount and adds the restaurant's tax; the history shows the change.
    const edited = (await as('MANAGER').patch(`${url}/${xyz.id}`, { amount: '120', tax: '6' }).expect(200)).body as StayServicesPanel;
    expect(edited.allowed).toEqual({ add: true, edit: true, void: true });
    expect(edited.charges[0]).toMatchObject({ amount: '120.00', tax: '6.00', total: '126.00', restaurantName: 'XYZ Restaurant', updatedBy: expect.any(String) });
    await as('MANAGER').patch(`${url}/${xyz.id}`, { amount: '-1' }).expect(400);

    // A Manager voids the laundry with a reason; it stays listed as voided and leaves the running bill.
    await as('MANAGER').post(`${url}/${wash.id}/void`, { reason: '' }).expect(400);
    const voided = (await as('MANAGER').post(`${url}/${wash.id}/void`, { reason: 'Charged to the wrong room' }).expect(200)).body as StayServicesPanel;
    expect(voided.charges[1]).toMatchObject({ status: 'VOIDED', voidReason: 'Charged to the wrong room', voidedBy: expect.any(String) });
    expect(voided.unpaidTotal).toBe('126.00');
    await as('MANAGER').post(`${url}/${wash.id}/void`, { reason: 'Again' }).expect(409);
    await as('ADMIN').patch(`${url}/${wash.id}`, { amount: '10' }).expect(409);
    expect(await prisma.stayServiceCharge.count({ where: { id: wash.id } })).toBe(1);
    const preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}`).expect(200)).body as CheckOutPreview;
    expect(preview.lines.map((l) => l.type)).toEqual(['ROOM', 'RESTAURANT', 'TAX']);
    // Room 3000 + restaurant 126 (no hotel tax on it) + tax 360 = 3486.
    expect(preview).toMatchObject({ subtotal: '3126.00', tax: '360.00', total: '3486.00' });

    // The database refuses impossible amounts even outside the app.
    await expect(prisma.stayServiceCharge.update({ where: { id: xyz.id }, data: { total: '1.00' } })).rejects.toThrow();
  });

  // 7: a checkout without payment leaves the charges in the balance due (Managers may leave a balance with a reason).
  it('keeps unpaid charges in the balance due', async () => {
    const { stayId } = await walkIn(2, '3360');
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/services`, { type: 'SERVICE', description: 'Late Checkout', amount: '500' }).expect(201);
    // Room 3000 + service 500, tax 12% = 420, total 3920; 3360 paid at check-in leaves 560.
    const preview = (await as('MANAGER').get(`/check-out/stays/${stayId}`).expect(200)).body as CheckOutPreview;
    expect(preview).toMatchObject({ total: '3920.00', creditToApply: '3360.00', balanceAfterCredit: '560.00' });
    const done = (await as('MANAGER').post(`/check-out/stays/${stayId}`, { outstandingReason: 'Company pays the extras' }).expect(201)).body;
    expect(done).toMatchObject({ total: '3920.00', paid: '3360.00', balance: '560.00' });
  });

  // 10: another location of the same business and another business can neither see nor change a stay's charges.
  it('keeps each hotel’s charges apart', async () => {
    const { stayId } = await walkIn(3);
    const url = `/check-out/stays/${stayId}/services`;
    const added = (await as('RECEPTIONIST').post(url, service).expect(201)).body as StayServicesPanel;
    const chargeId = added.charges[0]!.id;
    for (const who of [secondLocation, otherAdmin]) {
      await as(who).get(url).expect(404);
      await as(who).post(url, service).expect(404);
      await as(who).patch(`${url}/${chargeId}`, { amount: '1' }).expect(404);
      await as(who).post(`${url}/${chargeId}/void`, { reason: 'Not ours' }).expect(404);
    }
    expect(await prisma.stayServiceCharge.findUniqueOrThrow({ where: { id: chargeId } })).toMatchObject({ status: 'UNPAID' });
    expect(await prisma.stayServiceCharge.count({ where: { stayId } })).toBe(1);
    // Without a session nothing is shown.
    await request(app.getHttpServer()).get(`/api/v1${url}`).expect(401);
  });
});
