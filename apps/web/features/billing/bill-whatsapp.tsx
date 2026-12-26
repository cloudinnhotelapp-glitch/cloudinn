// "Send on WhatsApp" for a bill (owner request 2026-11-24 "after checkout send to whatsapp with details"): the checkout
// details and the final bill (charges, tax, total, payments, and the balance). It opens by itself right after a checkout;
// staff check the number and send it themselves. No review or spin wheel links here (owner request 2026-12-06 "after
// checkout no need review link and spinner link checkbox on this popup"): they are sent with "Send review & spin wheel
// link" on the checkout page.
'use client';

import { PAYMENT_METHOD_LABELS, type BillDetail, propertyLabel } from '@hms/shared';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { formatDateTimeIn, formatGuests, formatMoney } from '@/features/reservations/reservation-format';

// The full address of the guest's feedback page (the page lives on this app).
export function feedbackUrl(link: string): string {
  return typeof window === 'undefined' ? link : `${window.location.origin}${link}`;
}

// The WhatsApp message for one bill: thanks, checkout details, the itemised bill, payments, and the balance.
export function buildCheckoutBillMessage(bill: BillDetail): string {
  const plain = (amount: string) => formatMoney(amount, bill.currencyCode);
  // Headings and amounts in bold: WhatsApp shows *text* in bold (owner request 2026-12-02).
  const money = (amount: string) => `*${plain(amount)}*`;
  const tz = bill.property.timezone;
  const paidBy = bill.payments.length > 0 ? ` (${bill.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${plain(p.applied)}`).join(', ')})` : '';
  const balanceDue = Number(bill.balance) > 0;
  const lines = [
    `Hello ${bill.guest.fullName}, thank you for staying at ${propertyLabel(bill.property.businessName, bill.property.locationName)}.`,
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
    // Credit notes lower the total (owner request 2026-12-02).
    ...(Number(bill.credited) > 0 ? [`Credit notes: *−${plain(bill.credited)}*`, `Net total: ${money(bill.netTotal)}`] : []),
    `Paid: ${money(bill.paid)}${paidBy}`,
    balanceDue ? `Balance due: ${money(bill.balance)}` : 'Balance due: nil (fully paid)',
    ...(Number(bill.refundDue) > 0 ? [`Refund due to you: ${money(bill.refundDue)}`] : []),
  ];
  if (bill.property.taxNumber) lines.push(`${bill.currencyCode === 'INR' ? 'GSTIN' : 'Tax No.'}: ${bill.property.taxNumber}`);
  lines.push('');
  lines.push('Thank you for staying with us. We hope to see you again.');
  if (bill.property.phone) lines.push(`${propertyLabel(bill.property.businessName, bill.property.locationName)}: ${bill.property.phone}`);
  return lines.join('\n');
}

// The bill's "Send on WhatsApp" button and popup.
export function SendBillOnWhatsApp({ bill, initiallyOpen, onClose }: { bill: BillDetail; initiallyOpen?: boolean; onClose?: () => void }) {
  return (
    <SendOnWhatsApp
      label="Send on WhatsApp"
      guestName={bill.guest.fullName}
      phone={bill.guest.phone}
      message={buildCheckoutBillMessage(bill)}
      idPrefix={`bill-whatsapp-${bill.id}`}
      messageTestId="bill-whatsapp-message"
      initiallyOpen={initiallyOpen}
      onClose={onClose}
    />
  );
}
