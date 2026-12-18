// Checkout and billing shapes shared by the API and the web app (Phase 6.6). Each checked-out stay gets one bill (one
// room), itemised as room nights, extra beds, additional charges, and tax. Payments are recorded on the reservation and
// applied to room bills through allocations, so a reservation-level advance is split across room bills and never counted
// twice. Money is a decimal string in the location's currency.
import type { BookingSource, PaymentMethod } from './reservations.js';

// Kinds of bill lines, mirrored from the database enum ChargeType.
export type BillLineType = 'ROOM' | 'EXTRA_BED' | 'ADDITIONAL' | 'TAX' | 'RESTAURANT' | 'FOOD' | 'SERVICE' | 'DISCOUNT';

// Extra hours at checkout (owner request 2026-11-30): a guest who stays past the check-out time (for example 1 or 2 hours
// after 11:00) is charged per hour, with an optional discount on that charge. At most this many hours.
export const MAX_EXTRA_HOURS = 24;

// One line of a bill.
export interface BillLine {
  type: BillLineType;
  description: string;
  quantity: string;
  unitAmount: string;
  amount: string;
  /** On a saved bill: whether GST applies to the line (the invoice splits it into CGST and SGST per line). */
  taxable?: boolean;
}

// One checked-out stay (the Check-out list, owner request 2026-11-29: "checkout checked out list"), newest first.
export interface CheckedOutStay {
  stayId: string;
  roomNumber: string;
  roomTypeName: string;
  guest: { id: string; fullName: string; phone: string | null };
  reservationId: string;
  reservationNumber: string;
  walkIn: boolean;
  grcNumber: string | null;
  checkedInAt: string;
  checkedOutAt: string;
  checkedOutBy: string | null;
  currencyCode: string;
  bill: { id: string; billNumber: string | null; total: string; balance: string } | null;
}

// One stay that is in house now (for the checkout list).
export interface InHouseStay {
  stayId: string;
  grcNumber: string | null;
  roomNumber: string;
  roomTypeName: string;
  guest: { id: string; fullName: string; phone: string | null };
  reservationId: string;
  reservationNumber: string;
  walkIn: boolean;
  checkedInAt: string;
  expectedCheckOutDate: string;
  /** The reservation's expected departure time, or the property's standard check-out time. */
  expectedCheckOutTime: string;
  /** True when the expected check-out date has passed (hotel date). */
  overdue: boolean;
  /** True when the guest is due to leave today. */
  dueToday: boolean;
  adults: number;
  children: number;
  /** An hourly stay (owner request 2026-12-10): its booked hours and when they end; null for a nightly stay. */
  hourly: { hours: number; endAt: string } | null;
  /** Checked in under the 24-hour check-in: days counted from the arrival time. */
  twentyFourHour: boolean;
}

// A reservation payment and how much of it is still not applied to any room bill.
export interface ReservationPaymentBalance {
  paymentId: string;
  method: PaymentMethod;
  amount: string;
  reference: string | null;
  receivedAt: string;
  unallocated: string;
}

// Everything the checkout page needs for one stay, with the draft bill worked out by the server.
export interface CheckOutPreview {
  stay: InHouseStay & { extraBeds: number };
  /** googleReviewUrl: the location's Google review link, offered on the WhatsApp message only with the guest's consent. */
  location: { name: string; timezone: string; googleReviewUrl: string | null };
  /** The guest's feedback and spin wheel link, when already created (owner request 2026-12-06: "add button to send on
   *  whatsapp review link and spin wheel link" on the checkout page). */
  feedbackInvite: import('./spin-wheel.js').BillFeedbackInvite | null;
  /** Whether the guest has agreed to receive offers on WhatsApp; the checkout confirmation has a tick box for it (owner request 2026-12-07). */
  offersConsent: boolean;
  today: string;
  /** Hotel time now ("HH:mm"); the actual checkout time is recorded by the server when confirmed. */
  timeNow: string;
  currencyCode: string;
  /** The location's tax (GST) rate; the draft bill uses 0 when the room is billed without GST. */
  taxRatePercent: string;
  /** Billed without GST (owner request 2026-11-29), as chosen at check-in, with its reason. */
  withoutGst: boolean;
  withoutGstReason: string | null;
  /** Nights charged: from the first booked night to today (at least one). */
  nights: number;
  /** Whole hours (rounded up) the guest is past the expected check-out time today, or 0; suggested for the extra-hour
   *  charge (owner request 2026-11-30). */
  lateHours: number;
  /** An hourly stay: hours booked, hours charged now (booked plus any past the grace minutes), and the prices per hour. */
  hourly: { bookedHours: number; chargedHours: number; overstayHours: number; baseRate: string; extraRate: string } | null;
  /** The room's price per extra hour, offered for the extra-hour charge (null when the room has no hourly prices). */
  suggestedExtraHourRate: string | null;
  /** Draft lines before additional charges and tax. */
  lines: BillLine[];
  /** Room nights and extra beds after any group discount: what a spin wheel discount entered at checkout is taken from
   *  (owner request 2026-12-14). */
  roomChargesNet: string;
  subtotal: string;
  tax: string;
  total: string;
  /** Reservation payments not yet applied to another room's bill, oldest first. */
  reservationPayments: ReservationPaymentBalance[];
  /** How much of those payments would be applied to this bill (up to its total). */
  creditToApply: string;
  /** Reservation payments left unapplied after this bill (for the reservation's other rooms, or a credit). */
  creditRemaining: string;
  balanceAfterCredit: string;
  /** The reservation's other rooms and what happens to them (they are not checked out). */
  otherRooms: { roomNumber: string; status: string; billNumber: string | null }[];
  allowed: { checkOut: boolean; recordPayments: boolean; additionalCharges: boolean; leaveBalance: boolean };
}

