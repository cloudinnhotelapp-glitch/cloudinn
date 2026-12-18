// The AI Assistant for business users (owner requests 2026-12-09 and 2026-12-12: "AI-powered Malayalam and English
// Chatbot Assistant"). A user types or speaks in Malayalam, English or Manglish; the assistant (Google Gemini, with function
// calling) answers in the same language from the hotel's own data, through the same services and permission checks as
// the screens. It can also prepare changes (create, edit or cancel a reservation, check a guest in or out); a change is
// only made after the user confirms it on the action card, and the result (booking number, bill number, status) is the
// real one returned by CloudMyHotel. Conversations are kept per user; every AI action is in the audit log.

/** Speech recognition languages of the microphone ("auto" lets the speech service detect Malayalam or English). */
export const ASSISTANT_LANGUAGES = ['auto', 'ml', 'en'] as const;
export type AssistantLanguage = (typeof ASSISTANT_LANGUAGES)[number];
export const ASSISTANT_LANGUAGE_LABELS: Record<AssistantLanguage, string> = { auto: 'Auto', ml: 'മലയാളം', en: 'English' };
/** Browser speech recognition language for each choice (used when the server cannot transcribe). */
export const ASSISTANT_SPEECH_LANG: Record<AssistantLanguage, string> = { auto: 'ml-IN', ml: 'ml-IN', en: 'en-IN' };

/** Whether the assistant can be used (permission, feature, and a Gemini key on the server), and its voice abilities. */
export interface AssistantStatus {
  available: boolean;
  /** Why it is not available (no key on the server, no location chosen). */
  reason: string | null;
  /** The server transcribes speech (Gemini); otherwise the browser's own recognition is used where it exists. */
  transcription: boolean;
  /** The server reads answers aloud (Gemini speech); otherwise the browser's own voice is used. */
  speech: boolean;
  /** What this user may ask the assistant to look up or do (from the user's permissions). */
  capabilities: AssistantCapability[];
}

/** What the assistant can do, each needing the permission(s) the matching screen needs. */
export const ASSISTANT_CAPABILITIES = ['availability', 'reservations', 'reservationChanges', 'cancel', 'guests', 'checkInOut', 'roomStatus', 'bills', 'summary', 'housekeeping'] as const;
export type AssistantCapability = (typeof ASSISTANT_CAPABILITIES)[number];
export const ASSISTANT_CAPABILITY_LABELS: Record<AssistantCapability, string> = {
  availability: 'Room availability',
  reservations: 'Find reservations',
  reservationChanges: 'Create and edit reservations',
  cancel: 'Cancel reservations',
  guests: 'Guest search',
  checkInOut: 'Check-in and checkout',
  roomStatus: 'Room status and occupancy',
  bills: 'Bills and pending payments',
  summary: 'Occupancy and revenue summary',
  housekeeping: 'Housekeeping status',
};

/** The changes the assistant can prepare; each is made only after the user confirms it. */
export const ASSISTANT_ACTION_KINDS = ['CREATE_RESERVATION', 'UPDATE_RESERVATION', 'CANCEL_RESERVATION', 'CHECK_IN', 'CHECK_OUT'] as const;
export type AssistantActionKind = (typeof ASSISTANT_ACTION_KINDS)[number];
export const ASSISTANT_ACTION_LABELS: Record<AssistantActionKind, string> = {
  CREATE_RESERVATION: 'Create reservation',
  UPDATE_RESERVATION: 'Edit reservation',
  CANCEL_RESERVATION: 'Cancel reservation',
  CHECK_IN: 'Check in',
  CHECK_OUT: 'Check out',
};

export const ASSISTANT_ACTION_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED', 'FAILED', 'EXPIRED'] as const;
export type AssistantActionStatus = (typeof ASSISTANT_ACTION_STATUSES)[number];
export const ASSISTANT_ACTION_STATUS_LABELS: Record<AssistantActionStatus, string> = {
  PENDING: 'Waiting for your confirmation',
  CONFIRMED: 'Done',
  CANCELLED: 'Cancelled',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
};

