// Popups for a conference hall booking (owner request 2026-11-27): Mark completed (with the amount paid in all) and Cancel
// booking (with a reason; Admins and Managers). Used on the bookings list and the booking page; the API checks again.
'use client';

import { useState } from 'react';
import type { HallBookingView } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { cleanMoney } from '@/lib/money-input';
import { formatClock } from '@hms/shared';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// One line about the booking, shown at the top of each popup.
export function hallBookingSummary(b: HallBookingView): string {
  return `${b.bookingNumber} · ${b.hallName} · ${b.date} ${formatClock(b.startTime)}–${formatClock(b.endTime)} · ${b.guestName}`;
}

// Marks a booking completed; the amount paid starts at the total.
export function CompleteHallBookingDialog({ booking, onClose, onDone }: { booking: HallBookingView | null; onClose: () => void; onDone: () => void }) {
  const notify = useNotify();
  const [paid, setPaid] = useState('');
  const [forId, setForId] = useState<string | null>(null);
  // Starts each booking's popup with its total.
  if (booking && forId !== booking.id) {
    setForId(booking.id);
    setPaid(booking.total);
  }
  return (
    <ConfirmDialog
      open={booking !== null}
      title="Mark booking completed?"
      description={booking ? `${hallBookingSummary(booking)}. Total ${booking.total}.` : undefined}
      confirmLabel="Mark completed"
      onClose={onClose}
      onConfirm={async () => {
        const value = paid.trim();
        if (!MONEY.test(value)) throw new FormValidationError(['Enter the amount paid, for example 3920.00.']);
        if (booking && Number(value) > Number(booking.total)) throw new FormValidationError([`The amount paid cannot be more than the total of ${booking.total}.`]);
        await apiRequest('POST', `/conference-hall-bookings/${booking!.id}/complete`, { body: { paidAmount: value } });
        notify(`Booking ${booking!.bookingNumber} completed.`);
        onDone();
      }}
    >
      <Field id="hall-complete-paid" label="Amount paid in all" hint="Including the advance. The rest is shown as the balance on the hall bill.">
        <input id="hall-complete-paid" inputMode="decimal" className={inputClass} value={paid} onChange={(e) => setPaid(cleanMoney(e.target.value))} />
      </Field>
    </ConfirmDialog>
  );
}

// Cancels a booking with a reason; the hall is free again for that time.
export function CancelHallBookingDialog({ booking, onClose, onDone }: { booking: HallBookingView | null; onClose: () => void; onDone: () => void }) {
  const notify = useNotify();
  const [reason, setReason] = useState('');
  const [forId, setForId] = useState<string | null>(null);
  if (booking && forId !== booking.id) {
    setForId(booking.id);
    setReason('');
  }
  return (
    <ConfirmDialog
      open={booking !== null}
      title="Cancel this hall booking?"
      description={booking ? `${hallBookingSummary(booking)}. The hall becomes free for this time. Any refund of the advance is handled outside CloudMyHotel.` : undefined}
      confirmLabel="Cancel booking"
      tone="danger"
      onClose={onClose}
      onConfirm={async () => {
        if (reason.trim().length < 3) throw new FormValidationError(['Enter a reason for cancelling of at least 3 characters.']);
        await apiRequest('POST', `/conference-hall-bookings/${booking!.id}/cancel`, { body: { reason: reason.trim() } });
        notify(`Booking ${booking!.bookingNumber} cancelled.`);
        onDone();
      }}
    >
      <Field id="hall-cancel-reason" label="Reason" required>
        <textarea id="hall-cancel-reason" rows={3} maxLength={500} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}
