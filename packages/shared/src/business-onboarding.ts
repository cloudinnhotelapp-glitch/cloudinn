// Customer business onboarding (owner request 2026-12-18: "a complete Customer Business Onboarding System integrated with
// the existing CloudMyHotel Super Admin platform"). Hotel owners fill in the public registration form (/register-business);
// the Super Admin reviews the application, configures the setup (business, first location, room types, Admin login),
// approves it, and activates it, which creates the business with the platform's own services.
import type { GrcNumberingMode } from './grc-numbering.js';
import type { StayTimingPolicy } from './stay-timing.js';
import type { SubscriptionPlan } from './subscriptions.js';

/** Kinds of property a business can register. */
export const PROPERTY_TYPES = ['HOTEL', 'RESORT', 'BOUTIQUE_HOTEL', 'HOMESTAY', 'SERVICE_APARTMENT', 'LODGE', 'GUEST_HOUSE', 'VILLA', 'HOSTEL', 'OTHER'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  HOTEL: 'Hotel',
  RESORT: 'Resort',
  BOUTIQUE_HOTEL: 'Boutique hotel',
  HOMESTAY: 'Homestay',
  SERVICE_APARTMENT: 'Service apartment',
  LODGE: 'Lodge',
  GUEST_HOUSE: 'Guest house',
  VILLA: 'Villa',
  HOSTEL: 'Hostel',
  OTHER: 'Other',
};

/** Parts of the platform a business wants to use (helps the Super Admin set it up). */
export const ONBOARDING_MODULES = [
  'FRONT_DESK',
  'RESERVATIONS',
  'BILLING_GST',
  'HOUSEKEEPING',
  'MAINTENANCE',
  'STAFF_ATTENDANCE',
  'SALARY',
  'INVENTORY',
  'FOOD_SERVICES',
  'CONFERENCE_HALLS',
  'WEBSITE',
  'WHATSAPP',
  'GOOGLE_BUSINESS',
  'REPORTS',
] as const;
export type OnboardingModule = (typeof ONBOARDING_MODULES)[number];
export const ONBOARDING_MODULE_LABELS: Record<OnboardingModule, string> = {
  FRONT_DESK: 'Check-in & check-out',
  RESERVATIONS: 'Reservations & room calendar',
  BILLING_GST: 'Billing with GST invoices',
  HOUSEKEEPING: 'Housekeeping',
  MAINTENANCE: 'Maintenance',
  STAFF_ATTENDANCE: 'Staff attendance',
  SALARY: 'Staff salary',
  INVENTORY: 'Inventory & assets',
  FOOD_SERVICES: 'Food & services billing',
  CONFERENCE_HALLS: 'Conference halls',
  WEBSITE: 'Hotel website',
  WHATSAPP: 'WhatsApp messages',
  GOOGLE_BUSINESS: 'Google Business Profile',
  REPORTS: 'Reports',
};

/** GST rates a hotel charges on room tariff. */
export const ONBOARDING_GST_RATES = ['0', '5', '12', '18'] as const;

/** Statuses of an application, in the order they usually happen. */
export const BUSINESS_APPLICATION_STATUSES = ['SUBMITTED', 'IN_REVIEW', 'ON_HOLD', 'APPROVED', 'ACTIVATED', 'REJECTED'] as const;
export type BusinessApplicationStatus = (typeof BUSINESS_APPLICATION_STATUSES)[number];
export const BUSINESS_APPLICATION_STATUS_LABELS: Record<BusinessApplicationStatus, string> = {
  SUBMITTED: 'New',
  IN_REVIEW: 'In review',
  ON_HOLD: 'On hold',
  APPROVED: 'Approved',
  ACTIVATED: 'Activated',
  REJECTED: 'Rejected',
};

export const ONBOARDING_LIMITS = { branchesMax: 20, usersMax: 30, roomTypesMax: 15, roomsMax: 10_000, locationsMax: 500, staffMax: 5_000, hallsMax: 50, floorsMax: 200 } as const;

/** PAN of an Indian business or person, e.g. ABCDE1234F. */
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
/** "HH:mm", 24-hour. */
export const HH_MM_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** One room type the business has. */
export interface OnboardingRoomType {
  name: string;
  rooms: number;
  /** Price per night before tax, e.g. "2500.00". */
  rate: string;
  /** Guests per room. */
  capacity: number;
}

/** Roles a business user can have (as on the business users page). */
export const ONBOARDING_USER_ROLES = ['ADMIN', 'MANAGER', 'RECEPTIONIST', 'STAFF'] as const;
export type OnboardingUserRole = (typeof ONBOARDING_USER_ROLES)[number];
export const ONBOARDING_USER_ROLE_LABELS: Record<OnboardingUserRole, string> = { ADMIN: 'Admin', MANAGER: 'Manager', RECEPTIONIST: 'Receptionist', STAFF: 'Staff' };

