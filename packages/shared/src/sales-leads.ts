// Sales leads (owner request 2026-12-08: "create landing page for customers for contact super admin regarding or buy web
// app for their business"): a hotel or resort owner fills in "Contact us" on the public landing page (/home), and the
// Super Admin follows it up from the Leads page of the console. Prices are given on request, so a lead names the plan the
// owner is interested in, never an amount.
import type { SalesLeadSource } from './demo.js';
import type { SubscriptionPlan } from './subscriptions.js';

/** Where a lead stands: new, the Super Admin has been in touch, it became a CloudMyHotel customer, or it was closed. */
export const SALES_LEAD_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED'] as const;
export type SalesLeadStatus = (typeof SALES_LEAD_STATUSES)[number];

export const SALES_LEAD_STATUS_LABELS: Record<SalesLeadStatus, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  CONVERTED: 'Became a customer',
  CLOSED: 'Closed',
};

/** The landing page's Contact us form. */
export interface SalesLeadInput {
  contactName: string;
  businessName: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  /** Rooms (or cottages and villas) in the property, when given. */
  rooms?: number | null;
  /** The plan the owner asked about, when they came from a pricing card. */
  interestedPlan?: SubscriptionPlan | null;
  message?: string | null;
  /** Hidden field that people never fill in; a value means a bot, and the lead is silently dropped. */
  website?: string | null;
  /** The referral code from a business's Refer & Earn link (/home?ref=CODE), when the owner came through one. */
  referralCode?: string | null;
}

/** One lead in the Super Admin's list. */
export interface SalesLeadRow {
  id: string;
  contactName: string;
  businessName: string;
  phone: string;
  email: string | null;
  city: string | null;
  rooms: number | null;
  interestedPlan: SubscriptionPlan | null;
  message: string | null;
  status: SalesLeadStatus;
  internalRemarks: string | null;
  /** Contact us, or a 1-Day Demo request. */
  source: SalesLeadSource;
  /** For a demo request: when the demo ends (or ended). */
  demoExpiresAt: string | null;
  /** The referral link the hotel came from (Business Referral & Cashback Program, owner request 2026-12-12). */
  referral: { code: string; referrerName: string } | null;
  createdAt: string;
  updatedAt: string;
}

/** The Super Admin's follow-up of a lead. */
export interface SalesLeadUpdate {
  status?: SalesLeadStatus;
  internalRemarks?: string | null;
}
