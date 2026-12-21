// The Archived list (owner request 2026-11-27). Every Delete button first archives the record: it gets the status
// Archived, disappears from the normal lists, and shows up in the Archived list. From there "Delete permanently" removes
// it from the database. The Super Admin's Archived list holds businesses, locations, business users, floors, room types,
// and rooms; a hotel's own Archived list holds its employees, advertisements, deleted reservations, payouts, and guests.

// Kinds of records the Archived lists hold.
export const ARCHIVED_KINDS = ['BUSINESS', 'LOCATION', 'BUSINESS_USER', 'FLOOR', 'ROOM_TYPE', 'ROOM', 'EMPLOYEE', 'ADVERTISEMENT', 'RESERVATION', 'PAYOUT', 'GUEST'] as const;
export type ArchivedKind = (typeof ARCHIVED_KINDS)[number];

// Kinds in the Super Admin's Archived list.
export const SUPER_ADMIN_ARCHIVED_KINDS = ['BUSINESS', 'LOCATION', 'BUSINESS_USER', 'FLOOR', 'ROOM_TYPE', 'ROOM'] as const satisfies readonly ArchivedKind[];

// Kinds in a hotel's own Archived list.
export const BUSINESS_ARCHIVED_KINDS = ['EMPLOYEE', 'ADVERTISEMENT', 'RESERVATION', 'PAYOUT', 'GUEST'] as const satisfies readonly ArchivedKind[];

// How each kind is named on screen (singular, lower case after the first word is fine for sentences).
export const ARCHIVED_KIND_LABELS: Record<ArchivedKind, string> = {
  BUSINESS: 'Business',
  LOCATION: 'Location',
  BUSINESS_USER: 'Business user',
  FLOOR: 'Floor',
  ROOM_TYPE: 'Room type',
  ROOM: 'Room',
  EMPLOYEE: 'Employee',
  ADVERTISEMENT: 'Advertisement',
  RESERVATION: 'Reservation',
  PAYOUT: 'Expense',
  GUEST: 'Guest',
};

// URL segment of each kind (/super-admin/archived/:kind/:id, /archived/:kind/:id).
export const ARCHIVED_KIND_PATHS: Record<ArchivedKind, string> = {
  BUSINESS: 'businesses',
  LOCATION: 'locations',
  BUSINESS_USER: 'business-users',
  FLOOR: 'floors',
  ROOM_TYPE: 'room-types',
  ROOM: 'rooms',
  EMPLOYEE: 'employees',
  ADVERTISEMENT: 'advertisements',
  RESERVATION: 'reservations',
  PAYOUT: 'payouts',
  GUEST: 'guests',
};

// Finds the kind of a URL segment, or null.
export function archivedKindFromPath(path: string): ArchivedKind | null {
  const entry = (Object.entries(ARCHIVED_KIND_PATHS) as [ArchivedKind, string][]).find(([, value]) => value === path);
  return entry ? entry[0] : null;
}

// One row of an Archived list.
export interface ArchivedItem {
  kind: ArchivedKind;
  id: string;
  /** Name shown in the list, such as "Room 101" or the business name. */
  name: string;
  /** Short facts that help tell items apart (code, email, role, reason...). */
  details: string[];
  businessName: string | null;
  locationName: string | null;
  /** When the item was archived (deleted from the normal lists). */
  archivedAt: string;
}

// Answer of the Archived list endpoints (the newest 500 items; `truncated` when there are more).
export interface ArchivedList {
  items: ArchivedItem[];
  truncated: boolean;
}
