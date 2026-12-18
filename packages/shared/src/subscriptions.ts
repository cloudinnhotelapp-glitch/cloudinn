// Business subscriptions (owner request 2026-12-04): the Super Admin records each payment a business makes and the
// subscription period it pays for. A business's users (every role, Staff included) can use CloudMyHotel only while one of its
// subscriptions is Active and today's date (the server's date, UTC) lies between its start and end dates, both included.

/** Plan lengths; Custom uses the dates entered. */
export const SUBSCRIPTION_PLANS = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'CUSTOM'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];

/** Stored status of one subscription; an Active subscription whose end date has passed is turned into Expired by the server. */
export const SUBSCRIPTION_STATUSES = ['ACTIVE', 'PENDING', 'EXPIRED', 'SUSPENDED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const SUBSCRIPTION_CURRENCIES = ['AED', 'INR', 'USD'] as const;
export type SubscriptionCurrency = (typeof SUBSCRIPTION_CURRENCIES)[number];

// UPI added (owner request 2026-12-07 "payment method include upi").
export const SUBSCRIPTION_PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'UPI', 'CREDIT_CARD', 'ONLINE_PAYMENT', 'OTHER'] as const;
export type SubscriptionPaymentMethod = (typeof SUBSCRIPTION_PAYMENT_METHODS)[number];

export const SUBSCRIPTION_PLAN_LABELS: Record<SubscriptionPlan, string> = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  HALF_YEARLY: 'Half-Yearly',
  YEARLY: 'Yearly',
  CUSTOM: 'Custom',
};

/**
 * Terms of one year or more (owner request 2026-12-11 "flexible customer subscriptions for 1 year or more"): a Yearly
 * subscription runs for 1 to SUBSCRIPTION_MAX_YEARS whole years. Older rows have no term stored and count as one year.
 */
export const SUBSCRIPTION_MAX_YEARS = 10;

/** Whole years a subscription covers: its stored term for a Yearly plan (1 when none is stored), otherwise null. */
export function subscriptionYears(plan: SubscriptionPlan, termYears: number | null | undefined): number | null {
  return plan === 'YEARLY' ? (termYears ?? 1) : null;
}

/** The plan as shown: "Yearly" for one year, "3 Years" for a longer Yearly term, otherwise the plan's own name. */
export function subscriptionPlanLabel(plan: SubscriptionPlan, termYears?: number | null): string {
  const years = subscriptionYears(plan, termYears);
  return years && years > 1 ? `${years} Years` : SUBSCRIPTION_PLAN_LABELS[plan];
}

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  ACTIVE: 'Active',
  PENDING: 'Pending',
  EXPIRED: 'Expired',
  SUSPENDED: 'Suspended',
};

export const SUBSCRIPTION_PAYMENT_METHOD_LABELS: Record<SubscriptionPaymentMethod, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  UPI: 'UPI',
  CREDIT_CARD: 'Credit Card',
  ONLINE_PAYMENT: 'Online Payment',
  OTHER: 'Other',
};

/**
 * Where a business stands today:
 * - ACTIVE: an Active subscription covers today (access allowed)
 * - NOT_STARTED: the next Active subscription starts later
 * - PENDING: a subscription is recorded but not activated yet
 * - SUSPENDED: the Super Admin suspended the subscription (or the business)
 * - EXPIRED: every subscription has ended
 * - NONE: no subscription was ever recorded
 */
export const SUBSCRIPTION_STATES = ['ACTIVE', 'NOT_STARTED', 'PENDING', 'SUSPENDED', 'EXPIRED', 'NONE'] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

export const SUBSCRIPTION_STATE_LABELS: Record<SubscriptionState, string> = {
  ACTIVE: 'Active',
  NOT_STARTED: 'Not started',
  PENDING: 'Pending',
  SUSPENDED: 'Suspended',
  EXPIRED: 'Expired',
  NONE: 'No subscription',
};

/** The messages a blocked business sees (wording from the owner's request). */
export const SUBSCRIPTION_BLOCKED_MESSAGES: Record<Exclude<SubscriptionState, 'ACTIVE'>, string> = {
  EXPIRED: 'Your CloudMyHotel subscription has expired. Please contact the administrator to renew your subscription and continue using CloudMyHotel.',
  NONE: 'Your CloudMyHotel subscription is not activated yet. Please contact the administrator.',
  PENDING: 'Your CloudMyHotel subscription is not activated yet. Please contact the administrator.',
  NOT_STARTED: 'Your subscription has not started yet.',
  SUSPENDED: 'Your CloudMyHotel account has been temporarily suspended. Please contact the administrator.',
};

