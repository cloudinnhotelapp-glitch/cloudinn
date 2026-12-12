// 1-Day Demo (owner request 2026-12-11): a visitor of the home page or the reseller page asks for a demo and at once gets
// their own sample hotel, opened from a unique link with one shared demo login, for 24 hours.

/** How long a demo lasts. */
export const DEMO_DURATION_HOURS = 24;

/** The one demo login every demo uses; only the link differs, so the login alone opens nothing. */
export const DEMO_LOGIN = { username: 'demo', password: 'Demo@123' } as const;

/** Where the demo was asked for. */
export const DEMO_REQUEST_SOURCES = ['HOME', 'RESELLER_PAGE'] as const;
export type DemoRequestSource = (typeof DEMO_REQUEST_SOURCES)[number];

/** Where a lead came from (the Super Admin's Enquiry list). */
export const SALES_LEAD_SOURCES = ['CONTACT_FORM', 'DEMO_HOME', 'DEMO_RESELLER_PAGE'] as const;
export type SalesLeadSource = (typeof SALES_LEAD_SOURCES)[number];

export const SALES_LEAD_SOURCE_LABELS: Record<SalesLeadSource, string> = {
  CONTACT_FORM: 'Contact us',
  DEMO_HOME: 'Demo (home page)',
  DEMO_RESELLER_PAGE: 'Demo (reseller page)',
};

/** The Request demo form. */
export interface DemoRequestInput {
  contactName: string;
  businessName: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  source: DemoRequestSource;
  /** Hidden field that people never fill in; a value means a bot. */
  website?: string | null;
}

/** What the visitor gets: the link, the shared login, and when the demo ends. */
export interface DemoRequestResult {
  /** Path of the demo page, e.g. /demo/abc… (the web app adds its own origin). */
  path: string;
  username: string;
  password: string;
  businessName: string;
  expiresAt: string;
}

/** The demo page's details. */
export interface DemoInfo {
  businessName: string;
  expiresAt: string;
  expired: boolean;
}

/** Sign-in on the demo page. */
export interface DemoLoginInput {
  username: string;
  password: string;
}
