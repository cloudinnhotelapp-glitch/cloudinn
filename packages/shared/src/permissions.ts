// The single Version 1 permission matrix for business users (Admin, Manager, Receptionist).
// The API enforces it on every request; the web app uses the same table only to hide links the user cannot use.
import type { AccountRole } from './roles.js';

// Every permission a business-user route can require. Entries marked "(Phase N)" have no routes yet.
export const PERMISSIONS = [
  'dashboard.view',
  'property.view',
  'property.manage', // Add, edit, activate, and deactivate floors, room types, and rooms
  'property.delete', // Delete them (Super Admin only)
  'location.manage', // Edit the active location's details: name, address, phone, tax rate, check-in/out times, Google review link (owner requests 2026-11-24, 2026-11-28)
  'referrals.view', // Refer & Earn: the business's referral code, referrals, and reward wallet (owner request 2026-12-12)
  'grc.manage', // GRC number configuration of the business: prefix, starting number, digits (owner request 2026-12-11)
  'roomStatus.view',
  'calendar.view', // (Phase 6)
  'guests.manage', // Phase 6.1
  'guests.notes.view', // Phase 6.1
  'guests.delete', // Delete guests from the guest list; bookings and bills keep them (owner request 2026-12-21)
  'guests.edit', // Change a saved guest's details (owner request 2026-12-22 "admin manager receptionist can edit guest"; an Admin can turn it off per user)
  'guestDocuments.manage', // Phase 6.2 (upload, list, preview, download)
  'guestDocuments.delete', // Phase 6.2
  'reservations.manage', // Phase 6.3 (list, view, create, edit, availability)
  'reservations.cancel', // Phase 6.3 (cancel with a reason; also marks no-shows)
  'reservations.delete', // Delete a reservation, walk-in, or stay from the lists with a reason (owner request 2026-11-20)
  'stays.checkInOut', // Phase 6.5 (check-in, GRC) and Phase 6.6 (checkout)
  'checkIn.overrideIdDocument', // Phase 6.6 (check in without the ID upload a property requires; reason required, audited)
  'checkout.allowOutstanding', // Phase 6.6 (check out with an unpaid balance; reason required, audited)
  'billing.manage', // Phase 6.6 (bills, additional charges at checkout, later payments on a bill)
  'billing.editCharges', // Edit and void Food & Services charges of a guest in house (owner request 2026-11-20)
  'billing.rateOverride', // Phase 6.3 (agreed rate differing from the room's standard rate) and Phase 7
  'billing.discount', // Give a group check-in a percentage or fixed-amount discount (owner request 2026-11-29)
  'payments.record', // Phase 6.3 (advance payments), Phase 6.5 (at check-in), Phase 6.6 (at checkout and on bills)
  'payments.reverse', // Reverse a payment recorded by mistake, and refund money to a guest (owner request 2026-12-02)
  'billing.creditNote', // Issue a credit note on a finalized bill (owner request 2026-12-02)
  'housekeeping.manage', // Phase 6.6 (mark a room cleaned) and Phase 8 (task list, add, assign to staff, start, complete)
  'housekeeping.self', // Phase 8: a staff member's own tasks in the Staff app (My Tasks: start and complete)
  'maintenance.manage', // Register room maintenance issues, take a room out of service, start, and resolve them (owner request 2026-11-29)
  'assets.manage', // Hotel assets and equipment with purchase, vendor, warranty details, and document scans (owner request 2026-11-30)
  'enquiries.manage', // Customer enquiries with a follow-up reminder and WhatsApp follow-up (owner request 2026-11-30)
  'cleaners.manage', // (Phase 8)
  'auditLogs.view', // (Phase 8)
  'attendance.self', // Own attendance: check in, check out, and view
  'attendance.viewStaff', // Attendance of the staff of the active location
  'attendance.manage', // Close a forgotten check-in
  'attendance.review', // Decide correction requests and record leave days
  'ads.view',
  'ads.manage', // Add advertisements
  'ads.delete', // Delete advertisements
  'ads.send', // Send an advertisement on WhatsApp to the guests who agreed to receive offers
  'offers.view', // See the guest offers and their tracking (owner request 2026-12-07)
  'offers.manage', // Add and delete guest offers (owner request 2026-12-07)
  'offers.send', // Send a guest offer on WhatsApp one by one (click to chat) and record it (owner request 2026-12-07)
  'salary.manage', // Salary settings and calculations; private
  'staff.manage', // Create and manage Staff and Receptionist accounts (an Admin: Managers too) of one's own locations
  'reports.view', // Reports of the active location: occupancy, revenue, payments, bills (owner request 2026-11-16)
  'data.transfer', // Import and export guests and rooms as CSV files, including old data (owner request 2026-11-19)
  'inventory.view', // See the inventory of the active location and its stock history (owner request 2026-11-20)
  'inventory.manage', // Add and edit inventory items and adjust their stock (owner request 2026-11-20)
  'restaurant.manage', // Restaurant outlets, menu, and the room service QR code (owner request 2026-12-24)
  'foodOrders.manage', // See room service food orders and accept, prepare, deliver, reject, or cancel them (owner request 2026-12-24)
  'conferenceHalls.manage', // Add, edit, activate, and deactivate the location's conference halls (owner request 2026-11-27)
  'payouts.manage', // Record, edit, and delete the location's payouts (expenses) (owner request 2026-11-27)
  'website.manage', // Build, publish, and unpublish the business's public hotel website (owner request 2026-11-29)
  'websiteBooking.manage', // Take room bookings on the hotel website ("Book from Website"); its own feature switch (owner request 2026-12-21)
  'allInOne.manage', // Build and publish the All-in-One QR page; its own feature switch, apart from the website (owner request 2026-12-13)
  'spinWheel.manage', // Guest Engagement: spin wheel offers, wheel segments and chances, publishing, and the spin wheel report (owner request 2026-12-06)
  'subscription.view', // See the business's own subscriptions and payments to CloudMyHotel (owner request 2026-12-04)
  'tutorials.view', // Open the Help Center: published Video Tutorials and Knowledge Base articles (owner request 2026-12-05)
  'googleBusiness.view', // See the business's Google Business Profile: profile, reviews, photos, posts, hours, performance (owner request 2026-12-11)
  'googleBusiness.manage', // Connect Google, map locations, edit the profile and hours, reply to reviews, upload photos, publish posts (owner request 2026-12-11)
  'channels.view', // Channel Manager: online and direct room allocation, channel bookings, and the sync log (owner request 2026-12-18)
  'channels.manage', // Channel Manager: move rooms between online and direct, add and edit channels, retry syncs (owner request 2026-12-18)
  'assistant.use', // Ask the AI Assistant about the hotel and CloudMyHotel, in Malayalam or English, by voice or text (owner request 2026-12-09)
  'staffPermissions.manage', // Set the permissions of the business's Managers and Receptionists (owner request 2026-12-05)
  'archive.purge', // Delete archived employees, advertisements, and reservations permanently (owner request 2026-11-27)
] as const;

