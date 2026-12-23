// Response shapes for floors, room types, rooms, the room status board, and the business dashboard.
// Money values are decimal strings and dates are ISO strings, exactly as they arrive in JSON.
import type { RoomSalesPool } from './channel-manager.js';
import type { BookingSource } from './reservations.js';

// Room states, mirrored from the database enums (kept separate from each other on purpose).
export type RoomOperationalStatus = 'ACTIVE' | 'OUT_OF_SERVICE' | 'INACTIVE';
export type RoomOccupancyStatus = 'VACANT' | 'OCCUPIED';
export type RoomHousekeepingStatus = 'CLEAN' | 'DIRTY' | 'CLEANING';

// The single status the status board shows for a room, derived from the three separate states and today's bookings.
export const ROOM_BOARD_STATUSES = ['AVAILABLE', 'RESERVED', 'OCCUPIED', 'NEEDS_CLEANING', 'OUT_OF_SERVICE', 'INACTIVE'] as const;
export type RoomBoardStatus = (typeof ROOM_BOARD_STATUSES)[number];

// One floor of a location.
export interface FloorDetail {
  id: string;
  locationId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  roomCount: number;
  updatedAt: string;
}

// AC or Non-AC, and the bed, of a room type (owner request 2026-12-22 "add ac/non-ac and bed type in room management").
export const ROOM_COOLINGS = ['AC', 'NON_AC'] as const;
export type RoomCooling = (typeof ROOM_COOLINGS)[number];
export const ROOM_COOLING_LABELS: Readonly<Record<RoomCooling, string>> = { AC: 'AC', NON_AC: 'Non-AC' };
export const ROOM_BED_TYPES = ['SINGLE', 'DOUBLE', 'QUEEN', 'KING', 'TWIN'] as const;
export type RoomBedType = (typeof ROOM_BED_TYPES)[number];
export const ROOM_BED_TYPE_LABELS: Readonly<Record<RoomBedType, string>> = { SINGLE: 'Single bed', DOUBLE: 'Double bed', QUEEN: 'Queen bed', KING: 'King bed', TWIN: 'Twin beds' };

// "AC · King bed" for a room type, leaving out what is not set ('' when neither is).
export function roomFeaturesText(type: { cooling?: RoomCooling | null; bedType?: RoomBedType | null }): string {
  return [type.cooling ? ROOM_COOLING_LABELS[type.cooling] : null, type.bedType ? ROOM_BED_TYPE_LABELS[type.bedType] : null].filter(Boolean).join(' · ');
}

// One room type of a location, with default values for new rooms.
export interface RoomTypeDetail {
  id: string;
  locationId: string;
  name: string;
  description: string | null;
  defaultCapacity: number;
  defaultStandardRate: string;
  defaultExtraBedRate: string;
  /** Hourly booking (owner request 2026-12-10): price of the first 3 hours and of each further hour; null = not sold by the hour. */
  hourlyBaseRate: string | null;
  hourlyExtraRate: string | null;
  /** AC or Non-AC, and the bed; null until set (owner request 2026-12-22). */
  cooling: RoomCooling | null;
  bedType: RoomBedType | null;
  isActive: boolean;
  roomCount: number;
  updatedAt: string;
}

// One room with its setup values and its three separate states.
export interface RoomDetail {
  id: string;
  locationId: string;
  roomNumber: string;
  floor: { id: string; name: string } | null;
  roomType: { id: string; name: string };
  capacity: number;
  maxExtraBeds: number;
  standardRate: string;
  extraBedRate: string;
  /** This room's own hourly prices; null = the room type's (owner request 2026-12-10). */
  hourlyBaseRate: string | null;
  hourlyExtraRate: string | null;
  operationalStatus: RoomOperationalStatus;
  occupancyStatus: RoomOccupancyStatus;
  housekeepingStatus: RoomHousekeepingStatus;
  notes: string | null;
  updatedAt: string;
}

