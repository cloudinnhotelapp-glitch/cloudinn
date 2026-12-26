// Super Admin sidebar structure and the page title/breadcrumbs for each console path.
// Only pages that exist are listed (there is no Platform Settings page yet, so it is not shown).
import type { IconName } from '@/components/ui/icons';
import type { Crumb } from '@/components/layout/header-bar';

// One console navigation entry; "matches" lists the path prefixes that highlight it.
export interface ConsoleNavItem {
  label: string;
  href: string;
  icon: IconName;
  matches: (pathname: string) => boolean;
  /** Sub-menu entries (the item then opens and closes them). */
  children?: ConsoleNavItem[];
}

// A titled group of console entries.
export interface ConsoleNavGroup {
  title: string;
  items: ConsoleNavItem[];
}

// True when the path is the given page or one of its sub-pages.
const under = (prefix: string) => (pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

// The console sidebar, in display order. The Dashboard sits alone at the top; every other page is in a titled section
// whose heading opens and closes it, like the business menu (owner request 2026-12-11 "super admin left side bar like
// business users section wise divide"; this replaces the plain list of 2026-11-27). Business users, locations, floors,
// and room types are managed on each business's page, so they have no menu entries. Rooms left the menu too (owner request
// 2026-12-11 "remove room menu from left sidebar"): they are set up on each business's page; the Rooms page keeps its address.
export const CONSOLE_NAV: ConsoleNavGroup[] = [
  {
    title: '',
    items: [{ label: 'Dashboard', href: '/super-admin', icon: 'dashboard', matches: (p) => p === '/super-admin' }],
  },
  {
    title: 'Business Management',
    items: [
      // The user and location pages keep Businesses highlighted.
      {
        label: 'Businesses',
        href: '/super-admin/businesses',
        icon: 'building',
        matches: (p) => under('/super-admin/businesses')(p) || under('/super-admin/users')(p) || under('/super-admin/locations')(p),
      },
      // Online business registrations to review, configure, approve, and activate (owner request 2026-12-18).
      { label: 'Onboarding', href: '/super-admin/onboarding', icon: 'clipboard', matches: under('/super-admin/onboarding') },
      // Business subscriptions and payments (owner request 2026-12-04), and the invoices generated from the payments (owner
      // request 2026-12-09: "no need seperate invoice menu invoice generate from subscription payment").
      { label: 'Subscriptions', href: '/super-admin/subscriptions', icon: 'payments', matches: (pathname: string) => under('/super-admin/subscriptions')(pathname) || under('/super-admin/invoices')(pathname) },
      // The business referral and cashback program (owner request 2026-12-12).
      { label: 'Referral Program', href: '/super-admin/referrals', icon: 'gift', matches: under('/super-admin/referrals') },
    ],
  },
  {
    title: 'Sales & Expenses',
    items: [
      // Contact us and demo requests from the public pages (owner request 2026-12-08); named "Enquiry" (owner request 2026-12-10).
      { label: 'Enquiry', href: '/super-admin/sales-leads', icon: 'enquiry', matches: under('/super-admin/sales-leads') },
      // CloudMyHotel's own expenses, partner-wise (owner request 2026-12-09; named "Expenses", owner request "change to expenses").
      { label: 'Expenses', href: '/super-admin/partner-expenses', icon: 'wallet', matches: under('/super-admin/partner-expenses') },
    ],
  },
  // Reseller Management (owner request 2026-12-07): coupons, referrals, reseller accounts, commissions, and payouts.
  {
    title: 'Reseller Management',
    items: [
      { label: 'Reseller Dashboard', href: '/super-admin/resellers', icon: 'dashboard', matches: (p) => p === '/super-admin/resellers' },
      { label: 'Coupon Management', href: '/super-admin/resellers/coupons', icon: 'tag', matches: under('/super-admin/resellers/coupons') },
      { label: 'Reseller Applications', href: '/super-admin/resellers/applications', icon: 'clipboard', matches: under('/super-admin/resellers/applications') },
      { label: 'Reseller Accounts', href: '/super-admin/resellers/accounts', icon: 'users', matches: under('/super-admin/resellers/accounts') },
      { label: 'Commission Management', href: '/super-admin/resellers/commissions', icon: 'gift', matches: under('/super-admin/resellers/commissions') },
      { label: 'Wallet & Payouts', href: '/super-admin/resellers/payouts', icon: 'payments', matches: under('/super-admin/resellers/payouts') },
      { label: 'Transaction History', href: '/super-admin/resellers/transactions', icon: 'list', matches: under('/super-admin/resellers/transactions') },
      // Price per location with history and GST, and location-unit packages (owner request 2026-12-11).
      { label: 'Subscription Pricing', href: '/super-admin/resellers/subscription-pricing', icon: 'currencies', matches: under('/super-admin/resellers/subscription-pricing') },
      { label: 'Reseller Packages', href: '/super-admin/resellers/packages', icon: 'package', matches: under('/super-admin/resellers/packages') },
      { label: 'Pricing', href: '/super-admin/resellers/pricing', icon: 'tag', matches: under('/super-admin/resellers/pricing') },
    ],
  },
  {
    title: 'Monitoring',
    items: [
      // Health of the Google Business Profile integration across businesses, without tokens (owner request 2026-12-11).
      { label: 'Google Business', href: '/super-admin/google-business', icon: 'storefront', matches: under('/super-admin/google-business') },
      // How business users rate CloudMyHotel (monthly popup and account menu, owner request 2026-12-11).
      { label: 'App Feedback', href: '/super-admin/app-feedback', icon: 'star', matches: under('/super-admin/app-feedback') },
      { label: 'Audit Logs', href: '/super-admin/audit-logs', icon: 'clipboard', matches: under('/super-admin/audit-logs') },
    ],
  },
  // Platform settings: the AI Assistant's Gemini key, model and voice (owner request 2026-12-12).
  {
    title: 'Settings',
    items: [
      { label: 'AI Assistant', href: '/super-admin/ai-assistant', icon: 'assistant', matches: under('/super-admin/ai-assistant') },
      // Background of the /login role page (owner request 2026-12-23).
      { label: 'Login Page', href: '/super-admin/login-page', icon: 'palette', matches: under('/super-admin/login-page') },
      // The page builder for /home, /reseller and added pages (owner request 2026-12-24).
      { label: 'CMS Pages', href: '/super-admin/cms-pages', icon: 'web', matches: under('/super-admin/cms-pages') },
    ],
  },
  {
    title: 'Help',
    items: [
      // The Help Center: video tutorials and help articles (owner request 2026-12-05).
      { label: 'Help Center', href: '/super-admin/video-tutorials', icon: 'help', matches: (p) => under('/super-admin/video-tutorials')(p) || under('/super-admin/help-articles')(p) },
    ],
  },
];

// Path of the console's own password-change page.
export const CONSOLE_CHANGE_PASSWORD = '/super-admin/change-password';

// Returns the breadcrumb trail for a console path (the last crumb is the current page and the header title).
export function consoleBreadcrumbs(pathname: string): Crumb[] {
  const parts = pathname.replace(/^\/super-admin\/?/, '').split('/').filter(Boolean);
  const [section, id, sub, action] = parts;
  switch (section) {
    case undefined:
      return [{ label: 'Dashboard' }];
    case 'businesses': {
      const list = { label: 'Businesses', href: '/super-admin/businesses' };
      if (!id) return [{ label: 'Businesses' }];
      if (id === 'new') return [list, { label: 'New Business' }];
      const detail = { label: 'Business Details', href: `/super-admin/businesses/${id}` };
      if (sub === 'locations' && action === 'new') return [list, detail, { label: 'New Location' }];
      if (sub === 'users' && action === 'new') return [list, detail, { label: 'New User' }];
      return [list, { label: 'Business Details' }];
    }
    case 'subscriptions': {
      const list = { label: 'Subscriptions', href: '/super-admin/subscriptions' };
      if (!id) return [{ label: 'Subscriptions' }];
      if (sub === 'new') return [list, { label: 'Subscription History', href: `/super-admin/subscriptions/${id}` }, { label: 'Add Subscription' }];
      return [list, { label: 'Subscription History' }];
    }
    case 'video-tutorials': {
      const list = { label: 'Video Tutorials', href: '/super-admin/video-tutorials' };
      if (!id) return [{ label: 'Help Center' }, { label: 'Video Tutorials' }];
      return [{ label: 'Help Center' }, list, { label: id === 'new' ? 'Add Tutorial' : 'Edit Tutorial' }];
    }
    case 'help-articles': {
      const list = { label: 'Articles', href: '/super-admin/help-articles' };
      if (!id) return [{ label: 'Help Center' }, { label: 'Articles' }];
      return [{ label: 'Help Center' }, list, { label: id === 'new' ? 'Add Article' : 'Edit Article' }];
    }
    case 'users':
      return [{ label: 'Businesses', href: '/super-admin/businesses' }, { label: 'User Details' }];
    case 'locations':
      return [{ label: 'Businesses', href: '/super-admin/businesses' }, { label: 'Location Details' }];
    case 'property-setup': {
      return [{ label: 'Property Setup', href: '/super-admin/property-setup/rooms' }, { label: 'Rooms' }];
    }
    case 'archived':
      return [{ label: 'Archived' }];
    case 'audit-logs':
      return [{ label: 'Audit Logs' }];
    case 'sales-leads':
      return [{ label: 'Enquiry' }];
    case 'onboarding':
      return id ? [{ label: 'Onboarding', href: '/super-admin/onboarding' }, { label: 'Registration' }] : [{ label: 'Onboarding' }];
    case 'partner-expenses':
      return [{ label: 'Expenses' }];
    case 'google-business':
      return [{ label: 'Google Business Profile' }];
    case 'app-feedback':
      return [{ label: 'App Feedback' }];
    case 'ai-assistant':
      return [{ label: 'AI Assistant' }];
    case 'login-page':
      return [{ label: 'Login Page' }];
    case 'cms-pages':
      return id ? [{ label: 'CMS Pages', href: '/super-admin/cms-pages' }, { label: 'Page Builder' }] : [{ label: 'CMS Pages' }];
    case 'invoices': {
      // Invoices live under Subscriptions (owner request 2026-12-09).
      const list = { label: 'Subscriptions', href: '/super-admin/subscriptions' };
      return [list, { label: id === 'new' ? 'Generate Invoice' : 'Invoice' }];
    }
    case 'resellers': {
      const root = { label: 'Reseller Management', href: '/super-admin/resellers' };
      const pages: Record<string, string> = { coupons: 'Coupon Management', applications: 'Reseller Applications', accounts: 'Reseller Accounts', commissions: 'Commission Management', payouts: 'Wallet & Payouts', transactions: 'Transaction History', pricing: 'Pricing', 'subscription-pricing': 'Subscription Pricing', packages: 'Reseller Packages' };
      if (!id) return [{ label: 'Reseller Management' }, { label: 'Reseller Dashboard' }];
      const page = pages[id] ?? 'Reseller Management';
      if (!sub) return [root, { label: page }];
      return [root, { label: page, href: `/super-admin/resellers/${id}` }, { label: id === 'applications' ? 'Referral Details' : 'Reseller Details' }];
    }
    case 'change-password':
      return [{ label: 'Change Password' }];
    default:
      return [{ label: 'Super Admin' }];
  }
}
