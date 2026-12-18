// Business Referral & Cashback Program (owner request 2026-12-12): shared types, labels, and the money and eligibility
// rules, so the API and the web app work the numbers out the same way.
//
// - A business shares its referral code or link (/home?ref=CODE). The hotel that joins with it is linked to it when the
//   Super Admin creates the new business (from the enquiry, or by entering the code).
// - Registering earns nothing. The referred business's first payment that meets the program's conditions (plan, length,
//   amount) makes the referral Successful: the referred business gets its joining offer on that subscription, and the
//   referring business earns cashback (waiting for approval, or credited at once, as configured).
// - A refund of that payment cancels or reverses the cashback and closes the referral; rewards are made only once.
import type { SubscriptionCurrency, SubscriptionPlan } from './subscriptions.js';

export const REFERRAL_REWARD_TYPES = ['FIXED', 'PERCENT'] as const;
export type ReferralRewardType = (typeof REFERRAL_REWARD_TYPES)[number];

export const REFERRAL_OFFER_TYPES = ['NONE', 'FIXED', 'PERCENT', 'FREE_DAYS'] as const;
export type ReferralOfferType = (typeof REFERRAL_OFFER_TYPES)[number];
export const REFERRAL_OFFER_TYPE_LABELS: Record<ReferralOfferType, string> = {
  NONE: 'No joining offer',
  FIXED: 'Fixed discount',
  PERCENT: 'Percentage discount',
  FREE_DAYS: 'Free subscription days',
};

export const BUSINESS_REFERRAL_STATUSES = ['PENDING', 'SUCCESSFUL', 'REJECTED', 'EXPIRED', 'CANCELLED'] as const;
export type BusinessReferralStatus = (typeof BUSINESS_REFERRAL_STATUSES)[number];
export const BUSINESS_REFERRAL_STATUS_LABELS: Record<BusinessReferralStatus, string> = {
  PENDING: 'Pending',
  SUCCESSFUL: 'Successful',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};

export const REFERRAL_CASHBACK_STATUSES = ['PENDING_APPROVAL', 'CREDITED', 'REJECTED', 'REVERSED', 'EXPIRED'] as const;
export type ReferralCashbackStatus = (typeof REFERRAL_CASHBACK_STATUSES)[number];
export const REFERRAL_CASHBACK_STATUS_LABELS: Record<ReferralCashbackStatus, string> = {
  PENDING_APPROVAL: 'Waiting for approval',
  CREDITED: 'Credited',
  REJECTED: 'Rejected',
  REVERSED: 'Reversed',
  EXPIRED: 'Expired',
};

export const REFERRAL_WALLET_TRANSACTION_TYPES = ['CASHBACK_PENDING', 'CASHBACK_CREDITED', 'CASHBACK_REJECTED', 'CASHBACK_REVERSED', 'CASHBACK_EXPIRED', 'ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT', 'REDEEMED'] as const;
export type ReferralWalletTransactionType = (typeof REFERRAL_WALLET_TRANSACTION_TYPES)[number];
export const REFERRAL_WALLET_TRANSACTION_LABELS: Record<ReferralWalletTransactionType, string> = {
  CASHBACK_PENDING: 'Cashback earned (waiting for approval)',
  CASHBACK_CREDITED: 'Cashback credited',
  CASHBACK_REJECTED: 'Cashback rejected',
  CASHBACK_REVERSED: 'Cashback reversed',
  CASHBACK_EXPIRED: 'Cashback expired',
  ADJUSTMENT_CREDIT: 'Added by CloudMyHotel',
  ADJUSTMENT_DEBIT: 'Deducted by CloudMyHotel',
  REDEEMED: 'Used for a subscription',
};

/** The kinds of manual wallet change the Super Admin can make. */
export const REFERRAL_ADJUSTMENT_TYPES = ['ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT', 'REDEEMED'] as const;
export type ReferralAdjustmentType = (typeof REFERRAL_ADJUSTMENT_TYPES)[number];

/** Limits shared by the forms and the server. */
export const REFERRAL_LIMITS = { maxMonths: 120, maxDays: 3650, maxReferrals: 100_000, maxAmount: '99999999.99' } as const;

/** Referral codes: 8 letters and digits without look-alikes (0/O, 1/I/L). */
export const REFERRAL_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_CODE_PATTERN = /^[A-Z0-9]{6,16}$/;

/** A code as typed or taken from a link: trimmed, capitals, or null when it cannot be a code. */
export function normalizeReferralCode(value: string | null | undefined): string | null {
  const code = (value ?? '').trim().toUpperCase();
  return REFERRAL_CODE_PATTERN.test(code) ? code : null;
}

// ───────────── Settings ─────────────

