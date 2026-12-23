// Guest shapes shared by the API and the web app (Phase 6.1). Guests belong to a business (not to one location), so every
// location of the business sees the same guest list. Dates are ISO strings, exactly as they arrive in JSON.

// Identity document kinds, mirrored from the database enum GuestDocumentType.
// Aadhaar is listed first (owner request 2026-11-19 "include adhar").
export const GUEST_DOCUMENT_TYPES = ['AADHAAR', 'PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENSE', 'VISA', 'OTHER'] as const;

// One identity document kind.
export type GuestDocumentType = (typeof GUEST_DOCUMENT_TYPES)[number];

// Which side of the ID a file shows (owner request 2026-12-22 "shows uploaded files with front and back label").
export const GUEST_DOCUMENT_SIDES = ['FRONT', 'BACK'] as const;
export type GuestDocumentSide = (typeof GUEST_DOCUMENT_SIDES)[number];
export const GUEST_DOCUMENT_SIDE_LABELS: Readonly<Record<GuestDocumentSide, string>> = { FRONT: 'Front', BACK: 'Back' };

// Display labels for identity document kinds.
export const GUEST_DOCUMENT_TYPE_LABELS: Readonly<Record<GuestDocumentType, string>> = {
  AADHAAR: 'Aadhaar',
  PASSPORT: 'Passport',
  NATIONAL_ID: 'National ID',
  DRIVING_LICENSE: 'Driving licence',
  VISA: 'Visa',
  OTHER: 'Other ID',
};

// One row of the guest list. The ID number is masked (last 4 characters only); the full number is on the detail view.
export interface GuestSummary {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  country: string | null;
  nationality: string | null;
  idDocumentType: GuestDocumentType | null;
  /** For example "•••• 4321"; null when no ID number is recorded. */
  idDocumentNumberMasked: string | null;
  reservationCount: number;
  /** The guest agreed to receive offers (advertisements) on WhatsApp. */
  whatsappOffersConsent: boolean;
  createdAt: string;
}

/** A row of the Guests list: the summary, the uploaded ID files, and what the guest paid. */
export interface GuestListItem extends GuestSummary {
  documentCount: number;
  /** Money received for the guest's bookings, after reversals and refunds, per currency; empty when nothing was paid. */
  totalPaid: { currencyCode: string; amount: string }[];
  /** The guest's latest Guest Registration Card number (owner request 2026-12-22 "add grcno"); null before any check-in. */
  latestGrcNumber: string | null;
}

/** Most extra IDs a guest can have besides the main ID (owner request 2026-12-18). */
export const GUEST_OTHER_IDS_MAX = 4;

/** One more ID of the guest: its type and number. */
export interface GuestOtherId {
  type: GuestDocumentType;
  number: string;
}

// The full guest profile. `notes` is present only for roles allowed to read restricted notes (`notesVisible` says which).
export interface GuestDetail extends Omit<GuestSummary, 'idDocumentNumberMasked'> {
  addressLine: string | null;
  state: string | null;
  postalCode: string | null;
  /** Date only, "YYYY-MM-DD". */
  dateOfBirth: string | null;
  idDocumentNumber: string | null;
  /** The guest's GST number (GSTIN), if any. */
  gstin: string | null;
  /** The guest's company, if any (owner request 2026-12-21). */
  companyName: string | null;
  companyAddress: string | null;
  /** More IDs besides the main one (empty when none). */
  otherIds: GuestOtherId[];
  notesVisible: boolean;
  notes: string | null;
  /** Uploaded ID files (Phase 6.2 adds uploads); deleted files are not counted. */
  documentCount: number;
  /** When the WhatsApp offers agreement was recorded; null when the guest has not agreed. */
  whatsappOffersConsentAt: string | null;
  updatedAt: string;
}

// Largest ID file the server accepts (5 MB), and the most stored files one guest may have.
export const GUEST_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const GUEST_DOCUMENT_MAX_PER_GUEST = 20;

// File kinds accepted for ID documents: JPG/JPEG, PNG, and PDF (the server checks the extension, the browser's type,
// and the file's actual content).
export const GUEST_DOCUMENT_CONTENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export type GuestDocumentContentType = (typeof GUEST_DOCUMENT_CONTENT_TYPES)[number];
/** How a document is stored: pictures as compressed WebP since 2026-12-08 (older ones stay JPG or PNG), PDFs unchanged. */
export type GuestDocumentStoredType = GuestDocumentContentType | 'image/webp';

// Value for a file input's "accept" attribute.
export const GUEST_DOCUMENT_ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';

// One uploaded ID file of a guest (metadata only: the file itself is fetched through the authorized content endpoint,
// never through a public link).
export interface GuestDocumentSummary {
  id: string;
  documentType: GuestDocumentType;
  /** Front or back of the ID; null for older files and extra files. */
  side: GuestDocumentSide | null;
  /** The name the file had on the uploader's computer (cleaned up; shown for recognition only, never used for storage). */
  fileName: string;
  contentType: GuestDocumentStoredType;
  sizeBytes: number;
  uploadedBy: { id: string; name: string };
  location: { id: string; name: string };
  uploadedAt: string;
}