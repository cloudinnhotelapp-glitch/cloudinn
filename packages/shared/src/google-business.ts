// Google Business Profile integration (owner request 2026-12-11): the types shared by the API and the web app. Every
// value shown comes from Google's official Business Profile APIs (or CloudMyHotel's own copy of what Google returned); nothing
// here is invented. OAuth tokens never appear in any of these types.

// ───────────── Connection and locations ─────────────

export const GOOGLE_CONNECTION_STATUSES = ['ACTIVE', 'NEEDS_RECONNECT', 'DISCONNECTED'] as const;
export type GoogleConnectionStatus = (typeof GOOGLE_CONNECTION_STATUSES)[number];
export const GOOGLE_CONNECTION_STATUS_LABELS: Record<GoogleConnectionStatus, string> = {
  ACTIVE: 'Connected',
  NEEDS_RECONNECT: 'Reconnect needed',
  DISCONNECTED: 'Disconnected',
};

export const GOOGLE_SYNC_STATUSES = ['NEVER', 'OK', 'FAILED', 'RUNNING'] as const;
export type GoogleSyncStatus = (typeof GOOGLE_SYNC_STATUSES)[number];

/** Why a Google request failed, so the web app can say what to do. */
export const GOOGLE_ERROR_CODES = [
  'GOOGLE_NOT_CONFIGURED', // the server has no OAuth client
  'GOOGLE_NOT_CONNECTED', // the business has not connected a Google account
  'GOOGLE_RECONNECT_REQUIRED', // the refresh token was revoked or expired
  'GOOGLE_LOCATION_NOT_MAPPED', // the active CloudMyHotel location has no Google location
  'GOOGLE_ACCESS_NOT_APPROVED', // the Cloud project has no Business Profile API access (quota 0) or the API is not enabled
  'GOOGLE_PERMISSION_DENIED', // the Google account may not manage this location
  'GOOGLE_NOT_FOUND',
  'GOOGLE_INVALID_ARGUMENT', // Google refused the values (its message is shown)
  'GOOGLE_RATE_LIMITED',
  'GOOGLE_UNAVAILABLE',
] as const;
export type GoogleErrorCode = (typeof GOOGLE_ERROR_CODES)[number];

export interface GoogleLocationMapping {
  id: string;
  cloudInnLocation: { id: string; name: string };
  googleAccountName: string;
  /** "locations/{id}" */
  googleLocationName: string;
  title: string;
  placeId: string | null;
  mapsUri: string | null;
  newReviewUri: string | null;
  syncStatus: GoogleSyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  averageRating: number | null;
  totalReviewCount: number | null;
}

export interface GoogleBusinessStatus {
  /** False when the server has no Google OAuth client (GOOGLE_CLIENT_ID / SECRET / REDIRECT_URI). */
  configured: boolean;
  /** True when real-time notifications can be registered (GOOGLE_PUBSUB_TOPIC and the push audience are set). */
  pubsubConfigured: boolean;
  /** True when an embedded Google map can be shown (GOOGLE_MAPS_API_KEY is set). */
  mapsEmbedAvailable: boolean;
  connection: {
    status: GoogleConnectionStatus;
    googleEmail: string | null;
    connectedByName: string | null;
    connectedAt: string;
    lastError: string | null;
    notificationsRegisteredAt: string | null;
  } | null;
  locations: GoogleLocationMapping[];
  /** The mapping of the session's active CloudMyHotel location, if any. */
  activeMapping: GoogleLocationMapping | null;
  unreadNotifications: number;
}

export interface GoogleAccountOption {
  /** "accounts/{id}" */
  name: string;
  accountName: string;
  type: string;
  role: string | null;
}

export interface GoogleAvailableLocation {
  name: string;
  title: string;
  address: string | null;
  placeId: string | null;
  mapsUri: string | null;
  /** The CloudMyHotel location of this business it is mapped to. */
  mappedTo: { cloudInnLocationId: string; name: string } | null;
  /** True when another CloudMyHotel business already uses this Google location (no details are shown). */
  unavailable: boolean;
}

export interface MapGoogleLocationBody {
  cloudInnLocationId: string;
  googleAccountName: string;
  googleLocationName: string;
}

// ───────────── Profile and hours ─────────────

