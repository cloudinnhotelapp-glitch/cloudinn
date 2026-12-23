// Authentication constants and response shapes shared by the API and the web app (no secrets, no authorization logic).
import type { BusinessFeatureKey } from './business-features.js';
import type { Permission } from './permissions.js';
import type { AccountRole, BusinessRole } from './roles.js';
import type { AppLanguage, ThemePreference, UiStyle } from './staff.js';
import type { SubscriptionAccess } from './subscriptions.js';

// Header the browser must send on every state-changing request, carrying the CSRF token cookie's value.
export const CSRF_HEADER_NAME = 'x-csrf-token';

// Header carrying the active location: the API reports the session's current one on every business response, and the web
// app sends the one its page was built for on changes, so a stale page is refused. It never grants access to a location.
export const ACTIVE_LOCATION_HEADER = 'x-hms-active-location';

// Value of that header when the session has no active location.
export const NO_ACTIVE_LOCATION = 'none';

// Cookie names for the two separate session types (Super Admin and business user).
export const SESSION_COOKIES = {
  superAdmin: { session: 'hms_sa_session', csrf: 'hms_sa_csrf' },
  businessUser: { session: 'hms_session', csrf: 'hms_csrf' },
  staff: { session: 'hms_staff_session', csrf: 'hms_staff_csrf' },
  // Resellers (owner request 2026-12-07): a separate session; never accepted by the console or the business app.
  reseller: { session: 'hms_reseller_session', csrf: 'hms_reseller_csrf' },
} as const;

// Header the Staff app sends so shared routes (attendance) read the Staff session cookie; it only selects which cookie is
// checked and never grants anything.
export const ACCOUNT_KIND_HEADER = 'x-hms-account';

// Super Admin details returned after login and by the "me" endpoint.
export interface SuperAdminProfile {
  id: string;
  email: string;
  name: string;
  mustChangePassword: boolean;
  /** The chosen colour theme, or null to follow the device. */
  theme: ThemePreference | null;
  /** The chosen interface style (Modern or Classic, owner request 2026-11-24), or null for Modern. */
  uiStyle: UiStyle | null;
}

// One location the business user is assigned to.
export interface AssignedLocation {
  id: string;
  name: string;
  code: string;
  /** IANA time zone of the hotel, used for "today" at that location (never the browser's time zone). */
  timezone: string;
  /** Property settings (Phase 6.6): standard check-in and check-out times ("HH:mm") and whether an uploaded ID is required. */
  standardCheckInTime: string;
  standardCheckOutTime: string;
  /** Fixed times, or 24-hour check-in from the guest's arrival (owner request 2026-12-10). */
  stayTimingPolicy: import('./stay-timing.js').StayTimingPolicy;
  requireIdDocumentUpload: boolean;
  /** True when the location has at least one active conference hall; the Conference Hall menu is shown only then, since
   * not every hotel has one (owner request 2026-11-27). */
  hasConferenceHalls: boolean;
}

// Staff session details returned after login and by the Staff "me" endpoint (all decided by the server).
export interface StaffSessionInfo {
  user: { id: string; name: string; employeeCode: string | null; username: string | null; email: string | null; role: AccountRole; mustChangePassword: boolean };
  business: { id: string; name: string };
  locations: AssignedLocation[];
  activeLocationId: string | null;
  /** Whether the business's subscription allows using CloudMyHotel today (owner request 2026-12-04). */
  subscription: SubscriptionAccess;
  /** The switchable features that are on for the business (owner request 2026-12-21): pages leave out the sections of the others. */
  features: BusinessFeatureKey[];
}

// Business-user session details returned after login and by the "me" endpoint (all decided by the server).
export interface BusinessSessionInfo {
  /** "theme" is the user's chosen colour theme, or null for the default; "uiStyle" is the chosen interface style, or null for Modern.
   *  "permissions" are the user's own: the role's defaults with the Super Admin's changes for this user (2026-12-05). */
  /** "language" is the user's chosen language (owner request 2026-12-08), or null for English. */
  user: { id: string; email: string; name: string; role: BusinessRole; theme: ThemePreference | null; uiStyle: UiStyle | null; language: AppLanguage | null; permissions: Permission[];
    /** Permissions the user would hold but a feature the Super Admin has switched off takes away (owner request 2026-12-22):
     *  their Pro menus are shown locked with an upgrade message. They grant nothing; the API still refuses them. */
    lockedPermissions: Permission[] };
  business: { id: string; name: string };
  locations: AssignedLocation[];
  activeLocationId: string | null;
  /** Whether the business's subscription allows using CloudMyHotel today (owner request 2026-12-04). */
  subscription: SubscriptionAccess;
  /** The switchable features that are on for the business (owner request 2026-12-21): pages leave out the sections of the others. */
  features: BusinessFeatureKey[];
}
