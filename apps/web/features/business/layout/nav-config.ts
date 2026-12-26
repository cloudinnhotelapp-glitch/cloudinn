// Sidebar structure of the business app. Each item names the permission it needs (from the shared permission matrix);
// items of later phases are marked unavailable and shown disabled with a "Soon" badge, never as working links.
// Hiding or disabling a link is only for clarity: the API enforces every permission on its own.
import type { BusinessRole, Permission } from '@hms/shared';
import type { IconName } from '@/components/ui/icons';

// One sidebar entry.
export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  permission: Permission;
  /** False for modules of later phases (no page exists yet). */
  available: boolean;
  /** True when pages below this address have their own sidebar entries. */
  exact?: boolean;
  /** Sub-menu entries: the item becomes an expandable main menu (its own href is not a page). */
  children?: NavItem[];
  /** Shows a "PRO" tag beside the name (owner request 2026-12-22); a label only, it changes no access. */
  pro?: boolean;
  /** Roles that do not get this menu entry even with its permission (the page itself still opens). */
  hiddenForRoles?: BusinessRole[];
}

// A titled group of sidebar entries.
export interface NavGroup {
  title: string;
  items: NavItem[];
}

// The sidebar, in display order. Settings is not here: it sits at the bottom of the sidebar with the account links.
export const NAV_GROUPS: NavGroup[] = [
  // The dashboard opens with the room board (owner decision 2026-11-10); the board also has its own Room Status page
  // again (owner decision 2026-11-12).
  // Favourites sits under Dashboard (owner decision 2026-11-11) for Admins, Managers, and Receptionists.
  {
    title: 'Overview',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: 'dashboard', permission: 'dashboard.view', available: true },
      { label: 'Favourites', href: '/favourites', icon: 'star', permission: 'dashboard.view', available: true },
      // Walk-in Check-ins sits right below Favourites (owner decision 2026-11-12).
      { label: 'Check-in', href: '/walk-ins', icon: 'key', permission: 'reservations.manage', available: true },
      // Check-out with its list of guests in house (owner decision 2026-11-12, replacing "no Check-out menu item" of 2026-11-10).
      { label: 'Check-out', href: '/check-out', icon: 'departures', permission: 'stays.checkInOut', available: true },
      // The AI Assistant is not in the menu: it opens from the floating button at the bottom right of every page (owner request 2026-12-12).
      // Room Status left the menu (owner request 2026-11-27); the room board is on the Dashboard, and /room-status still opens.
    ],
  },
  // Property Setup is no longer a menu item: it is opened from the Settings page at the bottom of the sidebar (owner
  // decision 2026-11-16).
  {
    title: 'Guest Management',
    items: [
      { label: 'Guests', href: '/guests', icon: 'users', permission: 'guests.manage', available: true },
      // Customer enquiries with a 3-day follow-up reminder (owner request 2026-11-30).
      { label: 'Enquiries', href: '/enquiries', icon: 'enquiry', permission: 'enquiries.manage', available: true },
    ],
  },
  {
    title: 'Reservations',
    items: [
      // Plain menu items, no sub-menu (owner decisions 2026-11-11 and 2026-11-12; walk-in check-ins have their own item under
      // Favourites). The two grid booking pages left the menu (owner request 2026-12-19): the Reservations page's "New
      // reservation" button opens them, with Single / Group Reservation buttons on top to switch.
      { label: 'Reservations', href: '/reservations', icon: 'calendarCheck', permission: 'reservations.manage', available: true },
      // Room Availability has two tabs, Availability Status and Calendar (/availability/calendar); the Calendar has no menu
      // item of its own (owner decision 2026-11-11).
      { label: 'Room Availability', href: '/availability', icon: 'roomSearch', permission: 'reservations.manage', available: true },
      // Conference hall bookings: list, day view, and the hall bill (owner request 2026-11-27).
      { label: 'Conference Hall', href: '/conference-hall', icon: 'hall', permission: 'reservations.manage', available: true },
      // Channel Manager (owner request 2026-12-18): online and direct rooms of one central inventory, channels, and sync log.
      { label: 'Channel Manager', href: '/channel-manager', icon: 'sync', permission: 'channels.view', available: true, pro: true },
      // Check-in and Check-out are not menu items (owner decision 2026-11-10): they are opened from the dashboard's room
      // cards, from reservations, and from favourites.
    ],
  },
  // Housekeeping tasks and their assignment to staff (Phase 8, owner decision 2026-11-16).
  // Inventory of the location (owner request 2026-11-20) sits with Housekeeping.
  {
    title: 'Operations',
    items: [
      { label: 'Housekeeping', href: '/housekeeping', icon: 'sparkles', permission: 'housekeeping.manage', available: true },
      { label: 'Inventory', href: '/inventory', icon: 'clipboard', permission: 'inventory.view', available: true },
      // QR room service (owner request 2026-12-24): guests' food orders, and the restaurant menu with its QR code.
      { label: 'Food Orders', href: '/food-orders', icon: 'concierge', permission: 'foodOrders.manage', available: true, pro: true },
      { label: 'Restaurant Menu', href: '/restaurant-menu', icon: 'menuBook', permission: 'restaurant.manage', available: true, pro: true },
      // Room complaints and repairs; a room is out of service until fixed (owner request 2026-11-29).
      { label: 'Maintenance', href: '/maintenance', icon: 'build', permission: 'maintenance.manage', available: true },
      // Hotel assets and equipment with purchase, vendor, warranty details, and document scans (owner request 2026-11-30).
      { label: 'Assets', href: '/assets', icon: 'briefcase', permission: 'assets.manage', available: true },
      // Money paid out for expenses, for Admins only (owner request 2026-11-27).
      { label: 'Expenses', href: '/payouts', icon: 'payments', permission: 'payouts.manage', available: true },
    ],
  },
  // Basic reports of the active location for Admins and Managers (owner request 2026-11-16).
  // The business's own subscription transactions for Admins and Managers (owner request 2026-12-04).
  {
    title: 'Reports',
    items: [
      { label: 'Reports', href: '/reports', icon: 'reports', permission: 'reports.view', available: true, exact: true },
      // Separate detailed reports, each on its own page (owner request 2026-12-12); the Payout Report is for the payouts role.
      { label: 'Revenue', href: '/reports/revenue', icon: 'insights', permission: 'reports.view', available: true },
      { label: 'Monthly GST Statement', href: '/reports/gst-statement', icon: 'receipt', permission: 'reports.view', available: true },
      { label: 'Guest Rate Report', href: '/reports/guest-rates', icon: 'tag', permission: 'reports.view', available: true },
      // Staff Performance on its own page (owner request 2026-12-22 "add new menu under reports to view staff perfomance").
      { label: 'Staff Performance', href: '/reports/staff-performance', icon: 'award', permission: 'reports.view', available: true },
      { label: 'Expense Report', href: '/reports/payouts', icon: 'wallet', permission: 'payouts.manage', available: true },
      { label: 'Subscription', href: '/my-subscription', icon: 'payments', permission: 'subscription.view', available: true },
    ],
  },
  {
    title: 'Staff',
    items: [
      { label: 'Attendance', href: '/attendance', icon: 'badge', permission: 'attendance.self', available: true, pro: true, exact: true },
      // Not for Receptionists or Managers (owner requests 2026-12-22 "reception role remove my attendance because my attendance details
      // also in attendance page", "remove my attendance for managers too"): the Attendance page shows the same history; /attendance/history still opens.
      { label: 'My Attendance', href: '/attendance/history', icon: 'calendarCheck', permission: 'attendance.self', available: true, hiddenForRoles: ['RECEPTIONIST', 'MANAGER'] },
    ],
  },
  // Its own section (owner request 2026-12-04: "section heading as staff management and under staff management add
  // menus"; it was a main menu with sub-menus inside the Staff section): registration, settings, attendance, and salary
  // of the location's staff.
  {
    title: 'Staff Management',
    items: [
      { label: 'Staff Registration', href: '/staff-management', icon: 'idCard', permission: 'staff.manage', available: true, exact: true },
      { label: 'Staff Settings', href: '/staff-management/settings', icon: 'tag', permission: 'staff.manage', available: true },
      // The Admin sets each Manager's and Receptionist's permissions (owner request 2026-12-05).
      { label: 'Staff Permissions', href: '/staff-management/permissions', icon: 'shield', permission: 'staffPermissions.manage', available: true },
      // Logins are set in Staff Registration (owner request 2026-11-27); there is no separate Add Staff Login page.
      // Two tabs: Daily Attendance and Attendance Report (/attendance/manage/report; owner request 2026-12-21).
      { label: 'Staff Attendance', href: '/attendance/manage', icon: 'clipboard', permission: 'attendance.viewStaff', available: true, pro: true },
      // Shorter names without 'Staff', which the section heading already says (owner request 2026-11-27).
      // Two tabs: Salary Details and Salary Report (/salary/report; owner request 2026-12-21).
      { label: 'Salary', href: '/salary', icon: 'payments', permission: 'salary.manage', available: true },
    ],
  },
  {
    title: 'Marketing',
    items: [
      { label: 'Ads', href: '/ads', icon: 'campaign', permission: 'ads.view', available: true },
      // Promotions (named Offers until owner request 2026-12-12 "change offer to promotion"; the address stays /offers) sent one
      // by one on WhatsApp with click to chat, with a sent / not sent list (owner request 2026-12-07).
      { label: 'Promotions', href: '/offers', icon: 'offer', permission: 'offers.view', available: true, pro: true },
      // The hotel's public website, for Admins only (owner request 2026-11-29).
      { label: 'Create Website', href: '/website', icon: 'globe', permission: 'website.manage', available: true, pro: true },
      // The All-in-One QR page builder, beside Create Website (owner request 2026-12-10).
      { label: 'All-in-One QR', href: '/all-in-one', icon: 'qrCode', permission: 'allInOne.manage', available: true, pro: true },
      // Refer & Earn (owner request 2026-12-12): the business's referral code, link, cashback wallet and referrals.
      { label: 'Refer & Earn', href: '/refer-earn', icon: 'gift', permission: 'referrals.view', available: true },
    ],
  },
  // Google Business Profile (owner request 2026-12-11): the official Google APIs through the business's own Google
  // account. Admins and Managers view; only Admins connect, map, and change anything on Google (the API checks it).
  // Its own section that opens and closes like the others (owner request 2026-12-11, it was a sub-menu in Marketing).
  {
    title: 'Google Business Profile',
    items: [
      { label: 'Overview', href: '/google-business', icon: 'dashboard', permission: 'googleBusiness.view', available: true, exact: true },
      { label: 'Business Profile', href: '/google-business/profile', icon: 'storefront', permission: 'googleBusiness.view', available: true },
      { label: 'Google Maps', href: '/google-business/maps', icon: 'mapPin', permission: 'googleBusiness.view', available: true },
      { label: 'Reviews', href: '/google-business/reviews', icon: 'reviews', permission: 'googleBusiness.view', available: true },
      { label: 'Photos & Videos', href: '/google-business/media', icon: 'image', permission: 'googleBusiness.view', available: true },
      { label: 'Google Posts', href: '/google-business/posts', icon: 'campaign', permission: 'googleBusiness.view', available: true },
      { label: 'Opening Hours', href: '/google-business/hours', icon: 'schedule', permission: 'googleBusiness.view', available: true },
      { label: 'Hotel Information', href: '/google-business/hotel-information', icon: 'hotel', permission: 'googleBusiness.view', available: true },
      { label: 'Performance & Analytics', href: '/google-business/performance', icon: 'insights', permission: 'googleBusiness.view', available: true },
      { label: 'Notifications', href: '/google-business/notifications', icon: 'bell', permission: 'googleBusiness.view', available: true },
      { label: 'Settings', href: '/google-business/settings', icon: 'settings', permission: 'googleBusiness.view', available: true },
    ],
  },
  // Guest Engagement (owner request 2026-12-06), the last section of the menu (owner request 2026-12-13 "move this menu at
  // bottom"; Help is pinned below the list): Admins set up the spin wheel offers. The Guest Feedback page was removed
  // (owner request 2026-12-06 "remove guest feedback and related functionalities only keep google review link").
  {
    title: 'Guest Engagement',
    items: [
      { label: 'Spin Wheel Offers', href: '/spin-wheel', icon: 'gift', permission: 'spinWheel.manage', available: true, pro: true },
    ],
  },
  // The Help Center (video tutorials and help articles, English and Malayalam) for Admins, Managers, and Receptionists (owner request 2026-12-05).
  {
    title: 'Help',
    items: [{ label: 'Help Center', href: '/help-center', icon: 'help', permission: 'tutorials.view', available: true }],
  },
];