export const GOOGLE_WEEK_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
export type GoogleWeekDay = (typeof GOOGLE_WEEK_DAYS)[number];
export const GOOGLE_WEEK_DAY_LABELS: Record<GoogleWeekDay, string> = { MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday', SUNDAY: 'Sunday' };

/** "HH:MM" 24-hour; "24:00" is allowed as a closing time (open until midnight). */
export interface GoogleTimeRange {
  open: string;
  close: string;
}

export interface GoogleDayHours {
  day: GoogleWeekDay;
  /** Closed all day (no periods). */
  closed: boolean;
  periods: GoogleTimeRange[];
}

export interface GoogleSpecialDay {
  date: string;
  closed: boolean;
  periods: GoogleTimeRange[];
}

export const GOOGLE_OPEN_STATUSES = ['OPEN', 'CLOSED_TEMPORARILY', 'CLOSED_PERMANENTLY'] as const;
export type GoogleOpenStatus = (typeof GOOGLE_OPEN_STATUSES)[number];
export const GOOGLE_OPEN_STATUS_LABELS: Record<GoogleOpenStatus, string> = { OPEN: 'Open', CLOSED_TEMPORARILY: 'Temporarily closed', CLOSED_PERMANENTLY: 'Permanently closed' };

export interface GoogleHours {
  /** Null when Google has no regular hours for the location. */
  regular: GoogleDayHours[] | null;
  special: GoogleSpecialDay[];
  openStatus: GoogleOpenStatus | null;
}

export interface SaveGoogleHoursBody {
  /** Null clears the regular hours on Google. */
  regular: GoogleDayHours[] | null;
  special: GoogleSpecialDay[];
  /** OPEN or CLOSED_TEMPORARILY (a permanent closure is not offered here). */
  openStatus: 'OPEN' | 'CLOSED_TEMPORARILY';
}

export interface GoogleAddress {
  regionCode: string;
  postalCode: string;
  administrativeArea: string;
  locality: string;
  addressLines: string[];
}

export interface GoogleProfile {
  mapping: GoogleLocationMapping;
  title: string;
  primaryCategory: string | null;
  additionalCategories: string[];
  description: string | null;
  address: GoogleAddress | null;
  primaryPhone: string | null;
  additionalPhones: string[];
  websiteUri: string | null;
  hours: GoogleHours;
  openingDate: string | null;
  /** Attributes Google returned, as label → values (shown read-only). */
  attributes: { name: string; values: string[] }[];
  /** Service items Google returned (read-only). */
  services: string[];
  mapsUri: string | null;
  placeId: string | null;
  /** When CloudMyHotel last read the profile from Google. */
  syncedAt: string;
}

/** Fields CloudMyHotel edits through Business Information `locations.patch` (each sent with its own updateMask path). */
export interface UpdateGoogleProfileBody {
  title?: string;
  description?: string | null;
  primaryPhone?: string | null;
  websiteUri?: string | null;
  address?: GoogleAddress;
  openingDate?: string | null;
  /** Ask Google to check the values without changing the listing. */
  validateOnly?: boolean;
}

export const GOOGLE_DESCRIPTION_MAX = 750;
export const GOOGLE_TITLE_MAX = 100;

export interface GoogleMapsView {
  mapping: GoogleLocationMapping;
  address: string | null;
  primaryPhone: string | null;
  websiteUri: string | null;
  mapsUri: string | null;
  placeId: string | null;
  latitude: number | null;
  longitude: number | null;
  /** A Maps Embed API address for the place (null without GOOGLE_MAPS_API_KEY or a place). */
  embedUrl: string | null;
  syncedAt: string | null;
}

// ───────────── Reviews ─────────────

/** Google's limit for an owner reply is 4096 bytes. */
export const GOOGLE_REVIEW_REPLY_MAX_BYTES = 4096;

export const GOOGLE_REVIEW_FILTERS = ['ALL', '5', '4', '3', '2', '1', 'REPLIED', 'NOT_REPLIED'] as const;
export type GoogleReviewFilter = (typeof GOOGLE_REVIEW_FILTERS)[number];
export const GOOGLE_REVIEW_FILTER_LABELS: Record<GoogleReviewFilter, string> = {
  ALL: 'All reviews',
  '5': '5 stars',
  '4': '4 stars',
  '3': '3 stars',
  '2': '2 stars',
  '1': '1 star',
  REPLIED: 'Replied',
  NOT_REPLIED: 'Not replied',
};

export interface GoogleReviewRow {
  id: string;
  reviewerName: string | null;
  reviewerIsAnonymous: boolean;
  rating: number | null;
  comment: string | null;
  createTime: string;
  updateTime: string | null;
  reply: { comment: string; updateTime: string | null; state: string | null } | null;
}

export interface GoogleReviewList {
  items: GoogleReviewRow[];
  page: number;
  pageSize: number;
  total: number;
  /** From Google's reviews.list response (the whole location, not only the reviews CloudMyHotel has copied). */
  averageRating: number | null;
  totalReviewCount: number | null;
  syncedAt: string | null;
}

export interface GoogleReviewHistoryRow {
  id: string;
  action: 'REPLIED' | 'REPLY_UPDATED' | 'REPLY_DELETED';
  comment: string | null;
  userName: string | null;
  createdAt: string;
}

// ───────────── Photos and videos ─────────────

/** CloudMyHotel's photo categories and the Google `locationAssociation.category` each one is sent as. */
export const GOOGLE_PHOTO_CATEGORIES = ['EXTERIOR', 'INTERIOR', 'ROOMS', 'FOOD_AND_DRINK', 'COMMON_AREA', 'TEAMS', 'ADDITIONAL'] as const;
export type GooglePhotoCategory = (typeof GOOGLE_PHOTO_CATEGORIES)[number];
export const GOOGLE_PHOTO_CATEGORY_LABELS: Record<string, string> = {
  EXTERIOR: 'Exterior',
  INTERIOR: 'Interior',
  ROOMS: 'Rooms',
  FOOD_AND_DRINK: 'Food & Dining',
  COMMON_AREA: 'Facilities',
  TEAMS: 'Team',
  ADDITIONAL: 'Other',
  COVER: 'Cover',
  PROFILE: 'Profile',
  LOGO: 'Logo',
  PRODUCT: 'Product',
  AT_WORK: 'At work',
  MENU: 'Menu',
};

export const GOOGLE_PHOTO_TYPES = ['image/jpeg', 'image/png'] as const;
/** Google's photo guidelines: 10 KB to 5 MB, at least 250 × 250 pixels. */
export const GOOGLE_PHOTO_MIN_BYTES = 10 * 1024;
export const GOOGLE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const GOOGLE_PHOTO_MIN_SIDE = 250;
export const GOOGLE_MEDIA_DESCRIPTION_MAX = 300;

export interface GoogleMediaRow {
  id: string;
  mediaFormat: 'PHOTO' | 'VIDEO';
  category: string | null;
  googleUrl: string | null;
  thumbnailUrl: string | null;
  description: string | null;
  width: number | null;
  height: number | null;
  createTime: string | null;
  /** Set for media uploaded from CloudMyHotel. */
  uploadedByName: string | null;
}

// ───────────── Posts ─────────────

export const GOOGLE_POST_TYPES = ['STANDARD', 'OFFER', 'EVENT'] as const;
export type GooglePostType = (typeof GOOGLE_POST_TYPES)[number];
export const GOOGLE_POST_TYPE_LABELS: Record<GooglePostType, string> = { STANDARD: "What's New", OFFER: 'Offer', EVENT: 'Event' };

/** Google's call-to-action types (GET_OFFER is deprecated by Google and not offered). */
export const GOOGLE_POST_ACTIONS = ['BOOK', 'ORDER', 'SHOP', 'LEARN_MORE', 'SIGN_UP', 'CALL'] as const;
export type GooglePostAction = (typeof GOOGLE_POST_ACTIONS)[number];
export const GOOGLE_POST_ACTION_LABELS: Record<GooglePostAction, string> = { BOOK: 'Book', ORDER: 'Order online', SHOP: 'Buy', LEARN_MORE: 'Learn more', SIGN_UP: 'Sign up', CALL: 'Call now' };

export const GOOGLE_POST_SUMMARY_MAX = 1500;
export const GOOGLE_POST_TITLE_MAX = 58;

export interface GooglePostRow {
  id: string;
  googlePostName: string | null;
  topicType: GooglePostType;
  title: string | null;
  summary: string;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  actionType: GooglePostAction | null;
  actionUrl: string | null;
  imageUrl: string | null;
  couponCode: string | null;
  redeemOnlineUrl: string | null;
  termsConditions: string | null;
  /** Google's LocalPostState (LIVE, PROCESSING, REJECTED, SCHEDULED, RECURRING) or DELETED. */
  state: string | null;
  searchUrl: string | null;
  createTime: string | null;
  createdByName: string | null;
}

export interface SaveGooglePostBody {
  topicType: GooglePostType;
  summary: string;
  /** Required for events and offers. */
  title?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  actionType?: GooglePostAction | null;
  /** Required for every action except CALL. */
  actionUrl?: string | null;
  /** A public https image address (Google downloads it). */
  imageUrl?: string | null;
  couponCode?: string | null;
  redeemOnlineUrl?: string | null;
  termsConditions?: string | null;
}

// ───────────── Hotel information (Lodging API) ─────────────

export interface GoogleLodgingView {
  /** "HH:MM", or null when Google has none. */
  checkinTime: string | null;
  checkoutTime: string | null;
  /** Every other value Google returned, flattened per group, read-only. */
  groups: { key: string; label: string; values: { field: string; value: string }[] }[];
  updateTime: string | null;
}

export interface SaveGoogleLodgingBody {
  checkinTime: string | null;
  checkoutTime: string | null;
}

// ───────────── Performance ─────────────

/** Daily metrics of the Business Profile Performance API (deprecated metrics are left out). */
export const GOOGLE_DAILY_METRICS = [
  'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
  'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
  'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
  'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
  'BUSINESS_DIRECTION_REQUESTS',
  'CALL_CLICKS',
  'WEBSITE_CLICKS',
  'MESSAGING_CLICKS',
  'BUSINESS_BOOKINGS',
  'BUSINESS_FOOD_MENU_CLICKS',
] as const;
export type GoogleDailyMetric = (typeof GOOGLE_DAILY_METRICS)[number];
export const GOOGLE_DAILY_METRIC_LABELS: Record<GoogleDailyMetric, string> = {
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 'Google Maps impressions (desktop)',
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: 'Google Search impressions (desktop)',
  BUSINESS_IMPRESSIONS_MOBILE_MAPS: 'Google Maps impressions (mobile)',
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 'Google Search impressions (mobile)',
  BUSINESS_DIRECTION_REQUESTS: 'Direction requests',
  CALL_CLICKS: 'Call clicks',
  WEBSITE_CLICKS: 'Website clicks',
  MESSAGING_CLICKS: 'Messaging clicks',
  BUSINESS_BOOKINGS: 'Bookings',
  BUSINESS_FOOD_MENU_CLICKS: 'Menu clicks',
};
/** Google keeps about 18 months of daily metrics. */
export const GOOGLE_PERFORMANCE_MAX_DAYS = 540;

export interface GooglePerformanceView {
  from: string;
  to: string;
  metrics: {
    metric: GoogleDailyMetric;
    label: string;
    total: number;
    /** The same number of days just before `from`, when CloudMyHotel has them; null otherwise. */
    previousTotal: number | null;
    daily: { date: string; value: number }[];
  }[];
  /** Calendar-month totals of the range. */
  monthly: { month: string; values: Partial<Record<GoogleDailyMetric, number>> }[];
  syncedAt: string | null;
}

// ───────────── Notifications ─────────────

/** Google notification types CloudMyHotel can receive (Q&A types were discontinued by Google on 2025-11-03). */
export const GOOGLE_NOTIFICATION_TYPES = ['NEW_REVIEW', 'UPDATED_REVIEW', 'GOOGLE_UPDATE', 'NEW_CUSTOMER_MEDIA', 'DUPLICATE_LOCATION', 'VOICE_OF_MERCHANT_UPDATED'] as const;
export type GoogleNotificationType = (typeof GOOGLE_NOTIFICATION_TYPES)[number];
export const GOOGLE_NOTIFICATION_TYPE_LABELS: Record<GoogleNotificationType, string> = {
  NEW_REVIEW: 'New review',
  UPDATED_REVIEW: 'Review updated',
  GOOGLE_UPDATE: 'Google suggested profile changes',
  NEW_CUSTOMER_MEDIA: 'New customer photo',
  DUPLICATE_LOCATION: 'Duplicate listing found',
  VOICE_OF_MERCHANT_UPDATED: 'Profile ownership status changed',
};

export interface GoogleNotificationRow {
  id: string;
  type: string;
  label: string;
  locationName: string | null;
  /** The CloudMyHotel page it concerns. */
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface GoogleNotificationPreferences {
  types: GoogleNotificationType[];
}

// ───────────── Super Admin monitoring ─────────────

export interface GoogleBusinessMonitor {
  configured: boolean;
  pubsubConfigured: boolean;
  connections: { total: number; active: number; needsReconnect: number; disconnected: number };
  mappedLocations: number;
  failedSyncs24h: number;
  successfulSyncs24h: number;
  lastSyncAt: string | null;
  businesses: { businessId: string; businessName: string; status: GoogleConnectionStatus; locations: number; lastSyncedAt: string | null; lastError: string | null }[];
  recentErrors: { id: string; at: string; businessName: string | null; operation: string; errorCode: string | null; message: string | null }[];
}

// ───────────── Helpers ─────────────

const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

/** True for "HH:MM" (00:00–23:59, or 24:00). */
export function isGoogleTime(value: string): boolean {
  return TIME.test(value);
}

/** Problems with a day's periods: bad times, close not after open, or overlapping periods. */
export function googlePeriodProblems(periods: GoogleTimeRange[]): string[] {
  const problems: string[] = [];
  const sorted = [...periods].sort((a, b) => a.open.localeCompare(b.open));
  for (const period of sorted) {
    if (!isGoogleTime(period.open) || period.open === '24:00' || !isGoogleTime(period.close)) problems.push('Enter times as HH:MM.');
    else if (period.close <= period.open) problems.push(`${period.open}–${period.close}: the closing time must be after the opening time.`);
  }
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i]!.open < sorted[i - 1]!.close) problems.push(`${sorted[i - 1]!.open}–${sorted[i - 1]!.close} and ${sorted[i]!.open}–${sorted[i]!.close} overlap.`);
  }
  return [...new Set(problems)];
}

/** UTF-8 length in bytes (Google limits replies by bytes, not characters). */
export function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}
