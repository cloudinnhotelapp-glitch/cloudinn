// Hotel assets / equipment register (owner request 2026-11-30: "record hotel assets/equipment such as fan, AC,
// refrigerator, etc., along with warranty/guarantee document scans, shop/vendor name, purchase details, and other
// relevant information"). Assets belong to a location; each can be placed in a room or somewhere else (lobby, kitchen),
// and carries its purchase details, the shop or vendor, its warranty or guarantee, and private scans (warranty card,
// invoice, photo).

export const ASSET_CATEGORIES = [
  'AIR_CONDITIONER',
  'FAN',
  'REFRIGERATOR',
  'TELEVISION',
  'WATER_HEATER',
  'WASHING_MACHINE',
  'KITCHEN_APPLIANCE',
  'COMPUTER_PRINTER',
  'CCTV_SECURITY',
  'GENERATOR_INVERTER',
  'FURNITURE',
  'OTHER',
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  AIR_CONDITIONER: 'Air conditioner (AC)',
  FAN: 'Fan',
  REFRIGERATOR: 'Refrigerator',
  TELEVISION: 'Television',
  WATER_HEATER: 'Water heater / geyser',
  WASHING_MACHINE: 'Washing machine',
  KITCHEN_APPLIANCE: 'Kitchen appliance',
  COMPUTER_PRINTER: 'Computer / printer',
  CCTV_SECURITY: 'CCTV / security',
  GENERATOR_INVERTER: 'Generator / inverter',
  FURNITURE: 'Furniture',
  OTHER: 'Other',
};

export const ASSET_STATUSES = ['IN_USE', 'UNDER_REPAIR', 'NOT_IN_USE', 'DISPOSED'] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = { IN_USE: 'In use', UNDER_REPAIR: 'Under repair', NOT_IN_USE: 'Not in use', DISPOSED: 'Disposed' };

// Warranty (repair or replace by the maker) or guarantee (replace or refund by the seller).
export const ASSET_COVERAGE_TYPES = ['WARRANTY', 'GUARANTEE'] as const;
export type AssetCoverageType = (typeof ASSET_COVERAGE_TYPES)[number];
export const ASSET_COVERAGE_LABELS: Record<AssetCoverageType, string> = { WARRANTY: 'Warranty', GUARANTEE: 'Guarantee' };

// Where an asset's cover stands today.
export const ASSET_COVERAGE_STATES = ['ACTIVE', 'EXPIRING', 'EXPIRED', 'NONE'] as const;
export type AssetCoverageState = (typeof ASSET_COVERAGE_STATES)[number];
export const ASSET_COVERAGE_STATE_LABELS: Record<AssetCoverageState, string> = { ACTIVE: 'Covered', EXPIRING: 'Ending soon', EXPIRED: 'Expired', NONE: 'No warranty' };

// Cover ending within this many days counts as "ending soon".
export const ASSET_EXPIRING_DAYS = 30;

export const ASSET_DOCUMENT_KINDS = ['WARRANTY_CARD', 'GUARANTEE_CARD', 'INVOICE', 'PHOTO', 'MANUAL', 'OTHER'] as const;
export type AssetDocumentKind = (typeof ASSET_DOCUMENT_KINDS)[number];
export const ASSET_DOCUMENT_KIND_LABELS: Record<AssetDocumentKind, string> = {
  WARRANTY_CARD: 'Warranty card',
  GUARANTEE_CARD: 'Guarantee card',
  INVOICE: 'Purchase invoice / bill',
  PHOTO: 'Photo',
  MANUAL: 'Manual',
  OTHER: 'Other',
};
// At most this many files per asset (JPG, PNG, or PDF up to 5 MB each, like guest ID files).
export const ASSET_DOCUMENT_MAX_PER_ASSET = 10;

// Adds days to a "YYYY-MM-DD" date.
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// Where the cover stands on `today` ("YYYY-MM-DD" at the hotel): none without an end date; expired after the end date;
// ending soon within ASSET_EXPIRING_DAYS days (the end date itself still covered); otherwise covered.
export function assetCoverageState(coverageEndsOn: string | null, today: string): AssetCoverageState {
  if (!coverageEndsOn) return 'NONE';
  if (coverageEndsOn < today) return 'EXPIRED';
  if (coverageEndsOn <= addDays(today, ASSET_EXPIRING_DAYS)) return 'EXPIRING';
  return 'ACTIVE';
}

// The cover's end date from the purchase date and a length in months ("12 months from 2026-01-15" ends 2027-01-14).
// Months that are too short end on their last day (from 2026-01-31, 1 month ends 2026-02-27).
export function coverageEndFromMonths(purchaseDate: string, months: number): string {
  const [y, m, d] = purchaseDate.split('-').map(Number) as [number, number, number];
  const targetMonth = m - 1 + months;
  const year = y + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const same = new Date(Date.UTC(year, month, Math.min(d, lastDay))).toISOString().slice(0, 10);
  return addDays(same, -1);
}

// One asset.
export interface AssetView {
  id: string;
  name: string;
  category: AssetCategory;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  /** The hotel's own label or tag number on the item. */
  assetTag: string | null;
  room: { id: string; roomNumber: string } | null;
  /** Where it is when not in a room (Lobby, Kitchen, Reception). */
  placement: string | null;
  quantity: number;
  status: AssetStatus;
  vendorName: string | null;
  vendorPhone: string | null;
  vendorAddress: string | null;
  invoiceNumber: string | null;
  purchaseDate: string | null;
  /** Price paid in total, "12500.00", or null. */
  purchasePrice: string | null;
  coverageType: AssetCoverageType | null;
  coverageEndsOn: string | null;
  coverageState: AssetCoverageState;
  /** Service centre or technician to call. */
  serviceContact: string | null;
  notes: string | null;
  documentCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// The asset list with its counters (counters cover the whole location, not just the filtered list).
export interface AssetList {
  items: AssetView[];
  total: number;
  page: number;
  pageSize: number;
  counts: { assets: number; covered: number; expiring: number; expired: number; underRepair: number };
  currencyCode: string;
}

// A room the asset form offers.
export interface AssetRoomOption {
  id: string;
  roomNumber: string;
}

// One uploaded asset document (never includes the storage key).
export interface AssetDocumentView {
  id: string;
  kind: AssetDocumentKind;
  fileName: string;
  /** Pictures are stored as WebP since 2026-12-08 (older ones stay JPG or PNG). */
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
}
