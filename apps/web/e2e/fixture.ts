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
  guestId: string;
  users: Record<'ADMIN' | 'MANAGER' | 'RECEPTIONIST', FixtureUser>;
  locations: (FixtureLocation & { roomIds: string[] })[];
}

// Everything the global setup created.
export interface UiFixture {
  superAdmin: { email: string; password: string };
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
  /** Two rooms; its Manager gives a group check-in a discount (owner request 2026-11-29). */
  groupDiscount: FixtureTenant;
  /** Two rooms; its Manager checks a guest in and out without GST (owner request 2026-11-29). */
  withoutGst: FixtureTenant;
  /** Two rooms; its Receptionist registers and resolves a maintenance issue (owner request 2026-11-29). */
  maintenance: FixtureTenant;
  /** Two rooms; its Manager records assets with warranty and invoice scans (owner request 2026-11-30). */
  assets: FixtureTenant;
  /** Its Receptionist records enquiries and follows one up from the reminder bell (owner request 2026-11-30). */
  enquiries: FixtureTenant;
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
}

// Loads the fixture file named by HMS_UI_FIXTURE.
export function fixture(): UiFixture {
  const file = process.env.HMS_UI_FIXTURE;
  if (!file) throw new Error('HMS_UI_FIXTURE is not set; run through the Playwright config.');
  return JSON.parse(readFileSync(file, 'utf8')) as UiFixture;
}
