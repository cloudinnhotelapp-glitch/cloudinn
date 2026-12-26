// Reads the browser-test accounts written by the global setup (random passwords, test database only).
import { readFileSync } from 'node:fs';

// One business user from the fixture.
export interface FixtureUser {
  id: string;
  email: string;
  password: string;
  role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST';
}

// A location from the fixture.
export interface FixtureLocation {
  id: string;
  name: string;
}

// A business kept for one spec, with its rooms and a guest.
export interface FixtureTenant {
  businessId: string;
  /** The business name, for "Business – Location" labels (owner request 2026-12-24). */
  businessName: string;
  guestId: string;
  users: Record<'ADMIN' | 'MANAGER' | 'RECEPTIONIST', FixtureUser>;
  locations: (FixtureLocation & { roomIds: string[] })[];
}

// Everything the global setup created.
export interface UiFixture {
  superAdmin: { email: string; password: string };
  /** Reseller Management (owner request 2026-12-07): an active coupon, a reseller who can sign in, and the business their approved referral is linked to. */
  resellers: { couponCode: string; reseller: { id: string; name: string; username: string; password: string }; linkedBusinessId: string };
  consoleAdmin: { email: string; password: string };
  businessAdmin: FixtureUser;
  hotel: {
    businessId: string;
    businessName: string;
    users: Record<'ADMIN' | 'MANAGER' | 'RECEPTIONIST', FixtureUser>;
    locations: FixtureLocation[];
  };
  pending: { businessId: string; businessName: string; locations: FixtureLocation[] };
  pendingUser: FixtureUser;
  branches: FixtureTenant;
  closing: FixtureTenant;
  confirmPlace: FixtureTenant;
  languages: FixtureTenant;
  solo: FixtureTenant;
  calendar: FixtureTenant;
  attendance: FixtureTenant;
  attendanceErrors: FixtureTenant;
  office: FixtureTenant;
  favourites: FixtureTenant;
  sweep: FixtureTenant;
  staffPortal: FixtureTenant;
  whatsapp: FixtureTenant;
  availability: FixtureTenant;
  propertyEdit: FixtureTenant;
  roomShift: FixtureTenant;
  /** Three free rooms for the group walk-in check-in test. */
  groupCheckIn: FixtureTenant;
  /** Three rooms for the delete-from-the-lists tests. */
  deletions: FixtureTenant;
  /** Three rooms for the inventory tests. */
  inventory: FixtureTenant;
  /** Three rooms for the Food & Services tests. */
  foodServices: FixtureTenant;
  /** One room; its Admin and Manager set up conference halls, and its users book them. */
  halls: FixtureTenant;
  /** Two rooms; a floor and a booking are deleted, then deleted permanently from the Archived lists. */
  archive: FixtureTenant;
  /** One room; its Admin records payouts (owner request 2026-11-27). */
  payouts: FixtureTenant;
  /** Two rooms; its Admin builds and publishes the hotel website (owner request 2026-11-29). */
  website: FixtureTenant;
  /** One room; its Admin connects Google Business Profile through the local stand-in (owner request 2026-12-11). */
  googleBusiness: FixtureTenant;
  /** Fifteen rooms; its Admin allocates rooms online and direct in the Channel Manager (owner request 2026-12-18). */
  channels: FixtureTenant;
  roomService: FixtureTenant;
  /** Two rooms; its Manager gives a group check-in a discount (owner request 2026-11-29). */
  groupDiscount: FixtureTenant;
  /** Two rooms; its Manager checks a guest in and out, billed with GST (Without GST removed 2026-12-10). */
  withoutGst: FixtureTenant;
  /** Two rooms; its Receptionist registers and resolves a maintenance issue (owner request 2026-11-29). */
  maintenance: FixtureTenant;
  /** Two rooms; its Receptionist books a room through the AI Assistant (fake Gemini server, owner request 2026-12-12). */
  assistant: FixtureTenant;
  /** Two rooms; its Admin schedules maintenance and handles the reminder popup (owner request 2026-12-11). */
  maintenanceReminders: FixtureTenant;
  /** One room; its users rate CloudMyHotel from the account menu and the monthly popup (owner request 2026-12-11). */
  appFeedback: FixtureTenant;
  /** Two rooms; its Manager records assets with warranty and invoice scans (owner request 2026-11-30). */
  assets: FixtureTenant;
  /** Its Receptionist records enquiries and follows one up from the reminder bell (owner request 2026-11-30). */
  enquiries: FixtureTenant;
  /** The Super Admin switches its Enquiries feature off and on, and invoices it (owner requests 2026-12-09). */
  featureSwitches: FixtureTenant & { businessName: string };
  /** Subscribed, with Refer & Earn allowed: it refers a new business through the referral program (owner request 2026-12-12). */
  referrer: FixtureTenant & { businessName: string };
  /** Advance bookings checking in tomorrow, in 2 days (both due for an arrival reminder), and in 3 days (owner request 2026-12-09). */
  arrivalReminders: FixtureTenant & { bookings: Record<'tomorrow' | 'inTwoDays' | 'inThreeDays', { reservationNumber: string; guestName: string }> };
  /** Its Manager issues a credit note, refunds, and reverses payments (owner request 2026-12-02). */
  refunds: FixtureTenant;
  /** Two rooms; its Receptionist is on duty and checks a guest in (Staff Performance, owner request 2026-11-29). */
  performance: FixtureTenant;
  /** Four rooms for the Classic Theme tests; one guest (room index 0) is due to leave today. */
  classicTheme: FixtureTenant & { guest: { roomNumber: string; guestName: string } };
  /** One room; its Admin edits the location's details in Settings (name, tax rate, times). */
  locationSettings: FixtureTenant;
  /** A guest due to check out today and one overdue, both in house at the first location. */
  departures: FixtureTenant & { guests: Record<'dueToday' | 'overdue', { roomNumber: string; guestName: string }> };
  /** Room 101 needs cleaning after a checkout; a Staff member with a Staff app login works at the first location. */
  housekeeping: FixtureTenant & { staff: { name: string; username: string; password: string } };
  /** Subscription tests (owner request 2026-12-04). */
  subscriptionNone: FixtureTenant & { businessName: string };
  subscriptionExpired: FixtureTenant & { businessName: string; endDate: string };
  subscriptionAdd: FixtureTenant & { businessName: string };
  subscriptionSuspend: FixtureTenant & { businessName: string };
  /** The Super Admin edits its subscription (owner request 2026-12-06). */
  subscriptionEdit: FixtureTenant & { businessName: string };
  subscriptionRenewal: FixtureTenant & { endDate: string };
  /** Its subscription ends in 3 days with no renewal: in the Super Admin's bell (owner request 2026-12-09). */
  endingSoon: FixtureTenant & { businessName: string; endDate: string };
  /** Its Receptionist gets and loses permissions from the Super Admin (owner request 2026-12-05). */
  userPermissions: FixtureTenant;
  /** Its Admin sets the Receptionist's permissions in Staff Permissions (owner request 2026-12-05). */
  staffPermissions: FixtureTenant;
  /** Its Admin, Manager, and Receptionist watch Video Tutorials (owner request 2026-12-05). */
  videoTutorials: FixtureTenant;
  /** Guest Review & Spin Wheel (owner request 2026-12-06); its location has a Google review link. */
  spinWheel: FixtureTenant;
  /** Two guests who agreed to offers; its Admin adds an offer and its Receptionist sends it (owner request 2026-12-07). */
  offers: FixtureTenant;
  /** Two guests who agreed to offers; WhatsApp Business is set up in the test and offers go straight to them. */
  offersDirect: FixtureTenant;
}

// Loads the fixture file named by HMS_UI_FIXTURE.
export function fixture(): UiFixture {
  const file = process.env.HMS_UI_FIXTURE;
  if (!file) throw new Error('HMS_UI_FIXTURE is not set; run through the Playwright config.');
  return JSON.parse(readFileSync(file, 'utf8')) as UiFixture;
}
