// "Send on WhatsApp" for a bill (owner request 2026-11-24 "after checkout send to whatsapp with details"): the checkout
// details and the final bill (charges, tax, total, payments, and the balance). The location's Google review link is added
// only when the guest agrees (owner request 2026-11-29: a checkbox at checkout, "Send Google Review link to WhatsApp",
// also offered in this popup). It opens by itself right after a checkout; staff check the number and send it themselves.
'use client';

import { useState } from 'react';
import { PAYMENT_METHOD_LABELS, type BillDetail } from '@hms/shared';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { formatDateTimeIn, formatGuests, formatMoney } from '@/features/reservations/reservation-format';

// The WhatsApp message for one bill: thanks, checkout details, the itemised bill, payments, and the balance.
export function buildCheckoutBillMessage(bill: BillDetail, includeReview = false): string {
  const plain = (amount: string) => formatMoney(amount, bill.currencyCode);
  // Headings and amounts in bold: WhatsApp shows *text* in bold (owner request 2026-12-02).
  const money = (amount: string) => `*${plain(amount)}*`;
  const tz = bill.property.timezone;
  const paidBy = bill.payments.length > 0 ? ` (${bill.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${plain(p.applied)}`).join(', ')})` : '';
  const balanceDue = Number(bill.balance) > 0;
  const lines = [
    `Hello ${bill.guest.fullName}, thank you for staying at ${bill.property.locationName} (${bill.property.businessName}).`,
    '',
    '*Checkout details*',
    `Bill: ${bill.billNumber ?? '—'}`,
    ...(bill.grcNumber ? [`GRC: ${bill.grcNumber}`] : []),
    // The booking number only for reservations; a walk-in is known by its GRC number (owner request 2026-11-29).
    ...(bill.reservation.walkIn ? [] : [`Reservation: ${bill.reservation.reservationNumber}`]),
    `Room: ${bill.room.roomNumber} · ${bill.room.roomTypeName}`,
    `Checked in: ${formatDateTimeIn(bill.stay.checkedInAt, tz)}`,
    ...(bill.stay.checkedOutAt ? [`Checked out: ${formatDateTimeIn(bill.stay.checkedOutAt, tz)}`] : []),
    `Guests: ${formatGuests(bill.stay.adults, bill.stay.children)}`,
    '',
    '*Bill*',
    // Tax is shown once, with the totals.
    ...bill.lines.filter((line) => line.type !== 'TAX').map((line) => `${line.description}: ${money(line.amount)}`),
    `Subtotal: ${money(bill.subtotal)}`,
    Number(bill.taxRatePercent) === 0 ? 'GST: not charged' : `Tax (${Number(bill.taxRatePercent)}%): ${money(bill.tax)}`,
    `Total: ${money(bill.total)}`,
    `Paid: ${money(bill.paid)}${paidBy}`,
    balanceDue ? `Balance due: ${money(bill.balance)}` : 'Balance due: nil (fully paid)',
  ];
  if (bill.property.taxNumber) lines.push(`${bill.currencyCode === 'INR' ? 'GSTIN' : 'Tax No.'}: ${bill.property.taxNumber}`);
  lines.push('');
  // Google review link of the location (owner request 2026-11-28), only with the guest's consent (2026-11-29).
  // A blank line after it (owner request 2026-12-02).
  if (includeReview && bill.property.googleReviewUrl) lines.push(`Please review us on Google: ${bill.property.googleReviewUrl}`, '');
  lines.push('Thank you for staying with us. We hope to see you again.');
  if (bill.property.phone) lines.push(`${bill.property.locationName}: ${bill.property.phone}`);
  return lines.join('\n');
}

// The bill's "Send on WhatsApp" button and popup.
export function SendBillOnWhatsApp({ bill, initiallyOpen, onClose, reviewConsent = false }: { bill: BillDetail; initiallyOpen?: boolean; onClose?: () => void; reviewConsent?: boolean }) {
  const [includeReview, setIncludeReview] = useState(reviewConsent);
  const reviewId = `bill-whatsapp-${bill.id}-review`;
  return (
    <SendOnWhatsApp
      label="Send on WhatsApp"
      guestName={bill.guest.fullName}
      phone={bill.guest.phone}
      message={buildCheckoutBillMessage(bill, includeReview)}
      idPrefix={`bill-whatsapp-${bill.id}`}
      messageTestId="bill-whatsapp-message"
      initiallyOpen={initiallyOpen}
      onClose={onClose}
    >
      {bill.property.googleReviewUrl && (
        <label htmlFor={reviewId} className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <input id={reviewId} type="checkbox" className="h-4 w-4 accent-emerald-600" checked={includeReview} onChange={(e) => setIncludeReview(e.target.checked)} />
          Send Google Review link to WhatsApp
          <span className="font-normal text-slate-500">(only if the guest agrees)</span>
        </label>
      )}
    </SendOnWhatsApp>
  );
}
