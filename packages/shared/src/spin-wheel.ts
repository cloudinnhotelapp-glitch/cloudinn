// The discount spin wheel (owner request 2026-12-06), shared by the API and the web app: the offer and wheel settings, the
// guest's spin page, rewards, and the report. Guest feedback (form, ratings, staff verification) was removed (owner request
// 2026-12-06 "remove guest feedback and related functionalities only keep google review link"); the link record keeps its
// old "feedback" name in the database. The discount a reward
// gives and the weighted pick are pure functions here, so the server and the checkout preview work them out the same
// way; only the server's result counts.
import { toCents } from './discounts.js';

/** What an offer gives. */
export const SPIN_OFFER_KINDS = ['PERCENT_DISCOUNT', 'AMOUNT_DISCOUNT', 'FREE_ITEM', 'NO_PRIZE'] as const;
export type SpinOfferKind = (typeof SPIN_OFFER_KINDS)[number];
export const SPIN_OFFER_KIND_LABELS: Record<SpinOfferKind, string> = {
  PERCENT_DISCOUNT: 'Percentage discount',
  AMOUNT_DISCOUNT: 'Fixed amount discount',
  FREE_ITEM: 'Free item or service',
  NO_PRIZE: 'No prize (better luck next time)',
};

/** Which part of a later bill a discount applies to. */
export const SPIN_OFFER_SCOPES = ['ROOM_CHARGES', 'WHOLE_BILL'] as const;
export type SpinOfferScope = (typeof SPIN_OFFER_SCOPES)[number];
export const SPIN_OFFER_SCOPE_LABELS: Record<SpinOfferScope, string> = {
  ROOM_CHARGES: 'Room charges (nights and extra beds)',
  WHOLE_BILL: 'Whole bill (all hotel charges)',
};

/** How many rewards a guest may win. */
export const SPIN_REWARD_LIMITS = ['PER_BOOKING', 'PER_GUEST'] as const;
export type SpinRewardLimit = (typeof SPIN_REWARD_LIMITS)[number];
export const SPIN_REWARD_LIMIT_LABELS: Record<SpinRewardLimit, string> = {
  PER_BOOKING: 'One reward per booking',
  PER_GUEST: 'One reward per guest',
};

/** The status of a spin wheel link (database values; SUBMITTED, VERIFIED and REJECTED only on links from before feedback was removed). */
export const GUEST_FEEDBACK_STATUSES = ['INVITED', 'SUBMITTED', 'VERIFIED', 'REJECTED'] as const;
export type GuestFeedbackStatus = (typeof GUEST_FEEDBACK_STATUSES)[number];

export type GuestRewardStatus = 'ISSUED' | 'REDEEMED';
/** A reward as staff and the guest see it: Expired is worked out from the expiry date. */
export type GuestRewardState = 'ISSUED' | 'REDEEMED' | 'EXPIRED';
export const GUEST_REWARD_STATE_LABELS: Record<GuestRewardState, string> = { ISSUED: 'Not used yet', REDEEMED: 'Redeemed', EXPIRED: 'Expired' };

/** Limits of the wheel. */
export const SPIN_WHEEL_MIN_SEGMENTS = 2;
export const SPIN_WHEEL_MAX_SEGMENTS = 12;
export const SPIN_WHEEL_MAX_SPINS = 5;