// Result of a completed checkout.
export interface CheckOutResult {
  stayId: string;
  billId: string;
  billNumber: string;
  total: string;
  paid: string;
  balance: string;
  reservationStatus: string;
  housekeepingTaskId: string;
  /** The feedback invitation created with the guest's agreement (owner request 2026-12-06), or null. */
  feedbackId: string | null;
}

// One payment applied to a bill.
export interface BillPaymentLine {
  paymentId: string;
  method: PaymentMethod;
  reference: string | null;
  receivedAt: string;
  /** The payment's full amount and how much of it is applied to this bill. */
  amount: string;
  applied: string;
  /** Where the money came from: an advance or a payment at check-in on the reservation, at checkout, or later. */
  source: 'RESERVATION' | 'CHECKOUT' | 'LATER';
  /** Reversed as recorded by mistake (owner request 2026-12-02): it no longer counts as paid. */
  reversed: boolean;
}

// A credit note on a bill (owner request 2026-12-02): lowers what the guest owes; the amount includes tax.
export interface CreditNoteView {
  id: string;
  creditNoteNumber: string;
  amount: string;
  taxableAmount: string;
  taxAmount: string;
  reason: string;
  createdAt: string;
  createdBy: string;
}

// Money given back to the guest from a bill's credit (owner request 2026-12-02).
export interface BillRefundLine {
  id: string;
  method: PaymentMethod;
  amount: string;
  reference: string | null;
  reason: string | null;
  refundedAt: string;
  refundedBy: string;
}

// A credit note's taxable part and tax at the bill's tax rate (the amount includes tax), in paise/cents.
export function splitCreditNote(amountCents: number, taxRatePercent: number): { taxableCents: number; taxCents: number } {
  const taxableCents = taxRatePercent > 0 ? Math.round((amountCents * 100) / (100 + taxRatePercent)) : amountCents;
  return { taxableCents, taxCents: amountCents - taxableCents };
}

// A printable bill.
export interface BillDetail {
  id: string;
  billNumber: string | null;
  status: 'OPEN' | 'FINALIZED';
  finalizedAt: string | null;
  finalizedBy: string | null;
  currencyCode: string;
  taxRatePercent: string;
  property: { businessName: string; locationName: string; locationCode: string; address: string | null; phone: string | null; email: string | null; taxNumber: string | null; timezone: string; googleReviewUrl: string | null; logoUpdatedAt: string | null };
  /** state and gstin (owner request 2026-12-18: the invoice template prints the guest's State and GST No). */
  guest: { id: string; fullName: string; phone: string | null; email: string | null; address: string | null; state: string | null; gstin: string | null };
  reservation: { id: string; reservationNumber: string; source: BookingSource | null; walkIn: boolean; roomCount: number };
  room: { roomNumber: string; roomTypeName: string; floorName: string | null };
  stay: { id: string; checkedInAt: string; checkedOutAt: string | null; nights: number; adults: number; children: number; extraBeds: number };
  grcNumber: string | null;
  lines: BillLine[];
  subtotal: string;
  tax: string;
  total: string;
  /** Payments applied, less reversed payments and refunds. */
  paid: string;
  /** What is still owed (never below 0). */
  balance: string;
  /** Credit notes issued, the total after them, and paid above that total (a refund due). */
  credited: string;
  netTotal: string;
  refundDue: string;
  creditNotes: CreditNoteView[];
  refunds: BillRefundLine[];
  payments: BillPaymentLine[];
  /** Reservation payments not applied to any room bill yet (other rooms still to bill, or a credit to settle). */
  reservationUnallocated: string;
  allowed: { recordPayment: boolean; reversePayment: boolean; creditNote: boolean; refund: boolean };
  /** The feedback invitation of this checkout (owner request 2026-12-06): its link goes into the WhatsApp message. */
  feedbackInvite: import('./spin-wheel.js').BillFeedbackInvite | null;
}

// One bill in a list (reservation, guest).
export interface BillSummary {
  id: string;
  billNumber: string | null;
  roomNumber: string;
  reservationId: string;
  reservationNumber: string;
  finalizedAt: string | null;
  currencyCode: string;
  total: string;
  paid: string;
  balance: string;
}

// The business logo printed on invoices (owner request 2026-12-18): when it was last changed, or null when there is none.
export interface BusinessLogoInfo {
  updatedAt: string | null;
}
