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
      // Only the Super Admin can create, edit, activate, or deactivate rooms; business users see them read-only.
      { label: 'Rooms', href: '/super-admin/property-setup/rooms', icon: 'bed', matches: under('/super-admin/property-setup/rooms') },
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
    case 'change-password':
      return [{ label: 'Change Password' }];
    default:
      return [{ label: 'Super Admin' }];
  }
}