// Sidebar of both themes (Classic Theme owner request 2026-11-20; the Modern Theme too since owner request 2026-12-13 "use
// classic theme left menubar section wise in modern theme also"): the same pages, grouped under plain headings the way front-desk
// software is usually organised, so a receptionist can scan it. Items are picked from NAV_GROUPS by address (labels,
// icons, and permissions are unchanged); anything not placed here is listed under "More".
const CLASSIC_LAYOUT: { title: string; hrefs: string[] }[] = [
  { title: 'Dashboard', hrefs: ['/dashboard', '/favourites'] },
  // Expenses (the payouts page) moved here from Reports (owner request 2026-12-18 "move to frond desk").
  { title: 'Front Desk', hrefs: ['/reservations', '/walk-ins', '/check-out', '/guests', '/enquiries', '/payouts'] },
  { title: 'Rooms', hrefs: ['/availability', '/conference-hall', '/channel-manager'] },
  // Named Food Service (owner request 2026-12-24 "change to food service instead of room service").
  { title: 'Food Service', hrefs: ['/food-orders', '/restaurant-menu'] },
  { title: 'Housekeeping & Inventory', hrefs: ['/housekeeping', '/inventory', '/maintenance', '/assets'] },
  { title: 'Reports', hrefs: ['/reports', '/reports/revenue', '/reports/gst-statement', '/reports/guest-rates', '/reports/staff-performance', '/reports/payouts', '/my-subscription'] },
  { title: 'Staff', hrefs: ['/attendance', '/attendance/history'] },
  { title: 'Staff Management', hrefs: ['/staff-management', '/staff-management/settings', '/staff-management/permissions', '/attendance/manage', '/salary'] },
  { title: 'Marketing', hrefs: ['/ads', '/offers', '/website', '/all-in-one', '/refer-earn'] },
  { title: 'Google Business Profile', hrefs: ['/google-business', '/google-business/profile', '/google-business/maps', '/google-business/reviews', '/google-business/media', '/google-business/posts', '/google-business/hours', '/google-business/hotel-information', '/google-business/performance', '/google-business/notifications', '/google-business/settings'] },
  { title: 'Guest Engagement', hrefs: ['/spin-wheel'] },
  { title: 'Help', hrefs: ['/help-center'] },
];

