// Per-user permissions (owner request 2026-12-05: "Super admin can set permissions for each business users"). Each role
// keeps its defaults from PERMISSION_MATRIX; the Super Admin may add permissions to one Admin, Manager, or Receptionist, or
// take some away. Only the stored differences are kept, so a user with none simply follows the role. The API works out
// the user's permissions on every request; the web app uses the same list only to show or hide what the user can use.
import { PERMISSIONS, PERMISSION_MATRIX, type Permission } from './permissions.js';
import type { AccountRole } from './roles.js';

// Permissions that stay tied to the role and cannot be set per user: deleting property is the Super Admin's own task, and
// keeping attendance and Staff tasks decide who appears in the attendance, shift, salary, and task lists.
// Setting other users' permissions stays with the Admin role.
export const ROLE_LOCKED_PERMISSIONS: readonly Permission[] = ['property.delete', 'attendance.self', 'housekeeping.self', 'staffPermissions.manage'];

// Roles whose permissions the Super Admin can set. Staff use their own app and keep their fixed permissions.
export const CONFIGURABLE_PERMISSION_ROLES: readonly AccountRole[] = ['ADMIN', 'MANAGER', 'RECEPTIONIST'];

// True when the Super Admin may set this permission for one user.
export function isConfigurablePermission(permission: string): permission is Permission {
  return (PERMISSIONS as readonly string[]).includes(permission) && !ROLE_LOCKED_PERMISSIONS.includes(permission as Permission);
}

// The role's default permissions.
export function rolePermissions(role: AccountRole): Permission[] {
  return PERMISSIONS.filter((permission) => PERMISSION_MATRIX[permission].includes(role));
}

// One user's stored differences from the role (names the code no longer knows are ignored).
export interface PermissionOverrides {
  /** Added to the role's defaults. */
  extraPermissions: readonly string[];
  /** Taken away from the role's defaults. */
  removedPermissions: readonly string[];
}

// The permissions one user holds: the role's defaults, plus the added ones, minus the removed ones. Role-locked
// permissions and Staff always follow the role.
export function effectivePermissions(role: AccountRole, overrides: PermissionOverrides): Permission[] {
  if (!CONFIGURABLE_PERMISSION_ROLES.includes(role)) return rolePermissions(role);
  return PERMISSIONS.filter((permission) => {
    const byRole = PERMISSION_MATRIX[permission].includes(role);
    if (!isConfigurablePermission(permission)) return byRole;
    return byRole ? !overrides.removedPermissions.includes(permission) : overrides.extraPermissions.includes(permission);
  });
}

// The stored differences that give a user exactly the chosen permissions (role-locked ones are left to the role).
export function overridesFor(role: AccountRole, chosen: readonly Permission[]): { extraPermissions: Permission[]; removedPermissions: Permission[] } {
  const defaults = rolePermissions(role);
  const configurable = PERMISSIONS.filter(isConfigurablePermission);
  return {
    extraPermissions: configurable.filter((permission) => chosen.includes(permission) && !defaults.includes(permission)),
    removedPermissions: configurable.filter((permission) => !chosen.includes(permission) && defaults.includes(permission)),
  };
}

