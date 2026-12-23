// The salary calculation, kept free of database access so it can be tested exactly. All money is Prisma.Decimal (never floating point) and rounded half up to 2 decimals, as on bills.
import { Prisma } from '../../generated/prisma/client.js';
import type { LateDeductionMode, SalaryDeductionMode, SalaryType } from '@hms/shared';

// The payroll components: DA and allowance are added; ESI, PF, and the advance recovery are deducted.
export const SALARY_COMPONENTS = ['da', 'allowance', 'esi', 'pf', 'advance'] as const;
export type SalaryComponent = (typeof SALARY_COMPONENTS)[number];

// The settings the calculation needs. Without a salary type the salary is monthly; missing percentages are zero.
export interface SalarySettings {
  /** MONTHLY: baseSalary is the month's salary. DAILY: baseSalary is the pay per paid day. */
  salaryType?: SalaryType;
  baseSalary: Prisma.Decimal;
  expectedWorkingDays: number;
  paidLeaveDays: number;
  deductionMode: SalaryDeductionMode;
  fixedDeductionPerDay: Prisma.Decimal | null;
  lateDeductionPerDay?: Prisma.Decimal | null;
  lateAllowedDays?: number;
  /** PER_DAY (default): lateDeductionPerDay for each late day. PER_HOUR: lateDeductionPerHour for the time late, by the minute. */
  lateDeductionMode?: LateDeductionMode;
  lateDeductionPerHour?: Prisma.Decimal | null;
  /** DAY_SHARE: every lateCutEveryDays chargeable late days cut lateCutDayShare (0.5 or 1) of a day's pay. */
  lateCutEveryDays?: number;
  lateCutDayShare?: Prisma.Decimal;
  /** Percentages (0 to 100) of the pay earned after absences. */
  percents?: Partial<Record<SalaryComponent, Prisma.Decimal>>;
}

// Days beyond attendance that affect the salary.
export interface SalaryExtras {
  approvedLeaveDays?: number;
  lateDays?: number;
  /** Minutes late on each late day, in date order (used by PER_HOUR; the first lateAllowedDays of them are not cut). */
  lateMinutesByDay?: number[];
  /** Days with a punch-in but no punch-out: held back from both pay and absence until corrected. */
  incompleteDays?: number;
  /** The person's days in the month; without it the whole month counts and is finished. */
  calendar?: SalaryCalendar;
}

// One person's days in a month, for the attendance deduction.
export interface SalaryCalendar {
  daysInMonth: number;
  /** Days of the month from joining to the month's end. */
  employedDays: number;
  /** The employed days that are over; the rest of a running month is not yet present or absent. */
  elapsedDays: number;
}

// Works out a person's days in the month ("YYYY-MM") from hotel-local dates ("YYYY-MM-DD"). Someone with recorded days
// before the joining date is counted from the first recorded day; without a joining date the whole month counts. Today is
// over only once it is settled (a finished attendance or an approved leave), so a morning is never an absence.
export function salaryCalendar(period: string, today: string, person: { joiningDate: string | null; firstRecordedDate: string | null; todaySettled: boolean }): SalaryCalendar {
  const [year, month] = period.split('-').map(Number) as [number, number];
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // The day of the month a date falls on: 0 before the month, daysInMonth + 1 after it.
  const dayOf = (date: string) => (date.slice(0, 7) < period ? 0 : date.slice(0, 7) > period ? daysInMonth + 1 : Number(date.slice(8)));
  let firstDay = person.joiningDate ? Math.max(1, dayOf(person.joiningDate)) : 1;
  if (person.firstRecordedDate) firstDay = Math.min(firstDay, Math.max(1, dayOf(person.firstRecordedDate)));
  const lastDay = Math.min(daysInMonth, Math.max(0, dayOf(today) - (person.todaySettled ? 0 : 1)));
  return { daysInMonth, employedDays: daysInMonth - firstDay + 1, elapsedDays: Math.max(0, lastDay - firstDay + 1) };
}

// The result for one staff member and period.
export interface SalaryCalculation {
  /** Working days expected of this person in the whole month: never more than the month has, and only from joining. */
  expectedDays: number;
  /** The part of expectedDays that is over, while the month is running; null once it is finished. */
  expectedDaysSoFar: number | null;
  /** Working days before the person joined: not absences, and not paid. */
  notEmployedDays: number;
  absentDays: number;
  unpaidAbsentDays: number;
  /** Days paid: present, approved leave, and absences covered by paid leave (used for daily wages). */
  paidDays: number;
  deduction: Prisma.Decimal;
  lateDeduction: Prisma.Decimal;
  /** The late minutes the deduction is for (PER_HOUR); 0 for the other rules. */
  chargedLateMinutes: number;
  /** How many day shares were cut (DAY_SHARE); 0 for the other rules. */
  lateCuts: number;
  attendanceAmount: Prisma.Decimal;
  /** Each component's amount from its percentage, rounded half up to 2 decimals. */
  components: Record<SalaryComponent, Prisma.Decimal>;
  /** DA plus allowance. */
  additions: Prisma.Decimal;
  /** ESI, PF, and advance recovery as applied: never more than what is left to pay. */
  otherDeductions: Prisma.Decimal;
  totalDeduction: Prisma.Decimal;
  finalSalary: Prisma.Decimal;
}