/** Default segment colours (bright, readable with white text). */
export const SPIN_SEGMENT_COLORS = ['#059669', '#2563eb', '#f59e0b', '#db2777', '#7c3aed', '#0891b2', '#dc2626', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#9333ea'] as const;

/** The guest's spin wheel page address (on the web app; owner request 2026-12-06 "change url feedback name"). */
export function feedbackPath(token: string): string {
  return `/spin/${token}`;
}

/** An offer as the Admin sees it. */
export interface SpinWheelOfferView {
  id: string;
  name: string;
  kind: SpinOfferKind;
  value: string | null;
  maxDiscountAmount: string | null;
  minBillAmount: string | null;
  appliesTo: SpinOfferScope;
  roomTypeIds: string[];
  combinable: boolean;
  validFrom: string | null;
  validUntil: string | null;
  rewardValidDays: number;
  maxWinners: number | null;
  terms: string | null;
  isActive: boolean;
  /** Rewards issued so far. */
  winners: number;
  /** Used by a segment or a spin: it cannot be deleted (deactivate it instead). */
  inUse: boolean;
}

/** The Add/Edit Offer form. */
export interface SpinWheelOfferInput {
  name: string;
  kind: SpinOfferKind;
  value?: string | null;
  maxDiscountAmount?: string | null;
  minBillAmount?: string | null;
  appliesTo: SpinOfferScope;
  roomTypeIds?: string[];
  combinable: boolean;
  validFrom?: string | null;
  validUntil?: string | null;
  rewardValidDays: number;
  maxWinners?: number | null;
  terms?: string | null;
  isActive: boolean;
}

/** One segment of the wheel. */
export interface SpinWheelSegmentView {
  position: number;
  label: string;
  color: string;
  offerId: string;
  probabilityPercent: string;
}

export interface SpinWheelSegmentInput {
  label: string;
  color: string;
  offerId: string;
  probabilityPercent: string;
}

/** The wheel settings page. */
export interface SpinWheelView {
  isPublished: boolean;
  publishedAt: string | null;
  spinsPerFeedback: number;
  rewardLimit: SpinRewardLimit;
  thankYouMessage: string | null;
  segments: SpinWheelSegmentView[];
  offers: SpinWheelOfferView[];
  roomTypes: { id: string; name: string }[];
  currencyCode: string;
  today: string;
}

export interface SpinWheelSettingsInput {
  spinsPerFeedback: number;
  rewardLimit: SpinRewardLimit;
  thankYouMessage?: string | null;
  segments: SpinWheelSegmentInput[];
}

/** A reward as staff see it. */
export interface GuestRewardView {
  id: string;
  code: string;
  title: string;
  kind: SpinOfferKind;
  value: string | null;
  maxDiscountAmount: string | null;
  minBillAmount: string | null;
  appliesTo: SpinOfferScope;
  combinable: boolean;
  terms: string | null;
  currencyCode: string;
  expiresOn: string;
  state: GuestRewardState;
  redeemedAt: string | null;
  redeemedByName: string | null;
  redeemedBillNumber: string | null;
  redeemedAmount: string | null;
  createdAt: string;
}

/** One reward in the Spin Wheel page's Rewards tab (owner request 2026-12-06: free items are marked as given here). */
export interface SpinWheelRewardRow extends GuestRewardView {
  guest: { id: string; fullName: string; phone: string | null };
  roomNumber: string;
  /** The bill of the stay the reward was won after (null before checkout). */
  stayBillNumber: string | null;
}

export interface SpinWheelRewardList {
  items: SpinWheelRewardRow[];
  total: number;
  page: number;
  pageSize: number;
}

/** The spin wheel link of a stay (for the WhatsApp message). */
export interface BillFeedbackInvite {
  id: string;
  link: string;
  status: GuestFeedbackStatus;
  whatsappOpenedAt: string | null;
}

/** The guest's spin page (no sign-in; reached with the link's token). */
export interface PublicFeedbackPage {
  hotelName: string;
  businessName: string;
  logoUrl: string | null;
  guestFirstName: string;
  googleReviewUrl: string | null;
  thankYouMessage: string | null;
  status: GuestFeedbackStatus;
  wheel: {
    published: boolean;
    segments: { label: string; color: string }[];
    spinsLeft: number;
    /** Why the guest cannot spin now, in plain words (null when they can). */
    lockedReason: string | null;
  };
  rewards: PublicRewardView[];
}

export interface PublicRewardView {
  code: string;
  title: string;
  kind: SpinOfferKind;
  description: string;
  expiresOn: string;
  terms: string | null;
  state: GuestRewardState;
}

/** The result of one spin: the segment the wheel stops on and the reward (null for no prize). */
export interface SpinResult {
  position: number;
  label: string;
  reward: PublicRewardView | null;
  spinsLeft: number;
}

/** A reward code checked at checkout. */
export interface RewardCheck {
  code: string;
  title: string;
  kind: SpinOfferKind;
  value: string | null;
  maxDiscountAmount: string | null;
  minBillAmount: string | null;
  appliesTo: SpinOfferScope;
  combinable: boolean;
  expiresOn: string;
  terms: string | null;
  /** The discount on this stay's bill as it stands now (the server works it out again at checkout). */
  discount: string;
  description: string;
  /** When the guest won it (ISO time). */
  wonAt: string;
  /** The spin wheel link the guest was sent and spun on, such as "/spin/abc..." (owner request 2026-12-14). */
  linkPath: string;
}

/** The Spin Wheel report. */
export interface SpinWheelReport {
  from: string;
  to: string;
  currencyCode: string;
  spins: number;
  rewardsIssued: number;
  rewardsRedeemed: number;
  rewardsPending: number;
  rewardsExpired: number;
  discountRedeemed: string;
  offers: { offerId: string; name: string; kind: SpinOfferKind; wins: number; redeemed: number; discountRedeemed: string }[];
}

/** Plain-words description of a reward, for example "10% off room charges (up to INR 500.00)". */
export function rewardDescription(reward: { kind: SpinOfferKind; value: string | null; maxDiscountAmount: string | null; minBillAmount: string | null; appliesTo: SpinOfferScope; title: string }, currencyCode: string): string {
  const scope = reward.appliesTo === 'ROOM_CHARGES' ? 'room charges' : 'your bill';
  const min = reward.minBillAmount ? ` on a bill of at least ${currencyCode} ${Number(reward.minBillAmount).toFixed(2)}` : '';
  if (reward.kind === 'PERCENT_DISCOUNT') {
    const cap = reward.maxDiscountAmount ? ` (up to ${currencyCode} ${Number(reward.maxDiscountAmount).toFixed(2)})` : '';
    return `${Number(reward.value)}% off ${scope}${cap}${min}`;
  }
  if (reward.kind === 'AMOUNT_DISCOUNT') return `${currencyCode} ${Number(reward.value).toFixed(2)} off ${scope}${min}`;
  if (reward.kind === 'FREE_ITEM') return reward.title;
  return 'Better luck next time';
}

/**
 * The discount (in cents) a reward gives on a base amount (in cents): a percentage (rounded half up, capped by the
 * maximum when set) or a fixed amount, never more than the base. Free items and no prize give 0.
 */
export function rewardDiscountCents(reward: { kind: SpinOfferKind; value: string | null; maxDiscountAmount: string | null }, baseCents: number): number {
  if (baseCents <= 0 || !reward.value) return 0;
  let discount = 0;
  if (reward.kind === 'PERCENT_DISCOUNT') {
    discount = Math.round((baseCents * Number(reward.value)) / 100);
    if (reward.maxDiscountAmount) discount = Math.min(discount, toCents(reward.maxDiscountAmount));
  } else if (reward.kind === 'AMOUNT_DISCOUNT') {
    discount = toCents(reward.value);
  }
  return Math.max(0, Math.min(discount, baseCents));
}

/** True when the segment chances add up to exactly 100% (to the cent of a percent). */
export function probabilitiesTotal100(percents: readonly string[]): boolean {
  return percents.reduce((sum, p) => sum + toCents(p), 0) === 10_000;
}

/**
 * The weighted pick: given each segment's weight (in hundredths of a percent; 0 for a segment that cannot win now) and a
 * random integer in [0, total weight), returns the index of the winning segment. -1 when no segment can win.
 */
export function pickWeighted(weights: readonly number[], random: number): number {
  let left = random;
  for (let index = 0; index < weights.length; index++) {
    const weight = weights[index] ?? 0;
    if (weight <= 0) continue;
    if (left < weight) return index;
    left -= weight;
  }
  return -1;
}
