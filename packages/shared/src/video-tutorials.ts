// Video Tutorials (owner request 2026-12-05): step-by-step videos about CloudMyHotel in English and Malayalam. The Super Admin
// manages the library; Business Admins, Managers, and Receptionists watch published tutorials ("tutorials.view"). Each
// tutorial has one video per spoken language (an uploaded file or an https link to a video file), with optional WebVTT
// subtitles in the same language.

// The spoken languages a tutorial can have, in display order.
export const TUTORIAL_LANGUAGES = ['en', 'ml'] as const;
export type TutorialLanguage = (typeof TUTORIAL_LANGUAGES)[number];

// How each language is named on screen (Malayalam in its own script).
export const TUTORIAL_LANGUAGE_LABELS: Record<TutorialLanguage, string> = { en: 'English', ml: 'മലയാളം' };

// Upload limits.
export const TUTORIAL_VIDEO_MAX_BYTES = 500 * 1024 * 1024;
export const TUTORIAL_THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;
export const TUTORIAL_SUBTITLE_MAX_BYTES = 1024 * 1024;
/** Longest accepted duration: 4 hours. */
export const TUTORIAL_MAX_DURATION_SECONDS = 4 * 60 * 60;

// Video file kinds accepted for upload.
export const TUTORIAL_VIDEO_CONTENT_TYPES = ['video/mp4', 'video/webm'] as const;
export type TutorialVideoContentType = (typeof TUTORIAL_VIDEO_CONTENT_TYPES)[number];

// A tutorial category (the list is fixed and kept by CloudMyHotel).
export interface VideoTutorialCategory {
  id: string;
  name: string;
  nameMl: string;
  slug: string;
  displayOrder: number;
  /** Published tutorials in the category (business list) or all tutorials (Super Admin list). */
  tutorialCount: number;
}

// One spoken-language version of a tutorial.
export interface VideoTutorialLanguageVersion {
  id: string;
  language: TutorialLanguage;
  /** UPLOAD: stored by CloudMyHotel and streamed by the API; URL: an https link to a video file elsewhere. */
  source: 'UPLOAD' | 'URL';
  /** Where the browser plays the video from: the API's streaming address, or the external link. */
  videoUrl: string;
  /** The API address of the WebVTT subtitles, or null when there are none. */
  subtitleUrl: string | null;
  durationSeconds: number | null;
  /** Uploaded files only: the size in bytes and the original file names (Super Admin only). */
  videoSizeBytes?: number | null;
  videoFileName?: string | null;
  subtitleFileName?: string | null;
}

// A tutorial as listed and played.
export interface VideoTutorialSummary {
  id: string;
  title: string;
  titleMl: string | null;
  description: string | null;
  descriptionMl: string | null;
  category: { id: string; name: string; nameMl: string; slug: string };
  /** The API address of the thumbnail image, or null when none was uploaded. */
  thumbnailUrl: string | null;
  displayOrder: number;
  isPublished: boolean;
  publishedAt: string | null;
  languages: VideoTutorialLanguageVersion[];
  updatedAt: string;
}

// Super Admin: new tutorial or changed details (languages, thumbnail, and publishing have their own requests).
export interface SaveVideoTutorialRequest {
  title: string;
  titleMl?: string | null;
  description?: string | null;
  descriptionMl?: string | null;
  categoryId: string;
  displayOrder?: number;
}

// The duration as "m:ss" or "h:mm:ss".
export function formatTutorialDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
  const whole = Math.round(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

// The title in the chosen language, falling back to English.
export function tutorialTitle(tutorial: Pick<VideoTutorialSummary, 'title' | 'titleMl'>, language: TutorialLanguage): string {
  return language === 'ml' && tutorial.titleMl ? tutorial.titleMl : tutorial.title;
}

// The description in the chosen language, falling back to English.
export function tutorialDescription(tutorial: Pick<VideoTutorialSummary, 'description' | 'descriptionMl'>, language: TutorialLanguage): string | null {
  return language === 'ml' && tutorial.descriptionMl ? tutorial.descriptionMl : tutorial.description;
}

// ───────────── Feature videos of the reseller landing page (owner request 2026-12-10) ─────────────
// The six main features shown as boxes on the public reseller landing page, each with its points. Each feature plays
// one published Help Center tutorial ("based on these add videos for that"); the Super Admin chooses which on the
// Pricing page. Until a choice is saved, each feature plays its default tutorial (found by its English title) when it
// is published.
export interface LandingFeature {
  key: string;
  title: string;
  points: readonly string[];
  /** English title of the tutorial played until the Super Admin chooses. */
  defaultTutorial: string;
}
export const LANDING_FEATURES = [
  { key: 'front-desk', title: 'Front desk', points: ['Reservations and group bookings', 'Walk-in check-in and check-out', 'Live room status board'], defaultTutorial: 'How to Create a New Room Reservation' },
  { key: 'billing', title: 'Billing & payments', points: ['GST bills', 'Payments, refunds, and credit notes', 'Invoices ready to print or share'], defaultTutorial: 'How to Open and Read a Guest Bill' },
  { key: 'housekeeping', title: 'Housekeeping & maintenance', points: ['Cleaning tasks for every room', 'Room issues and repairs', 'Inventory and hotel assets'], defaultTutorial: 'How to Manage Housekeeping (Clean and Dirty Rooms)' },
  { key: 'staff', title: 'Staff management', points: ['Attendance with photo punch-in', 'Shifts and salaries', 'Permissions for every role'], defaultTutorial: 'How to View and Manage Staff Attendance' },
  { key: 'guests', title: 'Guests & marketing', points: ['Guest records and enquiries', 'Offers on WhatsApp and spin wheel offers', 'Google reviews and a hotel website'], defaultTutorial: 'How to Message a Customer on WhatsApp' },
  { key: 'reports', title: 'Reports', points: ['Occupancy and revenue', 'Operations reports', 'Every location in one place'], defaultTutorial: 'How to View the Occupancy Report' },
] as const satisfies readonly LandingFeature[];
export type LandingFeatureKey = (typeof LANDING_FEATURES)[number]['key'];
export const LANDING_FEATURE_KEYS = LANDING_FEATURES.map((feature) => feature.key) as LandingFeatureKey[];

/** The tutorial each feature plays (null: points only). Always all six features, in page order. */
export interface FeatureVideoChoice {
  feature: LandingFeatureKey;
  tutorialId: string | null;
}
export interface FeatureVideoSelection {
  features: FeatureVideoChoice[];
}
/** A feature's video as the landing page lists it. */
export interface LandingFeatureVideo {
  feature: LandingFeatureKey;
  tutorial: VideoTutorialSummary;
}
