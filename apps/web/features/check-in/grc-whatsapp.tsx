// "Send on WhatsApp" for a Guest Registration Card (owner request 2026-11-20): after check-in, staff send the guest the
// check-in details and the bill so far (room rate, estimated total with tax, payments, and the balance) through
// WhatsApp's "click to chat" link, the same way as the WhatsApp feedback on the Room Dashboard. CloudMyHotel prepares the
// message; staff check the number and send it themselves from WhatsApp (nothing is sent or stored by CloudMyHotel).
'use client';

import { PAYMENT_METHOD_LABELS, type RegistrationCard, formatClock } from '@hms/shared';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { formatDateTimeIn, formatDay, formatGuests, formatMoney } from '@/features/reservations/reservation-format';

// The WhatsApp message for one card: greeting, stay details, and the bill so far.
export function buildCheckInBillMessage(card: RegistrationCard): string {
  const plain = (amount: string) => formatMoney(amount, card.estimate.currencyCode);
  // Headings and amounts in bold: WhatsApp shows *text* in bold (owner request 2026-12-02).
  const money = (amount: string) => `*${plain(amount)}*`;
  const tax = Number(card.estimate.taxRatePercent);
  const checkout = `${formatDay(card.stay.expectedCheckOutDate)}${card.stay.expectedCheckOutTime ? `, ${formatClock(card.stay.expectedCheckOutTime)}` : ''}`;
  const extraBeds = card.stay.extraBeds > 0 ? ` + extra bed ${plain(card.roomCharges.extraBedRate)} / night` : '';
  const paidBy = card.payments.length > 0 ? ` (${card.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${plain(p.amount)}`).join(', ')})` : '';
  const lines = [
    `Hello ${card.guest.fullName}, welcome to ${card.property.locationName} (${card.property.businessName}).`,
    '',
    `*Check-in details*`,
    `GRC: ${card.grcNumber}`,
    // The booking number only for reservations; a walk-in is known by its GRC number (owner request 2026-11-29).
    ...(card.reservation.walkIn ? [] : [`Reservation: ${card.reservation.reservationNumber}`]),
    `Room: ${card.room.roomNumber} · ${card.room.roomTypeName}`,
    `Checked in: ${formatDateTimeIn(card.stay.checkedInAt, card.property.timezone)}`,
    `Expected checkout: ${checkout}`,
    `Guests: ${formatGuests(card.stay.adults, card.stay.children)}${card.stay.extraBeds > 0 ? ` · ${card.stay.extraBeds} extra bed${card.stay.extraBeds === 1 ? '' : 's'}` : ''}`,
    '',
    `*Bill*`,
    `Room rate: ${money(card.roomCharges.nightlyRate)} / night × ${card.stay.nights}${extraBeds}`,
    `This room: ${money(card.roomCharges.amount)} (before tax)`,
    card.roomsOnReservation > 1
      ? `Reservation total (${card.roomsOnReservation} rooms, incl. tax ${tax}%): ${money(card.estimate.total)}`
      : `Estimated total (incl. tax ${tax}%): ${money(card.estimate.total)}`,
    `Paid so far: ${money(card.estimate.paid)}${paidBy}`,
    `Outstanding balance: ${money(card.estimate.outstanding)}`,
    '',
    'The final bill is given at checkout. Thank you for staying with us.',
  ];
  if (card.property.phone) lines.push(`${card.property.locationName}: ${card.property.phone}`);
  return lines.join('\n');
}

// The button and its popup (shared with the bill): the guest's number (editable, with the country code) and the message.
export function SendCardOnWhatsApp({ card, label }: { card: RegistrationCard; label: string }) {
  return <SendOnWhatsApp label={label} guestName={card.guest.fullName} phone={card.guest.phone} message={buildCheckInBillMessage(card)} idPrefix={`grc-whatsapp-${card.stay.id}`} messageTestId="grc-whatsapp-message" />;
}