/** Error code the API sends (with a 403) when a business's subscription does not allow access. */
export const SUBSCRIPTION_INACTIVE_CODE = 'SUBSCRIPTION_INACTIVE';

/** Business page shown while the subscription does not allow access. */
export const SUBSCRIPTION_PAGE_PATH = '/subscription';

/**
 * Who received a payment and who added a subscription: a name typed in (owner request 2026-12-08 "change to text box not
 * select box"; was a choice of three partners, 2026-12-04), 2 to 60 characters.
 */
export const SUBSCRIPTION_PERSON_MAX = 60;

/** Days before the end date from which an Active subscription counts as "expiring soon". */
export const SUBSCRIPTION_EXPIRY_WARNING_DAYS = 30;

/** What a business user's session says about the subscription (shown on the blocked page). */
export interface SubscriptionAccess {
  access: boolean;
  state: SubscriptionState;
  /** Null when access is allowed. */
  message: string | null;
  /** The subscription that covers today, or the next one (Not started / Pending), or null. */
  startDate: string | null;
  endDate: string | null;
  /** The end date of the latest subscription that has ended, for the Expired page. */
  previousEndDate: string | null;
  /** While Active: whole days from today (server date) to the end date, 0 on the last day; otherwise null. */
  daysLeft: number | null;
  /**
   * True while Active when the end date is within SUBSCRIPTION_EXPIRY_WARNING_DAYS and no renewal (an Active or Pending
   * subscription starting after it) is recorded yet. Drives the renewal notice in the header (owner request 2026-12-04).
   */
  renewalDue: boolean;
}

/**
 * Days before the end date from which the Super Admin's bell lists an Active subscription that has no renewal yet
 * (owner request 2026-12-09: "expiring soon customer (10 days before) also need to show notification").
 */
export const SUBSCRIPTION_ENDING_NOTIFY_DAYS = 10;

/** The subscriptions ending soon, for the Super Admin's bell (live: a business leaves the list once renewed). */
export interface SubscriptionsEndingSoon {
  days: number;
  today: string;
  /** Soonest first. */
  items: { businessId: string; businessName: string; plan: SubscriptionPlan; termYears: number | null; endDate: string; daysLeft: number }[];
}

/** From this many days left, the renewal notice turns red. */
export const SUBSCRIPTION_URGENT_DAYS = 7;

/** Whole days from one date to another (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Days left and whether a renewal is due, for the current Active subscription (see SubscriptionAccess). */
export function subscriptionRenewalOf(
  periods: readonly SubscriptionPeriod[],
  state: SubscriptionState,
  current: SubscriptionPeriod | null,
  today: string,
  warningDays: number = SUBSCRIPTION_EXPIRY_WARNING_DAYS,
): { daysLeft: number | null; renewalDue: boolean } {
  if (state !== 'ACTIVE' || !current) return { daysLeft: null, renewalDue: false };
  const daysLeft = daysBetween(today, current.endDate);
  const renewed = periods.some((p) => p.id !== current.id && (p.status === 'ACTIVE' || p.status === 'PENDING') && p.startDate > current.endDate);
  return { daysLeft, renewalDue: daysLeft <= warningDays && !renewed };
}

/** The fields of a subscription that decide the state (dates as YYYY-MM-DD). */
export interface SubscriptionPeriod {
  id: string;
  status: SubscriptionStatus;
  startDate: string;
  endDate: string;
}

/** Today's date as YYYY-MM-DD in UTC (the server's clock; subscriptions never trust the browser's date). */
export function subscriptionToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Decides where a business stands on the given day. An Active subscription covering the day wins (so a new subscription
 * restores access even next to a suspended one); then a suspended one covering the day; then a pending one covering it;
 * then the next one that has not started; then the latest that has ended.
 */
