// Integration tests for QR room service (owner request 2026-12-24) against the test database: the menu and its one QR
// code per hotel, the guest menu behind a random token (404 while the feature is off), room verification against a stay
// in house, orders priced on the server with no payment step, the Food Orders page and its actions, the accepted order
// on the checkout bill, checkout waiting for orders nobody handled, cancelling an accepted order, and isolation between
// hotels.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ROOM_SERVICE_PLACED_MESSAGE, SESSION_COOKIES, type BusinessRole, type CheckOutPreview, type FoodOrdersPage, type RestaurantMenuAdmin } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');

describe('QR room service (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let otherAdmin: SessionCookies;

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (response.body.activeLocationId !== t.locations[0]!.id) {
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: t.locations[0]!.id }).expect(200);
    }
    return session;
  }

  function as(who: BusinessRole | SessionCookies) {
    const session = typeof who === 'string' ? sessions[who] : who;
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      put: (url: string, body: object) => server.put(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      patch: (url: string, body: object) => server.patch(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }

  const guest = () => request(app.getHttpServer());

  async function walkIn(roomIndex: number, phone: string): Promise<{ stayId: string; reservationId: string; roomNumber: string }> {
    const done = await as('RECEPTIONIST')
      .post('/check-in/walk-in', {
        guest: { fullName: `Food Guest ${uniqueSuffix()}`, phone, idDocumentType: 'PASSPORT', idDocumentNumber: `F${uniqueSuffix().toUpperCase()}`.slice(0, 20) },
        checkOutDate: addDays(today, 1),
        adults: 1,
        room: { roomId: tenant.locations[0]!.roomIds[roomIndex] },
        noPaymentReceived: true,
      })
      .expect(201);
    return { stayId: done.body.stays[0].stayId, reservationId: done.body.reservationId, roomNumber: String(101 + roomIndex) };
  }

  let token: string;
  let sandwich: string;
  let tea: string;
  let soup: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 4 });
    other = await createTenant(prisma);
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(other, 'ADMIN');
  });

  afterAll(async () => {
    await app.close();
  });

  it('is hidden until the feature is allowed, then Managers build the menu and get one QR code', async () => {
    // New features start hidden: no access for staff.
    await as('MANAGER').get('/restaurant').expect(403);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['roomService'] } });
    await prisma.business.update({ where: { id: other.businessId }, data: { enabledFeatures: ['roomService'] } });
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(other, 'ADMIN');

    // Receptionists handle orders but do not edit the menu.
    await as('RECEPTIONIST').get('/restaurant').expect(403);
    await as('RECEPTIONIST').get('/food-orders').expect(200);

    const outlet = (await as('MANAGER').post('/restaurant/outlets', { name: 'Main Restaurant' }).expect(201)).body;
    const breakfast = (await as('MANAGER').post('/restaurant/categories', { outletId: outlet.id, name: 'Breakfast', sortOrder: 1 }).expect(201)).body;
    const drinks = (await as('MANAGER').post('/restaurant/categories', { outletId: outlet.id, name: 'Beverages', sortOrder: 2 }).expect(201)).body;
    sandwich = (await as('MANAGER').post('/restaurant/items', { categoryId: breakfast.id, name: 'Veg Sandwich', price: '120', taxRatePercent: '5', foodType: 'VEG', prepMinutes: 15 }).expect(201)).body.id;
    soup = (await as('MANAGER').post('/restaurant/items', { categoryId: breakfast.id, name: 'Chicken Soup', price: '150', foodType: 'NON_VEG', allowInstructions: false }).expect(201)).body.id;
    tea = (await as('MANAGER').post('/restaurant/items', { categoryId: drinks.id, name: 'Masala Tea', price: '30', foodType: 'VEG' }).expect(201)).body.id;
    const invalid = await as('MANAGER').post('/restaurant/items', { categoryId: drinks.id, name: 'Bad', price: '-1', foodType: 'VEG' }).expect(400);
    expect(invalid.body.message.join(' ')).toContain('Enter the price');
    // Another hotel's category is "not found".
    await as(otherAdmin).post('/restaurant/items', { categoryId: drinks.id, name: 'X', price: '1', foodType: 'VEG' }).expect(404);

    const menu = (await as('MANAGER').get('/restaurant').expect(200)).body as RestaurantMenuAdmin;
    expect(menu.items).toHaveLength(3);
    expect(menu.qr).toMatchObject({ name: 'Hotel Room Service', typeLabel: 'Common Room Service QR', isActive: true });
    // The address carries a random token, never a database id.
    expect(menu.qr.path).toMatch(/^\/room-service\/[A-Za-z0-9_-]{24}$/);
    expect(menu.qr.url).not.toContain(tenant.locations[0]!.id);
    expect(menu.qr.url).not.toContain(tenant.businessId);
    token = menu.qr.path.split('/').pop()!;
    // Still one QR code.
    expect((await as('ADMIN').get('/restaurant').expect(200)).body.qr.path).toBe(menu.qr.path);
    expect(await prisma.roomServiceQr.count({ where: { locationId: tenant.locations[0]!.id } })).toBe(1);

    // The guest menu: categories in order, unavailable items shown but marked.
    await as('MANAGER').patch(`/restaurant/items/${tea}/availability`, { isAvailable: false }).expect(200);
    const publicMenu = (await guest().get(`/api/v1/public/room-service/${token}`).expect(200)).body;
    expect(publicMenu.categories.map((c: { name: string }) => c.name)).toEqual(['Breakfast', 'Beverages']);
    expect(publicMenu.categories[1].items[0]).toMatchObject({ name: 'Masala Tea', isAvailable: false });
    await guest().get('/api/v1/public/room-service/not-a-real-token-at-all').expect(404);
  });

  it('verifies the room, places an order without payment, and bills it at checkout once accepted', async () => {
    const stay = await walkIn(0, '+91 98450 12345');
    const vacant = '104';

    // Verification: the wrong digits, a room nobody stays in, and the right details.
    await guest().post(`/api/v1/public/room-service/${token}/verify`).send({ roomNumber: stay.roomNumber, verification: '9999' }).expect(403);
    await guest().post(`/api/v1/public/room-service/${token}/verify`).send({ roomNumber: vacant, verification: '2345' }).expect(403);
    const session = (await guest().post(`/api/v1/public/room-service/${token}/verify`).send({ roomNumber: stay.roomNumber, verification: '2345' }).expect(200)).body;
    expect(session).toMatchObject({ roomNumber: stay.roomNumber, guestName: 'Food' });
    expect(await prisma.guestOrderSession.count({ where: { tokenHash: session.token } })).toBe(0);

    // Without a session no order is taken; an unavailable item is refused.
    await guest().post(`/api/v1/public/room-service/${token}/orders`).send({ items: [{ itemId: sandwich, quantity: 1 }] }).expect(403);
    const refused = await guest().post(`/api/v1/public/room-service/${token}/orders`).set('X-Room-Service-Session', session.token).send({ items: [{ itemId: tea, quantity: 1 }] }).expect(400);
    expect(refused.body.message.join(' ')).toContain('Masala Tea is not available');

    // A price sent from the phone is refused outright; prices come from the menu only.
    await guest().post(`/api/v1/public/room-service/${token}/orders`).set('X-Room-Service-Session', session.token).send({ items: [{ itemId: sandwich, quantity: 1, price: '1' }] }).expect(400);
    // 2 sandwiches (240 + 5% = 12) and a soup (150, no tax).
    const placed = (
      await guest()
        .post(`/api/v1/public/room-service/${token}/orders`)
        .set('X-Room-Service-Session', session.token)
        .send({ items: [{ itemId: sandwich, quantity: 2, instructions: 'No onion' }, { itemId: soup, quantity: 1, instructions: 'ignored' }], notes: 'Please hurry' })
        .expect(201)
    ).body;
    expect(placed).toMatchObject({ orderCode: 'ORD-0001', message: ROOM_SERVICE_PLACED_MESSAGE, total: '402.00' });
    const tracking = (await guest().get(`/api/v1/public/room-service/${token}/orders/${placed.trackingToken}`).expect(200)).body;
    expect(tracking).toMatchObject({ orderCode: 'ORD-0001', status: 'NEW', roomNumber: stay.roomNumber, subtotal: '390.00', tax: '12.00', total: '402.00' });
    expect(tracking.items.map((i: { name: string; instructions: string | null }) => [i.name, i.instructions])).toEqual([
      ['Veg Sandwich', 'No onion'],
      ['Chicken Soup', null],
    ]);

    // The Food Orders page: summary and the order with its details.
    const page = (await as('RECEPTIONIST').get('/food-orders').expect(200)).body as FoodOrdersPage;
    expect(page.summary).toMatchObject({ totalToday: 1, new: 1, salesToday: '402.00' });
    const order = page.orders[0]!;
    expect(order).toMatchObject({ orderCode: 'ORD-0001', status: 'NEW', roomNumber: stay.roomNumber, quantity: 3, paymentStatus: 'NOT_CHARGED', actions: ['accept', 'reject'] });
    expect((await as(otherAdmin).get('/food-orders').expect(200)).body.orders).toHaveLength(0);
    await as(otherAdmin).get(`/food-orders/${order.id}`).expect(404);
    expect((await as('RECEPTIONIST').get('/food-orders/waiting').expect(200)).body).toEqual({ count: 1 });

    // Checkout waits for an order nobody has accepted or rejected.
    const blocked = await as('RECEPTIONIST').post(`/check-out/stays/${stay.stayId}`, {}).expect(409);
    expect(blocked.body.message).toContain('ORD-0001');

    // Accept: the order becomes an unpaid charge of the stay. Then prepare, ready, deliver.
    const accepted = (await as('RECEPTIONIST').post(`/food-orders/${order.id}/actions`, { action: 'accept' }).expect(200)).body;
    expect(accepted).toMatchObject({ status: 'ACCEPTED', paymentStatus: 'ON_ROOM_BILL' });
    await as('RECEPTIONIST').post(`/food-orders/${order.id}/actions`, { action: 'accept' }).expect(409);
    for (const action of ['preparing', 'ready', 'delivered']) await as('RECEPTIONIST').post(`/food-orders/${order.id}/actions`, { action }).expect(200);
    const delivered = (await as('RECEPTIONIST').get(`/food-orders/${order.id}`).expect(200)).body;
    expect(delivered.events.map((e: { status: string }) => e.status)).toEqual(['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'DELIVERED']);

    // The running bill and the final bill carry it as the outlet's bill with its own tax (no hotel tax on top).
    const preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stay.stayId}`).expect(200)).body as CheckOutPreview;
    expect(preview.lines.find((l) => l.type === 'RESTAURANT')).toMatchObject({ description: 'Restaurant · Main Restaurant — 2 × Veg Sandwich, 1 × Chicken Soup (bill ORD-0001, incl. tax 12.00)', amount: '402.00' });
    expect(preview).toMatchObject({ subtotal: '3402.00', tax: '360.00', total: '3762.00' });
    await as('RECEPTIONIST').post(`/check-out/stays/${stay.stayId}`, { payments: [{ amount: '3762', method: 'CASH' }] }).expect(201);
    const bill = await prisma.bill.findFirstOrThrow({ where: { stayId: stay.stayId } });
    expect(bill.grandTotal.toFixed(2)).toBe('3762.00');
    expect((await as('RECEPTIONIST').get(`/food-orders/${order.id}`).expect(200)).body.paymentStatus).toBe('BILLED');

    // After checkout the session ends.
    await guest().post(`/api/v1/public/room-service/${token}/orders`).set('X-Room-Service-Session', session.token).send({ items: [{ itemId: sandwich, quantity: 1 }] }).expect(403);
  });

  it('rejects and cancels with a reason, and a cancelled order leaves the room bill', async () => {
    const stay = await walkIn(1, '+91 98450 67890');
    const session = (await guest().post(`/api/v1/public/room-service/${token}/verify`).send({ roomNumber: stay.roomNumber, verification: '7890' }).expect(200)).body;
    const place = async () => (await guest().post(`/api/v1/public/room-service/${token}/orders`).set('X-Room-Service-Session', session.token).send({ items: [{ itemId: sandwich, quantity: 1 }] }).expect(201)).body;
    const first = await place();
    const second = await place();
    const orders = (await as('RECEPTIONIST').get('/food-orders').query({ room: stay.roomNumber }).expect(200)).body as FoodOrdersPage;
    const [b, a] = orders.orders;
    expect([a!.orderCode, b!.orderCode]).toEqual([first.orderCode, second.orderCode]);

    await as('RECEPTIONIST').post(`/food-orders/${a!.id}/actions`, { action: 'reject' }).expect(400);
    await as('RECEPTIONIST').post(`/food-orders/${a!.id}/actions`, { action: 'reject', reason: 'Kitchen closed' }).expect(200);
    const rejected = (await guest().get(`/api/v1/public/room-service/${token}/orders/${first.trackingToken}`).expect(200)).body;
    expect(rejected).toMatchObject({ status: 'REJECTED', statusReason: 'Kitchen closed' });

    await as('RECEPTIONIST').post(`/food-orders/${b!.id}/actions`, { action: 'accept' }).expect(200);
    const charge = await prisma.foodOrder.findUniqueOrThrow({ where: { id: b!.id } });
    await as('RECEPTIONIST').post(`/food-orders/${b!.id}/actions`, { action: 'cancel', reason: 'Guest changed mind' }).expect(200);
    expect((await prisma.stayServiceCharge.findUniqueOrThrow({ where: { id: charge.serviceChargeId! } })).status).toBe('VOIDED');
    const preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stay.stayId}`).expect(200)).body as CheckOutPreview;
    expect(preview.lines.some((l) => l.type === 'RESTAURANT')).toBe(false);

    // The feature switched off: the guest menu answers 404.
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: [] } });
    await guest().get(`/api/v1/public/room-service/${token}`).expect(404);
  });
});
