// Integration tests for the Archived lists and "Delete permanently" (owner request 2026-11-27: delete → Archived list →
// permanent delete). Covers the Super Admin's list and purges (floors, room types, rooms, business users, locations,
// businesses), the hotel's list and purges (employees, advertisements, deleted reservations) with their permissions,
// what is refused and why, tenant isolation, the append-only rules still holding outside a purge, and the audit trail.
// Runs only against hotel_management_test.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type ArchivedList, type DeletionCheck, type DeletionResult, type FloorDetail, type RoomTypeDetail } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Converts "2030-01-05" into a date-only value.
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('Archived list and permanent delete (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;

  // Boots the app and logs in a ready-to-use Super Admin.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
  });

  // Shuts the application down after the tests.
  afterAll(async () => {
    await app.close();
  });

  // Super Admin request helpers (writes carry the CSRF header).
  const get = (path: string) => request(app.getHttpServer()).get(`/api/v1/super-admin${path}`).set(sessionHeaders(sa));
  const post = (path: string, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true)).send(body);
  const del = (path: string) => request(app.getHttpServer()).delete(`/api/v1/super-admin${path}`).set(sessionHeaders(sa, true));
  const purgeCheck = async (path: string) => (await get(`/archived/${path}/purge-check`).expect(200)).body as DeletionCheck;
  const archived = async (query = '') => (await get(`/archived${query}`).expect(200)).body as ArchivedList;

  // Logs a business user in (single-location tenants select the location automatically).
  async function login(user: TestUser): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  // Hotel-app request helpers.
  const hotelGet = (session: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(session));
  const hotelDel = (session: SessionCookies, path: string, body?: object) => request(app.getHttpServer()).delete(`/api/v1${path}`).set(sessionHeaders(session, true)).send(body);

  // Creates a checked-out reservation with a stay, a bill with a charge, a payment and its reversal, and a stock movement
  // tied to the stay: the full history that append-only tables protect.
  async function history(tenant: TestTenant, locationIndex = 0, roomIndex = 0) {
    const location = tenant.locations[locationIndex]!;
    const by = tenant.users.ADMIN.id;
    const scope = { businessId: tenant.businessId, locationId: location.id };
    const reservation = await prisma.reservation.create({
      data: { ...scope, reservationNumber: `A-${uniqueSuffix()}`, guestId: tenant.guestId, checkInDate: day('2020-03-01'), checkOutDate: day('2020-03-03'), status: 'CHECKED_OUT', createdByUserId: by },
    });
    const room = await prisma.reservationRoom.create({
      data: { ...scope, reservationId: reservation.id, roomId: location.roomIds[roomIndex]!, startDate: day('2020-03-01'), endDate: day('2020-03-03'), status: 'CHECKED_OUT', nightlyRate: '3000.00' },
    });
    const stay = await prisma.stay.create({ data: { ...scope, reservationRoomId: room.id, checkedInByUserId: by, expectedCheckOutDate: day('2020-03-03'), status: 'CHECKED_OUT' } });
    const bill = await prisma.bill.create({ data: { ...scope, stayId: stay.id, currencyCode: 'INR', taxRatePercent: '12.00', status: 'FINALIZED' } });
    await prisma.charge.create({ data: { ...scope, billId: bill.id, type: 'ROOM', description: 'Room', unitAmount: '3000.00', amount: '6000.00', quantity: 2, createdByUserId: by } });
    const payment = await prisma.payment.create({ data: { ...scope, reservationId: reservation.id, billId: bill.id, method: 'CASH', amount: '6000.00', currencyCode: 'INR', recordedByUserId: by } });
    const reversal = await prisma.payment.create({ data: { ...scope, reservationId: reservation.id, entryType: 'REVERSAL', reversesPaymentId: payment.id, method: 'CASH', amount: '6000.00', currencyCode: 'INR', recordedByUserId: by } });
    const item = await prisma.inventoryItem.create({ data: { ...scope, name: `Water ${uniqueSuffix()}`, itemType: 'CONSUMABLE' } });
    await prisma.inventoryMovement.create({ data: { ...scope, itemId: item.id, kind: 'CONSUMPTION', previousStock: 10, change: -1, newStock: 9, userId: by, stayId: stay.id } });
    await prisma.housekeepingTask.create({ data: { ...scope, roomId: location.roomIds[roomIndex]!, source: 'CHECKOUT', stayId: stay.id } });
    return { reservationId: reservation.id, stayId: stay.id, billId: bill.id, paymentId: payment.id, reversalId: reversal.id, itemId: item.id };
  }

  describe('Super Admin list', () => {
    // Proves archived records of every kind are listed newest first with business and location, filters work, records
    // inside an archived business are not listed on their own, and only a Super Admin session may read the list.
    it('lists archived records and refuses other callers', async () => {
      const tenant = await createTenant(prisma, { roomsPerLocation: 3 });
      const location = tenant.locations[0]!;
      const base = `/locations/${location.id}`;
      const floor = (await post(`${base}/floors`, { name: `Old wing ${uniqueSuffix()}` }).expect(201)).body as FloorDetail;
      await del(`${base}/floors/${floor.id}`).expect(200);
      await del(`${base}/rooms/${location.roomIds[2]!}`).expect(200);
      await del(`/users/${tenant.users.RECEPTIONIST.id}`).expect(200);

      const list = await archived();
      const mine = list.items.filter((item) => [floor.id, location.roomIds[2], tenant.users.RECEPTIONIST.id].includes(item.id));
      expect(mine.map((item) => item.kind).sort()).toEqual(['BUSINESS_USER', 'FLOOR', 'ROOM']);
      const floorItem = mine.find((item) => item.kind === 'FLOOR')!;
      expect(floorItem).toMatchObject({ name: floor.name, locationName: expect.any(String), businessName: expect.any(String), archivedAt: expect.any(String) });
      expect((await archived('?kind=FLOOR')).items.every((item) => item.kind === 'FLOOR')).toBe(true);
      expect((await archived(`?search=${encodeURIComponent(floor.name)}`)).items.map((item) => item.id)).toEqual([floor.id]);
      await get('/archived?kind=NOPE').expect(400);
      // One business or one location only, for the Archived status filter of a list.
      const neighbour = await createTenant(prisma);
      const neighbourFloor = (await post(`/locations/${neighbour.locations[0]!.id}/floors`, { name: `Other ${uniqueSuffix()}` }).expect(201)).body as FloorDetail;
      await del(`/locations/${neighbour.locations[0]!.id}/floors/${neighbourFloor.id}`).expect(200);
      expect((await archived(`?kind=FLOOR&locationId=${location.id}`)).items.map((item) => item.id)).toEqual([floor.id]);
      const byBusiness = await archived(`?businessId=${tenant.businessId}`);
      expect(byBusiness.items.map((item) => item.id).sort()).toEqual([floor.id, location.roomIds[2]!, tenant.users.RECEPTIONIST.id].sort());
      await get('/archived?locationId=nope').expect(400);

      // Archiving the business lists the business alone; its floor, room, and user go with it.
      await del(`/businesses/${tenant.businessId}`).expect(200);
      const after = await archived();
      expect(after.items.some((item) => item.id === tenant.businessId && item.kind === 'BUSINESS')).toBe(true);
      expect(after.items.some((item) => item.id === floor.id)).toBe(false);
      await get(`/archived/floors/${floor.id}/purge-check`).expect(404);

      await request(app.getHttpServer()).get('/api/v1/super-admin/archived').expect(401);
      const other = await createTenant(prisma);
      const session = await login(other.users.ADMIN);
      await request(app.getHttpServer()).get('/api/v1/super-admin/archived').set(sessionHeaders(session)).expect(401);
      await request(app.getHttpServer()).delete(`/api/v1/super-admin/archived/businesses/${tenant.businessId}`).set(sessionHeaders(session, true)).expect(401);
      await request(app.getHttpServer()).delete(`/api/v1/super-admin/archived/businesses/${tenant.businessId}`).set(sessionHeaders(sa)).expect(403);
      expect(await prisma.business.count({ where: { id: tenant.businessId } })).toBe(1);
    });
  });

  describe('property', () => {
    // Proves live records cannot be purged, a room with booking history stays, and a floor and room type can go only
    // after their archived rooms are deleted permanently; each purge is audited.
    it('purges rooms, floors, and room types in order, and keeps rooms with history', async () => {
      const tenant = await createTenant(prisma, { roomsPerLocation: 2 });
      const location = tenant.locations[0]!;
      const base = `/locations/${location.id}`;
      const [historyRoom, otherRoom] = location.roomIds as [string, string];
      const floor = (await post(`${base}/floors`, { name: `Annex ${uniqueSuffix()}` }).expect(201)).body as FloorDetail;
      const type = (await post(`${base}/room-types`, { name: `Studio ${uniqueSuffix()}`, defaultCapacity: 2, defaultStandardRate: '2000' }).expect(201)).body as RoomTypeDetail;
      const spare = (await post(`${base}/rooms`, { roomNumber: `X${uniqueSuffix().slice(0, 5)}`, floorId: floor.id, roomTypeId: type.id }).expect(201)).body as { id: string; roomNumber: string };
      await prisma.housekeepingTask.create({ data: { businessId: tenant.businessId, locationId: location.id, roomId: spare.id, source: 'MANUAL' } });

      // Live records are not in the Archived list.
      await get(`/archived/rooms/${spare.id}/purge-check`).expect(404);
      await del(`/archived/floors/${floor.id}`).expect(404);

      await del(`${base}/rooms/${spare.id}`).expect(200);
      await del(`${base}/floors/${floor.id}`).expect(200);
      await del(`${base}/room-types/${type.id}`).expect(200);

      const floorCheck = await purgeCheck(`floors/${floor.id}`);
      expect(floorCheck.action).toBe('BLOCKED');
      expect(floorCheck.blockers.join(' ')).toContain('1 archived room still uses this floor');
      await del(`/archived/floors/${floor.id}`).expect(409);
      await del(`/archived/room-types/${type.id}`).expect(409);

      const roomCheck = await purgeCheck(`rooms/${spare.id}`);
      expect(roomCheck).toMatchObject({ action: 'DELETE', linked: [{ label: 'Housekeeping tasks', count: 1 }] });
      expect((await del(`/archived/rooms/${spare.id}`).expect(200)).body).toEqual({ outcome: 'DELETED', message: `Room ${spare.roomNumber} was deleted permanently.` } satisfies DeletionResult);
      expect(await prisma.room.count({ where: { id: spare.id } })).toBe(0);
      expect(await prisma.housekeepingTask.count({ where: { roomId: spare.id } })).toBe(0);
      await del(`/archived/rooms/${spare.id}`).expect(404);

      expect((await purgeCheck(`floors/${floor.id}`)).action).toBe('DELETE');
      await del(`/archived/floors/${floor.id}`).expect(200);
      await del(`/archived/room-types/${type.id}`).expect(200);
      expect(await prisma.floor.count({ where: { id: floor.id } })).toBe(0);
      expect(await prisma.roomType.count({ where: { id: type.id } })).toBe(0);
      // The name is free again.
      await post(`${base}/floors`, { name: floor.name }).expect(201);

      // A room with booking history stays archived.
      await history(tenant, 0, 0);
      await del(`${base}/rooms/${historyRoom}`).expect(200);
      const kept = await purgeCheck(`rooms/${historyRoom}`);
      expect(kept.action).toBe('BLOCKED');
      expect(kept.blockers.join(' ')).toContain('1 booking or room move');
      await del(`/archived/rooms/${historyRoom}`).expect(409);
      expect(await prisma.room.count({ where: { id: historyRoom } })).toBe(1);
      expect(await prisma.room.findUniqueOrThrow({ where: { id: otherRoom } })).toMatchObject({ archivedAt: null });

      const audits = await prisma.auditLog.findMany({ where: { entityId: { in: [spare.id, floor.id, type.id] }, action: { endsWith: '.purged' } } });
      expect(audits.map((entry) => entry.action).sort()).toEqual(['floor.purged', 'room.purged', 'room_type.purged']);
      expect(audits.every((entry) => entry.actorType === 'SUPER_ADMIN' && entry.businessId === tenant.businessId && entry.locationId === location.id)).toBe(true);
    });
  });

  describe('business users', () => {
    // Proves a user named on payments and bookings stays archived, while a user with only their own records is removed
    // with them, audit entries about them are kept without the link, and their email can be used again.
    it('keeps users named on hotel records and purges the others', async () => {
      const tenant = await createTenant(prisma);
      const location = tenant.locations[0]!;
      await history(tenant);
      const named = tenant.users.ADMIN;
      const plain = tenant.users.RECEPTIONIST;
      await login(plain);
      await prisma.attendanceRecord.create({ data: { businessId: tenant.businessId, locationId: location.id, userId: plain.id, attendanceDate: day('2020-04-01'), source: 'CORRECTION' } });
      await prisma.staffLeaveDay.create({ data: { businessId: tenant.businessId, userId: plain.id, leaveDate: day('2020-04-02'), approvedByUserId: named.id } });
      // Their ID proof (owner request 2026-12-19) goes with them; the uploader keeps their name on it and stays.
      await prisma.staffDocument.create({ data: { businessId: tenant.businessId, staffUserId: plain.id, documentType: 'AADHAAR', storageKey: `staff-documents/test-${randomUUID()}`, originalFileName: 'id.pdf', contentType: 'application/pdf', sizeBytes: 1, sha256: '0'.repeat(64), uploadedByUserId: named.id } });
      const auditAboutPlain = await prisma.auditLog.count({ where: { businessUserId: plain.id } });
      expect(auditAboutPlain).toBeGreaterThan(0);

      await del(`/users/${named.id}`).expect(200);
      await del(`/users/${plain.id}`).expect(200);

      const blocked = await purgeCheck(`business-users/${named.id}`);
      expect(blocked.action).toBe('BLOCKED');
      expect(blocked.blockers[0]).toContain('reservations created');
      expect(blocked.blockers[0]).toContain('payments recorded');
      expect(blocked.blockers[0]).toContain("1 other employees' ID proofs uploaded");
      await del(`/archived/business-users/${named.id}`).expect(409);
      expect(await prisma.businessUser.count({ where: { id: named.id } })).toBe(1);

      const allowed = await purgeCheck(`business-users/${plain.id}`);
      expect(allowed.action).toBe('DELETE');
      expect(allowed.linked).toEqual(expect.arrayContaining([{ label: 'Attendance records', count: 1 }, { label: 'Leave days', count: 1 }, { label: 'ID proofs', count: 1 }]));
      await del(`/archived/business-users/${plain.id}`).expect(200);
      expect(await prisma.businessUser.count({ where: { id: plain.id } })).toBe(0);
      expect(await prisma.attendanceRecord.count({ where: { userId: plain.id } })).toBe(0);
      expect(await prisma.staffLeaveDay.count({ where: { userId: plain.id } })).toBe(0);
      expect(await prisma.staffDocument.count({ where: { staffUserId: plain.id } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { businessUserId: plain.id } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { entityId: plain.id, action: 'business_user.purged' } })).toBe(1);

      // The email is free again.
      await post(`/businesses/${tenant.businessId}/users`, { name: 'Returning user', email: plain.email, password: `Re-${uniqueSuffix()}-Pass7!`, role: 'RECEPTIONIST', locationIds: [location.id] }).expect(201);
    });
  });

  describe('locations and businesses', () => {
    // Proves purging a location removes its whole history (including append-only payments and stock movements), keeps
    // the business's other location and its guests, and keeps audit entries about it without the link.
    it('purges a location with its history', async () => {
      const tenant = await createTenant(prisma, { locationCount: 2 });
      const [gone, kept] = tenant.locations as [TestTenant['locations'][0], TestTenant['locations'][0]];
      const lost = await history(tenant, 0);
      const stays = await history(tenant, 1);
      await del(`/locations/${gone.id}`).expect(200);
      const auditAboutLocation = await prisma.auditLog.count({ where: { locationId: gone.id } });

      const check = await purgeCheck(`locations/${gone.id}`);
      expect(check.action).toBe('DELETE');
      expect(check.linked).toEqual(expect.arrayContaining([{ label: 'Payments', count: 2 }, { label: 'Reservations', count: 1 }, { label: 'Bills', count: 1 }]));
      await del(`/archived/locations/${gone.id}`).expect(200);

      expect(await prisma.location.count({ where: { id: gone.id } })).toBe(0);
      expect(await prisma.reservation.count({ where: { id: lost.reservationId } })).toBe(0);
      expect(await prisma.payment.count({ where: { locationId: gone.id } })).toBe(0);
      expect(await prisma.inventoryMovement.count({ where: { locationId: gone.id } })).toBe(0);
      expect(await prisma.room.count({ where: { locationId: gone.id } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { locationId: gone.id } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { businessId: tenant.businessId, entityId: gone.id } })).toBeGreaterThanOrEqual(auditAboutLocation > 0 ? 1 : 0);
      expect(await prisma.auditLog.count({ where: { entityId: gone.id, action: 'location.purged', businessId: tenant.businessId, locationId: null } })).toBe(1);

      // The other location and the guest are untouched.
      expect(await prisma.reservation.count({ where: { id: stays.reservationId } })).toBe(1);
      expect(await prisma.payment.count({ where: { locationId: kept.id } })).toBe(2);
      expect(await prisma.guest.count({ where: { id: tenant.guestId } })).toBe(1);
    });

    // Proves purging a business leaves no row in any table that has a businessId column, other businesses are untouched,
    // and one platform audit entry records the purge.
    it('purges a business completely', async () => {
      const tenant = await createTenant(prisma, { locationCount: 2 });
      const other = await createTenant(prisma);
      await history(tenant, 0);
      await history(tenant, 1);
      await history(other, 0);
      await prisma.advertisement.create({
        data: { businessId: tenant.businessId, title: 'Offer', imageStorageKey: `ads/test-${randomUUID()}`, imageContentType: 'image/png', imageSizeBytes: 1, imageSha256: '0'.repeat(64), originalFileName: 'a.png', createdByUserId: tenant.users.ADMIN.id, deletedAt: new Date() },
      });
      await prisma.staffDocument.create({ data: { businessId: tenant.businessId, staffUserId: tenant.users.RECEPTIONIST.id, documentType: 'PASSPORT', storageKey: `staff-documents/test-${randomUUID()}`, originalFileName: 'id.pdf', contentType: 'application/pdf', sizeBytes: 1, sha256: '0'.repeat(64), uploadedByUserId: tenant.users.ADMIN.id } });
      await login(tenant.users.MANAGER);

      // Only archived businesses can be purged.
      await del(`/archived/businesses/${tenant.businessId}`).expect(404);
      await del(`/businesses/${tenant.businessId}`).expect(200);
      const check = await purgeCheck(`businesses/${tenant.businessId}`);
      expect(check.action).toBe('DELETE');
      expect(check.summary).toContain('This cannot be undone.');
      expect(check.linked).toEqual(expect.arrayContaining([{ label: 'Locations', count: 2 }, { label: 'Payments', count: 4 }]));
      await del(`/archived/businesses/${tenant.businessId}`).expect(200);

      const tables = await prisma.$queryRaw<{ table_name: string }[]>`SELECT table_name::text FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'businessId'`;
      expect(tables.length).toBeGreaterThan(30);
      for (const { table_name } of tables) {
        const [row] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table_name}" WHERE "businessId" = $1::uuid`, tenant.businessId);
        expect({ table: table_name, rows: row!.n }).toEqual({ table: table_name, rows: 0 });
      }
      expect(await prisma.business.count({ where: { id: tenant.businessId } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { entityId: tenant.businessId, action: 'business.purged', businessId: null, actorType: 'SUPER_ADMIN' } })).toBe(1);
      expect(await prisma.payment.count({ where: { businessId: other.businessId } })).toBe(2);
      expect(await prisma.guest.count({ where: { id: other.guestId } })).toBe(1);
    });

    // Proves the append-only rules still hold outside a purge.
    it('still refuses deleting payments, stock movements, and audit entries directly', async () => {
      const tenant = await createTenant(prisma);
      const { paymentId, reversalId, itemId } = await history(tenant);
      await prisma.auditLog.create({ data: { actorType: 'SYSTEM', action: 'test.entry', businessId: tenant.businessId } });
      // The reversal entry: nothing refers to it, so only the append-only rule can refuse it.
      await expect(prisma.payment.delete({ where: { id: reversalId } })).rejects.toThrow(/append-only/);
      await expect(prisma.inventoryMovement.deleteMany({ where: { itemId } })).rejects.toThrow(/append-only/);
      await expect(prisma.auditLog.deleteMany({ where: { businessId: tenant.businessId } })).rejects.toThrow(/append-only/);
      await expect(prisma.auditLog.updateMany({ where: { businessId: tenant.businessId }, data: { businessId: null } })).rejects.toThrow(/append-only/);
      expect(await prisma.payment.count({ where: { id: { in: [paymentId, reversalId] } } })).toBe(2);
    });
  });

  describe('hotel Archived list', () => {
    // Proves each role sees only what it may delete, only Admins purge, and other locations' and businesses' records
    // cannot be reached.
    it('shows employees, advertisements, and reservations by permission', async () => {
      const tenant = await createTenant(prisma, { locationCount: 2 });
      const here = tenant.locations[0]!;
      const admin = await login(tenant.users.ADMIN);
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(admin, true)).send({ locationId: here.id }).expect(200);
      const manager = await login(tenant.users.MANAGER);
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(manager, true)).send({ locationId: here.id }).expect(200);
      const receptionist = await login(tenant.users.RECEPTIONIST);
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(receptionist, true)).send({ locationId: here.id }).expect(200);

      // An employee removed in Staff Management, an advertisement, and reservations here and at the other location.
      const employee = await prisma.businessUser.create({ data: { businessId: tenant.businessId, name: `Cleaner ${uniqueSuffix()}`, role: 'STAFF', username: `c${uniqueSuffix().toLowerCase()}`, passwordHash: 'x', loginEnabled: false } });
      await prisma.userLocationAssignment.create({ data: { businessId: tenant.businessId, userId: employee.id, locationId: here.id } });
      await hotelDel(manager, `/staff-accounts/${employee.id}`).expect(204);
      const ad = await prisma.advertisement.create({
        data: { businessId: tenant.businessId, title: `Sale ${uniqueSuffix()}`, imageStorageKey: `ads/test-${randomUUID()}`, imageContentType: 'image/png', imageSizeBytes: 1, imageSha256: '0'.repeat(64), originalFileName: 'sale.png', createdByUserId: tenant.users.ADMIN.id },
      });
      await hotelDel(admin, `/ads/${ad.id}`).expect(204);
      const local = await history(tenant, 0);
      const remote = await history(tenant, 1);
      await prisma.reservation.updateMany({ where: { id: { in: [local.reservationId, remote.reservationId] } }, data: { deletedAt: new Date(), deletedByUserId: tenant.users.ADMIN.id, deletionReason: 'Duplicate booking' } });

      const adminList = (await hotelGet(admin, '/archived').expect(200)).body as ArchivedList;
      expect(adminList.items.map((item) => `${item.kind}:${item.id}`).sort()).toEqual([`ADVERTISEMENT:${ad.id}`, `EMPLOYEE:${employee.id}`, `RESERVATION:${local.reservationId}`].sort());
      expect(adminList.items.find((item) => item.kind === 'RESERVATION')!.details).toEqual(expect.arrayContaining(['Reason: Duplicate booking']));
      const managerList = (await hotelGet(manager, '/archived').expect(200)).body as ArchivedList;
      expect(managerList.items.map((item) => item.kind)).toEqual(['EMPLOYEE']);
      await hotelGet(receptionist, '/archived').expect(403);
      await hotelGet(manager, `/archived/employees/${employee.id}/purge-check`).expect(200);
      await hotelDel(manager, `/archived/employees/${employee.id}`).expect(403);
      await hotelDel(manager, `/archived/reservations/${local.reservationId}`).expect(403);
      await hotelDel(admin, `/archived/businesses/${tenant.businessId}`).expect(403);
      await hotelDel(admin, `/archived/reservations/${remote.reservationId}`).expect(404);
      await hotelDel(admin, `/archived/nothing/${randomUUID()}`).expect(404);

      // Another business's Admin cannot reach them.
      const stranger = await createTenant(prisma);
      const strangerSession = await login(stranger.users.ADMIN);
      await hotelDel(strangerSession, `/archived/advertisements/${ad.id}`).expect(404);
      await hotelDel(strangerSession, `/archived/employees/${employee.id}`).expect(404);

      // The Admin purges all three.
      const reservationCheck = (await hotelGet(admin, `/archived/reservations/${local.reservationId}/purge-check`).expect(200)).body as DeletionCheck;
      expect(reservationCheck).toMatchObject({ action: 'DELETE' });
      expect(reservationCheck.linked).toEqual(expect.arrayContaining([{ label: 'Payments', count: 2 }, { label: 'Stays', count: 1 }]));
      await hotelDel(admin, `/archived/reservations/${local.reservationId}`).expect(200);
      await hotelDel(admin, `/archived/advertisements/${ad.id}`).expect(200);
      await hotelDel(admin, `/archived/employees/${employee.id}`).expect(200);
      expect(await prisma.reservation.count({ where: { id: local.reservationId } })).toBe(0);
      expect(await prisma.stay.count({ where: { id: local.stayId } })).toBe(0);
      expect(await prisma.bill.count({ where: { id: local.billId } })).toBe(0);
      expect(await prisma.payment.count({ where: { reservationId: local.reservationId } })).toBe(0);
      // The housekeeping task stays with the room; only its link to the stay is cleared.
      expect(await prisma.housekeepingTask.count({ where: { roomId: here.roomIds[0]!, stayId: null } })).toBe(1);
      expect(await prisma.advertisement.count({ where: { id: ad.id } })).toBe(0);
      expect(await prisma.businessUser.count({ where: { id: employee.id } })).toBe(0);
      expect(await prisma.reservation.count({ where: { id: remote.reservationId } })).toBe(1);
      expect((await hotelGet(admin, '/archived').expect(200)).body.items).toEqual([]);
      const audits = await prisma.auditLog.findMany({ where: { entityId: { in: [local.reservationId, ad.id, employee.id] }, action: { endsWith: '.purged' } } });
      expect(audits).toHaveLength(3);
      expect(audits.every((entry) => entry.actorType === 'BUSINESS_USER' && entry.businessUserId === tenant.users.ADMIN.id)).toBe(true);
    });
  });
});
