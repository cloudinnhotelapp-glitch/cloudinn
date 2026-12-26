// Features the Super Admin can switch on or off for each business (owner request 2026-12-09: "Enable or disable
// individual features for each business through Super Admin"). A feature is a set of permissions: while it is off, no
// user of that business holds them, so its menu entries disappear and the API refuses its endpoints (the usual 403).
// Core front-desk work (rooms, guests, reservations, check-in, check-out, billing) is not switchable.
//
// New features start hidden (owner request 2026-12-12: "whenever new features added for business users default hide
// from them; whenever super admin allow permission for features to business users only visible to them"):
// - The features below marked `shownByDefault: true` existed before that request: each is on for a business until the
//   Super Admin switches it off (stored in businesses.disabledFeatures).
// - Every feature added from now on leaves `shownByDefault` out: it is OFF for every business until the Super Admin
//   allows it for that business (stored in businesses.enabledFeatures). Its permissions are then held by nobody, so its
//   menu entries are hidden and its API endpoints refuse (403), exactly like a switched-off feature.
// To add a feature for business users: give it its own permission(s), gate its menu entry and endpoints with them, and
// list it here WITHOUT `shownByDefault`. A unit test (business-features.spec.ts) fails if a new key is marked shown.
import type { Permission } from './permissions.js';

/** One switchable feature. */
export interface BusinessFeatureDefinition {
  key: string;
  label: string;
  description: string;
  permissions: readonly Permission[];
  /** Only for the features that existed before 2026-12-12: on until switched off. New features leave it out (hidden until allowed). */
  shownByDefault?: true;
}

/** The switchable features, in the order the Super Admin sees them. */
export const BUSINESS_FEATURES = [
  { key: 'enquiries', label: 'Enquiries', description: 'Customer enquiries with follow-up reminders.', permissions: ['enquiries.manage'], shownByDefault: true },
  { key: 'spinWheel', label: 'Spin Wheel Offers', description: 'Guest engagement spin wheel and its report.', permissions: ['spinWheel.manage'], shownByDefault: true },
  { key: 'housekeeping', label: 'Housekeeping', description: 'Cleaning tasks, assignment to staff, and My Tasks.', permissions: ['housekeeping.manage', 'housekeeping.self', 'cleaners.manage'], shownByDefault: true },
  { key: 'inventory', label: 'Inventory', description: 'Inventory items and stock history.', permissions: ['inventory.view', 'inventory.manage'], shownByDefault: true },
  { key: 'maintenance', label: 'Maintenance', description: 'Room complaints and repairs.', permissions: ['maintenance.manage'], shownByDefault: true },
  { key: 'assets', label: 'Assets', description: 'Hotel assets, warranties, and documents.', permissions: ['assets.manage'], shownByDefault: true },
  { key: 'payouts', label: 'Expenses', description: 'Money paid out by the hotel.', permissions: ['payouts.manage'], shownByDefault: true },
  { key: 'reports', label: 'Reports', description: 'Occupancy, revenue, payment, and staff reports.', permissions: ['reports.view'], shownByDefault: true },
  { key: 'attendance', label: 'Attendance', description: 'Staff punch in and out, attendance and its report.', permissions: ['attendance.self', 'attendance.viewStaff', 'attendance.manage', 'attendance.review'], shownByDefault: true },
  { key: 'salary', label: 'Salary', description: 'Salary details and the salary report.', permissions: ['salary.manage'], shownByDefault: true },
  { key: 'ads', label: 'Ads', description: 'Advertisements and sending them on WhatsApp.', permissions: ['ads.view', 'ads.manage', 'ads.delete', 'ads.send'], shownByDefault: true },
  // Named Promotions like its menu item (owner request 2026-12-13 "change to promotions"); the key stays 'offers'.
  { key: 'offers', label: 'Promotions', description: 'Guest promotions sent on WhatsApp.', permissions: ['offers.view', 'offers.manage', 'offers.send'], shownByDefault: true },
  { key: 'website', label: 'Create Website', description: 'The hotel website builder.', permissions: ['website.manage'], shownByDefault: true },
  { key: 'dataTransfer', label: 'Import & Export', description: 'Import and export guests and rooms as files.', permissions: ['data.transfer'], shownByDefault: true },
  { key: 'helpCenter', label: 'Help Center', description: 'Video tutorials and help articles.', permissions: ['tutorials.view'], shownByDefault: true },
  // Added 2026-12-12, so hidden until the Super Admin allows it for a business (no shownByDefault). The AI Assistant was
  // first shown by default, then hidden like every new feature (owner decision 2026-12-12, "yes").
  { key: 'aiAssistant', label: 'AI Assistant', description: 'Ask about the hotel and CloudMyHotel in Malayalam or English, by voice or text.', permissions: ['assistant.use'] },
  { key: 'referrals', label: 'Refer & Earn', description: 'The business shares its referral code and earns cashback when a referred hotel subscribes.', permissions: ['referrals.view'] },
  // Google Business Profile (built 2026-12-11) joined this list on owner request 2026-12-13 ("businessprofile feature missing
  // here"); like every new feature it is hidden until the Super Admin allows it for a business.
  // All-in-One QR (built 2026-12-10, part of Create Website until then) got its own switch on owner request 2026-12-13
  // ("all in one qr option missing on features"); the owner chose to start it hidden like every new feature.
  { key: 'allInOne', label: 'All-in-One QR', description: 'One QR code for the hotel\'s page of links, menus, and files.', permissions: ['allInOne.manage'] },
  // Book from Website (owner request 2026-12-21): new, so hidden until the Super Admin allows it for a business. While off,
  // the website has only the WhatsApp button and the public booking endpoints answer 404.
  { key: 'websiteBooking', label: 'Book from Website', description: 'Visitors book a room on the hotel website, and the booking is listed in Reservations.', permissions: ['websiteBooking.manage'] },
  // Channel Manager (owner request 2026-12-18): new, so hidden until the Super Admin allows it for a business.
  { key: 'channelManager', label: 'Channel Manager', description: 'One central room inventory for front desk, website, and OTA bookings, with online and direct allocation and availability sync.', permissions: ['channels.view', 'channels.manage'] },
  // QR Room Service (owner request 2026-12-24): new, so hidden until the Super Admin allows it for a business.
  { key: 'roomService', label: 'QR Room Service', description: 'Restaurant menu, one room service QR code, and food orders from guests in house, added to the room bill.', permissions: ['restaurant.manage', 'foodOrders.manage'] },
  { key: 'googleBusiness', label: 'Google Business Profile', description: 'The hotel\'s Google profile, reviews, photos, posts, and performance through its own Google account.', permissions: ['googleBusiness.view', 'googleBusiness.manage'] },
] as const satisfies readonly BusinessFeatureDefinition[];

