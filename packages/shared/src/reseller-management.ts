// CloudMyHotel Reseller Management System (owner request 2026-12-11), shared by the API and the web app.
//
// - Reseller types: SINGLE refers one business (with any number of locations); BULK refers many businesses.
// - Each location has its own subscription. A business referred once stays one referral, however many locations it adds.
// - Price per location with history (Subscription Pricing): total = locations × price per location, plus GST from the
//   Super Admin's billing settings (never hard-coded), shown separately.
// - Commission is earned per paid location, only after the payment is recorded.
// - Reseller packages: prepaid location units (one unit = one location subscription), kept apart from commissions.
// Money is a string with two decimals; amounts in different currencies are never added together.
import type { InvoiceTaxMode } from './business-invoices.js';
import type { ResellerCommissionRule, ResellerCommissionStatus, ResellerPayoutMethod, ResellerPricingPeriod, ResellerWalletView } from './resellers.js';
import { resellerCommissionAmount } from './resellers.js';
import type { SubscriptionCurrency, SubscriptionPaymentMethod, SubscriptionPlan, SubscriptionStatus } from './subscriptions.js';

// ───────────── Reseller types ─────────────

export const RESELLER_TYPES = ['SINGLE', 'BULK'] as const;
export type ResellerType = (typeof RESELLER_TYPES)[number];
export const RESELLER_TYPE_LABELS: Record<ResellerType, string> = { SINGLE: 'Single business', BULK: 'Bulk' };
export const RESELLER_TYPE_DESCRIPTIONS: Record<ResellerType, string> = {
  SINGLE: 'Refers one business at a time; the business may have several locations.',
  BULK: 'Refers many businesses, each with any number of locations.',
};

// ───────────── Subscription pricing ─────────────

/** One price row; rows are never edited, a newer row takes over from its effective date. */
export interface SubscriptionPriceRow {
  id: string;
  currency: SubscriptionCurrency;
  plan: ResellerPricingPeriod;
  pricePerLocation: string;
  renewalPricePerLocation: string;
  effectiveFrom: string;
  /** The day before the next row of the same plan and currency takes over; null while it is the latest. */
  effectiveUntil: string | null;
  /** True for the row in force today (per plan and currency). */
  current: boolean;
  /** True when it starts after today. */
  upcoming: boolean;
  notes: string | null;
  createdByName: string | null;
  /** Location subscriptions priced from this row. */
  subscriptions: number;
  createdAt: string;
}

export interface CreateSubscriptionPriceBody {
  currency: SubscriptionCurrency;
  plan: ResellerPricingPeriod;
  pricePerLocation: string;
  renewalPricePerLocation: string;
  effectiveFrom: string;
  notes?: string | null;
}

/** The currency referrals are priced in, the duration offered first, and the GST added to location subscriptions. */
export interface SubscriptionBillingSettings {
  currency: SubscriptionCurrency;
  defaultPlan: ResellerPricingPeriod;
  taxMode: InvoiceTaxMode;
  /** 0 when taxMode is NONE. */
  taxPercent: string;
  updatedAt: string | null;
}

export type SaveSubscriptionBillingBody = Omit<SubscriptionBillingSettings, 'updatedAt'>;

/** The prices in force today in the billing currency, for the referral forms. */
export interface CurrentSubscriptionPricing {
  settings: SubscriptionBillingSettings;
  plans: { plan: ResellerPricingPeriod; priceId: string; pricePerLocation: string; renewalPricePerLocation: string; effectiveFrom: string }[];
}

/** Price of one location for one period: the amount, its GST, and the total. */
export interface LocationPrice {
  amount: string;
  taxAmount: string;
  total: string;
}

/** A quote for some locations (saved with a referral or an Add Location request). */
export interface LocationQuote {
  basis: 'PER_LOCATION';
  currency: SubscriptionCurrency;
  plan: ResellerPricingPeriod;
  priceId: string;
  locations: number;
  pricePerLocation: string;
  taxMode: InvoiceTaxMode;
  taxPercent: string;
  perLocation: LocationPrice;
  /** locations × price per location. */
  subtotal: string;
  taxAmount: string;
  total: string;
  /** The reseller's commission on the first payment of all these locations (null when no rule is known). */
  commission: { amount: string; currency: SubscriptionCurrency; rule: ResellerCommissionRule } | null;
}

/** GST on an amount (exclusive), rounded half up to the cent. */
export function taxOn(amount: string, taxMode: InvoiceTaxMode, taxPercent: string): string {
  if (taxMode === 'NONE') return '0.00';
  return resellerCommissionAmount('PERCENTAGE', taxPercent, amount);
}

/** One location's price: the amount, GST on it, and the total. */
export function locationPrice(amount: string, taxMode: InvoiceTaxMode, taxPercent: string): LocationPrice {
  const base = toMoney(amount);
  const taxAmount = taxOn(base, taxMode, taxPercent);
  return { amount: base, taxAmount, total: addMoney(base, taxAmount) };
}

/**
 * The quote for `count` locations at a price: each location is priced (with its own GST) like the subscription it will
 * get, so the quote's totals equal the sum of the location subscriptions. Commission is on the amounts before GST.
 */
