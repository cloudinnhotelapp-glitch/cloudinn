// CloudMyHotel app rating (owner request 2026-12-11: "Need a popup in every month 15th review about our cloud app. How's your
// experience? 😔😐🙂😍 Anything we can improve? (Optional)", also from the account menu at the top right). Business users
// (Admin, Manager, Receptionist) see the popup once a month from the 15th (hotel date) until they answer or dismiss it;
// the Super Admin reads the ratings and comments.

export const APP_FEEDBACK_RATINGS = [1, 2, 3, 4] as const;
export type AppFeedbackRating = (typeof APP_FEEDBACK_RATINGS)[number];
export const APP_FEEDBACK_FACES: Record<AppFeedbackRating, { emoji: string; label: string }> = {
  1: { emoji: '😔', label: 'Not happy' },
  2: { emoji: '😐', label: 'Okay' },
  3: { emoji: '🙂', label: 'Good' },
  4: { emoji: '😍', label: 'Love it' },
};

/** The day of the month from which the popup asks. */
export const APP_FEEDBACK_PROMPT_DAY = 15;

export const APP_FEEDBACK_SOURCES = ['MONTHLY_POPUP', 'ACCOUNT_MENU'] as const;
export type AppFeedbackSource = (typeof APP_FEEDBACK_SOURCES)[number];
export const APP_FEEDBACK_SOURCE_LABELS: Record<AppFeedbackSource, string> = { MONTHLY_POPUP: 'Monthly popup', ACCOUNT_MENU: 'Account menu' };

// Whether the popup should ask the signed-in user now.
export interface AppFeedbackPrompt {
  show: boolean;
  /** Hotel month, "YYYY-MM". */
  period: string;
}

// Ratings the Super Admin has not seen yet (the red count on the App Feedback menu entry).
export interface AppFeedbackUnseen {
  count: number;
}

export const APP_FEEDBACK_ADMIN_LINK = '/super-admin/app-feedback';

// One rating, for the Super Admin.
export interface AppFeedbackItem {
  id: string;
  createdAt: string;
  rating: AppFeedbackRating;
  /** What the user wrote about their experience. */
  experience: string | null;
  /** Anything we can improve. */
  comment: string | null;
  source: AppFeedbackSource;
  period: string;
  business: { id: string; name: string };
  /** Null once the user was deleted. */
  user: { name: string } | null;
  role: string;
}

// The Super Admin's page: totals for the chosen month (or all time), the months with ratings, and the latest ratings.
export interface AppFeedbackOverview {
  /** withComment: ratings with any text (experience or suggestion). */
  summary: { count: number; average: number | null; byRating: Record<AppFeedbackRating, number>; withComment: number };
  months: { period: string; count: number; average: number }[];
  items: AppFeedbackItem[];
}
