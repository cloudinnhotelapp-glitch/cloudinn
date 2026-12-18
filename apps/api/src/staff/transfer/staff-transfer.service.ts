// Excel export and file import of the Staff Attendance Report and the Staff Salary Report (owner request 2026-12-13
// "remove print and add export and import option on both salary report and attendance report"). Exports are the
// month's report as the screen shows it. Imports follow the Import & Export rules: a check first (nothing saved), rows
// already in CloudMyHotel are skipped and never overwritten, rows with mistakes are listed by line number, and the rest is
// saved in one transaction with one audit entry (counts only, never amounts). Only staff of the active location are
// matched, by Employee ID, or by name when the row has no ID.
import { BadRequestException, Injectable } from '@nestjs/common';
import { ATTENDANCE_COLUMNS, SALARY_COLUMNS, SALARY_TYPE_LABELS, attendanceRoles, headerKey, type AttendanceReport, type DataImportResult, type SalaryReport, type SalaryType, type StaffTransferKind } from '@hms/shared';
import { AuditLogService } from '../../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../../auth/auth-context.js';
import type { AuditActor } from '../../common/tenancy/property-scope.js';
import { locationScope } from '../../common/tenancy/tenant-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone, zonedDateTime } from '../../common/time/location-date.js';
import { toCsv } from '../../data-transfer/csv.js';
import { emptyResult, money, normaliseDate, readSheet, summary, wholeNumber, type CsvFile, type ImportFile, type Sheet } from '../../data-transfer/transfer-helpers.js';
import { toXlsx } from '../../data-transfer/xlsx.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AttendanceService, lateMinutes } from '../attendance/attendance.service.js';
import { SalaryService } from '../salary/salary.controller.js';
import { SALARY_COMPONENTS } from '../salary/salary-rules.js';

// An Excel file ready to send.
export interface StaffExportFile {
  fileName: string;
  contentType: string;
  content: Buffer;
}

// Media type of Excel workbooks.
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// A percentage from 0 to 100 with up to 2 decimals (the same rule as the salary settings form).
const PERCENT_PATTERN = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

// Words an old file may use for an attendance day (compared without spaces or punctuation).
const STATUS_WORDS: Record<string, 'PRESENT' | 'LEAVE' | 'ABSENT'> = {
  present: 'PRESENT',
  p: 'PRESENT',
  yes: 'PRESENT',
  worked: 'PRESENT',
  onduty: 'PRESENT',
  duty: 'PRESENT',
  late: 'PRESENT',
  leave: 'LEAVE',
  l: 'LEAVE',
  onleave: 'LEAVE',
  approvedleave: 'LEAVE',
  paidleave: 'LEAVE',
  pl: 'LEAVE',
  cl: 'LEAVE',
  sl: 'LEAVE',
  el: 'LEAVE',
  casualleave: 'LEAVE',
  sickleave: 'LEAVE',
  absent: 'ABSENT',
  a: 'ABSENT',
  no: 'ABSENT',
};

// Words an old file may use for a salary type.
const SALARY_TYPE_WORDS: Record<string, SalaryType> = {
  monthly: 'MONTHLY',
  month: 'MONTHLY',
  m: 'MONTHLY',
  fixed: 'MONTHLY',
  salary: 'MONTHLY',
  daily: 'DAILY',
  day: 'DAILY',
  d: 'DAILY',
  dailywage: 'DAILY',
  dailywages: 'DAILY',
  perday: 'DAILY',
};

// "5h 23m" from a number of minutes (as the report shows it).
const hours = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

