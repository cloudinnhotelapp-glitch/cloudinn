// "Send on WhatsApp" for a Guest Registration Card (owner request 2026-11-20): after check-in, staff send the guest the
// check-in details and the bill so far (room rate, estimated total with tax, payments, and the balance) through
// WhatsApp's "click to chat" link, the same way as the WhatsApp feedback on the Room Dashboard. CloudMyHotel prepares the
// message; staff check the number and send it themselves from WhatsApp (nothing is sent or stored by CloudMyHotel).
'use client';

import { PAYMENT_METHOD_LABELS, type RegistrationCard, formatClock, propertyLabel } from '@hms/shared';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { formatDateTimeIn, formatDay, formatGuests, formatMoney } from '@/features/reservations/reservation-format';

// The WhatsApp message for one card, in the plain booking-message style (owner request 2026-12-22 "for our whatsapp
// change with given style simple"): a bold "Label:" then the value, one per line, with our own fields. WhatsApp shows
// *text* in bold.
export function buildCheckInBillMessage(card: RegistrationCard): string {
  const plain = (amount: string) => formatMoney(amount, card.estimate.currencyCode);
  const tax = Number(card.estimate.taxRatePercent);
  const checkout = `${formatDay(card.stay.expectedCheckOutDate)}${card.stay.expectedCheckOutTime ? `, ${formatClock(card.stay.expectedCheckOutTime)}` : ''}`;
  const extraBeds = card.stay.extraBeds > 0 ? ` + extra bed ${plain(card.roomCharges.extraBedRate)} / night` : '';
  const paidBy = card.payments.length > 0 ? ` (${card.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${plain(p.amount)}`).join(', ')})` : '';
  const row = (label: string, value: string) => `*${label}:* ${value}`;
  const lines = [
    `Hello ${card.guest.fullName}, welcome to ${propertyLabel(card.property.businessName, card.property.locationName)}.`,
    '',
    row('Property Name', propertyLabel(card.property.businessName, card.property.locationName)),
    '',
    '*Check-in Details:*',
    '',
    row('Guest Name', card.guest.fullName),
    row('GRC No', card.grcNumber),
    // The booking number only for reservations; a walk-in is known by its GRC number (owner request 2026-11-29).
    ...(card.reservation.walkIn ? [] : [row('Reservation', card.reservation.reservationNumber)]),
    row('Room', `${card.room.roomNumber} · ${card.room.roomTypeName}`),
    row('Check-In', formatDateTimeIn(card.stay.checkedInAt, card.property.timezone)),
    row('Expected Check-Out', checkout),
    row('Guests', `${formatGuests(card.stay.adults, card.stay.children)}${card.stay.extraBeds > 0 ? ` · ${card.stay.extraBeds} extra bed${card.stay.extraBeds === 1 ? '' : 's'}` : ''}`),
    row('Room Rate', `${plain(card.roomCharges.nightlyRate)} / night × ${card.stay.nights}${extraBeds}`),
    row('This Room', `${plain(card.roomCharges.amount)} (before tax)`),
    card.roomsOnReservation > 1
      ? row(`Reservation Total (${card.roomsOnReservation} rooms, incl. tax ${tax}%)`, plain(card.estimate.total))
      : row(`Estimated Total (incl. tax ${tax}%)`, plain(card.estimate.total)),
    row('Paid so far', `${plain(card.estimate.paid)}${paidBy}`),
    row('Outstanding balance', plain(card.estimate.outstanding)),
    '',
    'The final bill is given at checkout. Thank you for staying with us.',
  ];
  if (card.property.phone) lines.push(row('Contact', card.property.phone));
  return lines.join('\n');
}

// The button and its popup (shared with the bill): the guest's number (editable, with the country code) and the message.
export function SendCardOnWhatsApp({ card, label }: { card: RegistrationCard; label: string }) {
  return <SendOnWhatsApp label={label} guestName={card.guest.fullName} phone={card.guest.phone} message={buildCheckInBillMessage(card)} idPrefix={`grc-whatsapp-${card.stay.id}`} messageTestId="grc-whatsapp-message" />;
}