// One permission name.
export type Permission = (typeof PERMISSIONS)[number];

// Which roles hold each permission (from MASTER_PROMPT section 7 and later owner decisions; see docs/permissions.md).
export const PERMISSION_MATRIX: Readonly<Record<Permission, readonly AccountRole[]>> = {
  'dashboard.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'property.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Owner decision (2026-11-12, replacing 2026-11-05): Admins, Managers, and Receptionists add, edit, activate, and
  // deactivate floors, room types, and rooms of their active location. Deleting stays with the Super Admin: no business
  // role holds "property.delete", so business delete routes always answer 403.
  'property.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'property.delete': [],
  // Owner request (2026-11-24): business users edit their location's details from Settings. Admins only, because the tax
  // rate and check-in/out times change every bill and booking of the location; the code, time zone, currency, and
  // attendance area stay with the Super Admin.
  'location.manage': ['ADMIN'],
  // Owner request (2026-12-11): the GRC number format is the business's, so only its Admins (and the Super Admin) set it.
  'grc.manage': ['ADMIN'],
  // Owner request (2026-12-12): Refer & Earn is for Business Admins (the referral code and the business's reward wallet).
  'referrals.view': ['ADMIN'],
  'roomStatus.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'calendar.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'guests.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'guests.notes.view': ['ADMIN', 'MANAGER'],
  // Owner request (2026-12-21): deleting a guest is for Admins and Managers, like their ID documents; audited.
  'guests.delete': ['ADMIN', 'MANAGER'],
  // Owner request (2026-12-22): only Admins and Managers change a saved guest; Receptionists still add new guests.
  'guests.edit': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'guestDocuments.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Phase 6.2 decision (pending owner confirmation): deleting an ID file is limited to Admin and Manager, like other
  // destructive actions (cancellations, payment reversals); it is soft-deleted in the database and audited.
  'guestDocuments.delete': ['ADMIN', 'MANAGER'],
  'reservations.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'reservations.cancel': ['ADMIN', 'MANAGER'],
  // Owner request (2026-11-20): delete bookings from the lists; Admins only, like other deletions (ads), with a reason, audited.
  'reservations.delete': ['ADMIN'],
  'stays.checkInOut': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Phase 6.6 owner decisions: only Admins and Managers may override a property's ID-upload requirement or let a guest
  // leave with an unpaid balance; both need a reason and are audited.
  'checkIn.overrideIdDocument': ['ADMIN', 'MANAGER'],
  'checkout.allowOutstanding': ['ADMIN', 'MANAGER'],
  'billing.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Receptionists too since 2026-12-22 (owner request "access to receptionist" on the given rate at check-in).
  'billing.rateOverride': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'billing.discount': ['ADMIN', 'MANAGER'],
  // Food & Services (owner request 2026-11-20): every front-desk role adds charges to a room ("billing.manage"); editing
  // and voiding them is for Admins and Managers, like other corrections.
  'billing.editCharges': ['ADMIN', 'MANAGER'],
  'payments.record': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Refunds, reversals and credit notes change what was collected or billed: Admins and Managers, with a reason, audited
  // (owner request 2026-12-02).
  'payments.reverse': ['ADMIN', 'MANAGER'],
  'billing.creditNote': ['ADMIN', 'MANAGER'],
  'housekeeping.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'maintenance.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Purchase prices and vendor details: Admins and Managers (owner request 2026-11-30).
  'assets.manage': ['ADMIN', 'MANAGER'],
  // Every front-desk role records enquiries and follows them up (owner request 2026-11-30).
  'enquiries.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Owner decision (2026-11-16): housekeeping tasks are assigned to registered staff, who see and update their own tasks
  // in the Staff app.
  'housekeeping.self': ['STAFF'],
  'cleaners.manage': ['ADMIN', 'MANAGER'],
  'auditLogs.view': ['ADMIN', 'MANAGER'],
  // STAFF hold this permission and "housekeeping.self" only. Owner decision (2026-11-10): Admins do not keep attendance, so they have no
  // Attendance or My Attendance pages and are left out of the attendance, shift, and salary lists (see attendanceRoles).
  'attendance.self': ['MANAGER', 'RECEPTIONIST', 'STAFF'],
  'attendance.viewStaff': ['ADMIN', 'MANAGER'],
  'attendance.manage': ['ADMIN'],
  'attendance.review': ['ADMIN', 'MANAGER'],
  'ads.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Owner decision (2026-11-11): Admins, Managers, and Receptionists add advertisements; deleting stays with Admins.
  'ads.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'ads.delete': ['ADMIN'],
  // Owner decision (2026-11-11): Admins, Managers, and Receptionists may send an advertisement on WhatsApp; it only ever
  // goes to the business's guests who agreed to receive offers.
  'ads.send': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Guest offers sent one by one with WhatsApp's click to chat (owner request 2026-12-07): every front-desk role sees and
  // sends them; Admins and Managers add and delete them. Only guests who agreed to receive offers are listed.
  'offers.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'offers.manage': ['ADMIN', 'MANAGER'],
  'offers.send': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'salary.manage': ['ADMIN', 'MANAGER'],
  'staff.manage': ['ADMIN', 'MANAGER'],
  // Basic reports of the active location for Admins and Managers (owner request 2026-11-16).
  'reports.view': ['ADMIN', 'MANAGER'],
  // Bulk import and export of guests and rooms for Admins and Managers (owner request 2026-11-19).
  'data.transfer': ['ADMIN', 'MANAGER'],
  // Inventory (owner request 2026-11-20): every front-desk role sees the stock; Admins and Managers add and edit items and
  // adjust stock. Recording what a guest used is part of check-in/out ("stays.checkInOut").
  'inventory.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  'inventory.manage': ['ADMIN', 'MANAGER'],
  // QR room service (owner request 2026-12-24): Admins and Managers keep the menu and the QR code; the front desk handles
  // the orders as they come in.
  'restaurant.manage': ['ADMIN', 'MANAGER'],
  'foodOrders.manage': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Conference halls (owner request 2026-11-27): Admins and Managers set up the halls and their rates. Booking a hall uses
  // "reservations.manage" (every front-desk role) and cancelling a booking "reservations.cancel" (Admins and Managers).
  'conferenceHalls.manage': ['ADMIN', 'MANAGER'],
  // Archived list (owner request 2026-11-27): Delete archives a record; whoever may delete it sees it in Settings → Archived
  // (employees: "staff.manage", advertisements: "ads.delete", reservations: "reservations.delete"). Only Admins delete
  // archived records permanently, which removes them from the database.
  'archive.purge': ['ADMIN'],
  // Payouts (owner request 2026-11-27, "payout menu for business admin only").
  'payouts.manage': ['ADMIN'],
  'website.manage': ['ADMIN'],
  'websiteBooking.manage': ['ADMIN'],
  'allInOne.manage': ['ADMIN'],
  'spinWheel.manage': ['ADMIN'],
  // The business's own subscription transactions, read-only (owner request 2026-12-04: "Business admin & manager can view
  // transaction details").
  'subscription.view': ['ADMIN', 'MANAGER'],
  // The business Admin sets the permissions of the business's Managers and Receptionists, within what the Admin holds
  // (owner request 2026-12-05: "Business admin also set permissions for their each staffs").
  'staffPermissions.manage': ['ADMIN'],
  // Video Tutorials (owner request 2026-12-05): every business role except Staff watches the published tutorials; only the
  // Super Admin manages them (in the console, not through this matrix).
  'tutorials.view': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // AI Assistant (owner request 2026-12-09: every business role; its answers only use what the user may already see).
  'assistant.use': ['ADMIN', 'MANAGER', 'RECEPTIONIST'],
  // Owner request (2026-12-11): the Google Business Profile is the business's public listing, so Admins manage it and
  // Managers may look at it; the Admin can change this per user.
  'googleBusiness.view': ['ADMIN', 'MANAGER'],
  'googleBusiness.manage': ['ADMIN'],
  // Channel Manager (owner request 2026-12-18): Admins and Managers see the online and direct inventory; Admins change
  // the allocation and the channels. The Admin can change this per user.
  'channels.view': ['ADMIN', 'MANAGER'],
  'channels.manage': ['ADMIN'],
};

// The roles whose attendance is kept: they punch in and out, and appear in attendance, shift, and salary lists.
export function attendanceRoles(): AccountRole[] {
  return [...PERMISSION_MATRIX['attendance.self']];
}

// True when the role holds the permission.
export function hasPermission(role: AccountRole, permission: Permission): boolean {
  return PERMISSION_MATRIX[permission].includes(role);
}

// Lists every permission a role holds (used by the web app to decide which links to show).
export function permissionsForRole(role: AccountRole): Permission[] {
  return PERMISSIONS.filter((permission) => hasPermission(role, permission));
}