// Reads a time of day as "HH:MM": 9:05, 09.05, 9:05 PM, 21:05:30, a time after a date, or an Excel time cell (a
// fraction of a day such as 0.378). Returns null when it is not a time.
export function normaliseTime(raw: string): string | null {
  let value = raw.trim();
  if (/^0?\.\d+$|^0$/.test(value)) {
    const minutes = Math.round(Number(value) * 24 * 60);
    return minutes >= 24 * 60 ? null : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  value = value.replace(/^\d{4}-\d{2}-\d{2}[ T]|^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\s+/, '');
  const match = /^(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(value);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const half = match[3]?.toLowerCase().replace(/\./g, '');
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === 'pm' ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

// A staff member of the active location who can be matched.
interface StaffPerson {
  id: string;
  name: string;
  employeeCode: string | null;
}

// Finds the staff member a row names: by Employee ID when given, otherwise by a name only one person has.
function findPerson(staff: StaffPerson[], values: Record<string, string>, messages: string[]): StaffPerson | null {
  const code = values.employeeCode?.trim() ?? '';
  const name = values.name?.trim() ?? '';
  if (code) {
    const person = staff.find((p) => p.employeeCode && p.employeeCode.toLowerCase() === code.toLowerCase());
    if (!person) messages.push(`No staff member of this location has the Employee ID "${code}".`);
    return person ?? null;
  }
  if (!name) {
    messages.push('Enter the Employee ID or the employee name.');
    return null;
  }
  const people = staff.filter((p) => p.name.trim().toLowerCase().replace(/\s+/g, ' ') === name.toLowerCase().replace(/\s+/g, ' '));
  if (people.length === 0) messages.push(`No staff member of this location is named "${name}".`);
  if (people.length > 1) messages.push(`${people.length} staff members are named "${name}"; add their Employee IDs.`);
  return people.length === 1 ? people[0]! : null;
}

// Service for the staff report transfers.
@Injectable()
export class StaffTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly attendance: AttendanceService,
    private readonly salary: SalaryService,
  ) {}

  // The import template: the headers and one example row.
  template(kind: StaffTransferKind): CsvFile {
    const columns = readColumns(kind);
    return { fileName: `cloudmyhotel-${kind}-template.csv`, content: toCsv(columns.map((c) => c.header), [columns.map((c) => c.example)]) };
  }

  // The month's attendance report as an Excel workbook; the download is audited.
  async exportAttendance(auth: BusinessAuthContext, month: string, actor: AuditActor): Promise<StaffExportFile> {
    const report: AttendanceReport = await this.attendance.report(auth, month);
    const header = ['Employee', 'Employee ID', 'Role', 'Present', 'Late days', 'Late time', 'Incomplete', 'Leave', 'Absent', 'Hours worked'];
    const rows = report.rows.map((row) => [row.user.name, row.user.employeeCode ?? '', titleWords(row.user.role), String(row.presentDays), String(row.lateDays), row.lateMinutes ? hours(row.lateMinutes) : '', String(row.incompleteDays), String(row.leaveDays), String(row.absentDays), hours(row.workingMinutes)]);
    await this.audit.record({ ...actor, ...locationScope(auth), action: 'attendance.report_exported', entityType: 'AttendanceRecord', metadata: { month, rows: rows.length } });
    return { fileName: `cloudmyhotel-attendance-${month}.xlsx`, contentType: XLSX_TYPE, content: toXlsx(`Attendance ${month}`, header, rows, new Set([3, 4, 6, 7, 8])) };
  }

  // The month's salary report as an Excel workbook (finalized figures where the month is finalized); audited without amounts.
  async exportSalary(auth: BusinessAuthContext, month: string, actor: AuditActor): Promise<StaffExportFile> {
    const report: SalaryReport = await this.salary.report(auth, month);
    const codes = new Map((await this.prisma.businessUser.findMany({ where: { businessId: auth.businessId, id: { in: report.rows.map((row) => row.user.id) } }, select: { id: true, employeeCode: true } })).map((user) => [user.id, user.employeeCode ?? '']));
    const header = ['Employee', 'Employee ID', 'Salary type', 'Base salary', 'Expected days', 'Present', 'Absent', 'Late', 'Incomplete', 'DA + allowance', 'Total deduction', 'Final payable', 'Status'];
    const rows = report.rows.map((row) => {
      const figures = row.statement ?? row.calculation;
      const type = row.statement?.salaryType ?? row.settings?.salaryType;
      const base = row.statement?.baseSalary ?? row.settings?.baseSalary;
      return [
        row.user.name,
        codes.get(row.user.id) ?? '',
        type ? SALARY_TYPE_LABELS[type] : '',
        base ?? '',
        row.settings ? String(row.settings.expectedWorkingDays) : '',
        String(row.statement?.presentDays ?? row.attendedDays),
        figures ? String(row.statement?.absentDays ?? row.calculation!.absentDays) : '',
        String(row.statement?.lateDays ?? row.lateDays),
        String(row.incompleteDays),
        figures?.additions ?? '',
        figures?.totalDeduction ?? '',
        figures?.finalSalary ?? '',
        !row.settings ? 'No salary set' : row.statement ? 'Finalized' : 'Not finalized',
      ];
    });
    await this.audit.record({ ...actor, ...locationScope(auth), action: 'salary.report_exported', entityType: 'StaffSalary', metadata: { period: month, rows: rows.length } });
    return { fileName: `cloudmyhotel-salary-${month}.xlsx`, contentType: XLSX_TYPE, content: toXlsx(`Salary ${month}`, header, rows, new Set([3, 4, 5, 6, 7, 8, 9, 10, 11])) };
  }

  // Checks (dryRun) or imports past attendance days: present days with punch-in and punch-out times, and leave days.
  async importAttendance(auth: BusinessAuthContext, file: ImportFile | undefined, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    const scope = locationScope(auth);
    const sheet = readSheet('attendance', { ...scope, canSeeNotes: false }, file);
    assertPersonColumn(sheet);
    const result = emptyResult('attendance', dryRun, sheet);
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId } });
    const today = todayInTimeZone(location.timezone);
    const staff = await this.staffOfLocation(scope);

    // First pass: read every row.
    const read: { line: number; person: StaffPerson; date: string; status: 'PRESENT' | 'LEAVE'; checkIn: string | null; checkOut: string | null }[] = [];
    for (const { line, values } of sheet.rows) {
      const messages: string[] = [];
      if (Object.values(values).every((value) => value === '')) continue;
      const person = findPerson(staff, values, messages);
      const date = values.date ? normaliseDate(values.date) : null;
      if (!values.date) messages.push('Date is missing.');
      else if (!date) messages.push(`Date "${values.date}" is not a date such as 2026-11-03 or 03/11/2026.`);
      else if (date >= today) messages.push(`Date ${date} is not a past day; only past days can be imported.`);
      const statusKey = headerKey(values.status ?? '');
      let status = statusKey ? STATUS_WORDS[statusKey] : values.checkIn || values.checkOut ? 'PRESENT' : undefined;
      if (statusKey && !status) messages.push(`Status "${values.status}" is not Present, Leave, or Absent.`);
      if (!statusKey && !status) messages.push('Enter the Punch in and Punch out times, or a Status of Leave.');
      const checkIn = values.checkIn ? normaliseTime(values.checkIn) : null;
      const checkOut = values.checkOut ? normaliseTime(values.checkOut) : null;
      if (status === 'PRESENT') {
        if (!values.checkIn || !values.checkOut) messages.push('A present day needs both the Punch in and Punch out times.');
        if (values.checkIn && !checkIn) messages.push(`Punch in "${values.checkIn}" is not a time such as 09:05 or 9:05 AM.`);
        if (values.checkOut && !checkOut) messages.push(`Punch out "${values.checkOut}" is not a time such as 18:00 or 6:00 PM.`);
        if (checkIn && checkOut && checkOut <= checkIn) messages.push('Punch out must be later than Punch in on the same day.');
      }
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }
      if (status === 'ABSENT') {
        result.skipped.push({ row: line, messages: ['Absent: nothing to import (a past day with no attendance or leave counts as absent).'] });
        continue;
      }
      status ??= 'PRESENT';
      read.push({ line, person: person!, date: date!, status, checkIn, checkOut });
    }

    // Second pass: skip days already recorded in CloudMyHotel or earlier in the file.
    const dates = read.map((row) => row.date).sort();
    const window = dates.length ? { gte: dateOnly(dates[0]!), lte: dateOnly(dates[dates.length - 1]!) } : undefined;
    const userIds = [...new Set(read.map((row) => row.person.id))];
    const [records, leave, shifts] = window
      ? await Promise.all([
          this.prisma.attendanceRecord.findMany({ where: { ...scope, userId: { in: userIds }, attendanceDate: window }, select: { userId: true, attendanceDate: true } }),
          this.prisma.staffLeaveDay.findMany({ where: { businessId: scope.businessId, userId: { in: userIds }, leaveDate: window }, select: { userId: true, leaveDate: true } }),
          this.prisma.staffShiftAssignment.findMany({ where: { businessId: scope.businessId, userId: { in: userIds }, shiftDate: window }, select: { userId: true, shiftDate: true, shift: { select: { startTime: true } } } }),
        ])
      : [[], [], []];
    const recorded = new Set(records.map((r) => `${r.userId}:${formatDateOnly(r.attendanceDate)}`));
    const onLeave = new Set(leave.map((r) => `${r.userId}:${formatDateOnly(r.leaveDate)}`));
    const shiftStart = new Map(shifts.map((r) => [`${r.userId}:${formatDateOnly(r.shiftDate)}`, r.shift.startTime]));
    const seen = new Set<string>();
    const newRecords: Prisma.AttendanceRecordCreateManyInput[] = [];
    const newLeave: Prisma.StaffLeaveDayCreateManyInput[] = [];
    for (const row of read) {
      const key = `${row.person.id}:${row.date}`;
      if (seen.has(key)) {
        result.skipped.push({ row: row.line, messages: [`${row.person.name} on ${row.date} appears earlier in the file.`] });
        continue;
      }
      seen.add(key);
      if (recorded.has(key)) {
        result.skipped.push({ row: row.line, messages: [`${row.person.name} already has attendance on ${row.date}.`] });
        continue;
      }
      if (row.status === 'LEAVE') {
        if (onLeave.has(key)) {
          result.skipped.push({ row: row.line, messages: [`${row.person.name} already has leave on ${row.date}.`] });
          continue;
        }
        newLeave.push({ businessId: scope.businessId, userId: row.person.id, leaveDate: dateOnly(row.date), note: 'Imported', approvedByUserId: auth.userId });
        continue;
      }
      const checkInAt = zonedDateTime(row.date, row.checkIn!, location.timezone);
      newRecords.push({
        ...scope,
        userId: row.person.id,
        attendanceDate: dateOnly(row.date),
        checkInAt,
        checkOutAt: zonedDateTime(row.date, row.checkOut!, location.timezone),
        source: 'CORRECTION',
        locationVerified: false,
        lateMinutes: lateMinutes(location, row.date, checkInAt, shiftStart.get(key)),
      });
    }
    result.created = newRecords.length + newLeave.length;
    result.skipped.sort((a, b) => a.row - b.row);
    if (!dryRun && result.created > 0) {
      await this.prisma.$transaction(
        async (tx) => {
          for (let start = 0; start < newRecords.length; start += 500) await tx.attendanceRecord.createMany({ data: newRecords.slice(start, start + 500) });
          for (let start = 0; start < newLeave.length; start += 500) await tx.staffLeaveDay.createMany({ data: newLeave.slice(start, start + 500) });
          await this.audit.record({ ...actor, ...scope, action: 'attendance.imported', entityType: 'AttendanceRecord', metadata: { ...summary(result, sheet.fileName), presentDays: newRecords.length, leaveDays: newLeave.length } }, tx);
        },
        { timeout: 60_000 },
      );
    }
    return result;
  }

  // Checks (dryRun) or imports salary settings for staff who have none yet; an existing salary is always kept.
  async importSalary(auth: BusinessAuthContext, file: ImportFile | undefined, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    const scope = locationScope(auth);
    const sheet = readSheet('salary', { ...scope, canSeeNotes: false }, file);
    assertPersonColumn(sheet);
    const result = emptyResult('salary', dryRun, sheet);
    const staff = await this.staffOfLocation(scope);
    const existing = new Set((await this.prisma.staffSalary.findMany({ where: { businessId: scope.businessId, userId: { in: staff.map((p) => p.id) } }, select: { userId: true } })).map((row) => row.userId));
    const seen = new Set<string>();
    const toCreate: Prisma.StaffSalaryCreateManyInput[] = [];
    for (const { line, values } of sheet.rows) {
      if (Object.values(values).every((value) => value === '')) continue;
      const messages: string[] = [];
      const person = findPerson(staff, values, messages);
      const typeKey = headerKey(values.salaryType ?? '');
      const salaryType: SalaryType | undefined = typeKey ? SALARY_TYPE_WORDS[typeKey] : 'MONTHLY';
      if (!salaryType) messages.push(`Salary type "${values.salaryType}" is not Monthly or Daily.`);
      const baseSalary = money(values.baseSalary, null, 'Base salary', messages);
      const expectedWorkingDays = wholeNumber(values.expectedWorkingDays, 26, 1, 31, 'Expected days', messages);
      const paidLeaveDays = wholeNumber(values.paidLeaveDays, 0, 0, 31, 'Paid leave days', messages);
      if (Number.isInteger(paidLeaveDays) && Number.isInteger(expectedWorkingDays) && paidLeaveDays > expectedWorkingDays) messages.push('Paid leave days cannot be more than the expected days.');
      const percents: Record<string, Prisma.Decimal> = {};
      for (const key of SALARY_COMPONENTS) {
        const field = `${key}Percent`;
        const value = (values[field] ?? '').replace(/%$/, '').trim() || '0';
        if (!PERCENT_PATTERN.test(value)) messages.push(`${readColumns('salary').find((c) => c.field === field)!.header} "${values[field]}" must be a percentage from 0 to 100.`);
        else percents[field] = new Prisma.Decimal(value);
      }
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }
      if (seen.has(person!.id)) {
        result.skipped.push({ row: line, messages: [`${person!.name} appears earlier in the file.`] });
        continue;
      }
      seen.add(person!.id);
      if (existing.has(person!.id)) {
        result.skipped.push({ row: line, messages: [`${person!.name} already has a salary set; it is kept. Change it in Staff Settings → Basic Salary.`] });
        continue;
      }
      toCreate.push({
        businessId: scope.businessId,
        userId: person!.id,
        salaryType: salaryType!,
        baseSalary: new Prisma.Decimal(baseSalary!),
        expectedWorkingDays,
        paidLeaveDays,
        // A daily wage is paid per paid day, so the monthly absence deduction does not apply (as in the settings form).
        deductionMode: salaryType === 'DAILY' ? 'NONE' : 'PRO_RATA',
        ...percents,
        updatedByUserId: auth.userId,
      });
    }
    result.created = toCreate.length;
    if (!dryRun && toCreate.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.staffSalary.createMany({ data: toCreate });
        await this.audit.record({ ...actor, ...scope, action: 'salary.imported', entityType: 'StaffSalary', metadata: summary(result, sheet.fileName) }, tx);
      });
    }
    return result;
  }

  // The active staff assigned to the location (the people both reports list).
  private staffOfLocation(scope: { businessId: string; locationId: string }): Promise<StaffPerson[]> {
    return this.prisma.businessUser.findMany({
      where: { businessId: scope.businessId, status: 'ACTIVE', archivedAt: null, role: { in: attendanceRoles() }, locationAssignments: { some: { locationId: scope.locationId } } },
      select: { id: true, name: true, employeeCode: true },
    });
  }
}

// The import columns of a kind.
function readColumns(kind: StaffTransferKind) {
  return kind === 'attendance' ? ATTENDANCE_COLUMNS : SALARY_COLUMNS;
}

// Refuses a file with neither an Employee ID column nor an employee name column.
function assertPersonColumn(sheet: Sheet): void {
  if (!sheet.matched.some((m) => m.field === 'employeeCode' || m.field === 'name')) throw new BadRequestException(['The file has no "Employee ID" or "Employee" (name) column.']);
}

// "FRONT_DESK" → "Front Desk".
function titleWords(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