export function locationQuote(
  price: { id: string; currency: SubscriptionCurrency; plan: ResellerPricingPeriod; pricePerLocation: string },
  count: number,
  settings: Pick<SubscriptionBillingSettings, 'taxMode' | 'taxPercent'>,
  rule: ResellerCommissionRule | null,
): LocationQuote {
  const taxPercent = settings.taxMode === 'NONE' ? '0.00' : toMoney(settings.taxPercent);
  const perLocation = locationPrice(price.pricePerLocation, settings.taxMode, taxPercent);
  const times = (value: string) => fromCents(cents(value) * BigInt(count));
  const subtotal = times(perLocation.amount);
  const commission = rule
    ? {
        amount: rule.commissionType === 'FIXED' ? times(toMoney(rule.commissionValue)) : times(resellerCommissionAmount('PERCENTAGE', rule.commissionValue, perLocation.amount)),
        currency: rule.commissionType === 'FIXED' ? (rule.fixedCurrency ?? price.currency) : price.currency,
        rule,
      }
    : null;
  return {
    basis: 'PER_LOCATION',
    currency: price.currency,
    plan: price.plan,
    priceId: price.id,
    locations: count,
    pricePerLocation: perLocation.amount,
    taxMode: settings.taxMode,
    taxPercent,
    perLocation,
    subtotal,
    taxAmount: times(perLocation.taxAmount),
    total: times(perLocation.total),
    commission,
  };
}

/** True for a quote saved under per-location pricing (older referrals have room-based quotes). */
export function isLocationQuote(value: unknown): value is LocationQuote {
  return !!value && typeof value === 'object' && (value as { basis?: unknown }).basis === 'PER_LOCATION';
}

// ───────────── Location subscriptions ─────────────

export interface LocationSubscriptionView {
  id: string;
  locationId: string;
  locationName: string;
  plan: SubscriptionPlan;
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  currency: SubscriptionCurrency | null;
  amount: string | null;
  taxMode: InvoiceTaxMode | null;
  taxPercent: string | null;
  taxAmount: string | null;
  totalAmount: string | null;
  /** True once a payment that was not refunded is recorded (or a package unit was used). */
  paid: boolean;
  /** True when it renews an earlier subscription of the same location. */
  renewal: boolean;
  payment: { id: string; amount: string; currency: SubscriptionCurrency; paymentDate: string; referenceNumber: string | null; refundedAt: string | null } | null;
  package: { purchaseId: string; name: string } | null;
  createdAt: string;
}

/** Each location of a business with its latest subscription, for the Super Admin's subscription page. */
export interface BusinessLocationSubscriptions {
  businessId: string;
  /** True when the business also has an older business-wide subscription (which covers every location while it runs). */
  hasBusinessWide: boolean;
  /** The referral that brought the business, if any. */
  referral: { id: string; resellerId: string; resellerName: string; couponCode: string } | null;
  locations: {
    id: string;
    name: string;
    code: string;
    status: string;
    /** Whether the location may be used today. */
    access: boolean;
    current: LocationSubscriptionView | null;
    history: LocationSubscriptionView[];
  }[];
}

export interface RecordLocationPaymentBody {
  /** Pending location subscriptions of one business paid together; each gets its own payment of its own total. */
  subscriptionIds: string[];
  paymentDate: string;
  method: SubscriptionPaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
  receivedBy: string;
}

export interface RecordLocationPaymentResult {
  paymentIds: string[];
  currency: SubscriptionCurrency;
  total: string;
}

// ───────────── Add Location requests ─────────────

