// Reservation shapes shared by the API and the web app (Phase 6.3). Reservations belong to one location; dates are
// "YYYY-MM-DD" (nights run from the check-in date up to, not including, the check-out date), times are "HH:mm" in the
// hotel's local time, and money is a decimal string such as "3500.00" in the location's currency.

// Reservation states, mirrored from the database enum ReservationStatus.
export const RESERVATION_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

// Display labels for reservation states.
export const RESERVATION_STATUS_LABELS: Readonly<Record<ReservationStatus, string>> = {
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Checked in',
  CHECKED_OUT: 'Checked out',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
};

// Payment methods, mirrored from the database enum PaymentMethod.
export const PAYMENT_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER', 'UPI', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// Display labels for payment methods.
export const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  CASH: 'Cash',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank transfer',
  UPI: 'UPI',
  OTHER: 'Other',
};

// Where a booking came from (free text is not allowed, so reports stay consistent).
export const BOOKING_SOURCES = ['WALK_IN', 'PHONE', 'EMAIL', 'WEBSITE', 'TRAVEL_AGENT', 'OTA', 'CORPORATE', 'OTHER'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

// Display labels for booking sources.
export const BOOKING_SOURCE_LABELS: Readonly<Record<BookingSource, string>> = {
  WALK_IN: 'Walk-in',
  PHONE: 'Phone',
  EMAIL: 'Email',
  WEBSITE: 'Website',
  TRAVEL_AGENT: 'Travel agent',
  OTA: 'Online travel agency',
  CORPORATE: 'Corporate',
  OTHER: 'Other',
};

// Group reservations (owner request 2026-12-24): a separate booking for corporate bookings, tour groups, weddings, events,
// and family groups, with two or more rooms; a single reservation holds one room.
export const GROUP_TYPES = ['CORPORATE', 'TOUR', 'WEDDING', 'EVENT', 'FAMILY', 'OTHER'] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

// Display labels for group types.
export const GROUP_TYPE_LABELS: Readonly<Record<GroupType, string>> = {
  CORPORATE: 'Corporate',
  TOUR: 'Tour group',
  WEDDING: 'Wedding',
  EVENT: 'Event',
  FAMILY: 'Family',
  OTHER: 'Other',
};

// Limits of the group details.
export const GROUP_LIMITS = { nameMax: 120, companyMax: 120, minRooms: 2 } as const;

// The group details of a group reservation.
export interface ReservationGroup {
  name: string;
  type: GroupType;
  /** Company or organisation, when given. */
  company: string | null;
}

// Who the guest came through (owner request 2026-12-18, chosen at check-in): direct, a travel agency or booking channel,
// an agent or guide, or a company. Separate from the booking source (walk-ins keep the source "Walk-in").
export const GUEST_TYPES = ['DIRECT', 'TRAVEL_AGENCY', 'AGENT', 'COMPANY'] as const;
export type GuestType = (typeof GUEST_TYPES)[number];

// Display labels for guest types.
export const GUEST_TYPE_LABELS: Readonly<Record<GuestType, string>> = {
  DIRECT: 'Direct',
  TRAVEL_AGENCY: 'Travel agency (booking channel)',
  AGENT: 'Agent (guide)',
  COMPANY: 'Company guest',
};

// The label of the optional name entered with each guest type other than Direct.
export const GUEST_TYPE_NAME_LABELS: Readonly<Record<Exclude<GuestType, 'DIRECT'>, string>> = {
  TRAVEL_AGENCY: 'Agency or channel name',
  AGENT: 'Agent or guide name',
  COMPANY: 'Company name',
};

// How much of the estimated amount advances cover. "COVERED" never means the final bill is paid: the bill is settled at
// checkout (Phase 6.6), when extra charges may be added.
export type AdvanceStatus = 'NONE' | 'PARTIAL' | 'COVERED';

// Display labels for advance states.
export const ADVANCE_STATUS_LABELS: Readonly<Record<AdvanceStatus, string>> = {
  NONE: 'No advance',
  PARTIAL: 'Partial advance',
  COVERED: 'Estimate covered',
};

// Limits for a booking.
export const RESERVATION_LIMITS = {
  /** Longest stay in nights. */
  maxNights: 90,
  /** How far ahead a booking may start, in days. */
  maxDaysAhead: 730,
  /** Most rooms in one reservation. */
  maxRooms: 10,
  maxAdults: 50,
  maxChildren: 50,
} as const;

// Estimated money for a booking (room nights and extra beds; tax at the location's rate). Final bills come at checkout.
export interface ReservationEstimate {
  currencyCode: string;
  nights: number;
  roomCharges: string;
  extraBedCharges: string;
  /** Group check-in discount on the room charges (owner request 2026-11-29); "0.00" when none. */
  discount?: string;
  subtotal: string;
  taxRatePercent: string;
  tax: string;
  total: string;
  /** Sum of advance payments (minus any reversals). */
  paid: string;
  /** total - paid, never below 0. */
  outstanding: string;
  advanceStatus: AdvanceStatus;
}

// One row of the reservation list.
export interface ReservationListItem {
  id: string;
  reservationNumber: string;
  status: ReservationStatus;
  guest: { id: string; fullName: string; phone: string | null };
  rooms: {
    roomNumber: string;
    roomTypeName: string;
    /** Extra beds the room takes at most. */
    maxExtraBeds: number;
    /** The room's stay once checked in, with the extra beds in the room now and the price for adding more. */
    stay: { id: string; status: 'IN_HOUSE' | 'CHECKED_OUT'; extraBeds: number; extraBedRate: string; grcNumber: string | null } | null;
  }[];
  checkInDate: string;
  checkOutDate: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  adults: number;
  children: number;
  source: BookingSource | null;
  /** Who the guest came through (chosen at check-in, owner request 2026-12-18); null on older bookings. */
  guestType: GuestType | null;
  /** The agency, agent, or company name, when given. */
  guestTypeName: string | null;
  /** Group details of a group reservation (owner request 2026-12-24); null for a single reservation. */
  group: ReservationGroup | null;
  estimate: ReservationEstimate;
  createdAt: string;
  /** An hourly booking (owner request 2026-12-10): its hours and exact start and end; null for a nightly booking. */
  hourly: ReservationHourly | null;
}

// The hours of an hourly booking, with the agreed prices (first 3 hours, each further hour).
export interface ReservationHourly {
  hours: number;
  startAt: string;
  endAt: string;
  baseRate: string;
  extraRate: string;
}

// One booked room with its agreed rates.
export interface ReservationRoomDetail {
  id: string;
  roomId: string;
  roomNumber: string;
  floorName: string | null;
  roomTypeId: string;
  roomTypeName: string;
  capacity: number;
  maxExtraBeds: number;
  extraBeds: number;
  /** The room's actual (standard) rate today; the agreed nightlyRate may differ. */
  standardRate: string;
  nightlyRate: string;
  extraBedRate: string;
  rateOverridden: boolean;
  rateOverrideReason: string | null;
  /** Given free of charge at check-in (owner request 2026-12-18): room and extra beds at 0. */
  complimentary: boolean;
  /** nights x nightlyRate + nights x extraBeds x extraBedRate. */
  amount: string;
  status: string;
  /** The in-house or finished stay of this room, once checked in (Phase 6.5). */
  stay: {
    id: string;
    status: 'IN_HOUSE' | 'CHECKED_OUT';
    checkedInAt: string;
    checkedOutAt: string | null;
    grcNumber: string | null;
    /** Extra beds in the room now: those given at check-in plus those added during the stay. */
    extraBeds: number;
    /** Price per bed and night for beds added now (the agreed extra-bed rate, or the room's current one). */
    extraBedRate: string;
    /** The room's bill, once checked out (Phase 6.6). */
    bill: { id: string; billNumber: string | null; total: string; balance: string } | null;
  } | null;
}

// One advance payment entry.
export interface ReservationPayment {
  id: string;
  /** PAYMENT received, REVERSAL of a payment recorded by mistake, or REFUND given back (owner request 2026-12-02). */
  entryType: PaymentEntryType;
  /** A PAYMENT that has been reversed. */
  reversed: boolean;
  /** How much of a PAYMENT can still be refunded: the part not applied to a bill and not refunded yet ("0.00" otherwise). */
  refundable: string;
  /** A REFUND of an advance: the payment it gives back. */
  refundsPaymentId: string | null;
  method: PaymentMethod;
  amount: string;
  currencyCode: string;
  reference: string | null;
  notes: string | null;
  receivedAt: string;
  recordedBy: { id: string; name: string };
}

// One entry of a reservation's change history (from the audit log; field names only, no personal values).
export interface ReservationHistoryEntry {
  action: string;
  at: string;
  by: string | null;
  details: string[];
}

// The full reservation.
export interface ReservationDetail extends Omit<ReservationListItem, 'rooms'> {
  location: { id: string; name: string; code: string; timezone: string };
  guest: { id: string; fullName: string; phone: string | null; email: string | null };
  rooms: ReservationRoomDetail[];
  notes: string | null;
  payments: ReservationPayment[];
  createdBy: { id: string; name: string };
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  cancelledBy: { id: string; name: string } | null;
  history: ReservationHistoryEntry[];
  /** Which actions the current user may take right now (also enforced by the API). */
  allowed: { edit: boolean; cancel: boolean; noShow: boolean; recordPayment: boolean; overrideRate: boolean; checkIn: boolean; releaseRooms: boolean; reversePayments: boolean; refundPayments: boolean };
}

// The kinds of payment entries (owner request 2026-12-02: refunds and reversals).
export type PaymentEntryType = 'PAYMENT' | 'REVERSAL' | 'REFUND';
export const PAYMENT_ENTRY_TYPE_LABELS: Record<PaymentEntryType, string> = { PAYMENT: 'Payment', REVERSAL: 'Reversal', REFUND: 'Refund' };

// Operational, occupancy, and housekeeping states of a room, mirrored from the database enums.
export type RoomOperationalState = 'ACTIVE' | 'OUT_OF_SERVICE' | 'INACTIVE';
export type RoomOccupancyState = 'VACANT' | 'OCCUPIED';
export type RoomHousekeepingState = 'CLEAN' | 'DIRTY' | 'CLEANING';

// Estimated charges for one room over the searched stay, before tax-inclusive rounding by the server at booking time.
export interface AvailabilityStayEstimate {
  /** Extra beds counted in this estimate: the beds the searched guests need in this room (0 when none were given). */
  extraBeds: number;
  roomCharges: string;
  extraBedCharges: string;
  subtotal: string;
  tax: string;
  total: string;
}

// One room in the availability check for a date range (Phase 6.3, extended in Phase 6.4). Holds room and price
// details only, never guest names or contact details; a blocking reservation is named by its number alone.
export interface AvailabilityRoom {
  id: string;
  roomNumber: string;
  floorId: string | null;
  floorName: string | null;
  roomTypeId: string;
  roomTypeName: string;
  /** Guests the room sleeps without extra beds. */
  capacity: number;
  maxExtraBeds: number;
  standardRate: string;
  extraBedRate: string;
  /** Nightly rate that applies to the searched dates (the standard rate; seasonal rates are not part of Version 1). */
  applicableRate: string;
  operationalStatus: RoomOperationalState;
  occupancyStatus: RoomOccupancyState;
  housekeepingStatus: RoomHousekeepingState;
  available: boolean;
  /** Why the room cannot be booked, when it is not available. */
  reason: string | null;
  /** Extra beds the searched guests would need in this room alone (0 when no guest count was given). */
  extraBedsNeeded: number;
  estimate: AvailabilityStayEstimate;
  /** The room's hourly prices (its own or its room type's), or null when it is not sold by the hour (owner request 2026-12-10). */
  hourlyRates: { baseRate: string; extraRate: string } | null;
  /** Facts that do not block the booking, for example "Needs cleaning" or a same-day departure time. */
  notices: string[];
}

// Floors and room types of the searched location, for the filter dropdowns (independent of the filters applied).
export interface AvailabilityFacets {
  floors: { id: string; name: string }[];
  roomTypes: { id: string; name: string }[];
}

// Availability for a date range in one location.
export interface RoomAvailability {
  checkInDate: string;
  checkOutDate: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  nights: number;
  /** An hourly search: the exact hours searched; the estimates are for those hours. */
  hourly: { startAt: string; endAt: string; hours: number } | null;
  location: { id: string; name: string; timezone: string };
  /** Today's date at the hotel, in its own time zone. */
  today: string;
  currencyCode: string;
  taxRatePercent: string;
  rooms: AvailabilityRoom[];
  /** Rooms matching the filters, and how many of them are available. */
  counts: { matching: number; available: number };
  facets: AvailabilityFacets;
}