/** A prepared change, shown as a card with Confirm and Cancel. */
export interface AssistantActionView {
  id: string;
  kind: AssistantActionKind;
  status: AssistantActionStatus;
  /** What will be done, line by line ("Guest: Tini", "Room: 105", "Check-in: 12 Dec 2026"). */
  details: { label: string; value: string }[];
  /** After it was done: what CloudMyHotel returned, and where to open it. */
  result: { text: string; reference: string | null; link: string | null } | null;
  /** Why it failed (CloudMyHotel's own message). */
  error: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface AssistantMessageView {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** The hotel data the answer looked at (shown as small labels). */
  sources: AssistantCapability[];
  /** A change the assistant prepared in this answer. */
  action: AssistantActionView | null;
  createdAt: string;
}

export interface AssistantConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AssistantConversationDetail extends AssistantConversationSummary {
  messages: AssistantMessageView[];
}

/** What the chat sends: the new message, and the conversation to continue (none: a new one). */
export interface AssistantChatRequest {
  conversationId: string | null;
  message: string;
}

/** The reply: the conversation with the user's message and the assistant's answer added. */
export interface AssistantChatResponse {
  conversation: AssistantConversationSummary;
  messages: AssistantMessageView[];
}

/** Confirming or cancelling an action: the action as it is now, and the assistant's follow-up message. */
export interface AssistantActionResponse {
  action: AssistantActionView;
  message: AssistantMessageView;
}

/** Suggested commands shown in an empty chat (tapping one sends it). */
export const ASSISTANT_SUGGESTIONS: { text: string; capability: AssistantCapability }[] = [
  { text: 'ഇന്ന് ഏതൊക്കെ room available ആണ്?', capability: 'availability' },
  { text: 'Today occupancy and revenue summary', capability: 'summary' },
  { text: 'ഇന്നത്തെ arrivals കാണിക്കൂ', capability: 'reservations' },
  { text: 'Pending payments ullath aarokke?', capability: 'bills' },
  { text: 'Housekeeping status enthaanu?', capability: 'housekeeping' },
  { text: 'Book room 101 for Anu from today to tomorrow', capability: 'reservationChanges' },
];

/** Limits. */
export const ASSISTANT_MAX_TEXT = 1000;
export const ASSISTANT_SPEECH_MAX = 1500;
/** Largest recording the server transcribes (bytes). */
export const ASSISTANT_AUDIO_MAX_BYTES = 10 * 1024 * 1024;
/** Minutes a prepared change can still be confirmed. */
export const ASSISTANT_ACTION_TTL_MINUTES = 15;

// ───────────── Super Admin settings (owner request 2026-12-12: "add option to set apikey in super admin") ─────────────

/** Gemini chat models offered in the Super Admin settings (any other model name can still be set with GEMINI_MODEL). */
export const ASSISTANT_CHAT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'] as const;
/** Gemini voices for spoken replies (all of them speak Malayalam and English). */
export const ASSISTANT_TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Zephyr', 'Aoede', 'Leda', 'Orus', 'Fenrir', 'Callirrhoe', 'Autonoe', 'Despina', 'Erinome', 'Achernar', 'Gacrux', 'Sulafat', 'Vindemiatrix'] as const;

/** Where the Gemini key in use comes from: saved in the Super Admin console, the server's GEMINI_API_KEY, or nowhere. */
export type AssistantKeySource = 'console' | 'server' | 'none';

export interface AssistantSettingsView {
  /** True when a key is in use (from the console or the server). */
  configured: boolean;
  keySource: AssistantKeySource;
  /** The last characters of the key in use ("AIza…abcd"); the key itself is never returned. */
  keyHint: string | null;
  /** True when a key is saved in the console but cannot be read any more (the server's SESSION_SECRET changed). */
  keyUnreadable: boolean;
  model: string;
  voiceInput: boolean;
  spokenReplies: boolean;
  voice: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface SaveAssistantSettingsInput {
  /** A new key; leave out (or empty) to keep the saved one. */
  apiKey?: string;
  /** Removes the key saved in the console (the server's GEMINI_API_KEY, if any, is then used). */
  removeKey?: boolean;
  model: string;
  voiceInput: boolean;
  spokenReplies: boolean;
  voice: string;
}

export interface TestAssistantKeyInput {
  /** A key to test before saving; leave out to test the key in use. */
  apiKey?: string;
}

export interface AssistantKeyTestResult {
  ok: boolean;
  message: string;
}

// The full Gemini key saved in the console, returned only after the Super Admin re-enters their password (owner request
// 2026-12-13 "view full key display here").
export interface AssistantKeyReveal {
  apiKey: string;
}
