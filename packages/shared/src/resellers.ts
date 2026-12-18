// Reseller Management (owner request 2026-12-07): coupons from the Super Admin, business referrals, reseller accounts,
// commissions on subscription payments, per-currency wallets with a ledger, and withdrawals. Shared by the API and the web
// app. Money is a string with two decimals; amounts in different currencies are never added together.
import type { LocationQuote, ResellerCommissionPayout, ResellerManagementStats, ResellerType } from './reseller-management.js';
import type { SubscriptionCurrency, SubscriptionPlan } from './subscriptions.js';

export const RESELLER_COMMISSION_TYPES = ['FIXED', 'PERCENTAGE'] as const;
export type ResellerCommissionType = (typeof RESELLER_COMMISSION_TYPES)[number];
export const RESELLER_COMMISSION_TYPE_LABELS: Record<ResellerCommissionType, string> = { FIXED: 'Fixed amount', PERCENTAGE: 'Percentage' };

export const RESELLER_COMMISSION_BASES = ['FIRST_PAYMENT', 'EVERY_PAYMENT'] as const;
export type ResellerCommissionBasis = (typeof RESELLER_COMMISSION_BASES)[number];
export const RESELLER_COMMISSION_BASIS_LABELS: Record<ResellerCommissionBasis, string> = {
  FIRST_PAYMENT: 'First successful subscription payment',
  EVERY_PAYMENT: 'Every successful subscription payment',
};

export const RESELLER_COUPON_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type ResellerCouponStatus = (typeof RESELLER_COUPON_STATUSES)[number];

export const RESELLER_APPLICATION_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const;
export type ResellerApplicationStatus = (typeof RESELLER_APPLICATION_STATUSES)[number];
export const RESELLER_APPLICATION_STATUS_LABELS: Record<ResellerApplicationStatus, string> = { PENDING_REVIEW: 'Pending review', APPROVED: 'Approved', REJECTED: 'Rejected' };

export type ResellerApplicationSource = 'PUBLIC_FORM' | 'RESELLER_APP';

export const RESELLER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type ResellerStatus = (typeof RESELLER_STATUSES)[number];

export const RESELLER_COMMISSION_STATUSES = ['PENDING', 'APPROVED', 'PAID', 'CANCELLED', 'REVERSED'] as const;
export type ResellerCommissionStatus = (typeof RESELLER_COMMISSION_STATUSES)[number];
export const RESELLER_COMMISSION_STATUS_LABELS: Record<ResellerCommissionStatus, string> = { PENDING: 'Pending', APPROVED: 'Approved', PAID: 'Paid', CANCELLED: 'Cancelled', REVERSED: 'Reversed' };

export const RESELLER_WITHDRAWAL_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'PAID'] as const;
export type ResellerWithdrawalStatus = (typeof RESELLER_WITHDRAWAL_STATUSES)[number];
export const RESELLER_WITHDRAWAL_STATUS_LABELS: Record<ResellerWithdrawalStatus, string> = { REQUESTED: 'Requested', APPROVED: 'Approved', REJECTED: 'Rejected', PAID: 'Paid' };

export const RESELLER_PAYOUT_METHODS = ['BANK_TRANSFER', 'UPI', 'CASH', 'OTHER'] as const;
export type ResellerPayoutMethod = (typeof RESELLER_PAYOUT_METHODS)[number];
export const RESELLER_PAYOUT_METHOD_LABELS: Record<ResellerPayoutMethod, string> = { BANK_TRANSFER: 'Bank transfer', UPI: 'UPI', CASH: 'Cash', OTHER: 'Other' };