export interface ReferralProgramSettings {
  enabled: boolean;
  cashbackType: ReferralRewardType;
  /** Amount (fixed) or percentage of the payment. */
  cashbackValue: string;
  cashbackCurrency: SubscriptionCurrency;
  cashbackMaxAmount: string | null;
  offerType: ReferralOfferType;
  /** Amount, percentage, or free days. */
  offerValue: string;
  offerCurrency: SubscriptionCurrency;
  minTermMonths: number;
  /** Empty: every plan. */
  eligiblePlans: SubscriptionPlan[];
  minPaymentAmount: string | null;
  requireApproval: boolean;
  cashbackExpiryDays: number | null;
  maxReferralsPerBusiness: number | null;
  referralValidityDays: number | null;
  updatedAt: string | null;
}

export type UpdateReferralProgramRequest = Omit<ReferralProgramSettings, 'updatedAt'>;

// ───────────── Money (two-decimal strings, integer arithmetic) ─────────────

function cents(value: string): bigint {
  const negative = value.trim().startsWith('-');
  const [whole = '0', fraction = ''] = value.trim().replace(/^-/, '').split('.');
  const result = BigInt(whole || '0') * 100n + BigInt((fraction + '00').slice(0, 2));
  return negative ? -result : result;
}

function fromCents(value: bigint): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return `${negative ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

/** value × percent / 100, rounded half up to the cent. */
function percentOf(amount: string, percent: string): bigint {
  return (cents(amount) * cents(percent) + 5_000n) / 10_000n;
}

/** The cashback for a payment: the fixed amount, or the percentage of the payment (never above the limit, when set). */
export function referralCashbackAmount(rule: Pick<ReferralProgramSettings, 'cashbackType' | 'cashbackValue' | 'cashbackMaxAmount'>, paymentAmount: string): string {
  if (rule.cashbackType === 'FIXED') return fromCents(cents(rule.cashbackValue));
  let amount = percentOf(paymentAmount, rule.cashbackValue);
  if (rule.cashbackMaxAmount !== null && amount > cents(rule.cashbackMaxAmount)) amount = cents(rule.cashbackMaxAmount);
  return fromCents(amount);
}

/**
 * The joining offer's discount on a payment, tax included. The Super Admin records the amount actually received (after
 * the discount), so a percentage is worked back from it: the price before the discount is paid ÷ (1 − p/100), and the
 * discount is that price minus the amount paid. A fixed discount is its amount. Zero for no offer or free days.
 */
export function referralOfferDiscount(offer: { type: ReferralOfferType; value: string }, paidAmount: string): string {
  if (offer.type === 'FIXED') return fromCents(cents(offer.value));
  if (offer.type !== 'PERCENT') return '0.00';
  const percent = cents(offer.value);
  if (percent <= 0n || percent >= 10_000n) return '0.00';
  const paid = cents(paidAmount);
  // before = paid × 10000 / (10000 − percent), rounded half up; discount = before − paid.
  const before = (paid * 10_000n * 2n + (10_000n - percent)) / ((10_000n - percent) * 2n);
  return fromCents(before - paid);
}

/** How the joining offer reads ("10% off", "₹1,000.00 off", "30 free days"). */
export function referralOfferText(offer: { type: ReferralOfferType; value: string; currency: SubscriptionCurrency }): string {
  switch (offer.type) {
    case 'FIXED':
      return `${offer.currency} ${Number(offer.value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} off the first subscription`;
    case 'PERCENT':
      return `${Number(offer.value)}% off the first subscription`;
    case 'FREE_DAYS':
      return `${Number(offer.value)} free days on the first subscription`;
    default:
      return 'No joining offer';
  }
}

/** How the cashback reads ("₹500.00 cashback", "10% cashback"). */
export function referralCashbackText(rule: Pick<ReferralProgramSettings, 'cashbackType' | 'cashbackValue' | 'cashbackCurrency' | 'cashbackMaxAmount'>): string {
  if (rule.cashbackType === 'FIXED') return `${rule.cashbackCurrency} ${Number(rule.cashbackValue).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} cashback`;
  const limit = rule.cashbackMaxAmount !== null ? ` (up to ${Number(rule.cashbackMaxAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '';
  return `${Number(rule.cashbackValue)}% cashback on the first subscription payment${limit}`;
}

// ───────────── Eligibility ─────────────

/** Whole months covered by a subscription from its first to its last day (both inclusive): 1 Jan – 31 Dec is 12. */
export function subscriptionMonths(startDate: string, endDate: string): number {
  const [y1, m1, d1] = startDate.split('-').map(Number) as [number, number, number];
  const [ey, em, ed] = endDate.split('-').map(Number) as [number, number, number];
  const after = new Date(Date.UTC(ey, em - 1, ed) + 86_400_000);
  const y2 = after.getUTCFullYear();
  const m2 = after.getUTCMonth() + 1;
  const d2 = after.getUTCDate();
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
}

/** The facts about a payment that decide whether it qualifies. */
export interface ReferralPaymentFacts {
  plan: SubscriptionPlan;
  startDate: string;
  endDate: string;
  amount: string;
}

/** Why a payment does not qualify (empty when it does). */
export function referralPaymentProblems(settings: Pick<ReferralProgramSettings, 'eligiblePlans' | 'minTermMonths' | 'minPaymentAmount'>, payment: ReferralPaymentFacts): string[] {
  const problems: string[] = [];
  if (settings.eligiblePlans.length > 0 && !settings.eligiblePlans.includes(payment.plan)) problems.push('The plan is not one of the eligible plans.');
  if (subscriptionMonths(payment.startDate, payment.endDate) < settings.minTermMonths) problems.push(`The subscription is shorter than ${settings.minTermMonths} month${settings.minTermMonths === 1 ? '' : 's'}.`);
  if (settings.minPaymentAmount !== null && cents(payment.amount) < cents(settings.minPaymentAmount)) problems.push(`The payment is below the minimum of ${settings.minPaymentAmount}.`);
  return problems;
}

// ───────────── Views ─────────────

/** The public view of a referral link (shown on the landing page). Null fields when the program or the code is off. */
export interface PublicReferralInfo {
  code: string;
  valid: boolean;
  /** The referring hotel's name. */
  referrerName: string | null;
  offerText: string | null;
}

export interface ReferralWalletView {
  currency: SubscriptionCurrency;
  available: string;
  pending: string;
  totalEarned: string;
  totalUsed: string;
  totalExpired: string;
}

export interface ReferralWalletTransactionRow {
  id: string;
  type: ReferralWalletTransactionType;
  amount: string;
  pendingChange: string;
  currency: SubscriptionCurrency;
  balanceAfter: string;
  description: string;
  createdAt: string;
}

export interface ReferralCashbackView {
  id: string;
  amount: string;
  currency: SubscriptionCurrency;
  status: ReferralCashbackStatus;
  rewardType: ReferralRewardType;
  rewardValue: string;
  paymentAmount: string;
  paymentCurrency: SubscriptionCurrency;
  expiresAt: string | null;
  reason: string | null;
  createdAt: string;
}

/** One referral as the referring business sees it (no contact details of the referred business). */
export interface OwnReferralRow {
  id: string;
  referredBusinessName: string;
  status: BusinessReferralStatus;
  /** The referred business's subscription: Active, Expired, … or null when it has none yet. */
  subscriptionStatus: string | null;
  cashback: ReferralCashbackView | null;
  createdAt: string;
}

/** The business's Refer & Earn page. */
export interface OwnReferralDashboard {
  programEnabled: boolean;
  /** Null when the program is off or the business has no active subscription yet. */
  code: string | null;
  /** The referral link path (/home?ref=CODE); the page adds its own origin. */
  linkPath: string | null;
  /** Why there is no code (program off, or no active subscription). */
  unavailableReason: string | null;
  offerText: string | null;
  cashbackText: string | null;
  totals: { referrals: number; pending: number; successful: number };
  wallets: ReferralWalletView[];
  referrals: OwnReferralRow[];
  transactions: ReferralWalletTransactionRow[];
}

/** One referral in the Super Admin's list. */
export interface ReferralRecordRow {
  id: string;
  code: string;
  referrer: { id: string; name: string };
  referred: { id: string; name: string };
  status: BusinessReferralStatus;
  expiresAt: string | null;
  offer: { type: ReferralOfferType; value: string | null; discount: string | null; currency: SubscriptionCurrency | null; freeDays: number | null; appliedAt: string | null } | null;
  cashback: ReferralCashbackView | null;
  closedReason: string | null;
  salesLeadId: string | null;
  createdAt: string;
}

export interface ReferralRecordSummary {
  pending: number;
  successful: number;
  rejected: number;
  expired: number;
  cancelled: number;
  cashbackWaiting: number;
}

/** A business's wallet in the Super Admin's list. */
export interface ReferralWalletRow extends ReferralWalletView {
  businessId: string;
  businessName: string;
  code: string | null;
}

/** The referral of a business, as the Super Admin sees it on the subscription form (the offer to give). */
export interface BusinessReferralBadge {
  referralId: string;
  status: BusinessReferralStatus;
  referrerName: string;
  code: string;
  /** The offer that the first eligible payment will get (null when the program has none or it is not pending). */
  offer: { type: ReferralOfferType; value: string; currency: SubscriptionCurrency; text: string } | null;
  conditions: { eligiblePlans: SubscriptionPlan[]; minTermMonths: number; minPaymentAmount: string | null };
}
