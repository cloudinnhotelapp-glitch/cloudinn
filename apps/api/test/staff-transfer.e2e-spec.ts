// Excel export and file import of the Staff Attendance Report and the Staff Salary Report (owner request 2026-12-13).
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type AttendanceReport, type DataImportResult } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { readXlsx } from '../src/data-transfer/xlsx.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { normaliseTime } from '../src/staff/transfer/staff-transfer.service.js';
import { createTenant, type TestTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A date relative to the hotel's today.
const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('Staff report export and import (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let manager: SessionCookies;
  let receptionist: SessionCookies;
  // Unique Employee IDs for this run (they are unique per business only, but kept unique anyway).
  const code = `E${Date.now().toString(36).toUpperCase()}`;

  // Boots the app, creates a business, and gives the receptionist an Employee ID.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma);
    await prisma.businessUser.update({ where: { id: tenant.users.RECEPTIONIST.id }, data: { employeeCode: code, name: 'Rita Reception' } });
    await prisma.businessUser.update({ where: { id: tenant.users.MANAGER.id }, data: { name: 'Manu Manager' } });
    manager = await loginAt(tenant.users.MANAGER);
    receptionist = await loginAt(tenant.users.RECEPTIONIST);
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Logs a user in at the first location.
  async function loginAt(user: TestUser): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: tenant.locations[0]!.id }).expect(200);
    return session;
  }

  // Downloads a file as a buffer.
  function download(session: SessionCookies, url: string) {
    return request(app.getHttpServer())
      .get(`/api/v1${url}`)
      .set(sessionHeaders(session))
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
  }

  // Sends a CSV file to an import.
  function upload(session: SessionCookies, kind: 'attendance' | 'salary', csv: string, dryRun: boolean) {
    return request(app.getHttpServer())
      .post(`/api/v1/staff-transfer/${kind}/import?dryRun=${dryRun}`)
      .set(sessionHeaders(session, true))
      .attach('file', Buffer.from(csv, 'utf8'), { filename: `${kind}.csv`, contentType: 'text/csv' });
  }

  it('reads times written in the usual ways', () => {
    expect(normaliseTime('9:05')).toBe('09:05');
    expect(normaliseTime('09.05')).toBe('09:05');
    expect(normaliseTime('6:30 PM')).toBe('18:30');
    expect(normaliseTime('12:15 am')).toBe('00:15');
    expect(normaliseTime('21:05:30')).toBe('21:05');
    expect(normaliseTime('2026-11-03 09:05')).toBe('09:05');
    expect(normaliseTime('0.375')).toBe('09:00');
    expect(normaliseTime('25:00')).toBeNull();
    expect(normaliseTime('13:00 PM')).toBeNull();
    expect(normaliseTime('soon')).toBeNull();
  });

  it('exports the month of each report as an Excel workbook', async () => {
    const month = d(0).slice(0, 7);
    const attendance = await download(manager, `/staff-transfer/attendance/export?month=${month}`).expect(200);
    expect(attendance.headers['content-type']).toContain('spreadsheetml');
    expect(attendance.headers['content-disposition']).toContain(`cloudmyhotel-attendance-${month}.xlsx`);
    const attendanceRows = readXlsx(attendance.body as Buffer);
    expect(attendanceRows[0]).toEqual(['Employee', 'Employee ID', 'Role', 'Present', 'Late days', 'Late time', 'Incomplete', 'Leave', 'Absent', 'Hours worked']);
    expect(attendanceRows.some((row) => row[0] === 'Rita Reception' && row[1] === code)).toBe(true);

    const salary = await download(manager, `/staff-transfer/salary/export?month=${month}`).expect(200);
    expect(salary.headers['content-disposition']).toContain(`cloudmyhotel-salary-${month}.xlsx`);
    const salaryRows = readXlsx(salary.body as Buffer);
    expect(salaryRows[0]).toEqual(['Employee', 'Employee ID', 'Salary type', 'Base salary', 'Expected days', 'Present', 'Absent', 'Late', 'Incomplete', 'DA + allowance', 'Total deduction', 'Final payable', 'Status']);
    expect(salaryRows.find((row) => row[0] === 'Rita Reception')?.at(-1)).toBe('No salary set');

    await download(manager, '/staff-transfer/salary/export?month=2026-13').expect(400);
    const audits = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: { in: ['attendance.report_exported', 'salary.report_exported'] } } });
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits.map((a) => a.metadata))).not.toMatch(/\d{4,}\.\d{2}/);
  });

  it('is limited to Admins and Managers', async () => {
    const month = d(0).slice(0, 7);
    await download(receptionist, `/staff-transfer/attendance/export?month=${month}`).expect(403);
    await download(receptionist, `/staff-transfer/salary/export?month=${month}`).expect(403);
    await download(receptionist, '/staff-transfer/attendance/template').expect(403);
    await upload(receptionist, 'salary', 'Employee ID,Base salary\nX,1\n', true).expect(403);
    await upload(receptionist, 'attendance', 'Employee ID,Date\nX,2026-01-01\n', true).expect(403);
  });

  it('checks, then imports past attendance days, skipping days already recorded', async () => {
    const template = await download(manager, '/staff-transfer/attendance/template').expect(200);
    expect((template.body as Buffer).toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)[0]).toBe('Employee ID,Employee,Date,Punch in,Punch out,Status');

    const [one, two, three, four] = [d(-5), d(-4), d(-3), d(-2)];
    // An existing day that the import must keep.
    await prisma.staffLeaveDay.create({ data: { businessId: tenant.businessId, userId: tenant.users.RECEPTIONIST.id, leaveDate: new Date(`${four}T00:00:00Z`), approvedByUserId: tenant.users.MANAGER.id } });
    const csv = [
      'Emp ID,Name,Attendance Date,In Time,Out Time,Status',
      `${code},,${one},9:05 AM,6:00 PM,`,
      `,Manu Manager,${two},09:00,17:30,P`,
      `${code},,${three},,,Leave`,
      `${code},,${four},,,CL`,
      `${code},,${one},10:00,18:00,`,
      `${code},,${two},,,Absent`,
      `NOPE,,${two},09:00,17:00,`,
      `${code},,${d(0)},09:00,17:00,`,
      `${code},,${three},18:00,09:00,Present`,
      `${code},,not a date,09:00,17:00,`,
      `${code},,${two},09:00,,Present`,
    ].join('\n');

    const check = (await upload(manager, 'attendance', csv, true).expect(200)).body as DataImportResult;
    expect(check).toMatchObject({ kind: 'attendance', dryRun: true, total: 11, created: 3 });
    expect(check.skipped.map((p) => p.row)).toEqual([5, 6, 7]);
    expect(check.failed.map((p) => p.row)).toEqual([8, 9, 10, 11, 12]);
    expect(check.failed[0]!.messages.join(' ')).toContain('Employee ID "NOPE"');
    expect(check.failed[1]!.messages.join(' ')).toContain('only past days');
    expect(check.failed[2]!.messages.join(' ')).toContain('Punch out must be later');
    expect(check.failed[4]!.messages.join(' ')).toContain('both the Punch in and Punch out');
    expect(await prisma.attendanceRecord.count({ where: { businessId: tenant.businessId } })).toBe(0);

    const done = (await upload(manager, 'attendance', csv, false).expect(200)).body as DataImportResult;
    expect(done.created).toBe(3);
    const records = await prisma.attendanceRecord.findMany({ where: { businessId: tenant.businessId }, orderBy: { attendanceDate: 'asc' } });
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ userId: tenant.users.RECEPTIONIST.id, locationId: tenant.locations[0]!.id, source: 'CORRECTION', locationVerified: false });
    expect(records[0]!.checkInAt.toISOString()).toBe(new Date(`${one}T09:05:00+05:30`).toISOString());
    expect(records[0]!.checkOutAt!.toISOString()).toBe(new Date(`${one}T18:00:00+05:30`).toISOString());
    expect(await prisma.staffLeaveDay.count({ where: { businessId: tenant.businessId } })).toBe(2);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: 'attendance.imported' } });
    expect(audit.metadata).toMatchObject({ created: 3, presentDays: 2, leaveDays: 1 });

    // The report counts the imported days.
    const month = one.slice(0, 7);
    if (three.slice(0, 7) === month) {
      const report = (await request(app.getHttpServer()).get(`/api/v1/attendance/report?month=${month}`).set(sessionHeaders(manager)).expect(200)).body as AttendanceReport;
      expect(report.rows.find((row) => row.user.id === tenant.users.RECEPTIONIST.id)?.presentDays).toBe(1);
    }

    // The same file again adds nothing.
    const again = (await upload(manager, 'attendance', csv, false).expect(200)).body as DataImportResult;
    expect(again.created).toBe(0);
    expect(await prisma.attendanceRecord.count({ where: { businessId: tenant.businessId } })).toBe(2);
  });

  it('checks, then imports salary settings, keeping existing salaries', async () => {
    const template = await download(manager, '/staff-transfer/salary/template').expect(200);
    expect((template.body as Buffer).toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)[0]).toBe('Employee ID,Employee,Salary type,Base salary,Expected days,Paid leave days,DA %,Allowance %,ESI %,PF %,Advance %');

    const staff = await prisma.businessUser.create({ data: { businessId: tenant.businessId, email: `staff.${code.toLowerCase()}@hotel.test`, name: 'Sam Staff', role: 'STAFF', passwordHash: 'x', mustChangePassword: false } });
    await prisma.userLocationAssignment.create({ data: { businessId: tenant.businessId, userId: staff.id, locationId: tenant.locations[0]!.id } });
    await prisma.staffSalary.create({ data: { businessId: tenant.businessId, userId: staff.id, baseSalary: '9000.00', expectedWorkingDays: 26, updatedByUserId: tenant.users.MANAGER.id } });
    const csv = ['Emp Code,Staff Name,Pay Type,Basic Salary,Working Days,Paid Leave,DA,PF %', `${code},,Monthly,"₹18,000",26,2,10,12%`, ',Manu Manager,Daily,900,,,,', ',Sam Staff,Monthly,12000,26,,,', `${code},,Monthly,19000,26,,,`, ',Nobody,Monthly,100,,,,', `,Manu Manager,Weekly,abc,40,,150,`].join('\n');

    const check = (await upload(manager, 'salary', csv, true).expect(200)).body as DataImportResult;
    expect(check).toMatchObject({ kind: 'salary', dryRun: true, total: 6, created: 2 });
    expect(check.skipped.map((p) => p.row)).toEqual([4, 5]);
    expect(check.skipped[0]!.messages.join(' ')).toContain('already has a salary set');
    expect(check.failed.map((p) => p.row)).toEqual([6, 7]);
    expect(check.failed[1]!.messages.join(' ')).toMatch(/Salary type "Weekly".*Base salary "abc".*Expected days "40".*DA % "150"/);
    expect(await prisma.staffSalary.count({ where: { businessId: tenant.businessId } })).toBe(1);

    await upload(manager, 'salary', csv, false).expect(200);
    const saved = await prisma.staffSalary.findMany({ where: { businessId: tenant.businessId } });
    const rita = saved.find((row) => row.userId === tenant.users.RECEPTIONIST.id)!;
    expect(rita).toMatchObject({ salaryType: 'MONTHLY', expectedWorkingDays: 26, paidLeaveDays: 2, deductionMode: 'PRO_RATA' });
    expect(rita.baseSalary.toFixed(2)).toBe('18000.00');
    expect(rita.daPercent.toFixed(2)).toBe('10.00');
    expect(rita.pfPercent.toFixed(2)).toBe('12.00');
    const manu = saved.find((row) => row.userId === tenant.users.MANAGER.id)!;
    expect(manu).toMatchObject({ salaryType: 'DAILY', deductionMode: 'NONE', expectedWorkingDays: 26 });
    expect(saved.find((row) => row.userId === staff.id)!.baseSalary.toFixed(2)).toBe('9000.00');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: 'salary.imported' } });
    expect(JSON.stringify(audit.metadata)).not.toContain('18000');
  });

  it('refuses a file without an employee column', async () => {
    const response = await upload(manager, 'salary', 'Base salary\n1000\n', true).expect(400);
    expect((response.body as { message: string[] }).message).toEqual(['The file has no "Employee ID" or "Employee" (name) column.']);
  });
});
