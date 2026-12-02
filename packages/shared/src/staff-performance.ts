// Staff Performance (owner request 2026-11-29: "identify the staff member who collected the highest total amount and
// completed the highest number of check-ins, based on which staff was on duty at that time, using staff attendance").
// Each payment collected (less any reversal) and each check-in is credited at the moment it happened:
//   1. to the person whose login recorded it, if they were on duty (punched in at that location) at that moment;
//   2. otherwise to the front-desk staff (Managers and Receptionists) on duty then, or, if none, to whoever was on duty;
//      when several were on duty the credit is shared equally;
//   3. if nobody was on duty it is shown as "Not on duty" and credited to no one.
import type { AccountRole } from './roles.js';

// One staff member's results for the period.
export interface StaffPerformanceRow {
  userId: string;
  name: string;
  role: AccountRole;
  /** Amount collected (payments less reversals), in the location's currency. */
  amountCollected: string;
  /** Payments credited (a shared payment counts as a part, e.g. 0.5). */
  payments: number;
  /** Check-ins credited (a shared check-in counts as a part, e.g. 0.5). */
  checkIns: number;
  /** Hours on duty in the period, from attendance. */
  hoursOnDuty: number;
}

// The Staff Performance section of the Reports page.
export interface StaffPerformance {
  from: string;
  to: string;
  currencyCode: string;
  staff: StaffPerformanceRow[];
  /** The staff with the highest amount collected (several when tied); null when nothing was collected. */
  topCollector: { names: string[]; amount: string } | null;
  /** The staff with the most check-ins (several when tied); null when there were none. */
  topCheckIns: { names: string[]; count: number } | null;
  /** What happened while nobody was on duty (credited to no one). */
  notOnDuty: { amount: string; payments: number; checkIns: number };
  totals: { amount: string; payments: number; checkIns: number };
}