// One row of the room status board.
export interface RoomBoardRow {
  id: string;
  roomNumber: string;
  floor: { id: string; name: string; sortOrder: number } | null;
  roomType: { id: string; name: string; cooling: RoomCooling | null; bedType: RoomBedType | null };
  boardStatus: RoomBoardStatus;
  /** Channel Manager allocation (owner request 2026-12-18): ONLINE rooms are also sold by the website and OTAs while free. */
  salesPool: RoomSalesPool;
  operationalStatus: RoomOperationalStatus;
  occupancyStatus: RoomOccupancyStatus;
  housekeepingStatus: RoomHousekeepingStatus;
  /** Booking covering today, or the guest in house (also an overdue one): guest and dates. */
  currentReservation: {
    reservationNumber: string;
    guestName: string;
    status: string;
    startDate: string;
    endDate: string;
    /** Room Dashboard additions. */
    reservationId: string;
    reservationRoomId: string;
    guestId: string;
    checkInTime: string | null;
    /** The reservation's expected departure time, or the property's standard check-out time. */
    checkOutTime: string;
    arrivingToday: boolean;
    roomsInReservation: number;
    /** This room's agreed (given) rate per night, and how the booking came in (Classic room cards, owner request 2026-11-20). */
    nightlyRate: string;
    source: BookingSource | null;
  } | null;
  /** Departure date of the booking covering today, if any. */
  expectedCheckOut: string | null;
  /** The in-house stay of an occupied room (never ID details). */
  stay: {
    id: string;
    grcNumber: string | null;
    checkedInAt: string;
    expectedCheckOutDate: string;
    overdue: boolean;
    adults: number;
    children: number;
    /** Extra beds in the room now (given at check-in plus added later), the most the room takes, and the price per bed and night. */
    extraBeds: number;
    maxExtraBeds: number;
    extraBedRate: string;
  } | null;
  /** The reservation's estimated charges, payments so far, and what is outstanding (worked out by the server). */
  money: { currencyCode: string; total: string; paid: string; outstanding: string } | null;
  /** The open housekeeping task of a room that needs cleaning. */
  housekeeping: { taskId: string; source: 'CHECKOUT' | 'MANUAL'; status: string; createdAt: string; notes: string | null; assignedStaffName: string | null } | null;
  /** The room's own notes (for example why it is out of service). */
  notes: string | null;
}

// The whole status board: the location's "today", the rows, and a count per board status.
export interface RoomStatusBoard {
  date: string;
  /** The location's time zone (Room Dashboard), for showing check-in times in hotel time. */
  timezone: string;
  rows: RoomBoardRow[];
  counts: Record<RoomBoardStatus, number>;
}

// Counts for the business dashboard, scoped to the user's business and active location.
export interface BusinessDashboard {
  location: { id: string; name: string; timezone: string };
  date: string;
  rooms: { total: number; available: number; occupied: number; needsCleaning: number; outOfService: number };
  arrivalsToday: number;
  departuresToday: number;
  currentReservations: number;
  pendingHousekeepingTasks: number;
}

// The active location's details as a business Admin sees and edits them in Settings (owner request 2026-11-24). The code,
// time zone, and currency are shown for reference only; they, the status, and the attendance area stay with the Super Admin.
export interface BusinessLocationSettings {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  currencyCode: string;
  // Decimal string, for example "12.00".
  taxRatePercent: string;
  // Tax registration number (for example a GSTIN), printed on bills; null = not printed.
  taxNumber: string | null;
  standardCheckInTime: string;
  standardCheckOutTime: string;
  /** Fixed times, or 24-hour check-in from the guest's arrival, with its grace minutes and full-day limit (owner request 2026-12-10). */
  stayTimingPolicy: import('./stay-timing.js').StayTimingPolicy;
  overstayGraceMinutes: number;
  overstayFullDayAfterHours: number;
  requireIdDocumentUpload: boolean;
  // Google review page, added to the bill's WhatsApp message (owner request 2026-11-28); null = left out.
  googleReviewUrl: string | null;
  /** The attendance area and rules, set by the Super Admin and, since owner request 2026-12-13, the business Admin too. */
  attendanceLatitude: string | null;
  attendanceLongitude: string | null;
  attendanceRadiusMeters: number | null;
  attendanceEnabled: boolean;
  attendanceShiftStart: string | null;
  attendanceLateGraceMinutes: number;
  attendanceCheckInFrom: string | null;
  attendanceCheckInUntil: string | null;
  attendanceCheckOutPolicy: 'INSIDE_AREA' | 'ANY_LOCATION';
  attendancePhotoRetentionDays: number | null;
  updatedAt: string;
}

// The fields a business Admin may change (everything else is refused by the API).
export const BUSINESS_LOCATION_EDITABLE_FIELDS = [
  'name',
  'address',
  'phone',
  'taxRatePercent',
  'taxNumber',
  'standardCheckInTime',
  'standardCheckOutTime',
  'stayTimingPolicy',
  'overstayGraceMinutes',
  'overstayFullDayAfterHours',
  'requireIdDocumentUpload',
  'googleReviewUrl',
  // The attendance area and rules (owner request 2026-12-13 "add super admin location setting same fields in business admin").
  'attendanceLatitude',
  'attendanceLongitude',
  'attendanceRadiusMeters',
  'attendanceEnabled',
  'attendanceShiftStart',
  'attendanceLateGraceMinutes',
  'attendanceCheckInFrom',
  'attendanceCheckInUntil',
  'attendanceCheckOutPolicy',
  'attendancePhotoRetentionDays',
] as const;
