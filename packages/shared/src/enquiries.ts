// Customer enquiries (owner request 2026-11-30: "Add an Enquiry menu to enter customer enquiry details. After 3 days, show
// a notification/reminder, and allow staff to click the notification to send a WhatsApp message to the customer").
// Staff record an enquiry for the active location with a "remind on" date (3 days after the enquiry unless changed).
// From that date the enquiry is shown in the header's reminder bell; following it up on WhatsApp (staff send the
// prepared message themselves through WhatsApp's click-to-chat link) records the follow-up and clears the reminder.

export const ENQUIRY_REMINDER_DAYS = 3;

export const ENQUIRY_SOURCES = ['PHONE', 'WALK_IN', 'WHATSAPP', 'EMAIL', 'WEBSITE', 'AGENT', 'OTHER'] as const;
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];
export const ENQUIRY_SOURCE_LABELS: Record<EnquirySource, string> = {
  PHONE: 'Phone call',
  WALK_IN: 'Walk-in',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'Email',
  WEBSITE: 'Website',
  AGENT: 'Travel agent',
  OTHER: 'Other',
};

// Open: waiting; Followed up: contacted after the enquiry; Booked: became a booking; Closed: not going ahead.
export const ENQUIRY_STATUSES = ['OPEN', 'FOLLOWED_UP', 'BOOKED', 'CLOSED'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const ENQUIRY_STATUS_LABELS: Record<EnquiryStatus, string> = { OPEN: 'Open', FOLLOWED_UP: 'Followed up', BOOKED: 'Booked', CLOSED: 'Closed' };
// Statuses that still get reminders.
export const ENQUIRY_ACTIVE_STATUSES: readonly EnquiryStatus[] = ['OPEN', 'FOLLOWED_UP'];

// Adds days to a "YYYY-MM-DD" date.
export function addEnquiryDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// The reminder is due on and after its date while the enquiry is still active.
export function enquiryReminderDue(status: EnquiryStatus, remindOn: string | null, today: string): boolean {
  return ENQUIRY_ACTIVE_STATUSES.includes(status) && remindOn !== null && remindOn <= today;
}

// One enquiry.
export interface EnquiryView {
  id: string;
  customerName: string;
  phone: string;
  email: string | null;
  source: EnquirySource;
  checkInDate: string | null;
  checkOutDate: string | null;
  rooms: number | null;
  adults: number | null;
  children: number | null;
  roomType: { id: string; name: string } | null;
  /** The room types asked for, each with rooms and a nightly rate (owner request 2026-12-01). Empty for enquiries saved
   *  before then, which have only roomType and rooms. */
  roomLines: EnquiryRoomLine[];
  /** What the customer asked for. */
  requirement: string | null;
  /** Amount quoted to the customer, "4500.00", or null. */
  quotedAmount: string | null;
  status: EnquiryStatus;
  /** Reminder date ("YYYY-MM-DD"), or null when no reminder is set. */
  remindOn: string | null;
  reminderDue: boolean;
  followUpCount: number;
  lastFollowUpAt: string | null;
  lastFollowUpBy: string | null;
  createdBy: string;
  createdAt: string;
  /** The enquiry's day at the hotel ("YYYY-MM-DD"). */
  enquiryDate: string;
}

// The enquiry list with its counters (counters cover the whole location).
export interface EnquiryList {
  items: EnquiryView[];
  total: number;
  page: number;
  pageSize: number;
  counts: { open: number; due: number; followedUp: number; booked: number; closed: number };
  currencyCode: string;
  /** For the WhatsApp follow-up message. */
  hotelName: string;
  hotelPhone: string | null;
}

// The header's reminders: enquiries due for a follow-up, with what the WhatsApp message needs.
export interface EnquiryReminders {
  items: EnquiryView[];
  total: number;
  hotelName: string;
  hotelPhone: string | null;
  currencyCode: string;
}

// A room type the enquiry form offers.
export interface EnquiryRoomTypeOption {
  id: string;
  name: string;
  /** The room type's nightly rate ("3000.00"), offered as the rate of a new room line. */
  standardRate: string;
}

// One room type of an enquiry: how many rooms, at what nightly rate (owner request 2026-12-01).
export interface EnquiryRoomLine {
  roomTypeId: string;
  roomTypeName: string;
  rooms: number;
  /** Nightly rate per room, "3000.00". */
  rate: string;
}

// Most room types one enquiry can list.
export const ENQUIRY_ROOM_LINES_MAX = 20;

// Nights between the check-in and check-out dates ("YYYY-MM-DD"); 1 when the dates are missing or not in order.
export function enquiryNights(checkInDate: string | null | undefined, checkOutDate: string | null | undefined): number {
  if (!checkInDate || !checkOutDate) return 1;
  const nights = Math.round((Date.parse(`${checkOutDate}T00:00:00Z`) - Date.parse(`${checkInDate}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(nights) && nights > 0 ? nights : 1;
}

// One line's amount in paise/cents: rooms × nightly rate × nights (0 for an unreadable rate).
export function enquiryLineCents(line: Pick<EnquiryRoomLine, 'rooms' | 'rate'>, nights: number): number {
  const rate = Math.round(Number(line.rate) * 100);
  if (!Number.isFinite(rate) || rate < 0 || !Number.isInteger(line.rooms) || line.rooms < 1) return 0;
  return rate * line.rooms * nights;
}

// The calculated amount of all room lines for the stay, "18000.00" (before tax).
export function enquiryCalculatedAmount(lines: Pick<EnquiryRoomLine, 'rooms' | 'rate'>[], nights: number): string {
  return (lines.reduce((sum, line) => sum + enquiryLineCents(line, nights), 0) / 100).toFixed(2);
}

// "2 × Deluxe, 1 × Suite" (or the single room type of an older enquiry).
export function enquiryRoomsSummary(enquiry: Pick<EnquiryView, 'roomLines' | 'roomType' | 'rooms'>): string | null {
  if ((enquiry.roomLines ?? []).length > 0) return enquiry.roomLines.map((line) => `${line.rooms} × ${line.roomTypeName}`).join(', ');
  if (enquiry.roomType) return enquiry.rooms && enquiry.rooms > 1 ? `${enquiry.rooms} × ${enquiry.roomType.name}` : enquiry.roomType.name;
  return null;
}

// "20 Dec 2026" for a "YYYY-MM-DD" date.
function day(value: string): string {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// An amount in the hotel's currency, "₹9,000.00" (the code itself when the currency is unknown to the browser).
function quotedMoney(amount: string, currencyCode: string): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currencyCode, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount));
  } catch {
    return `${currencyCode} ${Number(amount).toFixed(2)}`;
  }
}

// The follow-up message staff send on WhatsApp (they can read it before sending).
// The quoted amount is included when there is one (owner request 2026-12-01), in the hotel's currency.
export function enquiryFollowUpMessage(enquiry: EnquiryView, hotel: { name: string; phone: string | null; currencyCode?: string }): string {
  const stay =
    enquiry.checkInDate && enquiry.checkOutDate
      ? ` for ${day(enquiry.checkInDate)} to ${day(enquiry.checkOutDate)}`
      : enquiry.checkInDate
        ? ` for ${day(enquiry.checkInDate)}`
        : '';
  const summary = enquiryRoomsSummary(enquiry);
  const room = summary ? ` (${summary})` : enquiry.rooms && enquiry.rooms > 1 ? ` (${enquiry.rooms} rooms)` : '';
  return [
    `Dear ${enquiry.customerName},`,
    '',
    `Thank you for your enquiry with ${hotel.name}${stay}${room}.`,
    ...(enquiry.quotedAmount && Number(enquiry.quotedAmount) > 0 ? [`The amount quoted for your stay is ${quotedMoney(enquiry.quotedAmount, hotel.currencyCode ?? 'INR')}.`] : []),
    'We would be happy to confirm your booking. Rooms are available on a first-come basis, so please reply to this message to reserve your stay or if you have any questions.',
    ...(hotel.phone ? ['', `Call us: ${hotel.phone}`] : []),
    '',
    `Warm regards,`,
    hotel.name,
  ].join('\n');
}
