// Response shapes for the Super Admin console API, shared so the web app reads them with correct types.
// Dates are ISO strings and money/percentages are decimal strings, exactly as they arrive in JSON.
import type { Permission } from './permissions.js';
import type { AccountRole } from './roles.js';
import type { StayTimingPolicy } from './stay-timing.js';

// One page of results plus the numbers needed to draw pagination controls.
export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

// Lifecycle states, mirrored from the database enums.
export type BusinessStatus = 'ACTIVE' | 'SUSPENDED';
export type LocationStatus = 'ACTIVE' | 'INACTIVE';
export type BusinessUserStatus = 'ACTIVE' | 'INACTIVE';

// Platform-wide counts for the Super Admin dashboard.
export interface PlatformStats {
  businesses: { total: number; active: number; suspended: number };
  locations: { total: number; active: number };
  rooms: number;
  businessUsers: { total: number; active: number };
}

// One business in the list view.
export interface BusinessSummary {
  id: string;
  name: string;
  status: BusinessStatus;
  contactEmail: string | null;
  contactPhone: string | null;
  locationCount: number;
  userCount: number;
  createdAt: string;
}

// Full business details for the business page.
export interface BusinessDetail extends BusinessSummary {
  legalName: string | null;
  address: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  updatedAt: string;
}

// One location with its settings and counts.
export interface LocationDetail {
  id: string;
  businessId: string;
  businessName: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  currencyCode: string;
  taxRatePercent: string;
  /** Tax registration number (for example a GSTIN), printed on bills; null = not printed. */
  taxNumber: string | null;
  /** Property settings (Phase 6.6). */
  standardCheckInTime: string;
  standardCheckOutTime: string;
  // The check-in type with its grace minutes and full-day limit, as on the business Admin's Location Details (owner request 2026-12-13).
  stayTimingPolicy: StayTimingPolicy;
  overstayGraceMinutes: number;
  overstayFullDayAfterHours: number;
  requireIdDocumentUpload: boolean;
  /** Link to the hotel's Google review page (https), added to the bill's WhatsApp message; null when not set. */
  googleReviewUrl: string | null;
  /** Area staff must be inside to mark attendance; all null when not set up. */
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
  status: LocationStatus;
  roomCount: number;
  assignedUserCount: number;
  createdAt: string;
  updatedAt: string;
}

// A business user as shown to the Super Admin (never includes the password hash).
export interface BusinessUserDetail {
  id: string;
  businessId: string;
  business: { id: string; name: string };
  email: string;
  name: string;
  // Staff (managed in the hotel app) are listed too, so the Super Admin can view, deactivate, or delete them.
  role: AccountRole;
  status: BusinessUserStatus;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  locations: { id: string; name: string; code: string }[];
  /** Set by the Super Admin for this user (owner request 2026-12-05): added to, and taken from, the role's defaults. */
  extraPermissions: Permission[];
  removedPermissions: Permission[];
}

// Body of "set this user's permissions": the full list the user should hold (role-locked permissions are ignored).
export interface SetUserPermissionsRequest {
  permissions: Permission[];
}

// Result of resetting a password: the new one-time password is shown once and never stored in plain text. Business users
// may keep it or change it later; they are never forced to.
export interface TemporaryPasswordResult {
  user: BusinessUserDetail;
  temporaryPassword: string;
}

// One platform audit-log entry.
export interface AuditLogEntry {
  id: string;
  createdAt: string;
  actorType: 'SUPER_ADMIN' | 'BUSINESS_USER' | 'SYSTEM' | 'RESELLER';
  actorLabel: string | null;
  businessId: string | null;
  businessName: string | null;
  locationId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: unknown;
  ipAddress: string | null;
}
