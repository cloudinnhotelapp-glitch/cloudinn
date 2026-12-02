// "Shift room" popup for a guest in house (owner request 2026-11-30, "in action drop down add shift room option"), used on
// the Check-in list. It uses the same route as the Room Dashboard (POST /stays/:stayId/room-shift): the guest moves to a
// clean, free room from tonight; nights so far stay on the old room at its price, the new room is charged at its own price,
// and the old room then needs cleaning. The server checks the room again when saving.
'use client';

import { useEffect, useId, useState } from 'react';
import type { RoomAvailability, StayRoomShiftResult } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { addDays, formatDay, formatMoney, hotelToday } from './reservation-format';

// The in-house room the guest moves out of.
export interface ShiftRoomTarget {
  stayId: string;
  roomNumber: string;
  /** The stay's expected check-out date ("YYYY-MM-DD"). */
  checkOutDate: string;
  currencyCode: string;
  timezone: string | undefined;
}

// Props: the room (null when closed), and the close and done callbacks.
export interface ShiftRoomDialogProps {
  target: ShiftRoomTarget | null;
  onClose: () => void;
  onDone: (result: StayRoomShiftResult) => void;
}

// Renders the popup and moves the guest through the API.
export function ShiftRoomDialog({ target, onClose, onDone }: ShiftRoomDialogProps) {
  const uid = useId();
  const [roomId, setRoomId] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    setRoomId('');
    setReason('');
  }, [target]);
  const today = hotelToday(target?.timezone);
  const until = target && target.checkOutDate > today ? target.checkOutDate : addDays(today, 1);
  // Clean rooms free from tonight until the guest leaves (the room the guest is in is left out).
  const free = useApiQuery<RoomAvailability>(target ? '/availability/rooms' : null, { checkInDate: today, checkOutDate: until, vacantNow: 'true', availableOnly: 'true' });
  const rooms = (free.data?.rooms ?? []).filter((room) => room.roomNumber !== target?.roomNumber && room.housekeepingStatus === 'CLEAN');
  const chosen = rooms.find((room) => room.id === roomId);
  const money = (amount: string) => formatMoney(amount, target?.currencyCode ?? free.data?.currencyCode ?? 'INR');

  return (
    <ConfirmDialog
      open={target !== null}
      icon="swap"
      title={`Shift room ${target?.roomNumber ?? ''}`}
      description={target ? `Move the guest to another room from tonight. Nights so far stay on room ${target.roomNumber} at its price; the new room is charged at its own price. Room ${target.roomNumber} will then need cleaning.` : ''}
      confirmLabel="Shift room"
      confirmDisabled={!roomId}
      onClose={onClose}
      onConfirm={async () => {
        onDone(await apiRequest<StayRoomShiftResult>('POST', `/stays/${target!.stayId}/room-shift`, { body: { roomId, reason: reason.trim() || null } }));
      }}
    >
      {free.error ? <ErrorState error={free.error} onRetry={free.reload} /> : null}
      {free.loading && !free.data ? <LoadingState label="Finding free rooms…" /> : null}
      {free.data && rooms.length === 0 ? (
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">No clean, free room is available until {formatDay(until)}.</p>
      ) : null}
      {rooms.length > 0 && (
        <div className="flex flex-col gap-3">
          <Field id={`${uid}-room`} label="Move to room">
            <select id={`${uid}-room`} className={inputClass} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">Choose a room</option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.roomNumber} · {room.roomTypeName} · {money(room.standardRate)} a night
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${uid}-reason`} label="Reason (optional)">
            <input id={`${uid}-reason`} className={inputClass} maxLength={300} placeholder="For example: air conditioning not working" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {chosen && (
            <p className="m-0 text-sm text-slate-600 dark:text-slate-300" data-testid="shift-summary">
              From tonight: room {chosen.roomNumber} at {money(chosen.standardRate)} a night.
            </p>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
