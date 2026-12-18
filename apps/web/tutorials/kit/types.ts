// The shape of one tutorial script (owner request 2026-12-05). A script follows the requested structure: introduction,
// navigation, step-by-step demonstration, important notes, final result, and conclusion. Every step is one narration
// line (English, and Malayalam once a Malayalam voice is available) and the actions shown while it is spoken.
import type { APIRequestContext, Page } from '@playwright/test';
import type { Director } from './director';

// The demo hotel made for each recording (apps/api/test/support/tutorial-demo.ts).
export interface DemoHotel {
  businessId: string;
  businessName: string;
  location: { id: string; name: string };
  rooms: { id: string; roomNumber: string }[];
  users: Record<'ADMIN' | 'MANAGER' | 'RECEPTIONIST', { id: string; name: string; email: string; password: string; role: string }>;
  guests: { id: string; fullName: string }[];
  /** A test Super Admin (test database only), for publishing checks. */
  superAdmin: { email: string; password: string };
}

// One narration line and what happens on screen meanwhile.
export interface TutorialStep {
  en: string;
  ml?: string;
  run?: (director: Director, demo: DemoHotel) => Promise<void>;
}

// One tutorial.
export interface TutorialScript {
  /** Stable id, also the output folder name. */
  id: string;
  /** Module letter and name from the owner's list (A. Getting Started, …). */
  module: string;
  /** Tutorial category slug (video_tutorial_categories.slug). */
  category: string;
  title: string;
  titleMl?: string;
  description: string;
  descriptionMl?: string;
  /** Order within the category. */
  order: number;
  /** Who is shown doing it. */
  role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST';
  /** false: the video starts signed out (the sign-in tutorial). */
  signedIn?: boolean;
  /** The demo hotel: "empty" (rooms and a few guests; the default) or "busy" (guests in house, an arrival, a departure, an overdue checkout, a room to clean, one under maintenance, an enquiry due). */
  scene?: 'empty' | 'busy';
  /** First address opened. */
  start: string;
  /** Prepares data through the API before the recording (signed in as the role). */
  prepare?: (api: APIRequestContext, demo: DemoHotel, page: Page) => Promise<void>;
  steps: TutorialStep[];
}

// A tutorial from the checklist that has no recording script yet.
export interface PlannedTutorial {
  id: string;
  module: string;
  category: string;
  title: string;
  /** Why it is not recorded (for example, the feature does not exist in CloudMyHotel). */
  note?: string;
}
