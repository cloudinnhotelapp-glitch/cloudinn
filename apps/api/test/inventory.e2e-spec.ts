// Integration tests for the inventory (owner request 2026-11-20) against the test database: adding and editing items,
// manual stock adjustments, stock status, the stock history, consumption recorded for a guest in house (consumables only,
// actual quantities, never below 0), checkout finalizing the records without deducting anything, permissions, and
// isolation between locations and businesses.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type InventoryItemView, type StayConsumptionPanel } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Inventory (e2e)', () => {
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
      delete: (url: string) => server.delete(`/api/v1${url}`).set(sessionHeaders(session, true)),
    };
  }

  // Adds an item as the Manager; consumables are recorded by hand only (0 per adult), so checkout does not take them too.
  async function item(name: string, stockCount: number, itemType: 'CONSUMABLE' | 'REUSABLE', minimumStock?: number): Promise<InventoryItemView> {
    return (await as('MANAGER').post('/inventory/items', { name: `${name} ${uniqueSuffix()}`, stockCount, itemType, minimumStock, ...(itemType === 'CONSUMABLE' ? { quantityPerAdult: 0 } : {}) }).expect(201)).body;
  }

  // The current stock count of an item, read from the database.
  async function stock(itemId: string): Promise<number> {
    return (await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stockCount;
  }

  // Checks a walk-in guest into a room of the first location for one night (nothing paid yet); returns the stay id.
  async function walkIn(roomIndex: number, adults = 1): Promise<string> {
    const done = await as('RECEPTIONIST')
      .post('/check-in/walk-in', {
        guest: { fullName: `Inventory Guest ${uniqueSuffix()}`, phone: '+91 98450 44444', idDocumentType: 'PASSPORT', idDocumentNumber: `I${uniqueSuffix().toUpperCase()}`.slice(0, 20) },
        checkOutDate: d(1),
        adults,
        room: { roomId: tenant.locations[0]!.roomIds[roomIndex] },
        noPaymentReceived: true,
      })
      .expect(201);
    return done.body.stays[0].stayId as string;
  }

  // Checks a stay out, paying the one night (3000 + 12% tax).
  async function checkOut(stayId: string): Promise<void> {
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}`, { payments: [{ amount: '3360', method: 'CASH' }] }).expect(201);
  }

  // A business with two locations (four rooms each), and another business.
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

  // 1, 2, 9: adding and editing items, with the stock status and history.
  it('adds and edits items, with stock status and history', async () => {
    const name = `Bath Towel ${uniqueSuffix()}`;
    const towel = (await as('MANAGER').post('/inventory/items', { name: `  ${name}  `, stockCount: 50, itemType: 'REUSABLE' }).expect(201)).body as InventoryItemView;
    expect(towel).toMatchObject({ name, stockCount: 50, itemType: 'REUSABLE', minimumStock: null, status: 'IN_STOCK' });

    // Validation and duplicate names (letter case ignored).
    const invalid = await as('MANAGER').post('/inventory/items', { name: ' ', stockCount: -1, itemType: 'BOX' }).expect(400);
    expect(invalid.body.message).toEqual(expect.arrayContaining(['Enter the item name.', 'Choose Consumable or Reusable.']));
    expect(JSON.stringify(invalid.body.message)).toContain('Stock count: Enter a whole number from 0');
    const copy = await as('MANAGER').post('/inventory/items', { name: name.toUpperCase(), stockCount: 1, itemType: 'REUSABLE' }).expect(409);
    expect(copy.body.message).toBe(`An item named ${name.toUpperCase()} already exists.`);

    // Stock status from the count and the optional minimum.
    const water = await item('Mineral Water', 5, 'CONSUMABLE', 10);
    expect(water.status).toBe('LOW_STOCK');
    const empty = await item('Soap', 0, 'CONSUMABLE');
    expect(empty.status).toBe('OUT_OF_STOCK');

    // Editing name, type, minimum, and stock count; a changed count goes into the history.
    const edited = (await as('ADMIN').patch(`/inventory/items/${towel.id}`, { name: `${name} XL`, stockCount: 48, minimumStock: 48, reason: 'Two torn towels thrown away' }).expect(200)).body;
    expect(edited).toMatchObject({ name: `${name} XL`, stockCount: 48, minimumStock: 48, status: 'LOW_STOCK', itemType: 'REUSABLE' });
    await as('ADMIN').patch(`/inventory/items/${towel.id}`, { itemType: 'CONSUMABLE', minimumStock: null }).expect(200);
    await as('ADMIN').patch(`/inventory/items/${towel.id}`, { itemType: 'REUSABLE' }).expect(200);

    const history = (await as('RECEPTIONIST').get(`/inventory/items/${towel.id}/history`).expect(200)).body;
    expect(history.movements.map((m: { kind: string; previousStock: number; change: number; newStock: number; reason: string | null }) => [m.kind, m.previousStock, m.change, m.newStock, m.reason])).toEqual([
      ['EDIT', 50, -2, 48, 'Two torn towels thrown away'],
      ['INITIAL_STOCK', 0, 50, 50, 'Item added'],
    ]);
    expect(history.movements[0].userName).toBeTruthy();

    // The list, searchable and filterable, for every front-desk role.
    const list = (await as('RECEPTIONIST').get('/inventory/items').query({ search: name }).expect(200)).body as InventoryItemView[];
    expect(list.map((row) => row.id)).toEqual([towel.id]);
    const consumables = (await as('RECEPTIONIST').get('/inventory/items').query({ itemType: 'CONSUMABLE' }).expect(200)).body as InventoryItemView[];
    expect(consumables.every((row) => row.itemType === 'CONSUMABLE')).toBe(true);
    expect(consumables.map((row) => row.id)).toEqual(expect.arrayContaining([water.id, empty.id]));
  });

  // 3, 8, 9: manual adjustments with a reason, never below 0, each in the history; the history cannot be edited.
  it('adjusts stock by hand with a reason, never below 0', async () => {
    const shampoo = await item('Shampoo', 50, 'CONSUMABLE');
    const received = (await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { change: 5, reason: 'New stock received' }).expect(201)).body;
    expect(received.stockCount).toBe(55);
    const counted = (await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { newStock: 52, reason: 'Stock count on Friday' }).expect(201)).body;
    expect(counted.stockCount).toBe(52);

    const below = await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { change: -53, reason: 'Damaged' }).expect(400);
    expect(below.body.message[0]).toContain('Stock cannot go below 0. There are only 52');
    await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { newStock: -1, reason: 'Wrong' }).expect(400);
    await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { change: 1, newStock: 4, reason: 'Both' }).expect(400);
    await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { change: 2 }).expect(400);
    await as('MANAGER').post(`/inventory/items/${shampoo.id}/adjustments`, { newStock: 52, reason: 'Same count' }).expect(400);
    await as('MANAGER').patch(`/inventory/items/${shampoo.id}`, { stockCount: -5 }).expect(400);
    expect(await stock(shampoo.id)).toBe(52);

    const history = (await as('MANAGER').get(`/inventory/items/${shampoo.id}/history`).expect(200)).body;
    expect(history.movements.map((m: { kind: string; change: number; reason: string }) => [m.kind, m.change, m.reason])).toEqual([
      ['ADJUSTMENT', -3, 'Stock count on Friday'],
      ['ADJUSTMENT', 5, 'New stock received'],
      ['INITIAL_STOCK', 50, 'Item added'],
    ]);
    // The database refuses stock below 0 and any change to the history, even outside the app.
    await expect(prisma.inventoryItem.update({ where: { id: shampoo.id }, data: { stockCount: -1 } })).rejects.toThrow();
    await expect(prisma.inventoryMovement.deleteMany({ where: { itemId: shampoo.id } })).rejects.toThrow();
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: shampoo.id, action: 'inventory.stock_adjusted' } });
    expect(audit.metadata).toMatchObject({ previousStock: 50, newStock: 55, reason: 'New stock received' });
  });

  // 4, 5, 6, 7, 8, 9: consumption recorded for a guest in house takes exactly that quantity of consumables out of stock;
  // reusable items are never deducted; checkout deducts nothing more and finalizes the records.
  it('deducts only the consumables a guest actually used, and checkout deducts nothing more', async () => {
    const shampoo = await item('Shampoo', 50, 'CONSUMABLE');
    const water = await item('Mineral Water', 50, 'CONSUMABLE');
    const soap = await item('Soap', 40, 'CONSUMABLE');
    const towel = await item('Bath Towel', 50, 'REUSABLE');
    const stayId = await walkIn(0);

    // Nothing recorded yet: the panel lists the consumables only.
    const empty = (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}/consumption`).expect(200)).body as StayConsumptionPanel;
    expect(empty).toMatchObject({ stayId, roomNumber: '101', editable: true, records: [] });
    expect(empty.consumables.map((c) => c.id)).toEqual(expect.arrayContaining([shampoo.id, water.id, soap.id]));
    expect(empty.consumables.map((c) => c.id)).not.toContain(towel.id);

    // Room 101 used 1 shampoo, 2 bottles of water, and 1 soap.
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: shampoo.id, quantity: 1 }).expect(201);
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: water.id, quantity: 2 }).expect(201);
    const panel = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: soap.id, quantity: 1 }).expect(201)).body as StayConsumptionPanel;
    expect(panel.records.map((r) => [r.itemId, r.quantity, r.finalized])).toEqual([
      [shampoo.id, 1, false],
      [water.id, 2, false],
      [soap.id, 1, false],
    ]);
    expect([await stock(shampoo.id), await stock(water.id), await stock(soap.id)]).toEqual([49, 48, 39]);

    // A reusable item cannot be recorded as used; quantities must be whole and at least 1.
    const reusable = await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: towel.id, quantity: 1 }).expect(400);
    expect(reusable.body.message[0]).toContain('is a reusable item');
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: water.id, quantity: 0 }).expect(400);
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: water.id, quantity: 1.5 }).expect(400);
    // Never below 0: more than the stock is refused and nothing changes.
    const tooMany = await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: soap.id, quantity: 40 }).expect(409);
    expect(tooMany.body.message).toContain('Only 39');
    expect(await stock(soap.id)).toBe(39);

    // A record made by mistake is removed while in house, and the quantity goes back.
    const mistake = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: water.id, quantity: 3 }).expect(201)).body as StayConsumptionPanel;
    expect(await stock(water.id)).toBe(45);
    await as('RECEPTIONIST').delete(`/check-out/stays/${stayId}/consumption/${mistake.records.at(-1)!.id}`).expect(200);
    expect(await stock(water.id)).toBe(48);

    // The history names the room and the user.
    const waterHistory = (await as('MANAGER').get(`/inventory/items/${water.id}/history`).expect(200)).body;
    expect(waterHistory.movements.map((m: { kind: string; previousStock: number; change: number; newStock: number; roomNumber: string | null }) => [m.kind, m.previousStock, m.change, m.newStock, m.roomNumber])).toEqual([
      ['CONSUMPTION_REMOVED', 45, 3, 48, '101'],
      ['CONSUMPTION', 48, -3, 45, '101'],
      ['CONSUMPTION', 50, -2, 48, '101'],
      ['INITIAL_STOCK', 0, 50, 50, null],
    ]);

    // Checkout: no further deduction, the reusable towel is untouched, and the records are finalized.
    await checkOut(stayId);
    expect([await stock(shampoo.id), await stock(water.id), await stock(soap.id), await stock(towel.id)]).toEqual([49, 48, 39, 50]);
    const after = (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}/consumption`).expect(200)).body as StayConsumptionPanel;
    expect(after.editable).toBe(false);
    expect(after.records.every((r) => r.finalized)).toBe(true);
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: shampoo.id, quantity: 1 }).expect(409);
    await as('RECEPTIONIST').delete(`/check-out/stays/${stayId}/consumption/${after.records[0]!.id}`).expect(409);
    expect(await stock(shampoo.id)).toBe(49);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'reservation.checked_out', metadata: { path: ['stayId'], equals: stayId } } });
    expect(audit.metadata).toMatchObject({ consumptionRecords: 3 });
  });

  // 6: a checkout with nothing recorded leaves every stock count as it was.
  it('changes no stock when a guest checks out without recorded consumption', async () => {
    const shampoo = await item('Shampoo', 50, 'CONSUMABLE');
    const towel = await item('Bath Towel', 50, 'REUSABLE');
    const before = await prisma.inventoryItem.findMany({ where: { locationId: tenant.locations[0]!.id }, select: { id: true, stockCount: true }, orderBy: { id: 'asc' } });
    const movementsBefore = await prisma.inventoryMovement.count({ where: { locationId: tenant.locations[0]!.id } });
    const stayId = await walkIn(1);
    await checkOut(stayId);
    expect(await prisma.inventoryItem.findMany({ where: { locationId: tenant.locations[0]!.id }, select: { id: true, stockCount: true }, orderBy: { id: 'asc' } })).toEqual(before);
    expect(await prisma.inventoryMovement.count({ where: { locationId: tenant.locations[0]!.id } })).toBe(movementsBefore);
    expect([await stock(shampoo.id), await stock(towel.id)]).toEqual([50, 50]);
  });

  // Owner request 2026-12-21: consumables are taken out of stock at checkout, 1 per adult unless changed, less what was
  // recorded by hand, never below 0 and without stopping the checkout; nothing while the Inventory feature is off.
  it('takes consumables out of stock at checkout by the number of adults', async () => {
    // The owner's example: 10 toothbrushes, nothing else entered, 2 adults check out, 8 left.
    const brush = (await as('MANAGER').post('/inventory/items', { name: `Toothbrush ${uniqueSuffix()}`, stockCount: 10, itemType: 'CONSUMABLE' }).expect(201)).body as InventoryItemView;
    expect(brush.quantityPerAdult).toBe(1);
    const perAdult = async (name: string, stockCount: number, quantityPerAdult: number) =>
      (await as('MANAGER').post('/inventory/items', { name: `${name} ${uniqueSuffix()}`, stockCount, itemType: 'CONSUMABLE', quantityPerAdult }).expect(201)).body as InventoryItemView;
    const water = await perAdult('Water', 50, 2);
    const soap = await perAdult('Soap', 50, 1);
    const comb = await perAdult('Comb', 1, 1);
    const byHand = await item('Juice', 50, 'CONSUMABLE');
    expect(water.quantityPerAdult).toBe(2);
    expect(byHand.quantityPerAdult).toBe(0);
    // Whole numbers only, and never on a reusable item.
    await as('MANAGER').patch(`/inventory/items/${water.id}`, { quantityPerAdult: -1 }).expect(400);
    await as('MANAGER').patch(`/inventory/items/${water.id}`, { quantityPerAdult: 1.5 }).expect(400);
    const towel = (await as('MANAGER').post('/inventory/items', { name: `Towel ${uniqueSuffix()}`, stockCount: 10, itemType: 'REUSABLE', quantityPerAdult: 1 }).expect(201)).body as InventoryItemView;
    expect(towel.quantityPerAdult).toBeNull();

    // Two adults; one soap was already recorded, so checkout takes only the other one.
    const stayId = await walkIn(3, 2);
    const panel = (await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: soap.id, quantity: 1 }).expect(201)).body as StayConsumptionPanel;
    // Only items recorded by hand are offered for recording.
    expect(panel.consumables.map((row) => row.id)).toContain(byHand.id);
    expect(panel.consumables.map((row) => row.id)).not.toContain(water.id);
    expect(await stock(water.id)).toBe(50);
    await checkOut(stayId);
    expect(await stock(brush.id)).toBe(8);
    expect([await stock(water.id), await stock(soap.id), await stock(comb.id), await stock(byHand.id), await stock(towel.id)]).toEqual([46, 48, 0, 50, 10]);
    const after = (await as('RECEPTIONIST').get(`/check-out/stays/${stayId}/consumption`).expect(200)).body as StayConsumptionPanel;
    expect(after.records.every((row) => row.finalized)).toBe(true);
    expect(after.records).toHaveLength(5);
    const history = async (id: string) => ((await as('MANAGER').get(`/inventory/items/${id}/history`).expect(200)).body as { movements: { kind: string; change: number; reason: string; roomNumber: string }[] }).movements[0];
    expect(await history(water.id)).toMatchObject({ kind: 'CONSUMPTION', change: -4, reason: 'Checkout: 2 adults × 2', roomNumber: '104' });
    expect(await history(comb.id)).toMatchObject({ change: -1, reason: 'Checkout: 2 adults × 1 (2 needed, only 1 in stock)' });

    // A second checkout request is refused and takes nothing more.
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}`, { payments: [] }).expect(409);
    expect(await stock(water.id)).toBe(46);

    // With the Inventory feature off, stock is left alone.
    const { disabledFeatures } = await prisma.business.update({ where: { id: tenant.businessId }, data: { disabledFeatures: ['inventory'] } });
    expect(disabledFeatures).toEqual(['inventory']);
    try {
      await prisma.room.update({ where: { id: tenant.locations[0]!.roomIds[3]! }, data: { housekeepingStatus: 'CLEAN' } });
      const quiet = await walkIn(3);
      await checkOut(quiet);
      expect(await stock(water.id)).toBe(46);
    } finally {
      await prisma.business.update({ where: { id: tenant.businessId }, data: { disabledFeatures: [] } });
    }
    // Emptied, it is the usual 1 again; a reusable item has none.
    expect((await as('MANAGER').patch(`/inventory/items/${water.id}`, { quantityPerAdult: null }).expect(200)).body.quantityPerAdult).toBe(1);
    expect((await as('MANAGER').patch(`/inventory/items/${soap.id}`, { itemType: 'REUSABLE' }).expect(200)).body.quantityPerAdult).toBeNull();
  });

  // 11: Receptionists see the inventory and record consumption, but cannot add, edit, or adjust items.
  it('lets only Admins and Managers change items', async () => {
    const soap = await item('Soap', 10, 'CONSUMABLE');
    await as('RECEPTIONIST').get('/inventory/items').expect(200);
    await as('RECEPTIONIST').post('/inventory/items', { name: `Pen ${uniqueSuffix()}`, stockCount: 5, itemType: 'CONSUMABLE' }).expect(403);
    await as('RECEPTIONIST').patch(`/inventory/items/${soap.id}`, { stockCount: 100 }).expect(403);
    await as('RECEPTIONIST').post(`/inventory/items/${soap.id}/adjustments`, { change: 100, reason: 'Found more' }).expect(403);
    expect(await stock(soap.id)).toBe(10);
    // Without a session nothing is shown.
    await request(app.getHttpServer()).get('/api/v1/inventory/items').expect(401);
  });

  // The red count on the Inventory menu (owner request 2026-12-21).
  it('counts the items out of stock for the menu alert', async () => {
    const count = async (who: BusinessRole | SessionCookies) => (await as(who).get('/inventory/out-of-stock').expect(200)).body.count as number;
    const [before, there, foreign] = [await count('RECEPTIONIST'), await count(secondLocation), await count(otherAdmin)];
    const brush = await item('Toothbrush', 2, 'CONSUMABLE', 5);
    expect(await count('RECEPTIONIST')).toBe(before);
    await as('MANAGER').post(`/inventory/items/${brush.id}/adjustments`, { change: -2, reason: 'All used' }).expect(201);
    expect(await count('RECEPTIONIST')).toBe(before + 1);
    // Only this location's menu shows it.
    expect([await count(secondLocation), await count(otherAdmin)]).toEqual([there, foreign]);
    await as('MANAGER').post(`/inventory/items/${brush.id}/adjustments`, { change: 10, reason: 'New stock' }).expect(201);
    expect(await count('RECEPTIONIST')).toBe(before);
    await request(app.getHttpServer()).get('/api/v1/inventory/out-of-stock').expect(401);
  });

  // 10: one location's items are invisible to another location of the same business and to other businesses.
  it('keeps each location’s inventory apart', async () => {
    const soap = await item('Soap', 10, 'CONSUMABLE');
    const stayId = await walkIn(2);

    // Another location of the same business: not listed, not readable, not changeable, not usable for its stays.
    const there = (await as(secondLocation).get('/inventory/items').expect(200)).body as InventoryItemView[];
    expect(there.map((row) => row.id)).not.toContain(soap.id);
    await as(secondLocation).get(`/inventory/items/${soap.id}/history`).expect(404);
    await as(secondLocation).patch(`/inventory/items/${soap.id}`, { stockCount: 99 }).expect(404);
    await as(secondLocation).post(`/inventory/items/${soap.id}/adjustments`, { change: 5, reason: 'Wrong hotel' }).expect(404);
    await as(secondLocation).get(`/check-out/stays/${stayId}/consumption`).expect(404);
    // The same name may be used at the other location.
    const sameName = (await as(secondLocation).post('/inventory/items', { name: (await prisma.inventoryItem.findUniqueOrThrow({ where: { id: soap.id } })).name, stockCount: 3, itemType: 'CONSUMABLE' }).expect(201)).body;
    // An item of the other location cannot be recorded for this location's guest.
    await as('RECEPTIONIST').post(`/check-out/stays/${stayId}/consumption`, { itemId: sameName.id, quantity: 1 }).expect(404);
    expect(await stock(sameName.id)).toBe(3);

    // Another business: nothing at all.
    const foreign = (await as(otherAdmin).get('/inventory/items').expect(200)).body as InventoryItemView[];
    expect(foreign.map((row) => row.id)).not.toContain(soap.id);
    await as(otherAdmin).patch(`/inventory/items/${soap.id}`, { name: 'Taken' }).expect(404);
    await as(otherAdmin).post(`/inventory/items/${soap.id}/adjustments`, { change: -10, reason: 'Wrong hotel' }).expect(404);
    await as(otherAdmin).get(`/check-out/stays/${stayId}/consumption`).expect(404);
    await as(otherAdmin).post(`/check-out/stays/${stayId}/consumption`, { itemId: soap.id, quantity: 1 }).expect(404);
    expect(await stock(soap.id)).toBe(10);
  });
});