export function subscriptionStateOf<T extends SubscriptionPeriod>(
  subscriptions: readonly T[],
  today: string,
  businessSuspended = false,
): { state: SubscriptionState; current: T | null; previousEndDate: string | null } {
  const ended = subscriptions.filter((s) => s.endDate < today || s.status === 'EXPIRED').sort((a, b) => b.endDate.localeCompare(a.endDate));
  const previousEndDate = ended[0]?.endDate ?? null;
  const live = subscriptions.filter((s) => s.status !== 'EXPIRED' && s.endDate >= today);
  const covering = live.filter((s) => s.startDate <= today);
  const upcoming = live.filter((s) => s.startDate > today && s.status !== 'SUSPENDED').sort((a, b) => a.startDate.localeCompare(b.startDate));
  const pick = (state: SubscriptionState, current: T | null) => ({ state, current, previousEndDate });
  const active = covering.find((s) => s.status === 'ACTIVE');
  if (businessSuspended) return pick('SUSPENDED', active ?? covering[0] ?? upcoming[0] ?? ended[0] ?? null);
  if (active) return pick('ACTIVE', active);
  const suspended = covering.find((s) => s.status === 'SUSPENDED');
  if (suspended) return pick('SUSPENDED', suspended);
  const pending = covering.find((s) => s.status === 'PENDING');
  if (pending) return pick('PENDING', pending);
  const next = upcoming[0];
  if (next) return pick(next.status === 'PENDING' ? 'PENDING' : 'NOT_STARTED', next);
  if (ended[0]) return pick('EXPIRED', ended[0]);
  return pick('NONE', null);
}

/** Months each fixed plan lasts. */
const PLAN_MONTHS: Partial<Record<SubscriptionPlan, number>> = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12 };

/**
 * The end date a plan gives for a start date (YYYY-MM-DD): the day before the same date that many months later, kept
 * the end of short months (a monthly plan from 31 January ends on 28 or 29 February). A Yearly plan runs for the given
 * number of whole years (1 by default). Null for Custom.
 */
