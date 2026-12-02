// Integration tests for room maintenance (owner request 2026-11-29: "Add a Maintenance menu to register complaints/issues
// against a specific room number. After room maintenance change to available"): registering an issue takes the room out
// of service (not available for check-in) unless told not to; an occupied room cannot be taken out; start and resolve;
// the room is available again after its last blocking issue is resolved (not before); the active location and business
// only; Admins, Managers, and Receptionists; audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type MaintenanceIssueView, type MaintenanceList, type MaintenanceResolveResult, type MaintenanceRoomOption } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('Room maintenance (e2e)', () => {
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
  const post = (s: SessionCookies, path: string, body: object = {}) => request(app.getHttpServer()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));
  const roomStatus = async (id: string) => (await prisma.room.findUniqueOrThrow({ where: { id } })).operationalStatus;

  async function setup() {
    const tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    const receptionist = await login(tenant, 'RECEPTIONIST');
    const rooms = tenant.locations[0]!.roomIds;
    return { tenant, receptionist, rooms };
  }

  // Proves the whole flow: out of service, not bookable, start, resolve, available again; the list and audit.
  it('takes a room out of service until the issue is resolved', async () => {
    const { tenant, receptionist, rooms } = await setup();
    const options = (await get(receptionist, '/maintenance/rooms').expect(200)).body as MaintenanceRoomOption[];
    expect(options.map((room) => room.roomNumber)).toEqual(['101', '102', '103']);

    const issue = (await post(receptionist, '/maintenance/issues', { roomId: rooms[0], category: 'PLUMBING', priority: 'HIGH', description: 'Bathroom tap leaking' }).expect(201)).body as MaintenanceIssueView;
    expect(issue).toMatchObject({ status: 'OPEN', blocksRoom: true, priority: 'HIGH', room: { roomNumber: '101' } });
    expect(await roomStatus(rooms[0]!)).toBe('OUT_OF_SERVICE');
    // The room cannot be checked in while it is out of service.
    const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Maint Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `M${uniqueSuffix().toUpperCase()}` } });
    const refused = await post(receptionist, '/check-in/walk-in', { guestId: guest.id, checkOutDate: d(1), adults: 1, room: { roomId: rooms[0] }, noPaymentReceived: true });
    expect(refused.status).toBeGreaterThanOrEqual(400);

    const started = (await post(receptionist, `/maintenance/issues/${issue.id}/start`).expect(200)).body as MaintenanceIssueView;
    expect(started.status).toBe('IN_PROGRESS');
    await post(receptionist, `/maintenance/issues/${issue.id}/start`).expect(409);
    const list = (await get(receptionist, '/maintenance/issues').expect(200)).body as MaintenanceList;
    expect(list.counts).toMatchObject({ open: 0, inProgress: 1, roomsOutOfService: 1 });
    expect(list.items.map((i) => i.id)).toEqual([issue.id]);

    const resolved = (await post(receptionist, `/maintenance/issues/${issue.id}/resolve`, { note: 'Washer replaced' }).expect(200)).body as MaintenanceResolveResult;
    expect(resolved.roomAvailableAgain).toBe(true);
    expect(resolved.issue).toMatchObject({ status: 'RESOLVED', resolutionNote: 'Washer replaced' });
    expect(await roomStatus(rooms[0]!)).toBe('ACTIVE');
    await post(receptionist, `/maintenance/issues/${issue.id}/resolve`, {}).expect(409);
    // Now the room can be checked in again.
    await post(receptionist, '/check-in/walk-in', { guestId: guest.id, checkOutDate: d(1), adults: 1, room: { roomId: rooms[0] }, noPaymentReceived: true }).expect(201);
    const history = (await get(receptionist, '/maintenance/issues?view=resolved').expect(200)).body as MaintenanceList;
    expect(history.items.map((i) => i.id)).toEqual([issue.id]);

    const actions = (await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, entityType: 'MaintenanceIssue', entityId: issue.id }, orderBy: { createdAt: 'asc' } })).map((row) => row.action);
    expect(actions).toEqual(['maintenance.issue_created', 'maintenance.issue_started', 'maintenance.issue_resolved']);
  });

  // Proves a room with two issues stays out of service until both are resolved, and a non-blocking issue leaves it in use.
  it('keeps the room out while another issue is open', async () => {
    const { receptionist, rooms } = await setup();
    const a = (await post(receptionist, '/maintenance/issues', { roomId: rooms[1], category: 'ELECTRICAL', description: 'Light flickers' }).expect(201)).body as MaintenanceIssueView;
    const b = (await post(receptionist, '/maintenance/issues', { roomId: rooms[1], category: 'AIR_CONDITIONING', description: 'AC not cooling' }).expect(201)).body as MaintenanceIssueView;
    const first = (await post(receptionist, `/maintenance/issues/${a.id}/resolve`, {}).expect(200)).body as MaintenanceResolveResult;
    expect(first.roomAvailableAgain).toBe(false);
    expect(await roomStatus(rooms[1]!)).toBe('OUT_OF_SERVICE');
    const second = (await post(receptionist, `/maintenance/issues/${b.id}/resolve`, {}).expect(200)).body as MaintenanceResolveResult;
    expect(second.roomAvailableAgain).toBe(true);
    expect(await roomStatus(rooms[1]!)).toBe('ACTIVE');
    // An issue that does not take the room out of service leaves it available.
    await post(receptionist, '/maintenance/issues', { roomId: rooms[2], category: 'FURNITURE', priority: 'LOW', description: 'Chair wobbles', blocksRoom: false }).expect(201);
    expect(await roomStatus(rooms[2]!)).toBe('ACTIVE');
  });

  // Proves an occupied room cannot be taken out of service, but its issue can be logged.
  it('does not take an occupied room out of service', async () => {
    const { tenant, receptionist, rooms } = await setup();
    await prisma.room.update({ where: { id: rooms[0] }, data: { occupancyStatus: 'OCCUPIED' } });
    const refused = await post(receptionist, '/maintenance/issues', { roomId: rooms[0], category: 'APPLIANCE', description: 'TV remote missing' }).expect(409);
    expect(refused.body.message).toContain('has a guest in house');
    await post(receptionist, '/maintenance/issues', { roomId: rooms[0], category: 'APPLIANCE', description: 'TV remote missing', blocksRoom: false }).expect(201);
    expect(await roomStatus(rooms[0]!)).toBe('ACTIVE');
    expect(await prisma.maintenanceIssue.count({ where: { roomId: rooms[0] } })).toBe(1);
    void tenant;
  });

  // Proves validation, roles, and isolation between businesses.
  it('checks the input, the roles, and the business', async () => {
    const { tenant, receptionist, rooms } = await setup();
    const bad = async (body: object) => ((await post(receptionist, '/maintenance/issues', body).expect(400)).body as { message: string[] }).message.join(' ');
    expect(await bad({ roomId: rooms[0], category: 'MAGIC', description: 'Something' })).toContain('kind of issue');
    expect(await bad({ roomId: rooms[0], category: 'OTHER', description: ' ' })).toContain('Describe the issue');
    expect(await bad({ category: 'OTHER', description: 'No room' })).toContain('Choose a room');
    const other = await createTenant(prisma, { roomsPerLocation: 1 });
    const foreign = await login(other, 'ADMIN');
    // A room of another business is not found; an issue of another business is not found either.
    await post(foreign, '/maintenance/issues', { roomId: rooms[0], category: 'OTHER', description: 'Not mine' }).expect(404);
    const mine = (await post(receptionist, '/maintenance/issues', { roomId: rooms[0], category: 'OTHER', description: 'Door squeaks' }).expect(201)).body as MaintenanceIssueView;
    await post(foreign, `/maintenance/issues/${mine.id}/resolve`, {}).expect(404);
    expect(((await get(foreign, '/maintenance/issues').expect(200)).body as MaintenanceList).items).toEqual([]);
    // Manager and Admin may use it too; no session is refused.
    for (const role of ['MANAGER', 'ADMIN'] as const) await get(await login(tenant, role), '/maintenance/issues').expect(200);
    await request(app.getHttpServer()).get('/api/v1/maintenance/issues').expect(401);
  });
});
