// The tutorial checklist (owner request 2026-12-05: "a complete list of tutorials covering every implemented business-user
// feature"), one tutorial per operation, built from the business app's pages (app/(business)) and menu (nav-config.ts).
// Each module is checked against the real screens (tutorials/explore.spec.ts) when its scripts are written; a "note"
// says when an operation from the owner's list does not exist in CloudMyHotel as described, or is covered by another video.
// Scripted tutorials (modules/*.ts) are taken off this list automatically (catalog.ts).
import type { PlannedTutorial } from './kit/types';

// Shorthand for one checklist line.
const t = (module: string, category: string, id: string, title: string, note?: string): PlannedTutorial => ({ id, module, category, title, ...(note ? { note } : {}) });

const A = 'A. Getting Started';
const B = 'B. Dashboard';
const C = 'C. Room Management';
const D = 'D. Guest Management';
const E = 'E. Reservations and Room Booking';
const F = 'F. Check-in Process';
const G = 'G. Check-out Process';
const H = 'H. Billing and Payments';
const I = 'I. Inventory Management';
const J = 'J. Food and Restaurant Billing';
const K = 'K. Staff Management';
const L = 'L. Reports and Analytics';
const M = 'M. Hotel Website Builder';
const N = 'N. Enquiry Management';
const O = 'O. Maintenance Management';
const P = 'P. Business Settings';
const Q = 'Q. Other CloudMyHotel features';