export function subscriptionPlanEndDate(plan: SubscriptionPlan, startDate: string, years = 1): string | null {
  const planMonths = PLAN_MONTHS[plan];
  if (!planMonths || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const months = plan === 'YEARLY' ? planMonths * Math.min(Math.max(Math.trunc(years) || 1, 1), SUBSCRIPTION_MAX_YEARS) : planMonths;
  const [y, m, d] = startDate.split('-').map(Number) as [number, number, number];
  const targetMonth = m - 1 + months;
  const lastDay = new Date(Date.UTC(y, targetMonth + 1, 0)).getUTCDate();
  // When the later month has no such day, the plan runs to that month's last day.
  if (d > lastDay) return new Date(Date.UTC(y, targetMonth, lastDay)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, targetMonth, d));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

/** The day after a date (YYYY-MM-DD). */
export function nextDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

// ───────────── Super Admin views ─────────────

/** One subscription in a business's history. */
export interface SubscriptionView {
  id: string;
  plan: SubscriptionPlan;
  /** Whole years of a Yearly subscription (1 or more); null for other plans. */
  termYears: number | null;
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  /** The subscription this one renews (the business's latest before it), or null for the first. */
  renewalOfId: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  createdByName: string | null;
  /** The partner who added it (null for records made before this was asked). */
  addedBy: string | null;
  createdAt: string;
  /** Sum of the payments recorded for it, per currency (normally one). */
  paid: { currency: SubscriptionCurrency; amount: string }[];
}

/** One payment in a business's history. */
export interface SubscriptionPaymentView {
  id: string;
  subscriptionId: string;
  amount: string;
  currency: SubscriptionCurrency;
  paymentDate: string;
  method: SubscriptionPaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  receipt: { fileName: string; contentType: string; sizeBytes: number } | null;
  recordedByName: string | null;
  /** The partner who received the payment (null for records made before this was asked). */
  receivedBy: string | null;
  /** When the payment was refunded (any reseller commission on it is then cancelled or reversed), or null. */
  refundedAt: string | null;
  refundReason: string | null;
  createdAt: string;
  /** Its invoice (not cancelled), if one was generated (owner request 2026-12-09). */
  invoice: { id: string; invoiceNumber: string } | null;
}

/** One business in the subscription list. */
export interface BusinessSubscriptionRow {
  businessId: string;
  businessName: string;
  businessStatus: 'ACTIVE' | 'SUSPENDED';
  state: SubscriptionState;
  /** True when the current Active subscription ends within the warning days and no later one is recorded. */
  expiringSoon: boolean;
  /** The subscription shown in the row: the current one, else the next, else the latest. */
  plan: SubscriptionPlan | null;
  /** Whole years of a Yearly subscription; null for other plans. */
  termYears: number | null;
  startDate: string | null;
  endDate: string | null;
  /**
   * Days from today to the shown subscription's end date (0 on its last day, negative once it has ended), for the
   * expiry column (owner request 2026-12-11); null when there is no subscription.
   */
  daysLeft: number | null;
  paid: { currency: SubscriptionCurrency; amount: string }[];
  /**
   * The latest rupee payment (not refunded) of the subscription shown, with its invoice if one was generated, for the
   * row's Generate invoice / View invoice action (owner request 2026-12-09). Null when there is none.
   */
  latestPayment: { id: string; invoice: { id: string; invoiceNumber: string } | null } | null;
}

/** The list filters (owner request: All, Active, Expired, Upcoming Expiry, Suspended, No Subscription). */
export const SUBSCRIPTION_FILTERS = ['ALL', 'ACTIVE', 'EXPIRED', 'EXPIRING', 'SUSPENDED', 'NONE'] as const;
export type SubscriptionFilter = (typeof SUBSCRIPTION_FILTERS)[number];

/** How far ahead the Upcoming Expiry filter looks (owner request 2026-12-11: expiry management); 30 days by default. */
export const SUBSCRIPTION_EXPIRY_WINDOWS = [7, 30, 60, 90] as const;
export type SubscriptionExpiryWindow = (typeof SUBSCRIPTION_EXPIRY_WINDOWS)[number];

export const SUBSCRIPTION_FILTER_LABELS: Record<SubscriptionFilter, string> = {
  ALL: 'All',
  ACTIVE: 'Active',
  EXPIRED: 'Expired',
  EXPIRING: 'Upcoming Expiry',
  SUSPENDED: 'Suspended',
  NONE: 'No Subscription',
};

/** The summary cards of the subscription dashboard. */
export interface SubscriptionSummary {
  totalBusinesses: number;
  active: number;
  expired: number;
  expiringSoon: number;
  suspended: number;
  noSubscription: number;
  /** Payments received, per currency. */
  received: { currency: SubscriptionCurrency; amount: string }[];
  today: string;
}

/** One business's subscription page. */
export interface BusinessSubscriptionDetail {
  business: {
    id: string;
    name: string;
    status: 'ACTIVE' | 'SUSPENDED';
    contactEmail: string | null;
    contactPhone: string | null;
    /** The business's first Admin user, shown as the contact person. */
    contactPerson: string | null;
  };
  state: SubscriptionState;
  expiringSoon: boolean;
  currentSubscriptionId: string | null;
  previousEndDate: string | null;
  /** The start date the next renewal would use: the day after the latest live subscription ends, or today. */
  suggestedStartDate: string;
  today: string;
  subscriptions: SubscriptionView[];
  payments: SubscriptionPaymentView[];
}

/** The Add Subscription form (payment and subscription saved together). */
export interface CreateSubscriptionRequest {
  payment: {
    amount: string;
    currency: SubscriptionCurrency;
    paymentDate: string;
    method: SubscriptionPaymentMethod;
    referenceNumber?: string | null;
    notes?: string | null;
    receivedBy: string;
  };
  subscription: {
    plan: SubscriptionPlan;
    /** Whole years for a Yearly plan (1 to SUBSCRIPTION_MAX_YEARS; 1 when left out); must be left out for other plans. */
    termYears?: number | null;
    startDate: string;
    endDate: string;
    status: SubscriptionStatus;
    addedBy: string;
  };
}

/** Result of saving the form: the new records and the business's updated page. */
export interface CreateSubscriptionResult {
  subscriptionId: string;
  paymentId: string;
  detail: BusinessSubscriptionDetail;
}

/** Largest receipt file (JPG, PNG, or PDF). */
export const SUBSCRIPTION_RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

/** One of the business's own subscriptions, as its Admins and Managers see it (owner request 2026-12-04). */
export interface OwnSubscriptionView {
  id: string;
  plan: SubscriptionPlan;
  /** Whole years of a Yearly subscription; null for other plans. */
  termYears: number | null;
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  /** True when it renews an earlier subscription. */
  renewal: boolean;
  /** Sum of the payments recorded for it, per currency. */
  paid: { currency: SubscriptionCurrency; amount: string }[];
}

/** One of the business's own payments to CloudMyHotel. The Super Admin's internal notes are not included. */
export interface OwnSubscriptionPaymentView {
  id: string;
  subscriptionId: string;
  amount: string;
  currency: SubscriptionCurrency;
  paymentDate: string;
  method: SubscriptionPaymentMethod;
  referenceNumber: string | null;
  /** The partner who received the payment (null for records made before this was asked). */
  receivedBy: string | null;
  receipt: { fileName: string; contentType: string; sizeBytes: number } | null;
}

/** The business's subscription transaction details: where it stands today, every subscription, and every payment. */
export interface OwnSubscriptionHistory {
  businessName: string;
  subscription: SubscriptionAccess;
  expiringSoon: boolean;
  /** Everything paid, per currency. */
  totalPaid: { currency: SubscriptionCurrency; amount: string }[];
  subscriptions: OwnSubscriptionView[];
  payments: OwnSubscriptionPaymentView[];
}