// The sidebar groups (both themes).
export function classicNavGroups(): NavGroup[] {
  const items = new Map(NAV_GROUPS.flatMap((group) => group.items).map((item) => [item.href, item]));
  const placed = new Set<string>();
  const groups = CLASSIC_LAYOUT.map((group) => ({
    title: group.title,
    items: group.hrefs.flatMap((href) => {
      const item = items.get(href);
      if (!item) return [];
      placed.add(href);
      return [item];
    }),
  }));
  const rest = [...items.values()].filter((item) => !placed.has(item.href));
  return rest.length > 0 ? [...groups, { title: 'More', items: rest }] : groups;
}

// False for an entry the active location does not use: the Conference Hall menu needs at least one active hall, because
// not every hotel has one (owner request 2026-11-27). Halls are added in Settings → Property Setup.
export function navItemInUse(item: Pick<NavItem, 'href'>, location: { hasConferenceHalls?: boolean } | undefined): boolean {
  return item.href !== '/conference-hall' || Boolean(location?.hasConferenceHalls);
}

// Titles for pages that are not sidebar entries.
const EXTRA_TITLES: Record<string, string> = {
  '/change-password': 'Change Password',
  '/settings': 'Settings',
  '/archived': 'Archived',
  '/room-status': 'Room Status',
  '/room-reservation': 'Room Reservation',
  '/group-reservation': 'Group Reservation',
  '/select-location': 'Choose a Location',
  '/ai-assistant': 'AI Assistant',
};

// Returns the header title for the current path.
export function pageTitle(pathname: string): string {
  if (pathname === '/availability/calendar') return 'Calendar';
  if (pathname === '/property' || pathname.startsWith('/property/')) return 'Property Setup';
  for (const group of NAV_GROUPS) {
    const item = group.items.flatMap((entry) => entry.children ?? [entry]).find((entry) => entry.available && (pathname === entry.href || (!entry.exact && pathname.startsWith(`${entry.href}/`))));
    if (item) return item.label;
  }
  if (pathname.startsWith('/registration-cards/')) return 'Registration Cards';
  if (pathname === '/check-in' || pathname.startsWith('/check-in/')) return 'Check-in';
  if (pathname === '/check-out' || pathname.startsWith('/check-out/')) return 'Check-out';
  if (pathname.startsWith('/bills/')) return 'Bill';
  return EXTRA_TITLES[pathname] ?? 'CloudMyHotel';
}
