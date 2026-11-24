// "Send on WhatsApp" for a Guest Registration Card (owner request 2026-11-20): after check-in, staff send the guest the
// check-in details and the bill so far (room rate, estimated total with tax, payments, and the balance) through
// WhatsApp's "click to chat" link, the same way as the WhatsApp feedback on the Room Dashboard. CloudInn prepares the
// message; staff check the number and send it themselves from WhatsApp (nothing is sent or stored by CloudInn).
'use client';

import { useState } from 'react';
import { normalizeWhatsAppPhone, PAYMENT_METHOD_LABELS, whatsAppLink, type RegistrationCard } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { inputClass } from '@/components/ui/fields';
import { formatDateTimeIn, formatDay, formatGuests, formatMoney } from '@/features/reservations/reservation-format';

// The WhatsApp message for one card: greeting, stay details, and the bill so far.
export function buildCheckInBillMessage(card: RegistrationCard): string {
  const money = (amount: string) => formatMoney(amount, card.estimate.currencyCode);
  const tax = Number(card.estimate.taxRatePercent);
  const checkout = `${formatDay(card.stay.expectedCheckOutDate)}${card.stay.expectedCheckOutTime ? `, ${card.stay.expectedCheckOutTime}` : ''}`;
  const extraBeds = card.stay.extraBeds > 0 ? ` + extra bed ${money(card.roomCharges.extraBedRate)} / night` : '';
  const paidBy = card.payments.length > 0 ? ` (${card.payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${money(p.amount)}`).join(', ')})` : '';
  const lines = [
    `Hello ${card.guest.fullName}, welcome to ${card.property.locationName} (${card.property.businessName}).`,
    '',
    `Check-in details`,
    `GRC: ${card.grcNumber}`,
    `Reservation: ${card.reservation.reservationNumber}`,
    `Room: ${card.room.roomNumber} · ${card.room.roomTypeName}`,
    `Checked in: ${formatDateTimeIn(card.stay.checkedInAt, card.property.timezone)}`,
    `Expected checkout: ${checkout}`,
    `Guests: ${formatGuests(card.stay.adults, card.stay.children)}${card.stay.extraBeds > 0 ? ` · ${card.stay.extraBeds} extra bed${card.stay.extraBeds === 1 ? '' : 's'}` : ''}`,
    '',
    `Bill`,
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

// The button and its popup: the guest's number (editable, with the country code) and the message, then WhatsApp.
export function SendCardOnWhatsApp({ card, label }: { card: RegistrationCard; label: string }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(card.guest.phone ?? '');
  const message = buildCheckInBillMessage(card);
  const number = normalizeWhatsAppPhone(phone);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        size="lg"
        title={`Send to ${card.guest.fullName} on WhatsApp`}
        description="WhatsApp opens with this message ready; you send it yourself. CloudInn does not send it or track delivery."
        confirmLabel="Open WhatsApp"
        confirmDisabled={!number.ok}
        onConfirm={async () => {
          if (!number.ok) throw new Error(number.reason);
          // Opened straight from the click so the browser does not block the new tab.
          window.open(whatsAppLink(number.digits, message), '_blank', 'noopener,noreferrer');
        }}
        onClose={() => setOpen(false)}
      >
        <div className="flex flex-col gap-3">
          <label htmlFor={`grc-whatsapp-${card.stay.id}`} className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Guest’s WhatsApp number
          </label>
          <input
            id={`grc-whatsapp-${card.stay.id}`}
            className={inputClass}
            inputMode="tel"
            placeholder="+91 98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-describedby={`grc-whatsapp-${card.stay.id}-hint`}
          />
          <p id={`grc-whatsapp-${card.stay.id}-hint`} className={`m-0 text-xs ${number.ok ? 'text-slate-500' : 'text-red-600'}`}>
            {number.ok ? `To +${number.digits}` : number.reason}
          </p>
          <p className="m-0 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100" data-testid="grc-whatsapp-message">
            {message}
          </p>
        </div>
      </ConfirmDialog>
    </>
  );
}
