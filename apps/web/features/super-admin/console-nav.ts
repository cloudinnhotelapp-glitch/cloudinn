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

// The console sidebar, in display order: one plain list with no section headings or separator lines, and the same
// spacing between every item (owner requests 2026-11-27: Business Users, Locations, Floors, and Room Types left the menu;
// "remove section headings" and "remove menu separation lines and fix spacing").
export const CONSOLE_NAV: ConsoleNavGroup[] = [
  {
    title: 'Console',
    items: [
      { label: 'Dashboard', href: '/super-admin', icon: 'dashboard', matches: (p) => p === '/super-admin' },
      // Business users, locations, floors, and room types are managed on each business's page, so the user and location
      // pages keep Businesses highlighted.
      {
        label: 'Businesses',
        href: '/super-admin/businesses',
        icon: 'building',
        matches: (p) => under('/super-admin/businesses')(p) || under('/super-admin/users')(p) || under('/super-admin/locations')(p),
      },
      // Business subscriptions and payments (owner request 2026-12-04).
      { label: 'Subscriptions', href: '/super-admin/subscriptions', icon: 'payments', matches: under('/super-admin/subscriptions') },
      // Contact us requests from the public landing page /home (owner request 2026-12-08).
      { label: 'Leads', href: '/super-admin/sales-leads', icon: 'enquiry', matches: under('/super-admin/sales-leads') },
      // Only the Super Admin can create, edit, activate, or deactivate rooms; business users see them read-only.
      { label: 'Rooms', href: '/super-admin/property-setup/rooms', icon: 'bed', matches: under('/super-admin/property-setup/rooms') },
      // The tutorial library business users watch (owner request 2026-12-05).
      // The Help Center: video tutorials and help articles (owner request 2026-12-05).
      { label: 'Help Center', href: '/super-admin/video-tutorials', icon: 'help', matches: (p) => under('/super-admin/video-tutorials')(p) || under('/super-admin/help-articles')(p) },
      // Reseller Management (owner request 2026-12-07): coupons, referrals, reseller accounts, commissions, and payouts.
      {
        label: 'Reseller Management',
        href: '/super-admin/resellers',
        icon: 'groups',
        matches: under('/super-admin/resellers'),
        children: [
          { label: 'Reseller Dashboard', href: '/super-admin/resellers', icon: 'dashboard', matches: (p) => p === '/super-admin/resellers' },
          { label: 'Coupon Management', href: '/super-admin/resellers/coupons', icon: 'tag', matches: under('/super-admin/resellers/coupons') },
          { label: 'Reseller Applications', href: '/super-admin/resellers/applications', icon: 'clipboard', matches: under('/super-admin/resellers/applications') },
          { label: 'Reseller Accounts', href: '/super-admin/resellers/accounts', icon: 'users', matches: under('/super-admin/resellers/accounts') },
          { label: 'Commission Management', href: '/super-admin/resellers/commissions', icon: 'gift', matches: under('/super-admin/resellers/commissions') },
          { label: 'Wallet & Payouts', href: '/super-admin/resellers/payouts', icon: 'payments', matches: under('/super-admin/resellers/payouts') },
          { label: 'Transaction History', href: '/super-admin/resellers/transactions', icon: 'list', matches: under('/super-admin/resellers/transactions') },
          { label: 'Pricing', href: '/super-admin/resellers/pricing', icon: 'tag', matches: under('/super-admin/resellers/pricing') },
        ],
      },
      { label: 'Audit Logs', href: '/super-admin/audit-logs', icon: 'clipboard', matches: under('/super-admin/audit-logs') },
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
      return [{ label: 'Leads' }];
    case 'resellers': {
      const root = { label: 'Reseller Management', href: '/super-admin/resellers' };
      const pages: Record<string, string> = { coupons: 'Coupon Management', applications: 'Reseller Applications', accounts: 'Reseller Accounts', commissions: 'Commission Management', payouts: 'Wallet & Payouts', transactions: 'Transaction History', pricing: 'Pricing' };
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
