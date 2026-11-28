// "Send on WhatsApp" for a bill (owner request 2026-11-24 "after checkout send to whatsapp with details"): the checkout
// details and the final bill (charges, tax, total, payments, and the balance), with the location's feedback link when it
// has one. It opens by itself right after a checkout; staff check the number and send it themselves from WhatsApp.
'use client';

import { PAYMENT_METHOD_LABELS, type BillDetail } from '@hms/shared';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { formatDateTimeIn, formatGuests, formatMoney } from '@/features/reservations/reservation-format';

// The WhatsApp message for one bill: thanks, checkout details, the itemised bill, payments, and the balance.
export function buildCheckoutBillMessage(bill: BillDetail): string {
  const money = (amount: string) => formatMoney(amount, bill.currencyCode);
  const tz = bill.property.timezone;
  const paidBy = bill.payments.length > 0 ? ` (${bill.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${money(p.applied)}`).join(', ')})` : '';
  const balanceDue = Number(bill.balance) > 0;
  const lines = [
    `Hello ${bill.guest.fullName}, thank you for staying at ${bill.property.locationName} (${bill.property.businessName}).`,
    '',
    'Checkout details',
    `Bill: ${bill.billNumber ?? '—'}`,
    ...(bill.grcNumber ? [`GRC: ${bill.grcNumber}`] : []),
    `Reservation: ${bill.reservation.reservationNumber}`,
    `Room: ${bill.room.roomNumber} · ${bill.room.roomTypeName}`,
    `Checked in: ${formatDateTimeIn(bill.stay.checkedInAt, tz)}`,
    ...(bill.stay.checkedOutAt ? [`Checked out: ${formatDateTimeIn(bill.stay.checkedOutAt, tz)}`] : []),
    `Guests: ${formatGuests(bill.stay.adults, bill.stay.children)}`,
    '',
    'Bill',
    // Tax is shown once, with the totals.
    ...bill.lines.filter((line) => line.type !== 'TAX').map((line) => `${line.description}: ${money(line.amount)}`),
    `Subtotal: ${money(bill.subtotal)}`,
    `Tax (${Number(bill.taxRatePercent)}%): ${money(bill.tax)}`,
    `Total: ${money(bill.total)}`,
    `Paid: ${money(bill.paid)}${paidBy}`,
    balanceDue ? `Balance due: ${money(bill.balance)}` : 'Balance due: nil (fully paid)',
  ];
  if (bill.property.taxNumber) lines.push(`${bill.currencyCode === 'INR' ? 'GSTIN' : 'Tax No.'}: ${bill.property.taxNumber}`);
  lines.push('');
  // Google review link of the location (owner request 2026-11-28).
  if (bill.property.googleReviewUrl) lines.push(`Please review us on Google: ${bill.property.googleReviewUrl}`);
  lines.push('Thank you for staying with us. We hope to see you again.');
  if (bill.property.phone) lines.push(`${bill.property.locationName}: ${bill.property.phone}`);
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