// The permissions the Super Admin sees, grouped and named in plain words (every configurable permission exactly once).
export const PERMISSION_GROUPS: readonly { title: string; permissions: readonly { permission: Permission; label: string }[] }[] = [
  {
    title: 'Overview',
    permissions: [
      { permission: 'dashboard.view', label: 'Dashboard' },
      { permission: 'roomStatus.view', label: 'Room status board' },
      { permission: 'calendar.view', label: 'Availability calendar' },
      { permission: 'tutorials.view', label: 'Help Center (video tutorials and help articles)' },
      { permission: 'assistant.use', label: 'AI Assistant (ask in Malayalam or English)' },
      { permission: 'referrals.view', label: 'Refer & Earn (referral code, referrals, and reward wallet)' },
    ],
  },
  {
    title: 'Property and location',
    permissions: [
      { permission: 'property.view', label: 'View property setup' },
      { permission: 'property.manage', label: 'Add and edit floors, room types, and rooms' },
      { permission: 'location.manage', label: 'Edit location details (tax rate, check-in and check-out times)' },
      { permission: 'grc.manage', label: 'Set the GRC number format (prefix, starting number, digits)' },
      { permission: 'conferenceHalls.manage', label: 'Set up conference halls' },
    ],
  },
  {
    title: 'Guests',
    permissions: [
      { permission: 'guests.manage', label: 'Guests' },
      { permission: 'guests.notes.view', label: 'See guest notes' },
      { permission: 'guests.edit', label: 'Edit guests' },
      { permission: 'guests.delete', label: 'Delete guests' },
      { permission: 'guestDocuments.manage', label: 'Upload and view guest ID documents' },
      { permission: 'guestDocuments.delete', label: 'Delete guest ID documents' },
      { permission: 'enquiries.manage', label: 'Enquiries' },
    ],
  },
  {
    title: 'Reservations and stays',
    permissions: [
      { permission: 'reservations.manage', label: 'Reservations, room availability, and conference hall bookings' },
      { permission: 'reservations.cancel', label: 'Cancel reservations and mark no-shows' },
      { permission: 'reservations.delete', label: 'Delete reservations' },
      { permission: 'stays.checkInOut', label: 'Check in and check out' },
      { permission: 'checkIn.overrideIdDocument', label: 'Check in without the required ID upload' },
      { permission: 'checkout.allowOutstanding', label: 'Check out with an unpaid balance' },
      { permission: 'channels.view', label: 'View the Channel Manager (online and direct rooms, channel bookings, sync log)' },
      { permission: 'channels.manage', label: 'Manage the Channel Manager (allocation, channels, retries)' },
    ],
  },
  {
    title: 'Billing and payments',
    permissions: [
      { permission: 'billing.manage', label: 'Bills and Food & Services charges' },
      { permission: 'billing.editCharges', label: 'Edit and void Food & Services charges' },
      { permission: 'billing.rateOverride', label: 'Change the room rate' },
      { permission: 'billing.discount', label: 'Group check-in discounts' },
      { permission: 'payments.record', label: 'Record payments' },
      { permission: 'payments.reverse', label: 'Reverse payments and give refunds' },
      { permission: 'billing.creditNote', label: 'Issue credit notes' },
    ],
  },
  {
    title: 'Operations',
    permissions: [
      { permission: 'housekeeping.manage', label: 'Housekeeping' },
      { permission: 'cleaners.manage', label: 'Cleaners' },
      { permission: 'maintenance.manage', label: 'Maintenance' },
      { permission: 'inventory.view', label: 'View inventory' },
      { permission: 'inventory.manage', label: 'Add inventory items and adjust stock' },
      { permission: 'restaurant.manage', label: 'Restaurant menu and room service QR code' },
      { permission: 'foodOrders.manage', label: 'Room service food orders' },
      { permission: 'assets.manage', label: 'Assets' },
      { permission: 'payouts.manage', label: 'Expenses' },
    ],
  },
  {
    title: 'Staff',
    permissions: [
      { permission: 'staff.manage', label: 'Staff registration and settings' },
      { permission: 'attendance.viewStaff', label: 'Staff attendance and attendance report' },
      { permission: 'attendance.manage', label: 'Close a forgotten check-in' },
      { permission: 'attendance.review', label: 'Decide attendance corrections and record leave' },
      { permission: 'salary.manage', label: 'Salary details and salary report' },
    ],
  },
  {
    title: 'Reports and data',
    permissions: [
      { permission: 'reports.view', label: 'Reports' },
      { permission: 'auditLogs.view', label: 'Audit logs' },
      { permission: 'data.transfer', label: 'Import and export guests and rooms' },
      { permission: 'subscription.view', label: 'Subscription details' },
      { permission: 'archive.purge', label: 'Delete archived records permanently' },
    ],
  },
  {
    title: 'Marketing',
    permissions: [
      { permission: 'ads.view', label: 'View ads' },
      { permission: 'ads.manage', label: 'Add ads' },
      { permission: 'ads.delete', label: 'Delete ads' },
      { permission: 'ads.send', label: 'Send ads on WhatsApp' },
      { permission: 'offers.view', label: 'View offers' },
      { permission: 'offers.manage', label: 'Add and delete offers' },
      { permission: 'offers.send', label: 'Send offers on WhatsApp one by one' },
      { permission: 'googleBusiness.view', label: 'View the Google Business Profile (reviews, photos, posts, performance)' },
      { permission: 'googleBusiness.manage', label: 'Manage the Google Business Profile (connect, edit, reply, upload, publish)' },
      { permission: 'website.manage', label: 'Hotel website' },
      { permission: 'websiteBooking.manage', label: 'Room bookings on the hotel website' },
      { permission: 'allInOne.manage', label: 'All-in-One QR page' },
    ],
  },
  {
    title: 'Guest Engagement',
    permissions: [
      { permission: 'spinWheel.manage', label: 'Spin wheel offers, settings, rewards, and report' },
    ],
  },
];

// Business Admin (owner request 2026-12-05: "Business admin also set permissions for their each staffs"): the roles whose
// permissions an Admin sets in the hotel app. Admins are set by the Super Admin only.
export const STAFF_PERMISSION_TARGET_ROLES = ['MANAGER', 'RECEPTIONIST'] as const;
export type StaffPermissionTargetRole = (typeof STAFF_PERMISSION_TARGET_ROLES)[number];

// The permissions someone may give or take away: the configurable ones they hold themselves, so no one hands out more than
// they have.
export function delegablePermissions(granter: readonly Permission[]): Permission[] {
  return PERMISSIONS.filter((permission) => isConfigurablePermission(permission) && granter.includes(permission));
}

// Applies a requested list to the delegable permissions only; every other permission stays as the user has it now.
export function mergeDelegated(current: readonly Permission[], requested: readonly Permission[], delegable: readonly Permission[]): Permission[] {
  return PERMISSIONS.filter((permission) => (delegable.includes(permission) ? requested.includes(permission) : current.includes(permission)));
}

// One Manager or Receptionist on the Admin's Staff Permissions page.
export interface StaffPermissionsUser {
  id: string;
  name: string;
  email: string | null;
  role: StaffPermissionTargetRole;
  status: 'ACTIVE' | 'INACTIVE';
  extraPermissions: Permission[];
  removedPermissions: Permission[];
}

// The Staff Permissions page: the users, and the permissions the signed-in Admin may change.
export interface StaffPermissionsList {
  users: StaffPermissionsUser[];
  editable: Permission[];
}
