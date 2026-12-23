// Unit tests for the attendance checks (distance, capture token, selfie rules) and the salary calculation.
import { ATTENDANCE_SELFIE_MAX_BYTES } from '@hms/shared';
import { zonedDateTime } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { CAPTURE_TOKEN_MS, createCaptureToken, distanceMeters, hasFileMetadata, isValidCaptureToken, maxAccuracyMeters, verifySelfie } from './attendance/attendance-checks.js';
import { calculateSalary, salaryCalendar, type SalarySettings } from './salary/salary-rules.js';

const SECRET = 'unit-test-secret';
const JFIF = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
const EXIF = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x45, 0x78, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
const D = (value: string) => new Prisma.Decimal(value);

// A selfie as the multipart parser delivers it.
const selfie = (buffer: Buffer, mimetype = 'image/jpeg') => ({ originalname: 'selfie.jpg', mimetype, size: buffer.length, buffer });

// Salary settings with sensible defaults.
const settings = (extra: Partial<SalarySettings> = {}): SalarySettings => ({ baseSalary: D('26000.00'), expectedWorkingDays: 26, paidLeaveDays: 0, deductionMode: 'PRO_RATA', fixedDeductionPerDay: null, ...extra });

describe('attendance checks', () => {
  // Proves the distance matches known values and is zero at the same point.
  it('measures distance in metres', () => {
    expect(distanceMeters({ latitude: 10, longitude: 76 }, { latitude: 10, longitude: 76 })).toBe(0);
    expect(distanceMeters({ latitude: 10, longitude: 76 }, { latitude: 10.001, longitude: 76 })).toBe(111);
    expect(distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBe(111195);
  });

  // Proves a vague reading is measured against the larger of the radius and 100 metres.
  it('sets the accuracy limit from the radius', () => {
    expect(maxAccuracyMeters(50)).toBe(100);
    expect(maxAccuracyMeters(300)).toBe(300);
  });

  // Proves a token works only for its session and location, until it expires, and cannot be altered.
  it('ties the capture token to the session, location, and time', () => {
    const now = 1_000_000;
    const token = createCaptureToken(SECRET, 'session', 'location', now);
    expect(isValidCaptureToken(SECRET, token, 'session', 'location', now + CAPTURE_TOKEN_MS)).toBe(true);
    expect(isValidCaptureToken(SECRET, token, 'session', 'location', now + CAPTURE_TOKEN_MS + 1)).toBe(false);
    expect(isValidCaptureToken(SECRET, token, 'other', 'location', now)).toBe(false);
    expect(isValidCaptureToken(SECRET, token, 'session', 'other', now)).toBe(false);
    expect(isValidCaptureToken('other-secret', token, 'session', 'location', now)).toBe(false);
    expect(isValidCaptureToken(SECRET, `9${token}`, 'session', 'location', now)).toBe(false);
    expect(isValidCaptureToken(SECRET, 'garbage', 'session', 'location', now)).toBe(false);
  });

  // Proves only JPEGs without camera-file metadata pass.
  it('accepts a canvas-style JPEG and refuses other files', () => {
    expect(hasFileMetadata(JFIF)).toBe(false);
    expect(hasFileMetadata(EXIF)).toBe(true);
    expect(() => verifySelfie(selfie(JFIF))).not.toThrow();
    expect(() => verifySelfie(selfie(EXIF))).toThrow();
    expect(() => verifySelfie(selfie(JFIF, 'image/png'))).toThrow();
    expect(() => verifySelfie(selfie(Buffer.from('%PDF-1.7')))).toThrow();
    expect(() => verifySelfie(undefined)).toThrow();
    expect(() => verifySelfie(selfie(Buffer.alloc(0)))).toThrow();
    expect(() => verifySelfie(selfie(Buffer.concat([JFIF, Buffer.alloc(ATTENDANCE_SELFIE_MAX_BYTES)])))).toThrow(/larger than 5 MB/);
  });
});

describe('hotel time', () => {
  // Proves a hotel date and time convert to the right moment, including across a daylight-saving change.
  it('converts hotel time to the exact moment', () => {
    expect(zonedDateTime('2026-11-08', '09:15', 'Asia/Kolkata').toISOString()).toBe('2026-11-08T03:45:00.000Z');
    expect(zonedDateTime('2026-07-01', '12:00', 'Europe/London').toISOString()).toBe('2026-07-01T11:00:00.000Z');
    expect(zonedDateTime('2026-01-01', '12:00', 'Europe/London').toISOString()).toBe('2026-01-01T12:00:00.000Z');
  });
});

describe('salary calculation', () => {
  // Proves a full month has no deduction, and extra days earn nothing above the base.
  it('pays the base for full attendance', () => {
    for (const attended of [26, 30]) expect(calculateSalary(settings(), attended)).toMatchObject({ absentDays: 0, unpaidAbsentDays: 0 });
    expect(calculateSalary(settings(), 26).finalSalary.toFixed(2)).toBe('26000.00');
  });

  // Proves pro rata deductions are exact and rounded half up.
  it('deducts pro rata with exact decimals', () => {
    const result = calculateSalary(settings({ baseSalary: D('30000.50') }), 22);
    expect(result.deduction.toFixed(2)).toBe('4615.46');
    expect(result.finalSalary.toFixed(2)).toBe('25385.04');
    expect(calculateSalary(settings({ baseSalary: D('100.00'), expectedWorkingDays: 3 }), 2).deduction.toFixed(2)).toBe('33.33');
    expect(calculateSalary(settings({ baseSalary: D('0.05'), expectedWorkingDays: 2 }), 1).deduction.toFixed(2)).toBe('0.03');
  });

  // Proves paid leave covers absences before anything is deducted.
  it('applies paid leave first', () => {
    const covered = calculateSalary(settings({ paidLeaveDays: 2 }), 24);
    expect(covered).toMatchObject({ absentDays: 2, unpaidAbsentDays: 0 });
    expect(covered.deduction.toFixed(2)).toBe('0.00');
    expect(calculateSalary(settings({ paidLeaveDays: 2 }), 23).deduction.toFixed(2)).toBe('1000.00');
  });

  // Proves the other rules: a fixed amount per day, and no deduction at all.
  it('supports fixed and no deduction', () => {
    expect(calculateSalary(settings({ deductionMode: 'FIXED_PER_DAY', fixedDeductionPerDay: D('333.33') }), 23).deduction.toFixed(2)).toBe('999.99');
    expect(calculateSalary(settings({ deductionMode: 'NONE' }), 0).finalSalary.toFixed(2)).toBe('26000.00');
  });

  // Proves approved leave is not an absence.
  it('does not count approved leave as absence', () => {
    expect(calculateSalary(settings(), 23, { approvedLeaveDays: 3 })).toMatchObject({ absentDays: 0, unpaidAbsentDays: 0 });
    expect(calculateSalary(settings(), 23, { approvedLeaveDays: 1 }).deduction.toFixed(2)).toBe('2000.00');
  });

  // Proves approved leave uses up the paid leave first, so the two are not both given in full, and leave beyond it stays paid.
  it('counts approved leave against the paid leave', () => {
    expect(calculateSalary(settings({ paidLeaveDays: 2 }), 22, { approvedLeaveDays: 2 })).toMatchObject({ absentDays: 2, unpaidAbsentDays: 2 });
    expect(calculateSalary(settings({ paidLeaveDays: 2 }), 22, { approvedLeaveDays: 1 })).toMatchObject({ absentDays: 3, unpaidAbsentDays: 2 });
    expect(calculateSalary(settings({ paidLeaveDays: 2 }), 22, { approvedLeaveDays: 4 })).toMatchObject({ absentDays: 0, unpaidAbsentDays: 0 });
  });

  // Proves days that have not happened yet are never absences (owner request 2026-12-21).
  it('counts only the days so far in a running month', () => {
    const calendar = { daysInMonth: 30, employedDays: 30, elapsedDays: 10 };
    // 26 × 10 / 30 = 8.67, so 8 days are expected so far.
    const result = calculateSalary(settings(), 7, { calendar });
    expect(result).toMatchObject({ expectedDays: 26, expectedDaysSoFar: 8, notEmployedDays: 0, absentDays: 1, unpaidAbsentDays: 1 });
    expect(result.finalSalary.toFixed(2)).toBe('25000.00');
    expect(calculateSalary(settings(), 0, { calendar: { ...calendar, elapsedDays: 0 } })).toMatchObject({ absentDays: 0, expectedDaysSoFar: 0 });
    expect(calculateSalary(settings(), 20, { calendar: { ...calendar, elapsedDays: 30 } })).toMatchObject({ absentDays: 6, expectedDaysSoFar: null });
  });

  // Proves the days before joining are not paid under any rule, not even with no absence deduction, and never use paid leave.
  it('pays someone who joins during the month from the joining date', () => {
    const calendar = { daysInMonth: 30, employedDays: 15, elapsedDays: 15 };
    const joined = (extra: Partial<SalarySettings>, attended: number) => calculateSalary(settings({ paidLeaveDays: 2, ...extra }), attended, { calendar });
    expect(joined({}, 13)).toMatchObject({ expectedDays: 13, notEmployedDays: 13, absentDays: 0 });
    expect(joined({}, 13).finalSalary.toFixed(2)).toBe('13000.00');
    expect(joined({}, 10).finalSalary.toFixed(2)).toBe('12000.00');
    expect(joined({ deductionMode: 'NONE' }, 0).finalSalary.toFixed(2)).toBe('13000.00');
    expect(joined({ deductionMode: 'FIXED_PER_DAY', fixedDeductionPerDay: D('100.00') }, 10).finalSalary.toFixed(2)).toBe('12900.00');
    // A daily wage has nothing to take off: the days simply are not worked.
    expect(joined({ salaryType: 'DAILY', baseSalary: D('500.00') }, 10)).toMatchObject({ absentDays: 3, paidDays: 12 });
    expect(calculateSalary(settings(), 0, { calendar: { daysInMonth: 30, employedDays: 0, elapsedDays: 0 } }).finalSalary.toFixed(2)).toBe('0.00');
  });

  // Proves a month shorter than the expected working days gives no false absence, and one absent day is one day of that month.
  it('never expects more days than the month has', () => {
    const calendar = { daysInMonth: 28, employedDays: 28, elapsedDays: 28 };
    const february = settings({ baseSalary: D('28000.00'), expectedWorkingDays: 30 });
    expect(calculateSalary(february, 28, { calendar })).toMatchObject({ expectedDays: 28, absentDays: 0 });
    expect(calculateSalary(february, 27, { calendar }).deduction.toFixed(2)).toBe('1000.00');
  });

  // Proves the person's days in the month: finished, running (today only once settled), future, and joined during it.
  it('works out the days of the month', () => {
    const none = { joiningDate: null, firstRecordedDate: null, todaySettled: false };
    expect(salaryCalendar('2026-02', '2026-03-01', none)).toEqual({ daysInMonth: 28, employedDays: 28, elapsedDays: 28 });
    expect(salaryCalendar('2026-12', '2026-12-21', none)).toEqual({ daysInMonth: 31, employedDays: 31, elapsedDays: 20 });
    expect(salaryCalendar('2026-12', '2026-12-21', { ...none, todaySettled: true })).toMatchObject({ elapsedDays: 21 });
    expect(salaryCalendar('2027-01', '2026-12-21', none)).toMatchObject({ employedDays: 31, elapsedDays: 0 });
    expect(salaryCalendar('2026-12', '2026-12-21', { ...none, joiningDate: '2026-12-16' })).toMatchObject({ employedDays: 16, elapsedDays: 5 });
    expect(salaryCalendar('2026-12', '2027-01-05', { ...none, joiningDate: '2025-04-01' })).toMatchObject({ employedDays: 31, elapsedDays: 31 });
    expect(salaryCalendar('2026-11', '2026-12-21', { ...none, joiningDate: '2026-12-16' })).toMatchObject({ employedDays: 0, elapsedDays: 0 });
    // Work recorded before the joining date counts from the first recorded day.
    expect(salaryCalendar('2026-11', '2026-12-21', { ...none, joiningDate: '2026-12-16', firstRecordedDate: '2026-11-21' })).toMatchObject({ employedDays: 10, elapsedDays: 10 });
  });

  // Proves late arrivals cost nothing unless configured, and only beyond the allowance.
  it('applies the late rule', () => {
    expect(calculateSalary(settings(), 26, { lateDays: 5 }).lateDeduction.toFixed(2)).toBe('0.00');
    const late = calculateSalary(settings({ lateDeductionPerDay: D('150.50'), lateAllowedDays: 2 }), 26, { lateDays: 5 });
    expect(late.lateDeduction.toFixed(2)).toBe('451.50');
    expect(late.attendanceAmount.toFixed(2)).toBe('26000.00');
    expect(late.finalSalary.toFixed(2)).toBe('25548.50');
    expect(calculateSalary(settings({ baseSalary: D('100.00'), lateDeductionPerDay: D('500.00') }), 26, { lateDays: 2 }).finalSalary.toFixed(2)).toBe('0.00');
  });

  // Proves the per-hour late rule (owner request 2026-12-14): the time late is cut by the minute, the first allowed late
  // days (in date order) are free, a per-day amount left behind is ignored, and the cut never exceeds the pay earned.
  it('applies the per-hour late rule', () => {
    const lateMinutesByDay = [15, 90, 45, 20];
    const perHour = settings({ lateDeductionMode: 'PER_HOUR', lateDeductionPerHour: D('60.00'), lateAllowedDays: 1, lateDeductionPerDay: D('999.00') });
    const result = calculateSalary(perHour, 26, { lateDays: 4, lateMinutesByDay });
    // The first late day (15 minutes) is free: 90 + 45 + 20 = 155 minutes at 60 an hour.
    expect(result.chargedLateMinutes).toBe(155);
    expect(result.lateDeduction.toFixed(2)).toBe('155.00');
    expect(result.finalSalary.toFixed(2)).toBe('25845.00');
    // Rounded half up to 2 decimals: 7 minutes at 100 an hour = 11.666… → 11.67.
    expect(calculateSalary(settings({ lateDeductionMode: 'PER_HOUR', lateDeductionPerHour: D('100.00') }), 26, { lateDays: 1, lateMinutesByDay: [7] }).lateDeduction.toFixed(2)).toBe('11.67');
    // No hourly amount: lateness costs nothing; all late days allowed: nothing either.
    expect(calculateSalary(settings({ lateDeductionMode: 'PER_HOUR' }), 26, { lateDays: 4, lateMinutesByDay }).lateDeduction.toFixed(2)).toBe('0.00');
    expect(calculateSalary(settings({ lateDeductionMode: 'PER_HOUR', lateDeductionPerHour: D('60.00'), lateAllowedDays: 4 }), 26, { lateDays: 4, lateMinutesByDay }).lateDeduction.toFixed(2)).toBe('0.00');
    // Capped at the pay earned.
    expect(calculateSalary(settings({ baseSalary: D('100.00'), lateDeductionMode: 'PER_HOUR', lateDeductionPerHour: D('1000.00') }), 26, { lateDays: 1, lateMinutesByDay: [60] }).finalSalary.toFixed(2)).toBe('0.00');
    // Per-day rule unchanged and reports no charged minutes.
    expect(calculateSalary(settings({ lateDeductionPerDay: D('100.00') }), 26, { lateDays: 2, lateMinutesByDay: [30, 30] })).toMatchObject({ chargedLateMinutes: 0 });
  });

  // Proves the day's-pay late rule (owner request 2026-12-22 "late days = day's salary"): after the allowed late days, every
  // N late days cut half or a full day's pay (monthly salary over the expected days, or the daily wage); leftovers cost
  // nothing, amounts round half up, and the cut never exceeds the pay earned.
  it("applies the day's-pay late rule", () => {
    // 26,000 over 26 days = 1,000 a day. 8 late days, 1 allowed: 7 chargeable = 2 cuts of half a day = 1,000.
    const half = calculateSalary(settings({ lateDeductionMode: 'DAY_SHARE', lateCutEveryDays: 3, lateCutDayShare: D('0.5'), lateAllowedDays: 1, lateDeductionPerDay: D('999.00') }), 26, { lateDays: 8 });
    expect(half).toMatchObject({ lateCuts: 2, chargedLateMinutes: 0 });
    expect(half.lateDeduction.toFixed(2)).toBe('1000.00');
    expect(half.finalSalary.toFixed(2)).toBe('25000.00');
    // A full day per cut doubles it.
    expect(calculateSalary(settings({ lateDeductionMode: 'DAY_SHARE', lateCutEveryDays: 3, lateCutDayShare: D('1'), lateAllowedDays: 1 }), 26, { lateDays: 8 }).lateDeduction.toFixed(2)).toBe('2000.00');
    // Too few late days for one cut: nothing.
    expect(calculateSalary(settings({ lateDeductionMode: 'DAY_SHARE', lateCutEveryDays: 3, lateCutDayShare: D('1'), lateAllowedDays: 1 }), 26, { lateDays: 3 })).toMatchObject({ lateCuts: 0 });
    // Without a rule set it uses 3 late days for half a day.
    expect(calculateSalary(settings({ lateDeductionMode: 'DAY_SHARE' }), 26, { lateDays: 6 }).lateDeduction.toFixed(2)).toBe('1000.00');
    // Daily wages: the day's pay is the daily wage. 5 late days, every 2 = 2 cuts of half of 800 = 800.
    expect(calculateSalary(settings({ salaryType: 'DAILY', baseSalary: D('800.00'), lateDeductionMode: 'DAY_SHARE', lateCutEveryDays: 2, lateCutDayShare: D('0.5') }), 26, { lateDays: 5 }).lateDeduction.toFixed(2)).toBe('800.00');
    // Rounded half up: 10,000 / 26 / 2 = 192.307… → 192.31.
    expect(calculateSalary(settings({ baseSalary: D('10000.00'), lateDeductionMode: 'DAY_SHARE', lateCutEveryDays: 1, lateCutDayShare: D('0.5') }), 26, { lateDays: 1 }).lateDeduction.toFixed(2)).toBe('192.31');
    // Capped at the pay earned.
    expect(calculateSalary(settings({ baseSalary: D('100.00'), lateDeductionMode: 'DAY_SHARE', lateCutEveryDays: 1, lateCutDayShare: D('1') }), 26, { lateDays: 30 }).finalSalary.toFixed(2)).toBe('0.00');
  });

  // Proves an incomplete day is neither paid as present nor deducted as absent.
  it('holds back incomplete days', () => {
    const held = calculateSalary(settings(), 24, { incompleteDays: 2 });
    expect(held).toMatchObject({ absentDays: 0, unpaidAbsentDays: 0 });
    expect(held.deduction.toFixed(2)).toBe('0.00');
    expect(calculateSalary(settings(), 24, { incompleteDays: 1 }).deduction.toFixed(2)).toBe('1000.00');
  });

  // Proves a salary is never negative.
  it('caps the deduction at the base salary', () => {
    const result = calculateSalary(settings({ baseSalary: D('1000.00'), deductionMode: 'FIXED_PER_DAY', fixedDeductionPerDay: D('500.00') }), 0);
    expect(result.deduction.toFixed(2)).toBe('1000.00');
    expect(result.finalSalary.toFixed(2)).toBe('0.00');
  });

  // Proves a daily wage is paid per paid day (present, approved leave, and absences covered by what the approved leave left of the paid leave), with no monthly deduction rule.
  it('pays daily wages per paid day', () => {
    const daily = calculateSalary(settings({ salaryType: 'DAILY', baseSalary: D('750.00'), paidLeaveDays: 2 }), 20, { approvedLeaveDays: 1 });
    expect(daily).toMatchObject({ absentDays: 5, unpaidAbsentDays: 4, paidDays: 22 });
    expect(daily.deduction.toFixed(2)).toBe('0.00');
    expect(daily.attendanceAmount.toFixed(2)).toBe('16500.00');
    expect(daily.finalSalary.toFixed(2)).toBe('16500.00');
    expect(calculateSalary(settings({ salaryType: 'DAILY', baseSalary: D('750.00') }), 0).finalSalary.toFixed(2)).toBe('0.00');
  });

  // Proves DA and allowance are added and ESI, PF, and the advance recovery are deducted after attendance and lateness,
  // each as a percentage of the basic salary earned after absences (owner request 2026-12-21); lateness does not change it.
  it('applies the payroll percentages to the pay earned after absences', () => {
    const percents = { da: D('10'), allowance: D('2.5'), esi: D('0.75'), pf: D('12'), advance: D('5') };
    const result = calculateSalary(settings({ percents, lateDeductionPerDay: D('100.00') }), 25, { lateDays: 2 });
    expect(Object.fromEntries(Object.entries(result.components).map(([key, value]) => [key, value.toFixed(2)]))).toEqual({ da: '2500.00', allowance: '625.00', esi: '187.50', pf: '3000.00', advance: '1250.00' });
    expect(result.deduction.toFixed(2)).toBe('1000.00');
    expect(result.lateDeduction.toFixed(2)).toBe('200.00');
    expect(result.additions.toFixed(2)).toBe('3125.00');
    expect(result.otherDeductions.toFixed(2)).toBe('4437.50');
    expect(result.totalDeduction.toFixed(2)).toBe('5637.50');
    // 26000 − 1000 − 200 + 3125 − 4437.50
    expect(result.finalSalary.toFixed(2)).toBe('23487.50');
  });

  // Proves each percentage amount is rounded half up to 2 decimals, and no percentages means no change.
  it('rounds the payroll percentages half up', () => {
    const result = calculateSalary(settings({ baseSalary: D('333.33'), percents: { da: D('10'), pf: D('1.5') } }), 26);
    expect(result.components.da.toFixed(2)).toBe('33.33');
    expect(result.components.pf.toFixed(2)).toBe('5.00');
    expect(result.finalSalary.toFixed(2)).toBe('361.66');
    expect(calculateSalary(settings({ baseSalary: D('333.33') }), 26).finalSalary.toFixed(2)).toBe('333.33');
  });

  // Proves daily wages take the percentages of the wages earned, and ESI, PF, and advance never push the salary below zero.
  it('caps the payroll deductions at what is left to pay', () => {
    const result = calculateSalary(settings({ salaryType: 'DAILY', baseSalary: D('500.00'), percents: { da: D('20'), pf: D('100'), advance: D('100') } }), 1);
    expect(result.components.da.toFixed(2)).toBe('100.00');
    expect(result.otherDeductions.toFixed(2)).toBe('600.00');
    expect(result.finalSalary.toFixed(2)).toBe('0.00');
  });
});