export const PLANNED: PlannedTutorial[] = [
  // A. Getting Started
  t(A, 'getting-started', 'sign-in', 'How to Sign In to CloudMyHotel'),
  t(A, 'getting-started', 'find-your-way-around', 'How to Find Your Way Around CloudMyHotel'),
  t(A, 'getting-started', 'favourite-pages', 'How to Keep Your Favourite Pages at the Top of the Menu'),
  t(A, 'getting-started', 'account-menu-and-theme', 'How to Use Your Account Menu, Change the Theme, and Log Out'),
  t(A, 'getting-started', 'change-password', 'How to Change Your Password'),
  t(A, 'subscription-and-account-access', 'subscription-details', 'How to Check Your CloudMyHotel Subscription'),
  t(A, 'getting-started', 'switch-location', 'How to Switch Between Hotel Locations', 'Only for users assigned to more than one location.'),
  t(A, 'getting-started', 'business-profile', 'How to Update Your Hotel’s Details', 'The business profile itself is kept by CloudMyHotel support; Admins edit their location’s details (covered in P).'),

  // B. Dashboard
  t(B, 'dashboard-overview', 'dashboard-room-status', 'How to Read the Dashboard Room Status Cards'),
  t(B, 'dashboard-overview', 'dashboard-search-filter', 'How to Search and Filter Rooms on the Dashboard'),
  t(B, 'dashboard-overview', 'dashboard-today-arrivals-departures', 'How to See Today’s Check-ins and Check-outs'),
  t(B, 'dashboard-overview', 'dashboard-occupancy', 'How to See Which Rooms Are Occupied'),
  t(B, 'dashboard-overview', 'dashboard-room-shortcuts', 'How to Use the Room Card Shortcuts (Check-in, Details)'),
  t(B, 'dashboard-overview', 'dashboard-reminders', 'How to Use the Check-out and Enquiry Reminders'),
  t(B, 'dashboard-overview', 'dashboard-revenue', 'How to See Revenue and Collections', 'Revenue and collection figures are in Reports, not on the dashboard (covered in L).'),

  // C. Room Management
  t(C, 'room-management', 'view-rooms', 'How to View All Hotel Rooms'),
  t(C, 'room-management', 'add-floor', 'How to Add a Floor'),
  t(C, 'room-management', 'add-room-type', 'How to Add a Room Type and Its Rates'),
  t(C, 'room-management', 'add-room', 'How to Add a New Room'),
  t(C, 'room-management', 'edit-room', 'How to Edit Room Details'),
  t(C, 'room-management', 'room-status-board', 'How to Use the Room Status Page', 'Room Status is the same room board as the Dashboard (it left the menu on 2026-11-27); covered in B.'),
  t(C, 'room-management', 'room-out-of-service', 'How to Take a Room Out of Service for Maintenance'),
  t(C, 'room-management', 'room-back-in-service', 'How to Make a Room Available Again'),
  t(C, 'room-management', 'room-occupied', 'How a Room Becomes Occupied', 'Rooms become occupied by checking a guest in, not by changing a status by hand (covered in F).'),
  t(C, 'room-management', 'room-availability', 'How to Check Room Availability for Dates'),
  t(C, 'room-management', 'room-calendar', 'How to Use the Room Calendar'),
  t(C, 'room-management', 'housekeeping-status', 'How to Manage Housekeeping (Clean and Dirty Rooms)'),
  t(C, 'room-management', 'conference-halls', 'How to Set Up Conference Halls'),

  // D. Guest Management
  t(D, 'guest-management', 'add-guest', 'How to Add a New Guest'),
  t(D, 'guest-management', 'edit-guest', 'How to Edit Guest Details'),
  t(D, 'guest-management', 'search-guest', 'How to Search for an Existing Guest'),
  t(D, 'guest-management', 'guest-history', 'How to View a Guest’s Stay History'),
  t(D, 'guest-management', 'upload-guest-id', 'How to Upload a Guest’s ID Document'),
  t(D, 'guest-management', 'scan-guest-id', 'How to Scan a Guest’s ID Document'),
  t(D, 'guest-management', 'archive-guest', 'How to Remove (Archive) a Guest Record', 'Not in CloudMyHotel: guest records are kept (they hold stays and bills) and cannot be removed.'),

  // E. Reservations and Room Booking
  t(E, 'reservations-and-bookings', 'new-reservation', 'How to Create a New Room Reservation'),
  t(E, 'reservations-and-bookings', 'room-reservation-grid', 'How to Book from the Room Reservation Grid'),
  t(E, 'reservations-and-bookings', 'book-existing-guest', 'How to Book a Room for an Existing Guest'),
  t(E, 'reservations-and-bookings', 'reservation-dates-availability', 'How to Choose Dates and Check Availability While Booking'),
  t(E, 'reservations-and-bookings', 'reservation-multiple-rooms', 'How to Add More Than One Room to a Booking'),
  t(E, 'reservations-and-bookings', 'reservation-advance', 'How to Record an Advance Payment on a Booking'),
  t(E, 'reservations-and-bookings', 'reservation-discount', 'How to Apply a Discount to a Booking'),
  t(E, 'reservations-and-bookings', 'edit-reservation', 'How to Edit a Reservation'),
  t(E, 'reservations-and-bookings', 'cancel-reservation', 'How to Cancel a Reservation'),
  t(E, 'reservations-and-bookings', 'search-reservations', 'How to Search and View Reservations'),
  t(E, 'reservations-and-bookings', 'group-reservation', 'How to Make a Group Reservation'),
  t(E, 'reservations-and-bookings', 'conference-hall-booking', 'How to Book a Conference Hall'),
  t(E, 'reservations-and-bookings', 'walk-in-booking', 'How to Book a Room for a Walk-in Guest', 'Covered by the walk-in check-in in F.'),

  // F. Check-in Process
  t(F, 'check-in-process', 'check-in-reservation', 'How to Check In a Guest with a Reservation'),
  t(F, 'check-in-process', 'check-in-walk-in', 'How to Check In a Walk-in Guest'),
  t(F, 'check-in-process', 'check-in-id-proof', 'How to Add ID Proof During Check-in'),
  t(F, 'check-in-process', 'check-in-advance', 'How to Record an Advance Payment at Check-in'),
  t(F, 'check-in-process', 'check-in-extra-bed', 'How to Add an Extra Bed or Extra Charges at Check-in'),
  t(F, 'guest-registration-card', 'complete-grc', 'How to Complete the Guest Registration Card (GRC)'),
  t(F, 'guest-registration-card', 'print-grc', 'How to Print or Send the GRC'),
  t(F, 'check-in-process', 'shift-room', 'How to Move a Guest to Another Room'),

  // G. Check-out Process
  t(G, 'check-out-process', 'checkout-list', 'How to See Guests Ready for Check-out'),
  t(G, 'check-out-process', 'start-checkout', 'How to Check Out a Guest'),
  t(G, 'check-out-process', 'checkout-final-bill', 'How to Review the Final Bill at Check-out'),
  t(G, 'discounts-and-additional-charges', 'checkout-extra-charges', 'How to Add Extra Charges at Check-out'),
  t(G, 'food-and-restaurant-billing', 'checkout-food-charges', 'How to Add Food Charges to a Room Bill'),
  t(G, 'discounts-and-additional-charges', 'checkout-discount', 'How to Give a Discount at Check-out', 'Not in CloudMyHotel as a free discount at check-out: a lower price is the Given rate (booking, check-in), a reward code, or a credit note on the bill (see H).'),
  t(G, 'check-out-process', 'checkout-payment', 'How to Take Payment at Check-out'),
  t(G, 'check-out-process', 'checkout-partial-payment', 'How to Take a Part Payment'),
  t(G, 'check-out-process', 'checkout-invoice', 'How to Print or Send the Final Invoice'),
  t(G, 'check-out-process', 'checkout-housekeeping', 'What Happens to the Room After Check-out (Housekeeping)'),

  // H. Billing and Payments
  t(H, 'billing-and-payments', 'view-bill', 'How to Open and Read a Guest Bill'),
  t(H, 'billing-and-payments', 'cash-payment', 'How to Record a Cash Payment'),
  t(H, 'billing-and-payments', 'other-payment-methods', 'How to Record UPI, Card, and Other Payments'),
  t(H, 'billing-and-payments', 'outstanding-balance', 'How to Find and Settle an Outstanding Balance'),
  t(H, 'billing-and-payments', 'payment-history', 'How to View a Bill’s Payment History'),
  t(H, 'discounts-and-additional-charges', 'fixed-discount', 'How to Apply a Fixed Amount Discount'),
  t(H, 'discounts-and-additional-charges', 'percentage-discount', 'How to Apply a Percentage Discount'),
  t(H, 'billing-and-payments', 'gst-and-non-gst', 'How to Bill With or Without GST'),
  t(H, 'billing-and-payments', 'refund', 'How to Record a Refund'),
  t(H, 'billing-and-payments', 'print-receipt', 'How to Print Invoices and Receipts'),
  t(H, 'billing-and-payments', 'payouts', 'How to Record Payouts (Money Paid Out)'),

  // I. Inventory Management
  t(I, 'inventory-management', 'add-inventory-item', 'How to Add an Inventory Item'),
  t(I, 'inventory-management', 'stock-in', 'How to Add Stock (Stock In)'),
  t(I, 'inventory-management', 'view-stock', 'How to View Available Stock'),
  t(I, 'inventory-management', 'stock-usage', 'How to Record Stock Used'),
  t(I, 'inventory-management', 'automatic-stock', 'How Stock Goes Down Automatically', 'To be checked: which charges reduce stock.'),
  t(I, 'inventory-management', 'inventory-transactions', 'How to View Inventory Transactions'),
  t(I, 'inventory-management', 'low-stock', 'How to Watch Low-Stock Items'),

  // J. Food and Restaurant Billing
  t(J, 'food-and-restaurant-billing', 'add-food-charge', 'How to Add a Food or Restaurant Charge to a Room'),
  t(J, 'food-and-restaurant-billing', 'food-on-bill', 'How to See Food Charges on the Guest Bill'),
  t(J, 'food-and-restaurant-billing', 'settle-food', 'How to Settle Food Charges', 'To be checked: food charges are settled with the room bill.'),
  t(J, 'food-and-restaurant-billing', 'restaurant-bill', 'How to Create a Separate Restaurant Bill', 'Not in CloudMyHotel as a separate restaurant bill; food is charged to a room stay.'),

  // K. Staff Management
  t(K, 'staff-management', 'add-staff', 'How to Register a Staff Member'),
  t(K, 'staff-management', 'edit-staff', 'How to Edit Staff Information'),
  t(K, 'staff-management', 'staff-accounts', 'How to Manage Staff Sign-ins'),
  t(K, 'staff-management', 'staff-roles', 'How to Assign Roles'),
  t(K, 'staff-management', 'staff-permissions', 'How to Set Permissions for Each Staff Member'),
  t(K, 'staff-management', 'staff-settings', 'How to Use Staff Settings (Designations and Shifts)'),
  t(K, 'staff-management', 'attendance-mark', 'How Staff Mark Attendance', 'Not recorded yet: punching in needs the Staff app on a phone, with the camera and the location at the hotel.'),
  t(K, 'staff-management', 'attendance-manage', 'How to View and Manage Staff Attendance'),
  t(K, 'staff-management', 'attendance-report', 'How to Read the Attendance Report'),
  t(K, 'staff-management', 'salary-details', 'How to Record Salary Details'),
  t(K, 'staff-management', 'salary-report', 'How to Read the Salary Report'),
  t(K, 'staff-management', 'staff-performance', 'How to View Staff Performance (Collections and Check-ins)'),

  // L. Reports and Analytics
  t(L, 'reports-and-analytics', 'booking-report', 'How to View the Booking Report'),
  t(L, 'reports-and-analytics', 'check-in-out-report', 'How to View Check-in and Check-out Reports'),
  t(L, 'reports-and-analytics', 'collection-report', 'How to View the Collection Report'),
  t(L, 'reports-and-analytics', 'revenue-report', 'How to View the Revenue Report'),
  t(L, 'reports-and-analytics', 'occupancy-report', 'How to View the Occupancy Report'),
  t(L, 'reports-and-analytics', 'staff-performance-report', 'How to View the Staff Performance Report', 'Covered by “How to View Staff Performance (Collections and Check-ins)” in K.'),
  t(L, 'reports-and-analytics', 'report-dates', 'How to Filter Reports by Date'),

  // M. Hotel Website Builder
  t(M, 'hotel-website-builder', 'open-website-builder', 'How to Open Create Website'),
  t(M, 'hotel-website-builder', 'website-design', 'How to Choose a Website Design'),
  t(M, 'hotel-website-builder', 'website-details', 'How to Add Hotel Details to the Website'),
  t(M, 'hotel-website-builder', 'website-images', 'How to Upload Hotel Images'),
  t(M, 'hotel-website-builder', 'website-rooms', 'How to Add Room Information'),
  t(M, 'hotel-website-builder', 'website-facilities', 'How to Add Hotel Facilities'),
  t(M, 'hotel-website-builder', 'website-preview', 'How to Preview the Website'),
  t(M, 'hotel-website-builder', 'website-publish', 'How to Publish the Hotel Website'),
  t(M, 'hotel-website-builder', 'website-open', 'How to Open the Published Website'),
  t(M, 'hotel-website-builder', 'website-edit', 'How to Edit a Published Website'),

  // N. Enquiry Management
  t(N, 'enquiry-management', 'add-enquiry', 'How to Add a New Enquiry'),
  t(N, 'enquiry-management', 'view-enquiries', 'How to View and Search Enquiries'),
  t(N, 'enquiry-management', 'enquiry-status', 'How to Update an Enquiry’s Status'),
  t(N, 'enquiry-management', 'enquiry-follow-up', 'How to Schedule and Do Follow-ups'),
  t(N, 'enquiry-management', 'enquiry-reminders', 'How to Use Enquiry Follow-up Reminders'),
  t(N, 'enquiry-management', 'enquiry-whatsapp', 'How to Message a Customer on WhatsApp'),
  t(N, 'enquiry-management', 'enquiry-to-booking', 'How to Turn an Enquiry into a Booking', 'To be checked: CloudMyHotel marks the enquiry Booked; the booking itself is made in Reservations.'),

  // O. Maintenance Management
  t(O, 'maintenance-management', 'add-maintenance', 'How to Register a Maintenance Complaint'),
  t(O, 'maintenance-management', 'maintenance-room', 'How to Choose the Room and Describe the Problem'),
  t(O, 'maintenance-management', 'maintenance-status', 'How to Update a Complaint’s Status'),
  t(O, 'maintenance-management', 'maintenance-track', 'How to Track Maintenance Work'),

  // P. Business Settings
  t(P, 'business-settings', 'location-details', 'How to Update Hotel (Location) Information'),
  t(P, 'business-settings', 'tax-settings', 'How to Set the Tax Rate and GSTIN'),
  t(P, 'business-settings', 'check-in-out-times', 'How to Set Standard Check-in and Check-out Times'),
  t(P, 'business-settings', 'hotel-policies', 'How to Manage Hotel Policies', 'Not in CloudMyHotel: there is no hotel policies screen; house rules can go in the website’s About text.'),
  t(P, 'business-settings', 'google-review-link', 'How to Add Your Google Review Link'),

  // Q. Other features found in CloudMyHotel
  t(Q, 'getting-started', 'help-center', 'How to Use the Help Center'),
  t(Q, 'billing-and-payments', 'assets', 'How to Keep a Register of Hotel Assets'),
  t(Q, 'reports-and-analytics', 'archived-records', 'How to Find Archived (Removed) Records', 'Not shown to hotels: the Archived page is no longer linked from the app, at the owner’s request.'),
  t(Q, 'hotel-website-builder', 'whatsapp-ads', 'How to Send WhatsApp Advertisements', 'Not recorded yet: advertisements are sent on WhatsApp, which must first be set up for the business by CloudMyHotel.'),
];
