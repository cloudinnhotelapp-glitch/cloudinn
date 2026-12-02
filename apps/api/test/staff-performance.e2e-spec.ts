// Integration tests for Staff Performance (owner request 2026-11-29): payments and check-ins are credited to the staff on
// duty at the time by their attendance: the recorder if on duty, otherwise shared between the front-desk staff on duty,
// otherwise "Not on duty"; the top collector and the most check-ins; Admins and Managers only; the active location only.
// Fixture rooms: 3000.00 a night, tax 12% (one night = 3360.00). Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type StaffPerformance } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { dateOnly } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Staff Performance (e2e)', () => {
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

  it('credits the staff on duty and finds the top collector and the most check-ins', async () => {
    const tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    const [admin, receptionist, manager] = [await login(tenant, 'ADMIN'), await login(tenant, 'RECEPTIONIST'), await login(tenant, 'MANAGER')];
    const location = tenant.locations[0]!;
    const rooms = location.roomIds;
    // The Receptionist and the Manager punched in an hour ago and are still on duty.
    const onDuty = async (role: 'RECEPTIONIST' | 'MANAGER') =>
      prisma.attendanceRecord.create({
        data: { businessId: tenant.businessId, locationId: location.id, userId: tenant.users[role].id, attendanceDate: dateOnly(today), checkInAt: new Date(Date.now() - 3_600_000), source: 'CORRECTION' },
      });
    const rita = await onDuty('RECEPTIONIST');
    const mohan = await onDuty('MANAGER');
    const walkIn = async (session: SessionCookies, roomId: string, paid: string) => {
      const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Perf Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `P${uniqueSuffix().toUpperCase()}` } });
      await post(session, '/check-in/walk-in', { guestId: guest.id, checkOutDate: d(1), adults: 1, room: { roomId }, payments: [{ amount: paid, method: 'CASH' }] }).expect(201);
    };

    // 1. The Receptionist, on duty, checks a guest in and collects 1000.00: all hers.
    await walkIn(receptionist, rooms[0]!, '1000');
    // 2. The Admin (no attendance) checks a guest in and collects 3360.00: shared by the two on duty at the desk.
    await walkIn(admin, rooms[1]!, '3360');
    // 3. Both punch out; the Admin checks a third guest in and collects 500.00: nobody was on duty.
    await prisma.attendanceRecord.updateMany({ where: { id: { in: [rita.id, mohan.id] } }, data: { checkOutAt: new Date() } });
    await walkIn(admin, rooms[2]!, '500');

    const nameOf = async (role: 'RECEPTIONIST' | 'MANAGER') => (await prisma.businessUser.findUniqueOrThrow({ where: { id: tenant.users[role].id } })).name;
    const [ritaName, mohanName] = [await nameOf('RECEPTIONIST'), await nameOf('MANAGER')];
    const report = (await get(manager, `/reports/staff-performance?from=${today}&to=${today}`).expect(200)).body as StaffPerformance;
    const row = (role: 'RECEPTIONIST' | 'MANAGER') => report.staff.find((s) => s.userId === tenant.users[role].id)!;
    expect(row('RECEPTIONIST')).toMatchObject({ amountCollected: '2680.00', payments: 1.5, checkIns: 1.5 });
    expect(row('MANAGER')).toMatchObject({ amountCollected: '1680.00', payments: 0.5, checkIns: 0.5 });
    expect(row('RECEPTIONIST').hoursOnDuty).toBeGreaterThan(0.99);
    expect(report.staff.map((s) => s.userId)).toEqual([tenant.users.RECEPTIONIST.id, tenant.users.MANAGER.id]);
    expect(report.topCollector).toEqual({ names: [ritaName], amount: '2680.00' });
    expect(report.topCheckIns).toEqual({ names: [ritaName], count: 1.5 });
    expect(report.notOnDuty).toEqual({ amount: '500.00', payments: 1, checkIns: 1 });
    expect(report.totals).toEqual({ amount: '4860.00', payments: 3, checkIns: 3 });

    // A reversed payment no longer counts for anyone.
    const payment = await prisma.payment.findFirstOrThrow({ where: { locationId: location.id, amount: '1000' } });
    await prisma.payment.create({
      data: { businessId: tenant.businessId, locationId: location.id, reservationId: payment.reservationId, entryType: 'REVERSAL', method: 'CASH', amount: '1000', currencyCode: 'INR', recordedByUserId: tenant.users.ADMIN.id, reversesPaymentId: payment.id },
    });
    {
      const after = (await get(manager, `/reports/staff-performance?from=${today}&to=${today}`).expect(200)).body as StaffPerformance;
      expect(after.staff.find((s) => s.userId === tenant.users.RECEPTIONIST.id)!.amountCollected).toBe('1680.00');
      expect(after.topCollector!.names.sort()).toEqual([mohanName, ritaName].sort());
    }
  });

  it('is for Admins and Managers, for the active location only', async () => {
    const tenant = await createTenant(prisma, { roomsPerLocation: 1 });
    await get(await login(tenant, 'RECEPTIONIST'), '/reports/staff-performance').expect(403);
    const empty = (await get(await login(tenant, 'ADMIN'), '/reports/staff-performance').expect(200)).body as StaffPerformance;
    expect(empty).toMatchObject({ staff: [], topCollector: null, topCheckIns: null, totals: { amount: '0.00', payments: 0, checkIns: 0 } });
    await get(await login(tenant, 'ADMIN'), `/reports/staff-performance?from=${d(1)}&to=${d(0)}`).expect(400);
  });
});
