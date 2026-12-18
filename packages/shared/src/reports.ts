// Reports (owner request 2026-11-16): basic reports of the active location for Admins and Managers (reports.view), for a
// range of hotel dates. Every figure is read live from the location's own reservations, payments, and bills.
import type { PaymentMethod } from './reservations.js';

// The longest range one report may cover, in days (about three months).
export const REPORT_MAX_DAYS = 92;

// One day of the report.
export interface ReportDay {
  date: string;
  /** Bookings arriving that day (cancelled and no-show bookings are not counted). */
  arrivals: number;
  /** Rooms actually checked out that day (owner request 2026-12-14: matches the Checked-out list; it used to count
   *  bookings due to leave). */
  departures: number;
  /** Rooms booked for that night. */
  occupiedRooms: number;
  /** Payments received that day, less reversals. */
  payments: string;
  /** Total of the bills made that day (checkouts), as on the Checked-out list (owner request 2026-12-14). */
  bills: string;
  /** Advance payments received that day (before check-in or checkout), less their reversals; part of payments (owner
   *  request 2026-12-14). */
  advances: string;
  /** Money given back to guests that day; already taken off payments (owner request 2026-12-14). */
  refunds: string;
}

// The report of one location for one range of hotel dates (both ends included). Amounts are decimal strings in the
// location's currency.
export interface ReportSummary {
  location: { id: string; name: string; currencyCode: string; timezone: string };
  from: string;
  to: string;
  days: number;
  occupancy: {
    /** Rooms of the location that are not inactive. */
    rooms: number;
    /** rooms × days. */
    availableRoomNights: number;
    /** Nights booked in the range (cancelled and no-show bookings are not counted). */
    soldRoomNights: number;
    /** soldRoomNights ÷ availableRoomNights, as a percentage with one decimal. */
    occupancyPercent: number;
    /** Agreed nightly rates (and extra beds) of the booked nights, before tax. */
    roomRevenue: string;
    /** Average daily rate: roomRevenue ÷ soldRoomNights. */
    averageDailyRate: string;
    /** Revenue per available room: roomRevenue ÷ availableRoomNights. */
    revPar: string;
  };
  /** Bookings arriving in the range, by what happened to them. */
  reservations: { arrivals: number; confirmed: number; checkedIn: number; checkedOut: number; cancelled: number; noShow: number; guests: number };
  /** Payments received in the range, less reversals. */
  /** Payments received, less reversals and refunds (owner request 2026-12-02: reversals and refunds shown too). */
  payments: { total: string; count: number; byMethod: { method: PaymentMethod; amount: string; count: number }[]; reversals: string; refunds: string };
  /** Bills finalized in the range, and what is still unpaid on finalized bills today. */
  bills: { finalized: number; billed: string; outstandingCount: number; outstanding: string; creditNotes: number; credited: string };
  /** Booked nights and room revenue per room type, busiest first. */
  roomTypes: { name: string; roomNights: number; revenue: string }[];
  daily: ReportDay[];
}

// Detailed reports (owner request 2026-12-12): Revenue, Monthly GST Statement, Guest Rate Report, and Payout Report (the
// Monthly Non-GST Statement was removed, owner request 2026-12-13 "remove monthly non gst report"). Each comes back as titled tables, so one screen shows, prints, and downloads any of them.
export const DETAILED_REPORTS = ['revenue', 'gst-statement', 'guest-rates', 'payouts'] as const;
export type DetailedReportKind = (typeof DETAILED_REPORTS)[number];

// How each report picks its period: a range of hotel dates, or one calendar month.
export const DETAILED_REPORT_INFO: Record<DetailedReportKind, { title: string; period: 'range' | 'month'; description: string }> = {
  revenue: { title: 'Revenue', period: 'range', description: 'Billed revenue day by day: room charges, food and services, tax, credit notes, and payments collected.' },
  'gst-statement': { title: 'Monthly GST Statement', period: 'month', description: 'Every bill with GST in the month, with taxable value, CGST, SGST, and credit notes, for filing returns.' },
  'guest-rates': { title: 'Guest Rate Report', period: 'range', description: 'The rate each arriving guest was given, against the room’s standard rate, with discounts and reasons.' },
  payouts: { title: 'Expense Report', period: 'range', description: 'Money paid out by the hotel, with GST, by expense type and payment method.' },
};

// What a column holds: text, a hotel date (YYYY-MM-DD), an amount (decimal string in the location's currency), a count,
// or a percentage.
export type ReportColumnKind = 'text' | 'date' | 'money' | 'number' | 'percent';

export interface ReportColumn {
  label: string;
  kind: ReportColumnKind;
}

// One table of a report: its rows (one string per column, '' for none) and an optional totals row.
export interface ReportSection {
  title: string;
  columns: ReportColumn[];
  rows: string[][];
  totals: string[] | null;
  /** Shown when there are no rows. */
  empty: string;
}

// A detailed report of one location.
export interface DetailedReport {
  kind: DetailedReportKind;
  title: string;
  location: { name: string; currencyCode: string; taxNumber: string | null };
  /** First and last hotel date covered (both included); a monthly report covers its whole month. */
  from: string;
  to: string;
  /** The month of a monthly report (YYYY-MM), otherwise null. */
  month: string | null;
  /** Key figures shown above the tables. */
  summary: { label: string; value: string; kind: ReportColumnKind }[];
  sections: ReportSection[];
  notes: string[];
}