export const RESELLER_TRANSACTION_TYPES = [
  'COMMISSION_PENDING',
  'COMMISSION_CREDITED',
  'COMMISSION_CANCELLED',
  'COMMISSION_REVERSED',
  'WITHDRAWAL_REQUESTED',
  'WITHDRAWAL_APPROVED',
  'WITHDRAWAL_REJECTED',
  'WITHDRAWAL_PAID',
  'MANUAL_ADJUSTMENT',
  'COMMISSION_PAID',
] as const;
export type ResellerTransactionType = (typeof RESELLER_TRANSACTION_TYPES)[number];
export const RESELLER_TRANSACTION_TYPE_LABELS: Record<ResellerTransactionType, string> = {
  COMMISSION_PENDING: 'Commission pending',
  COMMISSION_CREDITED: 'Commission credited',
  COMMISSION_CANCELLED: 'Commission cancelled',
  COMMISSION_REVERSED: 'Commission reversed',
  WITHDRAWAL_REQUESTED: 'Withdrawal requested',
  WITHDRAWAL_APPROVED: 'Withdrawal approved',
  WITHDRAWAL_REJECTED: 'Withdrawal rejected',
  WITHDRAWAL_PAID: 'Withdrawal paid',
  MANUAL_ADJUSTMENT: 'Manual adjustment',
  COMMISSION_PAID: 'Commission paid out',
};

// Form limits.
export const RESELLER_COUPON_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;
export const RESELLER_USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,59}$/;

// ───────────── Coupons ─────────────