export interface ResellerLocationRequestRow {
  id: string;
  referralId: string;
  business: { id: string; name: string };
  reseller: { id: string; name: string };
  locations: { name: string }[];
  plan: SubscriptionPlan;
  quote: LocationQuote;
  remarks: string | null;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface SubmitLocationRequestBody {
  locations: { name: string }[];
  plan: ResellerPricingPeriod;
  /** The total shown (incl. GST); refused if the price changed since. */
  quotedTotal: string;
  remarks?: string | null;
}

/** What the Super Admin chooses when approving a referral or an Add Location request. */
export interface ApproveReferralBody {
  internalRemarks?: string | null;
  /** IANA time zone and ISO currency of the new locations (editable later in the business setup). */
  timezone: string;
  currencyCode: string;
}

// ───────────── Commissions (payout) ─────────────

export interface MarkCommissionPaidBody {
  method: ResellerPayoutMethod;
  reference: string;
  notes?: string | null;
}

export interface ResellerCommissionPayout {
  paidAt: string;
  method: ResellerPayoutMethod;
  reference: string | null;
  notes: string | null;
  paidByName: string | null;
}

// ───────────── Packages ─────────────

export const RESELLER_PACKAGE_UNIT_CHOICES = [5, 10, 20, 50] as const;
export const RESELLER_PACKAGE_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type ResellerPackageStatus = (typeof RESELLER_PACKAGE_STATUSES)[number];
export const RESELLER_PACKAGE_STATUS_LABELS: Record<ResellerPackageStatus, string> = { ACTIVE: 'Active', ARCHIVED: 'Archived' };
export type ResellerPackagePurchaseStatus = 'ACTIVE' | 'CANCELLED';

export interface ResellerPackageView {
  id: string;
  name: string;
  units: number;
  price: string;
  currency: SubscriptionCurrency;
  plan: ResellerPricingPeriod;
  validityDays: number;
  commissionEnabled: boolean;
  description: string | null;
  status: ResellerPackageStatus;
  purchases: number;
  createdAt: string;
}

export interface SaveResellerPackageBody {
  name: string;
  units: number;
  price: string;
  currency: SubscriptionCurrency;
  plan: ResellerPricingPeriod;
  validityDays: number;
  commissionEnabled: boolean;
  description?: string | null;
  status: ResellerPackageStatus;
}

export interface ResellerPackagePurchaseView {
  id: string;
  package: { id: string; name: string };
  reseller: { id: string; name: string };
  units: number;
  allocatedUnits: number;
  remainingUnits: number;
  price: string;
  currency: SubscriptionCurrency;
  plan: SubscriptionPlan;
  commissionEnabled: boolean;
  purchaseDate: string;
  expiresOn: string;
  /** True when units can still be used (active and not past its last day). */
  usable: boolean;
  paymentMethod: SubscriptionPaymentMethod;
  paymentReference: string | null;
  notes: string | null;
  status: ResellerPackagePurchaseStatus;
  cancelReason: string | null;
  allocations: { id: string; business: { id: string; name: string }; location: { id: string; name: string }; subscriptionId: string; startDate: string; endDate: string; createdAt: string }[];
  createdAt: string;
}

export interface AssignResellerPackageBody {
  packageId: string;
  resellerId: string;
  purchaseDate: string;
  paymentMethod: SubscriptionPaymentMethod;
  paymentReference?: string | null;
  notes?: string | null;
}

export interface AllocatePackageUnitBody {
  purchaseId: string;
  locationId: string;
}

/** A location of the reseller's referred businesses that a unit can activate (no paid subscription running). */
export interface AllocatableLocation {
  businessId: string;
  businessName: string;
  locationId: string;
  locationName: string;
  pendingSubscriptionId: string | null;
}

// ───────────── Reseller's referred businesses (expandable history) ─────────────

export interface ResellerReferredBusiness {
  referralId: string;
  business: { id: string; name: string };
  couponCode: string;
  linkedAt: string;
  locations: {
    id: string;
    name: string;
    status: 'PAID' | 'PENDING' | 'EXPIRED' | 'NONE';
    endDate: string | null;
    commissions: { id: string; amount: string; currency: SubscriptionCurrency; status: ResellerCommissionStatus; renewal: boolean; createdAt: string }[];
  }[];
  /** Commissions on business-wide payments (from before per-location subscriptions). */
  businessCommissions: { id: string; amount: string; currency: SubscriptionCurrency; status: ResellerCommissionStatus; renewal: boolean; createdAt: string }[];
  pendingLocationRequest: boolean;
}

// ───────────── Dashboards ─────────────

export interface MoneyByCurrency {
  currency: SubscriptionCurrency;
  amount: string;
}

/** The Super Admin's reseller statistics, all read from the database. */
export interface ResellerManagementStats {
  resellers: { total: number; single: number; bulk: number; active: number };
  referredBusinesses: number;
  locations: { total: number; paid: number; pending: number };
  /** Location subscription payments (not refunded) plus package sales, per currency. */
  revenue: MoneyByCurrency[];
  commissions: { currency: SubscriptionCurrency; total: string; pending: string; approved: string; paid: string }[];
  packages: { purchased: number; allocated: number; remaining: number };
  pendingLocationRequests: number;
}

/** The reseller's own summary (only their data). */
export interface ResellerOwnSummary {
  type: ResellerType;
  coupons: { code: string; status: string; expiryDate: string | null; commissionType: string; commissionValue: string }[];
  businesses: number;
  locations: { total: number; paid: number; pending: number };
  commissions: { currency: SubscriptionCurrency; pending: string; approved: string; paid: string }[];
  packages: { purchased: number; allocated: number; remaining: number };
  wallets: ResellerWalletView[];
  /** False for a SINGLE reseller who already has an open business referral. */
  canAddBusiness: boolean;
}

// ───────────── Money helpers ─────────────

function cents(value: string): bigint {
  return BigInt(toMoney(value).replace('.', '').replace(/^(-?)0+(?=\d)/, '$1'));
}

function toMoney(value: string): string {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? trimmed.slice(1) : trimmed).split('.');
  return `${negative ? '-' : ''}${whole.replace(/^0+(?=\d)/, '') || '0'}.${(fraction + '00').slice(0, 2)}`;
}

function fromCents(value: bigint): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return `${negative ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

/** Adds two money strings exactly. */
export function addMoney(a: string, b: string): string {
  return fromCents(cents(a) + cents(b));
}

/** Sums money strings exactly. */
export function sumMoney(values: readonly string[]): string {
  return fromCents(values.reduce((sum, value) => sum + cents(value), 0n));
}
