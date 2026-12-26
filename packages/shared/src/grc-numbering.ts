// Configurable GRC numbering per business (owner request 2026-12-11: "Implement configurable GRC numbering for each
// CloudMyHotel business"): the business's Admins (Settings) or the Super Admin choose a prefix, a starting number, and the
// number of digits. Without a custom format a business keeps the standard numbers (location code, financial year, and
// running number). Shared by the server (which issues numbers) and the browser (which shows the same preview).

export const GRC_NUMBERING_MODES = ['STANDARD', 'CUSTOM'] as const;
export type GrcNumberingMode = (typeof GRC_NUMBERING_MODES)[number];
export const GRC_NUMBERING_LABELS: Readonly<Record<GrcNumberingMode, string>> = {
  STANDARD: 'Standard (location code and financial year)',
  CUSTOM: 'Custom prefix and number',
};

// Upper-case letters, digits, and - / _ . ; up to 20 characters, or none.
export const GRC_PREFIX_PATTERN = /^[A-Z0-9/_.-]{0,20}$/;
export const GRC_LIMITS = { maxPrefixLength: 20, minStart: 1, maxStart: 999_999_999, minDigits: 1, maxDigits: 9 } as const;

// "GRC-" + 45 with 5 digits → "GRC-00045" (longer numbers are never cut).
export function formatCustomGrc(prefix: string, digits: number, value: number): string {
  return `${prefix}${String(value).padStart(digits, '0')}`;
}

// The configuration as Settings shows it.
export interface GrcNumberingSettings {
  businessId: string;
  mode: GrcNumberingMode;
  prefix: string;
  startNumber: number;
  digits: number;
  /** The number the next custom card would get with the saved prefix (never below one already issued). */
  nextNumber: number;
  /** The next card's number when the custom format is on, for example "GRC-00045"; null for standard numbers. */
  nextGrcNumber: string | null;
  /** The lowest starting number allowed for the saved prefix (the next unused number). */
  minimumStart: number;
  updatedAt: string | null;
}

// The body of a save.
export interface UpdateGrcNumberingBody {
  mode: GrcNumberingMode;
  prefix: string;
  startNumber: number;
  digits: number;
}

// Reservation, bill, and conference hall booking number formats (owner request 2026-12-24 "business admin can set grc
// number, reservation no, bill no, conference hall booking no format"): the same choices as the GRC numbers (standard, or a
// prefix, starting number, and number of digits), one series per business for all its locations. The settings and the
// save body have the same shape as the GRC ones (nextGrcNumber is the next number of that kind).
export const DOCUMENT_NUMBER_KINDS = ['RESERVATION', 'BILL', 'HALL_BOOKING'] as const;
export type DocumentNumberKind = (typeof DOCUMENT_NUMBER_KINDS)[number];
// The kind in an address, e.g. /number-formats/hall-booking.
export const DOCUMENT_NUMBER_KIND_PATHS: Readonly<Record<DocumentNumberKind, string>> = { RESERVATION: 'reservation', BILL: 'bill', HALL_BOOKING: 'hall-booking' };
export type DocumentNumberSettings = GrcNumberingSettings;