export interface ResellerCouponView {
  id: string;
  name: string;
  code: string;
  description: string | null;
  commissionType: ResellerCommissionType;
  commissionValue: string;
  fixedCurrency: SubscriptionCurrency | null;
  commissionBasis: ResellerCommissionBasis;
  /** Value earned on renewal payments (EVERY_PAYMENT only); null means the same as commissionValue. */
  renewalCommissionValue: string | null;
  startDate: string;
  expiryDate: string | null;
  maxUsage: number | null;
  status: ResellerCouponStatus;
  /** Referrals made with the coupon (rejected ones not counted), approved ones, and businesses linked. */
  usage: { referrals: number; approved: number; businesses: number };
  /** The reseller the coupon belongs to (null on older coupons). */
  reseller: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

/** What the public form and the reseller app learn when checking a code: only whether it can be used. */
export interface ResellerCouponCheck {
  valid: boolean;
  /** Why it cannot be used, when not valid. */
  reason: string | null;
  name: string | null;
  /** The coupon's commission rule, when valid, so the form can show the reseller's commission before sending. */
  commission: ResellerCommissionRule | null;
}

export interface ResellerCommissionRule {
  commissionType: ResellerCommissionType;
  /** The value earned on the first payment (and on renewals when renewalCommissionValue is null). */
  commissionValue: string;
  fixedCurrency: SubscriptionCurrency | null;
  commissionBasis: ResellerCommissionBasis;
  /** Renewal value (EVERY_PAYMENT only; absent in rules saved before 2026-12-10). */
  renewalCommissionValue?: string | null;
}

// The standard reseller commission (owner request 2026-12-10): 20% of the first subscription payment and 10% of every
// yearly renewal. New coupons start with it; the Super Admin can change it per coupon.
export const RESELLER_DEFAULT_COMMISSION = { commissionType: 'PERCENTAGE', commissionValue: '20', renewalCommissionValue: '10', commissionBasis: 'EVERY_PAYMENT' } as const satisfies Omit<ResellerCommissionRule, 'fixedCurrency'>;

/** The value a renewal payment earns under a rule, or null when renewals earn nothing (first payment only). */
export function resellerRenewalValue(rule: Pick<ResellerCommissionRule, 'commissionBasis' | 'commissionValue' | 'renewalCommissionValue'>): string | null {
  if (rule.commissionBasis === 'FIRST_PAYMENT') return null;
  return rule.renewalCommissionValue ?? rule.commissionValue;
}

// ───────────── Bulk packages (owner request 2026-12-10) ─────────────
// Resellers can buy units in bulk: one unit is one hotel location's CloudMyHotel subscription for one year. The packages and
// their prices are shown on the reseller landing page; buying is arranged with the CloudMyHotel team (no unit tracking).
export const RESELLER_BULK_PACKAGE_UNITS = [5, 10, 20, 50] as const;
export type ResellerBulkPackageUnits = (typeof RESELLER_BULK_PACKAGE_UNITS)[number];
export interface ResellerBulkPackage {
  units: ResellerBulkPackageUnits;
  /** Price of the whole package in the pricing currency; null until the Super Admin sets it. */
  price: string | null;
}

// ───────────── Pricing of referred businesses (owner request 2026-12-07) ─────────────
// The Super Admin sets one package per location: a location with up to packageRooms rooms pays packagePrice, and every
// room above that at the location adds extraRoomPrice (owner request 2026-12-07 "0-12 room price set based on location").
// A referral lists the business's locations with their room counts; the business pays the sum over its locations.

export const RESELLER_PRICING_PERIODS = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'] as const satisfies readonly SubscriptionPlan[];
export type ResellerPricingPeriod = (typeof RESELLER_PRICING_PERIODS)[number];
export const RESELLER_PRICING_PERIOD_LABELS: Record<ResellerPricingPeriod, string> = { MONTHLY: 'per month', QUARTERLY: 'per quarter', HALF_YEARLY: 'per half year', YEARLY: 'per year' };
export const RESELLER_MAX_LOCATIONS = 20;
export const RESELLER_MAX_LOCATION_ROOMS = 5000;

export interface ResellerPricing {
  currency: SubscriptionCurrency;
  billingPeriod: ResellerPricingPeriod;
  /** Rooms of one location included in the package price. */
  packageRooms: number;
  /** Price of one location with up to packageRooms rooms. */
  packagePrice: string;
  /** Price of each room above packageRooms at a location. */
  extraRoomPrice: string;
  /** One entry per RESELLER_BULK_PACKAGE_UNITS, in that order (prices may be unset). */
  bulkPackages: ResellerBulkPackage[];
  /** Phone for the Call and WhatsApp buttons of the reseller landing page; null hides them. */
  contactPhone: string | null;
  updatedAt: string;
}

export interface ResellerLocation {
  name: string;
  rooms: number;
}

/** One location's part of a quote. */
export interface ResellerQuoteLine {
  name: string;
  rooms: number;
  /** Rooms above the package rooms at this location. */
  extraRooms: number;
  /** Package price plus its extra rooms. */
  amount: string;
}

/** The price shown on the referral form and saved with the referral. */
export interface ResellerQuote {
  currency: SubscriptionCurrency;
  billingPeriod: ResellerPricingPeriod;
  packageRooms: number;
  /** Package price of one location. */
  packagePrice: string;
  extraRoomPrice: string;
  /** Per location (absent in quotes saved before pricing per location, 2026-12-07). */
  lines?: ResellerQuoteLine[];
  totalRooms: number;
  /** Extra rooms over all locations, and what they add. */
  extraRooms: number;
  extraAmount: string;
  amount: string;
  /** The reseller's commission on this amount under the coupon's rule (null when no rule was known). */
  commission: { amount: string; currency: SubscriptionCurrency; rule: ResellerCommissionRule } | null;
}

export function resellerTotalRooms(locations: readonly { rooms: number }[]): number {
  return locations.reduce((sum, location) => sum + location.rooms, 0);
}

// Each location: the package price for up to packageRooms rooms, plus extraRoomPrice for each room above it; the business
// pays the sum (exact, in hundredths).
export function resellerQuote(pricing: Pick<ResellerPricing, 'currency' | 'billingPeriod' | 'packageRooms' | 'packagePrice' | 'extraRoomPrice'>, locations: readonly ResellerLocation[], rule: ResellerCommissionRule | null): ResellerQuote {
  const packageCents = cents(pricing.packagePrice);
  const extraRoomCents = cents(pricing.extraRoomPrice);
  const lines = locations.map((location) => {
    const extraRooms = Math.max(0, location.rooms - pricing.packageRooms);
    return { name: location.name, rooms: location.rooms, extraRooms, cents: packageCents + BigInt(extraRooms) * extraRoomCents };
  });
  const extraRooms = lines.reduce((sum, line) => sum + line.extraRooms, 0);
  const extraCents = BigInt(extraRooms) * extraRoomCents;
  const amount = fromCents(lines.reduce((sum, line) => sum + line.cents, 0n));
  return {
    currency: pricing.currency,
    billingPeriod: pricing.billingPeriod,
    packageRooms: pricing.packageRooms,
    packagePrice: toCents(pricing.packagePrice),
    extraRoomPrice: toCents(pricing.extraRoomPrice),
    lines: lines.map((line) => ({ name: line.name, rooms: line.rooms, extraRooms: line.extraRooms, amount: fromCents(line.cents) })),
    totalRooms: resellerTotalRooms(locations),
    extraRooms,
    extraAmount: fromCents(extraCents),
    amount,
    commission: rule
      ? { amount: resellerCommissionAmount(rule.commissionType, rule.commissionValue, amount), currency: rule.commissionType === 'FIXED' ? (rule.fixedCurrency ?? pricing.currency) : pricing.currency, rule }
      : null,
  };
}

// ───────────── Applications (business referrals) ─────────────

export interface ResellerApplicationRow {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  couponCode: string;
  source: ResellerApplicationSource;
  status: ResellerApplicationStatus;
  reseller: { id: string; name: string } | null;
  /** Rooms over all locations (null for referrals sent before locations were asked). */
  totalRooms: number | null;
  /** The quoted total (null for referrals sent before pricing). */
  quote: ResellerQuote | LocationQuote | null;
  /** The CloudMyHotel business it became, when linked. */
  business: { id: string; name: string } | null;
  /** False once commission was earned under its link (the wallet history depends on it); otherwise it can be deleted. */
  canDelete: boolean;
  createdAt: string;
}

export interface ResellerApplicationHistoryEntry {
  at: string;
  action: string;
  by: string | null;
  details: string | null;
}

export interface ResellerApplicationDetail extends ResellerApplicationRow {
  address: string;
  locations: ResellerLocation[];
  remarks: string | null;
  internalRemarks: string | null;
  rejectionReason: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  coupon: { id: string; name: string; code: string; status: ResellerCouponStatus };
  /** Whether a reseller account was created from this application. */
  createdReseller: { id: string; name: string; username: string } | null;
  /** The commission rules copied when it was linked to a business. */
  referral: { id: string; commissionType: ResellerCommissionType; commissionValue: string; fixedCurrency: SubscriptionCurrency | null; commissionBasis: ResellerCommissionBasis; renewalCommissionValue: string | null; linkedAt: string; /** Commission records under this link; while 0 the link can be removed. */ commissions: number } | null;
  history: ResellerApplicationHistoryEntry[];
}

/** A reseller's own view of a referral (no internal remarks). */
export interface ResellerOwnReferral {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  couponCode: string;
  status: ResellerApplicationStatus;
  rejectionReason: string | null;
  locations: ResellerLocation[];
  totalRooms: number | null;
  quote: ResellerQuote | LocationQuote | null;
  /** True once the referral is linked to a CloudMyHotel business (commission can be earned). */
  linked: boolean;
  createdAt: string;
}

// ───────────── Reseller accounts ─────────────

export interface ResellerAccountRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  username: string;
  status: ResellerStatus;
  type: ResellerType;
  lastLoginAt: string | null;
  referrals: number;
  /** False once the reseller has a linked business, commission, wallet entries, or withdrawals (owner request 2026-12-07). */
  canDelete: boolean;
  createdAt: string;
}