/** One location (branch) of the business, with its rooms. */
export interface OnboardingBranch {
  name: string;
  address: string;
  rooms: number;
  floors: number | null;
  roomTypes: OnboardingRoomType[];
}

/** One person who will log in. */
export interface OnboardingUser {
  name: string;
  email: string;
  role: OnboardingUserRole;
}

/** The public registration form, as sent. The public page asks only for the basic details (owner request 2026-12-18 "NO
 * NEED STEPS JUST BASIC DETAILS ONLY"); the rest is optional and is set by the Super Admin in the setup. */
export interface BusinessApplicationForm {
  businessName: string;
  legalName: string | null;
  propertyType: PropertyType;
  gstin: string | null;
  pan: string | null;
  ownerName: string;
  designation: string | null;
  email: string;
  phone: string;
  whatsapp: string | null;
  propertyName: string;
  addressLine: string | null;
  city: string;
  state: string;
  postalCode: string | null;
  country: string;
  propertyPhone: string | null;
  propertyEmail: string | null;
  websiteUrl: string | null;
  locationsCount: number;
  totalRooms: number;
  floors: number | null;
  roomTypes: OnboardingRoomType[];
  checkInTime: string | null;
  checkOutTime: string | null;
  /** Tax rate on room tariff, 0-100. */
  gstRatePercent: string | null;
  /** Owner request 2026-12-18: business contact number, locations with rooms, tax rate, GRC number format, check-out type,
   * floors and room types, business users, and features (all optional for older callers; the page asks for them). */
  businessPhone: string | null;
  branches: OnboardingBranch[];
  businessUsers: OnboardingUser[];
  stayTimingPolicy: StayTimingPolicy | null;
  grcMode: GrcNumberingMode | null;
  grcPrefix: string | null;
  grcStartNumber: number | null;
  grcDigits: number | null;
  staffCount: number | null;
  hasRestaurant: boolean;
  conferenceHalls: number;
  interestedPlan: SubscriptionPlan | null;
  modules: OnboardingModule[];
  goLiveDate: string | null;
  currentSoftware: string | null;
  referralCode: string | null;
  notes: string | null;
  acceptTerms: boolean;
}

/** One room type the Super Admin will create. */
export interface OnboardingSetupRoomType {
  name: string;
  capacity: number;
  rate: string;
  extraBedRate: string;
}

/** What activation creates, as configured (or suggested) by the Super Admin. */
export interface BusinessApplicationSetup {
  businessName: string;
  legalName: string | null;
  contactEmail: string;
  contactPhone: string;
  businessAddress: string;
  locationName: string;
  locationCode: string;
  locationAddress: string;
  locationPhone: string | null;
  timezone: string;
  currencyCode: string;
  taxRatePercent: string;
  taxNumber: string | null;
  checkInTime: string;
  checkOutTime: string;
  adminName: string;
  adminEmail: string;
  roomTypes: OnboardingSetupRoomType[];
}

/** One application in the Super Admin's list. */
export interface BusinessApplicationRow {
  id: string;
  referenceNumber: string;
  status: BusinessApplicationStatus;
  businessName: string;
  propertyType: PropertyType;
  ownerName: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  totalRooms: number;
  interestedPlan: SubscriptionPlan | null;
  createdAt: string;
}

/** Another application or an existing login with the same email or phone (shown to the Super Admin while reviewing). */
export interface BusinessApplicationMatch {
  kind: 'APPLICATION' | 'USER';
  label: string;
  link: string | null;
}

/** One application with everything the Super Admin needs. */
export interface BusinessApplicationDetail extends BusinessApplicationRow {
  form: Omit<BusinessApplicationForm, 'acceptTerms' | 'referralCode'>;
  referral: { code: string; businessName: string } | null;
  termsAcceptedAt: string;
  /** The saved setup, or the one suggested from the form when none is saved yet (setupSaved false). */
  setup: BusinessApplicationSetup;
  setupSaved: boolean;
  internalRemarks: string | null;
  rejectionReason: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  approvedAt: string | null;
  activatedAt: string | null;
  /** What activation has created so far (kept when an activation stops part-way, so it continues from there). */
  created: { businessId: string | null; locationId: string | null; adminUserId: string | null };
  matches: BusinessApplicationMatch[];
  updatedAt: string;
}

/** The answer to an activation: the application, and the Admin's one-time temporary password when the login was made now. */
export interface BusinessActivationResult {
  application: BusinessApplicationDetail;
  adminEmail: string;
  temporaryPassword: string | null;
}

/** Counts per status, for the list's filter. */
export type BusinessApplicationCounts = Record<BusinessApplicationStatus, number>;
