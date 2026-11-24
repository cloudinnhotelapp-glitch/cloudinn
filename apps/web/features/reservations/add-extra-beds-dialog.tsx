// "Add extra bed" popup for a room whose guest is in house (owner request 2026-11-17, "after checkin add extra bed to
// room"), used on the reservation page and the Walk-in Check-ins list. It uses the same route as the Room Dashboard
// (POST /stays/:stayId/extra-beds), shows how many beds the room has and takes and the price per bed and night; added beds
// are charged at checkout from tonight. The server checks the room's maximum and that the guest is still in the room
// again when saving.
'use client';

import { useEffect, useId, useState } from 'react';
import type { StayExtraBedResult } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { apiRequest } from '@/lib/api-client';
import { formatMoney } from './reservation-format';

// The in-house room the beds are added to.
export interface ExtraBedTarget {
  stayId: string;
  roomNumber: string;
  /** Extra beds in the room now. */
  extraBeds: number;
  maxExtraBeds: number;
  /** Price per bed and night. */
  extraBedRate: string;
  currencyCode: string;
}

// Props: the room (null when closed), and the close and done callbacks.
export interface AddExtraBedsDialogProps {
  target: ExtraBedTarget | null;
  onClose: () => void;
  onDone: (result: StayExtraBedResult) => void;
}

// Renders the popup and saves the beds through the API.
export function AddExtraBedsDialog({ target, onClose, onDone }: AddExtraBedsDialogProps) {
  const uid = useId();
  const [count, setCount] = useState(1);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    if (target) setCount(1);
  }, [target]);
  const left = target ? Math.max(0, target.maxExtraBeds - target.extraBeds) : 0;

  return (
    <ConfirmDialog
      open={target !== null}
      title={`Add extra bed to room ${target?.roomNumber ?? ''}`}
      description={
        target
          ? `Room ${target.roomNumber} has ${target.extraBeds} of ${target.maxExtraBeds} extra bed${target.maxExtraBeds === 1 ? '' : 's'}. Added beds are charged at checkout from tonight, ${formatMoney(target.extraBedRate, target.currencyCode)} per bed per night.`
          : ''
      }
      confirmLabel={`Add extra bed${count === 1 ? '' : 's'}`}
      confirmDisabled={left === 0}
      onClose={onClose}
      onConfirm={async () => {
        onDone(await apiRequest<StayExtraBedResult>('POST', `/stays/${target!.stayId}/extra-beds`, { body: { count } }));
      }}
    >
      {left === 0 ? (
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">This room already has the most extra beds it takes.</p>
      ) : (
        <Field id={`${uid}-count`} label="Beds to add" required>
          <select id={`${uid}-count`} className={`${inputClass} max-w-32`} value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {Array.from({ length: left }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      )}
    </ConfirmDialog>
  );
}

// Message shown after beds were added.
export function extraBedsAddedMessage(result: StayExtraBedResult): string {
  return `${result.added} extra bed${result.added === 1 ? '' : 's'} added to room ${result.roomNumber}. Charged from tonight.`;
}
