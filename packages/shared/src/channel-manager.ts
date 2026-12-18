// Channel Manager (owner request 2026-12-18): one central room inventory shared by the front desk, the hotel website, and
// connected OTAs. Every booking, from any channel, holds its physical room in reservation_rooms, where a database
// exclusion constraint forbids two active bookings of one room on the same night. Rooms are allocated to a sales pool:
// online channels sell only ONLINE rooms; the front desk may book any free room. Moving a room between pools never
// changes or cancels a booking.

/** A room's sales pool. */
export const ROOM_SALES_POOLS = ['ONLINE', 'DIRECT'] as const;
export type RoomSalesPool = (typeof ROOM_SALES_POOLS)[number];
export const ROOM_SALES_POOL_LABELS: Record<RoomSalesPool, string> = { ONLINE: 'Online', DIRECT: 'Direct' };

/** Kinds of booking channel. */
export const BOOKING_CHANNEL_KINDS = ['WEBSITE', 'BOOKING_COM', 'EXPEDIA', 'AGODA', 'AIRBNB', 'MAKEMYTRIP', 'GOIBIBO', 'OTHER'] as const;
export type BookingChannelKind = (typeof BOOKING_CHANNEL_KINDS)[number];
export const BOOKING_CHANNEL_KIND_LABELS: Record<BookingChannelKind, string> = {
  WEBSITE: 'Hotel website',
  BOOKING_COM: 'Booking.com',
  EXPEDIA: 'Expedia',
  AGODA: 'Agoda',
  AIRBNB: 'Airbnb',
  MAKEMYTRIP: 'MakeMyTrip',
  GOIBIBO: 'Goibibo',
  OTHER: 'Other channel',
};

/** What a room is doing on the chosen night, as the Channel Manager shows it. */
export const CHANNEL_ROOM_STATES = ['AVAILABLE', 'BOOKED', 'OCCUPIED', 'CLEANING', 'MAINTENANCE', 'INACTIVE'] as const;
export type ChannelRoomState = (typeof CHANNEL_ROOM_STATES)[number];
export const CHANNEL_ROOM_STATE_LABELS: Record<ChannelRoomState, string> = {
  AVAILABLE: 'Available',
  BOOKED: 'Booked',
  OCCUPIED: 'Occupied',
  CLEANING: 'Cleaning',
  MAINTENANCE: 'Maintenance',
  INACTIVE: 'Inactive',
};

/** Limits of the Channel Manager. */
export const CHANNEL_LIMITS = {
  /** Days ahead availability is sent to channels. */
  syncDays: 365,
  /** Rooms one channel booking may hold. */
  roomsPerBooking: 10,
  /** Tries of one availability push before it is marked failed (it can be retried by hand). */
  maxSyncAttempts: 6,
  /** Room types a channel can map. */
  mappingsMax: 100,
} as const;

/** The header carrying the HMAC-SHA256 signature of a webhook or availability push: "sha256=<hex>". */
export const CHANNEL_SIGNATURE_HEADER = 'x-cloudmyhotel-signature';

/** Event types a channel sends to the webhook. */
export const CHANNEL_EVENT_TYPES = ['booking.created', 'booking.modified', 'booking.cancelled'] as const;
export type ChannelEventType = (typeof CHANNEL_EVENT_TYPES)[number];

/** One room of the location as the Channel Manager shows it for a night. */
export interface ChannelRoom {
  id: string;
  roomNumber: string;
  roomTypeId: string;
  roomTypeName: string;
  floorName: string | null;
  salesPool: RoomSalesPool;
  state: ChannelRoomState;
  /** The booking holding the room that night, if any. */
  booking: {
    reservationId: string;
    reservationNumber: string;
    guestName: string;
    checkInDate: string;
    checkOutDate: string;
    /** "Front desk", the channel's name, or the source typed at booking. */
    source: string;
    online: boolean;
  } | null;
}

/** Counts of one pool for the night. */
export interface ChannelPoolCounts {
  total: number;
  available: number;
  booked: number;
  occupied: number;
  cleaning: number;
  maintenance: number;
  inactive: number;
}

/** The Channel Manager dashboard for one night. */
export interface ChannelOverview {
  date: string;
  today: string;
  location: { id: string; name: string };
  totalRooms: number;
  online: ChannelPoolCounts;
  direct: ChannelPoolCounts;
  rooms: ChannelRoom[];
  channels: { active: number; failedSyncs: number; pendingSyncs: number };
}

/** Rooms sellable online per room type and night (what channels are sent). */
export interface OnlineAvailability {
  fromDate: string;
  toDate: string;
  roomTypes: { roomTypeId: string; roomTypeName: string; onlineRooms: number; nights: { date: string; available: number }[] }[];
}

/** A booking channel as staff see it (the secret is never returned, except once on create or rotate). */
export interface BookingChannelView {
  id: string;
  name: string;
  kind: BookingChannelKind;
  isActive: boolean;
  availabilityUrl: string | null;
  roomTypeMappings: { roomTypeId: string; code: string }[];
  webhookPath: string;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  bookings: number;
  createdAt: string;
}

/** A channel with its secret, returned once when created or when the secret is replaced. */
export interface BookingChannelWithSecret extends BookingChannelView {
  secret: string;
}

/** One booking received from a channel. */
export interface ChannelBookingRow {
  id: string;
  channelName: string;
  externalBookingId: string;
  status: 'CONFIRMED' | 'CANCELLED';
  reservationId: string;
  reservationNumber: string;
  reservationStatus: string;
  guestName: string;
  checkInDate: string;
  checkOutDate: string;
  rooms: string[];
  createdAt: string;
}

/** One webhook event received from a channel. */
export interface ChannelEventRow {
  id: string;
  channelName: string;
  eventId: string;
  eventType: string;
  externalBookingId: string | null;
  result: 'ACCEPTED' | 'DUPLICATE' | 'REJECTED' | 'FAILED';
  message: string | null;
  receivedAt: string;
}

/** One availability push to a channel. */
export interface ChannelSyncJobRow {
  id: string;
  channelName: string;
  fromDate: string;
  toDate: string;
  status: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  attempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  createdAt: string;
  completedAt: string | null;
}

/** One attempt of an availability push. */
export interface ChannelSyncLogRow {
  id: string;
  channelName: string;
  jobId: string;
  attempt: number;
  ok: boolean;
  httpStatus: number | null;
  message: string;
  durationMs: number;
  createdAt: string;
}

/** The answer to a channel's webhook call. */
export interface ChannelWebhookResult {
  result: 'ACCEPTED' | 'DUPLICATE' | 'REJECTED' | 'FAILED';
  message: string;
  reservationNumber: string | null;
  rooms: string[];
}

/** Room types and free rooms for the hotel website's booking form. */
export interface PublicBookingAvailability {
  hotelName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  currencyCode: string;
  roomTypes: { roomTypeId: string; name: string; description: string | null; capacity: number; nightlyRate: string; available: number }[];
}
