// Conference halls and their bookings (owner request 2026-11-27): halls per location with seats and rates, and bookings
// of one hall on one day from a start to an end time (hotel time). Billing is its own: amount (before tax) + tax at the
// location's rate = total; paid and balance. Amounts are strings with 2 decimals, never floats.

// How the price of a booking is worked out.
export const HALL_RATE_TYPES = ['HOURLY', 'HALF_DAY', 'FULL_DAY'] as const;
export type HallRateType = (typeof HALL_RATE_TYPES)[number];
export const HALL_RATE_TYPE_LABELS: Readonly<Record<HallRateType, string>> = { HOURLY: 'Hourly', HALF_DAY: 'Half day', FULL_DAY: 'Full day' };

// The usual times a half-day or full-day booking starts with in the form (they can be changed).
export const HALL_DEFAULT_TIMES: Readonly<Record<HallRateType, { start: string; end: string }>> = {
  HOURLY: { start: '10:00', end: '12:00' },
  HALF_DAY: { start: '09:00', end: '13:00' },
  FULL_DAY: { start: '09:00', end: '18:00' },
};

// States of a booking.
export const HALL_BOOKING_STATUSES = ['CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;
export type HallBookingStatus = (typeof HALL_BOOKING_STATUSES)[number];
export const HALL_BOOKING_STATUS_LABELS: Readonly<Record<HallBookingStatus, string>> = { CONFIRMED: 'Confirmed', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };

// Most seats a hall can have.
export const HALL_MAX_CAPACITY = 5000;

// One conference hall.
export interface ConferenceHallView {
  id: string;
  name: string;
  capacity: number;
  hourlyRate: string;
  halfDayRate: string;
  fullDayRate: string;
  notes: string | null;
  isActive: boolean;
  /** Bookings that are not cancelled and have not ended yet. */
  upcomingBookings: number;
  createdAt: string;
  updatedAt: string;
}

// One booking of a hall.
export interface HallBookingView {
  id: string;
  /** "CH-0001". */
  bookingNumber: string;
  status: HallBookingStatus;
  hallId: string;
  hallName: string;
  hallCapacity: number;
  /** YYYY-MM-DD, hotel date. */
  date: string;
  startTime: string;
  endTime: string;
  rateType: HallRateType;
  guestName: string;
  companyName: string | null;
  phone: string;
  attendees: number;
  purpose: string | null;
  amount: string;
  taxRatePercent: string;
  taxAmount: string;
  total: string;
  paidAmount: string;
  balance: string;
  notes: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

// A booking with what the printed hall bill needs.
export interface HallBookingDetail extends HallBookingView {
  currencyCode: string;
  property: { businessName: string; locationName: string; address: string | null; phone: string | null; taxNumber: string | null; timezone: string; /** When the business logo last changed; null when there is none. */ logoUpdatedAt: string | null };
}

// What the booking form needs to show the tax and total before saving: the location's tax rate, currency, and today.
export interface HallPricing {
  taxRatePercent: string;
  currencyCode: string;
  /** Today at the hotel (YYYY-MM-DD). */
  today: string;
}

// The bookings list (filtered on the server, paged in the browser).
export interface HallBookingList {
  items: HallBookingView[];
  /** True when more bookings matched than were returned; narrow the dates to see them all. */
  truncated: boolean;
}

// Formats a booking number for display.
export function formatHallBookingNumber(value: number): string {
  return `CH-${String(value).padStart(4, '0')}`;
}

// Minutes from midnight of an "HH:mm" time.
export function hallTimeMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

// Hours between two "HH:mm" times on the same day (0 when the end is not later).
export function hallHours(start: string, end: string): number {
  return Math.max(0, hallTimeMinutes(end) - hallTimeMinutes(start)) / 60;
}

// The suggested amount (before tax) for a hall: hours × hourly rate, or the half-day or full-day rate. Rounded to 2 decimals.
export function suggestedHallAmount(hall: Pick<ConferenceHallView, 'hourlyRate' | 'halfDayRate' | 'fullDayRate'>, rateType: HallRateType, start: string, end: string): string {
  if (rateType === 'HALF_DAY') return Number(hall.halfDayRate).toFixed(2);
  if (rateType === 'FULL_DAY') return Number(hall.fullDayRate).toFixed(2);
  return (Math.round(Number(hall.hourlyRate) * hallHours(start, end) * 100) / 100).toFixed(2);
}
