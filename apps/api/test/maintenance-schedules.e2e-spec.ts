// Integration tests for scheduled room maintenance with popup reminders (owner request 2026-12-11: "Popup reminders for
// scheduled room maintenance"): a schedule reminds from its lead time on; starting it registers a maintenance issue (the
// room goes out of service) and moves a repeating schedule to its next date at the same hotel time; "done" moves it on
// without an issue; a one-off schedule completes; missed dates are skipped; an occupied room is refused and nothing
// changes; edit and cancel; input checks, the active business only, and audit. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type MaintenanceScheduleActionResult, type MaintenanceScheduleList, type MaintenanceScheduleView } from '@hms/shared';
import { timeInTimeZone, todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const TZ = 'Asia/Kolkata';
// The hotel date and time a number of minutes from now.
const at = (minutes: number) => {
  const moment = new Date(Date.now() + minutes * 60_000);
  return { dueDate: todayInTimeZone(TZ, moment), dueTime: timeInTimeZone(TZ, moment) };
};

describe('Scheduled maintenance reminders (e2e)', () => {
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
  const patch = (s: SessionCookies, path: string, body: object) => request(app.getHttpServer()).patch(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));
  const reminders = async (s: SessionCookies) => ((await get(s, '/maintenance/reminders').expect(200)).body as MaintenanceScheduleView[]).map((r) => r.title);

  async function setup() {
    const tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    await prisma.location.updateMany({ where: { businessId: tenant.businessId }, data: { timezone: TZ } });
    const receptionist = await login(tenant, 'RECEPTIONIST');
    return { tenant, receptionist, rooms: tenant.locations[0]!.roomIds };
  }

  it('reminds from the lead time on; starting registers an issue and moves a monthly schedule on a month', async () => {
    const { tenant, receptionist, rooms } = await setup();
    const due = at(30);
    const schedule = (await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'AIR_CONDITIONING', title: 'AC servicing', notes: 'Clean filters', ...due, remindBeforeMinutes: 60, repeat: 'MONTHLY' }).expect(201)).body as MaintenanceScheduleView;
    expect(schedule).toMatchObject({ status: 'SCHEDULED', reminding: true, overdue: false, repeat: 'MONTHLY', room: { roomNumber: '101' } });
    expect(await reminders(receptionist)).toEqual(['AC servicing']);
    const list = (await get(receptionist, '/maintenance/schedules').expect(200)).body as MaintenanceScheduleList;
    expect(list.counts).toEqual({ scheduled: 1, reminding: 1, overdue: 0 });

    const started = (await post(receptionist, `/maintenance/schedules/${schedule.id}/start`, {}).expect(200)).body as MaintenanceScheduleActionResult;
    expect(started.issue).toMatchObject({ status: 'OPEN', category: 'AIR_CONDITIONING', blocksRoom: true, description: 'Scheduled: AC servicing — Clean filters' });
    expect((await prisma.room.findUniqueOrThrow({ where: { id: rooms[0]! } })).operationalStatus).toBe('OUT_OF_SERVICE');
    // Next month, same hotel time; no reminder until its lead time.
    const next = new Date(started.nextDueAt!);
    expect(timeInTimeZone(TZ, next)).toBe(due.dueTime);
    const [y, m, dd] = due.dueDate.split('-').map(Number) as [number, number, number];
    const expectedDate = new Date(Date.UTC(y, m, Math.min(dd, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
    expect(todayInTimeZone(TZ, next)).toBe(expectedDate);
    expect(started.schedule).toMatchObject({ status: 'SCHEDULED', reminding: false, lastDoneBy: expect.any(String) });
    expect(await reminders(receptionist)).toEqual([]);

    const actions = (await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, entityType: 'MaintenanceSchedule', entityId: schedule.id }, orderBy: { createdAt: 'asc' } })).map((row) => row.action);
    expect(actions).toEqual(['maintenance.schedule_created', 'maintenance.schedule_started']);
    expect(await prisma.auditLog.count({ where: { businessId: tenant.businessId, action: 'maintenance.issue_created', entityId: started.issue!.id } })).toBe(1);
  });

  it('completes a one-off schedule with "done" (no issue), and refuses a second press', async () => {
    const { receptionist, rooms } = await setup();
    const schedule = (await post(receptionist, '/maintenance/schedules', { roomId: rooms[1], category: 'PLUMBING', title: 'Tank cleaning', ...at(10), remindBeforeMinutes: 15 }).expect(201)).body as MaintenanceScheduleView;
    expect(schedule.repeat).toBe('NONE');
    const done = (await post(receptionist, `/maintenance/schedules/${schedule.id}/done`).expect(200)).body as MaintenanceScheduleActionResult;
    expect(done).toMatchObject({ issue: null, nextDueAt: null, schedule: { status: 'COMPLETED', reminding: false } });
    expect((await prisma.room.findUniqueOrThrow({ where: { id: rooms[1]! } })).operationalStatus).toBe('ACTIVE');
    await post(receptionist, `/maintenance/schedules/${schedule.id}/done`).expect(409);
    expect(await reminders(receptionist)).toEqual([]);
    const history = (await get(receptionist, '/maintenance/schedules?view=history').expect(200)).body as MaintenanceScheduleList;
    expect(history.items.map((item) => item.id)).toEqual([schedule.id]);
  });

  it('skips missed dates of a repeating schedule and keeps the hotel time', async () => {
    const { receptionist, rooms } = await setup();
    const schedule = (await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'OTHER', title: 'Pest control', ...at(120), remindBeforeMinutes: 0, repeat: 'WEEKLY' }).expect(201)).body as MaintenanceScheduleView;
    expect(await reminders(receptionist)).toEqual([]);
    // Three weeks overdue (set directly, as the API refuses past dates).
    const overdueAt = new Date(new Date(schedule.dueAt).getTime() - 21 * 86_400_000 - 3 * 3_600_000);
    await prisma.maintenanceSchedule.update({ where: { id: schedule.id }, data: { dueAt: overdueAt } });
    const listed = (await get(receptionist, '/maintenance/reminders').expect(200)).body as MaintenanceScheduleView[];
    expect(listed).toEqual([expect.objectContaining({ id: schedule.id, overdue: true, reminding: true })]);
    const done = (await post(receptionist, `/maintenance/schedules/${schedule.id}/done`).expect(200)).body as MaintenanceScheduleActionResult;
    const next = new Date(done.nextDueAt!);
    expect(next.getTime()).toBeGreaterThan(Date.now());
    expect(next.getTime()).toBeLessThanOrEqual(Date.now() + 7 * 86_400_000);
    expect(timeInTimeZone(TZ, next)).toBe(timeInTimeZone(TZ, overdueAt));
  });

  it('refuses to take an occupied room out of service and changes nothing; without taking it out it starts', async () => {
    const { tenant, receptionist, rooms } = await setup();
    const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Sched Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `S${uniqueSuffix().toUpperCase()}` } });
    await post(receptionist, '/check-in/walk-in', { guestId: guest.id, checkOutDate: addDays(todayInTimeZone(TZ), 1), adults: 1, room: { roomId: rooms[2] }, noPaymentReceived: true }).expect(201);
    const schedule = (await post(receptionist, '/maintenance/schedules', { roomId: rooms[2], category: 'ELECTRICAL', title: 'Geyser check', ...at(5), repeat: 'QUARTERLY' }).expect(201)).body as MaintenanceScheduleView;
    const refused = await post(receptionist, `/maintenance/schedules/${schedule.id}/start`, { blocksRoom: true }).expect(409);
    expect(refused.body.message).toMatch(/guest in house/);
    const unchanged = await prisma.maintenanceSchedule.findUniqueOrThrow({ where: { id: schedule.id } });
    expect(unchanged.dueAt.toISOString()).toBe(schedule.dueAt);
    expect(unchanged.lastDoneAt).toBeNull();
    expect(await prisma.maintenanceIssue.count({ where: { roomId: rooms[2]! } })).toBe(0);

    const started = (await post(receptionist, `/maintenance/schedules/${schedule.id}/start`, { blocksRoom: false }).expect(200)).body as MaintenanceScheduleActionResult;
    expect(started.issue).toMatchObject({ blocksRoom: false });
    expect((await prisma.room.findUniqueOrThrow({ where: { id: rooms[2]! } })).operationalStatus).toBe('ACTIVE');
  });

  it('edits and cancels; checks the input, the roles, and the business', async () => {
    const { tenant, receptionist, rooms } = await setup();
    const schedule = (await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'FURNITURE', title: 'Bed frame check', ...at(3 * 24 * 60), remindBeforeMinutes: 60 }).expect(201)).body as MaintenanceScheduleView;
    expect(await reminders(receptionist)).toEqual([]);
    const edited = (await patch(receptionist, `/maintenance/schedules/${schedule.id}`, { remindBeforeMinutes: 10080, title: 'Bed frame and mattress check' }).expect(200)).body as MaintenanceScheduleView;
    expect(edited).toMatchObject({ reminding: true, title: 'Bed frame and mattress check', dueAt: schedule.dueAt });
    expect(await reminders(receptionist)).toEqual(['Bed frame and mattress check']);
    await post(receptionist, `/maintenance/schedules/${schedule.id}/cancel`).expect(200);
    expect(await reminders(receptionist)).toEqual([]);
    await post(receptionist, `/maintenance/schedules/${schedule.id}/start`, {}).expect(409);
    await patch(receptionist, `/maintenance/schedules/${schedule.id}`, { title: 'Again' }).expect(409);

    // Input checks.
    await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'OTHER', title: 'Past', ...at(-120) }).expect(400);
    await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'OTHER', title: 'Odd lead', ...at(60), remindBeforeMinutes: 7 }).expect(400);
    await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'OTHER', title: 'Bad time', dueDate: at(60).dueDate, dueTime: '25:00' }).expect(400);
    await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'OTHER', title: 'x', ...at(60) }).expect(400);
    await post(receptionist, '/maintenance/schedules', { roomId: rooms[0], category: 'OTHER', title: 'Weird', ...at(60), repeat: 'DAILY' }).expect(400);

    // Admins and Managers too; another business sees nothing and cannot touch it.
    const manager = await login(tenant, 'MANAGER');
    const admin = await login(tenant, 'ADMIN');
    const mine = (await post(manager, '/maintenance/schedules', { roomId: rooms[1], category: 'OTHER', title: 'Manager plan', ...at(20) }).expect(201)).body as MaintenanceScheduleView;
    expect(await reminders(admin)).toEqual(['Manager plan']);
    const other = await createTenant(prisma, { roomsPerLocation: 1 });
    const outsider = await login(other, 'ADMIN');
    expect(await reminders(outsider)).toEqual([]);
    await post(outsider, `/maintenance/schedules/${mine.id}/done`).expect(404);
    await patch(outsider, `/maintenance/schedules/${mine.id}`, { title: 'Taken' }).expect(404);
    await post(outsider, '/maintenance/schedules', { roomId: rooms[1], category: 'OTHER', title: 'Foreign room', ...at(20) }).expect(404);
    await get(receptionist, '/maintenance/reminders').expect(200);
    await request(app.getHttpServer()).get('/api/v1/maintenance/reminders').expect(401);
  });
});