/** A switchable feature's key. */
export type BusinessFeatureKey = (typeof BUSINESS_FEATURES)[number]['key'];

/** Every feature key. */
export const BUSINESS_FEATURE_KEYS: readonly BusinessFeatureKey[] = BUSINESS_FEATURES.map((feature) => feature.key);

/** True for a known feature key. */
export function isBusinessFeatureKey(value: string): value is BusinessFeatureKey {
  return (BUSINESS_FEATURE_KEYS as readonly string[]).includes(value);
}

/** True when the feature is on for a business: an older feature unless switched off, a new one only once allowed. */
export function businessFeatureOn(feature: Pick<BusinessFeatureDefinition, 'key' | 'shownByDefault'>, disabledFeatures: readonly string[], enabledFeatures: readonly string[]): boolean {
  return feature.shownByDefault ? !disabledFeatures.includes(feature.key) : enabledFeatures.includes(feature.key);
}

/**
 * The features that are on for a business. The session carries this list, so shared pages can leave out the sections of a
 * feature that is off for every role (owner request 2026-12-21), also for roles that never hold the feature's permissions.
 */
export function businessFeaturesOn(disabledFeatures: readonly string[], enabledFeatures: readonly string[]): BusinessFeatureKey[] {
  return BUSINESS_FEATURES.filter((feature) => businessFeatureOn(feature, disabledFeatures, enabledFeatures)).map((feature) => feature.key);
}

/**
 * The permissions left once the business's features that are off are removed: older features the Super Admin switched
 * off, and new features the Super Admin has not allowed (unknown keys are ignored). `features` is for tests only.
 */
export function withBusinessFeatures<P extends string>(
  permissions: readonly P[],
  disabledFeatures: readonly string[],
  enabledFeatures: readonly string[] = [],
  features: readonly Pick<BusinessFeatureDefinition, 'key' | 'shownByDefault' | 'permissions'>[] = BUSINESS_FEATURES,
): P[] {
  const blocked = new Set<string>(features.filter((feature) => !businessFeatureOn(feature, disabledFeatures, enabledFeatures)).flatMap((feature) => feature.permissions));
  if (blocked.size === 0) return [...permissions];
  return permissions.filter((permission) => !blocked.has(permission));
}

/**
 * How the features that are off are stored: older features in disabledFeatures, new ones (not shown by default) are on
 * only when listed in enabledFeatures. `off` is every feature the Super Admin wants off.
 */
export function storedBusinessFeatures(off: readonly string[]): { disabledFeatures: BusinessFeatureKey[]; enabledFeatures: BusinessFeatureKey[] } {
  const isShown = (feature: BusinessFeatureDefinition) => feature.shownByDefault === true;
  return {
    disabledFeatures: BUSINESS_FEATURES.filter((feature) => isShown(feature) && off.includes(feature.key)).map((feature) => feature.key),
    enabledFeatures: BUSINESS_FEATURES.filter((feature) => !isShown(feature) && !off.includes(feature.key)).map((feature) => feature.key),
  };
}

/** One feature as the Super Admin's page shows it. */
export interface BusinessFeatureState {
  key: BusinessFeatureKey;
  label: string;
  description: string;
  enabled: boolean;
  /** False for a feature added after 2026-12-12: hidden from every business until the Super Admin allows it. */
  shownByDefault: boolean;
}

/** The feature switches of one business. */
export interface BusinessFeatures {
  businessId: string;
  features: BusinessFeatureState[];
}