export interface ResellerAccountDetail extends ResellerAccountRow {
  address: string | null;
  payoutDetails: string | null;
  mustChangePassword: boolean;
  wallets: ResellerWalletView[];
}

export interface ResellerProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  username: string;
  address: string | null;
  payoutDetails: string | null;
  mustChangePassword: boolean;
  type: ResellerType;
}

// ───────────── Money ─────────────

export interface ResellerWalletView {
  currency: SubscriptionCurrency;
  totalEarned: string;
  pending: string;
  available: string;
  reserved: string;
  totalWithdrawn: string;
}

export interface ResellerCommissionRow {
  id: string;
  reseller: { id: string; name: string };
  business: { id: string; name: string };
  paymentId: string;
  paymentReference: string | null;
  paymentDate: string;
  paymentAmount: string;
  paymentCurrency: SubscriptionCurrency;
  commissionType: ResellerCommissionType;
  commissionValue: string;
  /** True when earned on a renewal payment, at the renewal value. */
  renewal: boolean;
  amount: string;
  currency: SubscriptionCurrency;
  status: ResellerCommissionStatus;
  cancelReason: string | null;
  /** The location whose payment earned it (null on business-wide payments). */
  location: { id: string; name: string } | null;
  payout: ResellerCommissionPayout | null;
  createdAt: string;
}

