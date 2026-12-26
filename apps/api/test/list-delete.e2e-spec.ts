// Integration tests for Delete on the lists that had none (owner request 2026-12-21 "delete option to all table lists site
// wide"): guests (kept on bookings, refused with an open booking, free email again, permanent deletion only without
// history), inventory items (history kept, coming back under the same name, not taken at checkout), maintenance issues
// (the room is available again) and schedules, housekeeping tasks, enquiries, conference halls and cancelled bookings, and
// the console's leads, ratings, and registrations; roles, other businesses, and audit entries. Also the guest list's total
// paid. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type ArchivedList, type BusinessRole, type GuestListItem, type InventoryItemHistory, type InventoryItemView, type Paginated } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('Delete on every list (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let rooms: string[];
  let scope: { businessId: string; locationId: string };
  let superAdmin: SessionCookies;
  let otherAdmin: SessionCookies;
  const sessions = {} as Record<BusinessRole, SessionCookies>;

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  function as(who: BusinessRole | SessionCookies) {
    const session = typeof who === 'string' ? sessions[who] : who;
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object = {}) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      patch: (url: string, body: object) => server.patch(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      delete: (url: string) => server.delete(`/api/v1${url}`).set(sessionHeaders(session, true)),
    };
  }

  const audited = (action: string, entityId: string) => prisma.auditLog.count({ where: { action, entityId } });
  const guestBody = () => ({ fullName: `Delete Guest ${uniqueSuffix()}`, phone: '+91 98450 77777', email: `g.${uniqueSuffix()}@test.example`, idDocumentType: 'PASSPORT', idDocumentNumber: `D${uniqueSuffix().toUpperCase()}`.slice(0, 20) });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 4 });
    rooms = tenant.locations[0]!.roomIds;
    scope = { businessId: tenant.businessId, locationId: tenant.locations[0]!.id };
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(await createTenant(prisma), 'ADMIN');
    const admin = await createSuperAdmin(prisma, false);
    superAdmin = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200), SESSION_COOKIES.superAdmin);
  });

  afterAll(async () => {
    await app.close();
  });

  it('deletes a guest: refused while a booking is open, then off the lists while the booking keeps the name', async () => {
    const guest = guestBody();
    const walkIn = await as('RECEPTIONIST')
      .post('/check-in/walk-in', { guest, checkOutDate: d(1), adults: 1, room: { roomId: rooms[0] }, payments: [{ amount: '1000', method: 'CASH' }] })
      .expect(201);
    const row = async () => ((await as('MANAGER').get(`/guests?search=${encodeURIComponent(guest.fullName)}`).expect(200)).body as Paginated<GuestListItem>).items[0];
    const listed = (await row())!;
    // Total paid: the payment at check-in.
    expect(listed).toMatchObject({ reservationCount: 1, documentCount: 0 });
    expect(listed.totalPaid).toEqual([{ currencyCode: expect.any(String), amount: '1000.00' }]);

    await as('RECEPTIONIST').delete(`/guests/${listed.id}`).expect(403);
    await as(otherAdmin).delete(`/guests/${listed.id}`).expect(404);
    const check = await as('MANAGER').get(`/guests/${listed.id}/deletion-check`).expect(200);
    expect(check.body).toMatchObject({ action: 'BLOCKED' });
    const refused = await as('MANAGER').delete(`/guests/${listed.id}`).expect(409);
    expect(refused.body.message).toContain('1 open booking');

    await as('RECEPTIONIST').post(`/check-out/stays/${walkIn.body.stays[0].stayId}`, { payments: [{ amount: '2360', method: 'UPI', reference: 'UPI-42' }] }).expect(201);
    expect((await row())!.totalPaid[0]!.amount).toBe('3360.00');
    // Money given back leaves the total.
    const booking = await prisma.reservation.findFirstOrThrow({ where: { guestId: listed.id } });
    const upi = await prisma.payment.findFirstOrThrow({ where: { reservationId: booking.id, method: 'UPI' } });
    await prisma.payment.create({
      data: { ...scope, reservationId: booking.id, entryType: 'REFUND', method: 'CASH', amount: 360, currencyCode: upi.currencyCode, refundsPaymentId: upi.id, recordedByUserId: tenant.users.ADMIN.id },
    });
    expect((await row())!.totalPaid[0]!.amount).toBe('3000.00');

    await as('MANAGER').delete(`/guests/${listed.id}`).expect(200);
    expect(await row()).toBeUndefined();
    expect(await audited('guest.deleted', listed.id)).toBe(1);
    await as('MANAGER').delete(`/guests/${listed.id}`).expect(404);
    await as('MANAGER').patch(`/guests/${listed.id}`, { city: 'Kochi' }).expect(409);
    // The booking still names the guest; a new booking cannot use the deleted one.
    expect((await as('RECEPTIONIST').get(`/reservations/${booking.id}`).expect(200)).body.guest.fullName).toBe(guest.fullName);
    await as('RECEPTIONIST').post('/check-in/walk-in', { guestId: listed.id, checkOutDate: d(1), adults: 1, room: { roomId: rooms[1] }, noPaymentReceived: true }).expect(404);
    // The same person can be added again.
    await as('RECEPTIONIST').post('/guests', guest).expect(201);
    // Permanent deletion is refused, because the bookings must keep their guest.
    const archived = (await as('ADMIN').get('/archived?kind=GUEST').expect(200)).body as ArchivedList;
    expect(archived.items.map((item) => item.id)).toContain(listed.id);
    await as('ADMIN').delete(`/archived/guests/${listed.id}`).expect(409);
  });

  it('deletes a guest without bookings permanently from the Archived list', async () => {
    const id = (await as('RECEPTIONIST').post('/guests', guestBody()).expect(201)).body.id as string;
    await as('ADMIN').delete(`/guests/${id}`).expect(200);
    await as('RECEPTIONIST').get('/archived?kind=GUEST').expect(403);
    await as(otherAdmin).delete(`/archived/guests/${id}`).expect(404);
    await as('ADMIN').delete(`/archived/guests/${id}`).expect(200);
    expect(await prisma.guest.count({ where: { id } })).toBe(0);
  });

  it('deletes an inventory item, leaves it out of checkouts, and brings it back under its name', async () => {
    const name = `Comb ${uniqueSuffix()}`;
    const item = (await as('MANAGER').post('/inventory/items', { name, stockCount: 0, itemType: 'CONSUMABLE', quantityPerAdult: 1 }).expect(201)).body as InventoryItemView;
    const out = async () => (await as('MANAGER').get('/inventory/out-of-stock').expect(200)).body.count as number;
    const before = await out();
    await as('RECEPTIONIST').delete(`/inventory/items/${item.id}`).expect(403);
    await as(otherAdmin).delete(`/inventory/items/${item.id}`).expect(404);
    await as('MANAGER').delete(`/inventory/items/${item.id}`).expect(204);
    await as('MANAGER').delete(`/inventory/items/${item.id}`).expect(404);
    expect(await out()).toBe(before - 1);
    expect(((await as('MANAGER').get('/inventory/items').expect(200)).body as InventoryItemView[]).some((row) => row.id === item.id)).toBe(false);
    await as('MANAGER').post(`/inventory/items/${item.id}/adjustments`, { change: 5, reason: 'Received' }).expect(404);
    expect(await audited('inventory.item_deleted', item.id)).toBe(1);

    // Another item cannot be renamed to it; a new item with the name brings it back with its history.
    const other = (await as('MANAGER').post('/inventory/items', { name: `Brush ${uniqueSuffix()}`, stockCount: 3, itemType: 'CONSUMABLE' }).expect(201)).body as InventoryItemView;
    expect((await as('MANAGER').patch(`/inventory/items/${other.id}`, { name }).expect(409)).body.message).toContain('A deleted item is named');
    const again = (await as('MANAGER').post('/inventory/items', { name: name.toUpperCase(), stockCount: 20, itemType: 'CONSUMABLE' }).expect(201)).body as InventoryItemView;
    expect(again).toMatchObject({ id: item.id, name: name.toUpperCase(), stockCount: 20 });
    const history = (await as('MANAGER').get(`/inventory/items/${item.id}/history`).expect(200)).body as InventoryItemHistory;
    expect(history.movements.map((m) => [m.previousStock, m.newStock])).toEqual([[0, 20], [0, 0]]);

    // Deleted items are not used up by a checkout.
    await as('MANAGER').delete(`/inventory/items/${item.id}`).expect(204);
    const walkIn = await as('RECEPTIONIST').post('/check-in/walk-in', { guest: guestBody(), checkOutDate: d(1), adults: 2, room: { roomId: rooms[1] }, noPaymentReceived: true }).expect(201);
    await as('RECEPTIONIST').post(`/check-out/stays/${walkIn.body.stays[0].stayId}`, { payments: [{ amount: '3360', method: 'CASH' }] }).expect(201);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).stockCount).toBe(20);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: other.id } })).stockCount).toBe(1);
  });

  it('deletes maintenance issues (the room is available again with the last one) and schedules', async () => {
    const roomStatus = async () => (await prisma.room.findUniqueOrThrow({ where: { id: rooms[2]! } })).operationalStatus;
    const issue = async (description: string) => (await as('RECEPTIONIST').post('/maintenance/issues', { roomId: rooms[2], category: 'PLUMBING', description }).expect(201)).body.id as string;
    const [first, second] = [await issue('Tap leaking'), await issue('Shower blocked')];
    await as(otherAdmin).delete(`/maintenance/issues/${first}`).expect(404);
    await as('RECEPTIONIST').delete(`/maintenance/issues/${first}`).expect(204);
    expect(await roomStatus()).toBe('OUT_OF_SERVICE');
    await as('RECEPTIONIST').delete(`/maintenance/issues/${second}`).expect(204);
    expect(await roomStatus()).toBe('ACTIVE');
    expect(await audited('maintenance.issue_deleted', second)).toBe(1);

    const schedule = (await as('RECEPTIONIST').post('/maintenance/schedules', { roomId: rooms[2], category: 'PLUMBING', title: 'Tank cleaning', dueDate: d(5), dueTime: '10:00', repeat: 'MONTHLY' }).expect(201)).body.id as string;
    await as('RECEPTIONIST').post(`/maintenance/schedules/${schedule}/cancel`).expect(200);
    await as(otherAdmin).delete(`/maintenance/schedules/${schedule}`).expect(404);
    await as('RECEPTIONIST').delete(`/maintenance/schedules/${schedule}`).expect(204);
    expect(await prisma.maintenanceSchedule.count({ where: { id: schedule } })).toBe(0);
  });

  it('deletes a housekeeping task; a room being cleaned needs cleaning again', async () => {
    const task = (await as('RECEPTIONIST').post('/housekeeping/tasks', { roomId: rooms[3] }).expect(201)).body.id as string;
    await as('RECEPTIONIST').post(`/housekeeping/tasks/${task}/start`).expect(200);
    await as(otherAdmin).delete(`/housekeeping/tasks/${task}`).expect(404);
    await as('RECEPTIONIST').delete(`/housekeeping/tasks/${task}`).expect(204);
    await as('RECEPTIONIST').delete(`/housekeeping/tasks/${task}`).expect(404);
    expect((await prisma.room.findUniqueOrThrow({ where: { id: rooms[3]! } })).housekeepingStatus).toBe('DIRTY');
    expect(await audited('housekeeping.task_deleted', task)).toBe(1);
  });

  it('deletes an enquiry', async () => {
    const enquiry = (await as('RECEPTIONIST').post('/enquiries', { customerName: 'Meera Pillai', phone: '+91 98460 11111', source: 'PHONE', checkInDate: d(10), checkOutDate: d(12), rooms: 1, adults: 2, requirement: 'Sea view room' }).expect(201)).body.id as string;
    await as(otherAdmin).delete(`/enquiries/${enquiry}`).expect(404);
    await as('RECEPTIONIST').delete(`/enquiries/${enquiry}`).expect(204);
    expect(await prisma.enquiry.count({ where: { id: enquiry } })).toBe(0);
    expect(await audited('enquiry.deleted', enquiry)).toBe(1);
  });

  it('deletes only halls that were never booked and only cancelled bookings without payments', async () => {
    // Halls are added by the Super Admin (owner request 2026-12-24).
    const hall = async () => (await as(superAdmin).post(`/super-admin/locations/${scope.locationId}/conference-halls`, { name: `Hall ${uniqueSuffix()}`, capacity: 30, hourlyRate: '1000', halfDayRate: '3500', fullDayRate: '6000' }).expect(201)).body.id as string;
    const [free, booked] = [await hall(), await hall()];
    const book = async (startTime: string, endTime: string, paidAmount: string) =>
      (await as('RECEPTIONIST').post('/conference-hall-bookings', { hallId: booked, date: d(3), startTime, endTime, rateType: 'HOURLY', guestName: 'Asha Rao', phone: '+91 98450 12345', attendees: 10, amount: '1000', paidAmount }).expect(201)).body.id as string;
    const [unpaid, paid] = [await book('09:00', '10:00', '0'), await book('11:00', '12:00', '500')];
    expect((await as('MANAGER').delete(`/conference-hall-bookings/${unpaid}`).expect(409)).body.message).toContain('Cancel it first');
    for (const id of [unpaid, paid]) await as('MANAGER').post(`/conference-hall-bookings/${id}/cancel`, { reason: 'Guest changed the plan' }).expect(200);
    await as('RECEPTIONIST').delete(`/conference-hall-bookings/${unpaid}`).expect(403);
    await as(otherAdmin).delete(`/conference-hall-bookings/${unpaid}`).expect(404);
    await as('MANAGER').delete(`/conference-hall-bookings/${unpaid}`).expect(204);
    await as('MANAGER').delete(`/conference-hall-bookings/${paid}`).expect(409);

    await as('RECEPTIONIST').delete(`/conference-halls/${free}`).expect(403);
    await as('MANAGER').delete(`/conference-halls/${free}`).expect(204);
    expect((await as('MANAGER').delete(`/conference-halls/${booked}`).expect(409)).body.message).toContain('Deactivate the hall instead');
    const third = await hall();
    await as(superAdmin).delete(`/super-admin/locations/${scope.locationId}/conference-halls/${third}`).expect(204);
  });

  it('lets the Super Admin delete leads, ratings, and registrations that did not become a business', async () => {
    const suffix = uniqueSuffix();
    const lead = await prisma.salesLead.create({ data: { contactName: 'Priya', businessName: `Lead ${suffix}`, phone: '+91 98470 22334' } });
    await as('ADMIN').delete(`/super-admin/sales-leads/${lead.id}`).expect(401);
    await as(superAdmin).delete(`/super-admin/sales-leads/${lead.id}`).expect(204);
    await as(superAdmin).delete(`/super-admin/sales-leads/${lead.id}`).expect(404);
    expect(await audited('sales_lead.deleted', lead.id)).toBe(1);

    const rating = await prisma.appFeedback.create({ data: { businessId: scope.businessId, role: 'ADMIN', rating: 2, source: 'ACCOUNT_MENU', period: '2026-12' } });
    await as(superAdmin).delete(`/super-admin/app-feedback/${rating.id}`).expect(204);
    expect(await prisma.appFeedback.count({ where: { id: rating.id } })).toBe(0);

    const application = (businessId: string | null) =>
      prisma.businessApplication.create({
        data: { referenceNumber: `ONB-${uniqueSuffix()}`.slice(0, 30), businessName: `App ${suffix}`, propertyType: 'HOTEL', ownerName: 'Anita', email: `a.${suffix}@test.example`, phone: '+91 98470 12345', propertyName: 'App', city: 'Kochi', state: 'Kerala', country: 'India', totalRooms: 10, termsAcceptedAt: new Date(), ...(businessId ? { status: 'ACTIVATED' as const, businessId } : {}) },
      });
    const [open, activated] = [await application(null), await application(scope.businessId)];
    await as(superAdmin).delete(`/super-admin/business-applications/${open.id}`).expect(204);
    await as(superAdmin).delete(`/super-admin/business-applications/${activated.id}`).expect(409);
    expect(await prisma.businessApplication.count({ where: { id: { in: [open.id, activated.id] } } })).toBe(1);
  });
});