// Applies the configured rules (owner request 2026-12-21, attendance deduction): only days that are over can be absent, days before joining are not paid but are
// not absences, and approved leave is paid and uses up the paid leave first. An incomplete day is neither present nor absent, absent days beyond paid leave are unpaid,
// late arrivals beyond the allowance cost the set amount per day or per hour late, DA and allowance are added, ESI, PF, and the advance recovery are deducted, and the salary is never negative.
// Each component is its percentage of the pay earned after absences (late cuts do not change it).
export function calculateSalary(settings: SalarySettings, attendedDays: number, extras: SalaryExtras = {}): SalaryCalculation {
  const zero = new Prisma.Decimal(0);
  const approvedLeaveDays = extras.approvedLeaveDays ?? 0;
  const calendar = extras.calendar;
  const monthDays = calendar ? Math.min(settings.expectedWorkingDays, calendar.daysInMonth) : settings.expectedWorkingDays;
  const expectedDays = calendar ? Math.round((monthDays * calendar.employedDays) / calendar.daysInMonth) : monthDays;
  const notEmployedDays = monthDays - expectedDays;
  // While the month runs, the expected days grow with it; rounded down, so a weekly day off is not an absence too early.
  const expectedDaysSoFar = calendar && calendar.elapsedDays < calendar.employedDays ? Math.floor((expectedDays * calendar.elapsedDays) / calendar.employedDays) : null;
  const absentDays = Math.max(0, (expectedDaysSoFar ?? expectedDays) - attendedDays - approvedLeaveDays - (extras.incompleteDays ?? 0));
  const unpaidAbsentDays = Math.max(0, absentDays - Math.max(0, settings.paidLeaveDays - approvedLeaveDays));
  const paidDays = attendedDays + approvedLeaveDays + (absentDays - unpaidAbsentDays);
  let deduction = zero;
  let attendanceAmount: Prisma.Decimal;
  if (settings.salaryType === 'DAILY') {
    // A daily wage is earned per paid day; unpaid days simply earn nothing.
    attendanceAmount = settings.baseSalary.mul(paidDays);
  } else {
    // Days before joining are never paid, whatever the absence rule; with PRO_RATA both are one sum, so it rounds once.
    const shareDays = notEmployedDays + (settings.deductionMode === 'PRO_RATA' ? unpaidAbsentDays : 0);
    deduction = settings.baseSalary.mul(shareDays).div(monthDays).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    if (settings.deductionMode === 'FIXED_PER_DAY') deduction = deduction.plus((settings.fixedDeductionPerDay ?? zero).mul(unpaidAbsentDays));
    if (deduction.greaterThan(settings.baseSalary)) deduction = settings.baseSalary;
    attendanceAmount = settings.baseSalary.minus(deduction);
  }
  // Late arrivals: per late day beyond the allowance, or per hour late (by the minute) on the late days after the first
  // allowed ones (owner request 2026-12-14 "late hours connect to salary cut").
  let lateDeduction: Prisma.Decimal;
  let chargedLateMinutes = 0;
  let lateCuts = 0;
  if (settings.lateDeductionMode === 'DAY_SHARE') {
    // Every N late days beyond the allowance cost half or a full day's pay (owner request 2026-12-22 "late days = day's
    // salary"): the monthly salary over the expected working days, or the daily wage. Leftover late days below N cost nothing.
    const chargeableLateDays = Math.max(0, (extras.lateDays ?? 0) - (settings.lateAllowedDays ?? 0));
    lateCuts = Math.floor(chargeableLateDays / Math.max(1, settings.lateCutEveryDays ?? 3));
    const dayPay = settings.salaryType === 'DAILY' ? settings.baseSalary : settings.baseSalary.div(monthDays);
    lateDeduction = dayPay.mul(settings.lateCutDayShare ?? new Prisma.Decimal(0.5)).mul(lateCuts).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  } else if (settings.lateDeductionMode === 'PER_HOUR') {
    chargedLateMinutes = (extras.lateMinutesByDay ?? []).slice(settings.lateAllowedDays ?? 0).reduce((sum, minutes) => sum + minutes, 0);
    lateDeduction = (settings.lateDeductionPerHour ?? zero).mul(chargedLateMinutes).div(60).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  } else {
    const chargeableLateDays = Math.max(0, (extras.lateDays ?? 0) - (settings.lateAllowedDays ?? 0));
    lateDeduction = (settings.lateDeductionPerDay ?? zero).mul(chargeableLateDays);
  }
  if (lateDeduction.greaterThan(attendanceAmount)) lateDeduction = attendanceAmount;
  const components = Object.fromEntries(SALARY_COMPONENTS.map((key) => [key, attendanceAmount.mul(settings.percents?.[key] ?? zero).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)])) as Record<SalaryComponent, Prisma.Decimal>;
  const additions = components.da.plus(components.allowance);
  const earned = attendanceAmount.minus(lateDeduction).plus(additions);
  let otherDeductions = components.esi.plus(components.pf).plus(components.advance);
  if (otherDeductions.greaterThan(earned)) otherDeductions = earned;
  return { expectedDays, expectedDaysSoFar, notEmployedDays, absentDays, unpaidAbsentDays, paidDays, deduction, lateDeduction, chargedLateMinutes, lateCuts, attendanceAmount, components, additions, otherDeductions, totalDeduction: deduction.plus(lateDeduction).plus(otherDeductions), finalSalary: earned.minus(otherDeductions) };
}