export interface ResellerTransactionRow {
  id: string;
  number: string;
  reseller: { id: string; name: string };
  type: ResellerTransactionType;
  /** Change to the available balance (negative when money leaves it). */
  amount: string;
  /** Change to the pending amount. */
  pendingChange: string;
  currency: SubscriptionCurrency;
  balanceAfter: string;
  businessName: string | null;
  paymentReference: string | null;
  withdrawalId: string | null;
  description: string;
  status: string;
  createdAt: string;
}

export interface ResellerWithdrawalRow {
  id: string;
  reseller: { id: string; name: string };
  amount: string;
  currency: SubscriptionCurrency;
  method: ResellerPayoutMethod;
  paymentDetails: string;
  remarks: string | null;
  status: ResellerWithdrawalStatus;
  rejectionReason: string | null;
  paymentReference: string | null;
  reviewedAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface ResellerNotificationView {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

/**
 * The console's notifications are shown by topic, each with its own header button (owner request 2026-12-09: "seperate
 * notofication for each one"): sales leads (they open the Leads page) and the reseller ones (referrals, withdrawals, …).
 */
export const CONSOLE_NOTIFICATION_TOPICS = ['leads', 'reseller'] as const;
export type ConsoleNotificationTopic = (typeof CONSOLE_NOTIFICATION_TOPICS)[number];
/** Sales lead notifications link to this page (it tells the two topics apart). */
export const SALES_LEAD_NOTIFICATION_LINK = '/super-admin/sales-leads';

/** The latest notifications and how many are unread (the console header's bell, owner request 2026-12-07). */
export interface ResellerNotificationFeed {
  items: ResellerNotificationView[];
  unread: number;
}

// ───────────── Dashboards ─────────────

export interface ResellerDashboard {
  referrals: { total: number; pending: number; approved: number; rejected: number };
  wallets: ResellerWalletView[];
  notifications: ResellerNotificationView[];
  unread: number;
}

export interface SuperAdminResellerDashboard {
  resellers: { total: number; active: number };
  coupons: { total: number; active: number };
  applications: { pending: number; approved: number; rejected: number };
  commissions: { pending: number };
  withdrawals: { requested: number; approved: number };
  /** Per currency: commission pending and credited, wallet balances, and paid out. */
  totals: { currency: SubscriptionCurrency; pendingCommission: string; creditedCommission: string; available: string; reserved: string; withdrawn: string }[];
  stats: ResellerManagementStats;
  notifications: ResellerNotificationView[];
  unread: number;
}

// Money helpers shared by the API and the web app (two-decimal strings; percentages rounded half up to 2 decimals).
export function resellerCommissionAmount(type: ResellerCommissionType, value: string, paymentAmount: string): string {
  if (type === 'FIXED') return toCents(value);
  // Integer arithmetic in hundredths: amount × percent / 100, rounded half up.
  const amountCents = BigInt(toCents(paymentAmount).replace('.', ''));
  const percentHundredths = BigInt(toCents(value).replace('.', ''));
  const numerator = amountCents * percentHundredths;
  const cents = (numerator + 5_000n) / 10_000n;
  return fromCents(cents);
}

function cents(value: string): bigint {
  return BigInt(toCents(value).replace('.', ''));
}

function toCents(value: string): string {
  const [whole = '0', fraction = ''] = value.trim().split('.');
  return `${whole.replace(/^0+(?=\d)/, '') || '0'}.${(fraction + '00').slice(0, 2)}`;
}

function fromCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}
