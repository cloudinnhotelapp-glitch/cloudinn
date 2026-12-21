// Scheduled maintenance on the Maintenance page (owner request 2026-12-11: "Popup reminders for scheduled room
// maintenance"): plan work for a room (such as AC servicing every 3 months) at a hotel date and time, with a reminder lead
// time and an optional repeat. The popup (MaintenanceReminderPopup) reminds on every page; here staff see the upcoming
// list and its history, and start, mark done, edit, or cancel a schedule. The server checks every rule again.
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_REMIND_LABELS,
  MAINTENANCE_REMIND_OPTIONS,
  MAINTENANCE_REPEAT_LABELS,
  MAINTENANCE_REPEATS,
  type MaintenanceCategory,
  type MaintenanceRepeat,
  type MaintenanceRoomOption,
  type MaintenanceScheduleActionResult,
  type MaintenanceScheduleList,
  type MaintenanceScheduleView,
} from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatDateTimeIn } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages, FormValidationError } from '@/lib/api-client';

// Tells the popup (and this list) that schedules changed, so both reload at once.
export const MAINTENANCE_SCHEDULES_CHANGED = 'hms:maintenance-schedules-changed';
export function announceSchedulesChanged() {
  window.dispatchEvent(new Event(MAINTENANCE_SCHEDULES_CHANGED));
}

// A moment as the hotel's date ("YYYY-MM-DD") and time ("HH:mm").
export function hotelParts(iso: string | Date, timezone: string): { date: string; time: string } {
  const moment = typeof iso === 'string' ? new Date(iso) : iso;
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(moment);
  return { date, time };
}

// "Overdue since …", "Due …", with the repeat.
export function dueText(schedule: MaintenanceScheduleView, timezone: string): string {
  const when = formatDateTimeIn(schedule.dueAt, timezone);
  return schedule.overdue ? `Overdue since ${when}` : `Due ${when}`;
}

// Starts the work: registers the issue (room out of service unless unticked) and moves the schedule on.
export async function startSchedule(schedule: MaintenanceScheduleView, blocksRoom: boolean): Promise<MaintenanceScheduleActionResult> {
  const result = await apiRequest<MaintenanceScheduleActionResult>('POST', `/maintenance/schedules/${schedule.id}/start`, { body: { blocksRoom } });
  announceSchedulesChanged();
  return result;
}

// Marks the work done without an issue and moves the schedule on.
export async function markScheduleDone(schedule: MaintenanceScheduleView): Promise<MaintenanceScheduleActionResult> {
  const result = await apiRequest<MaintenanceScheduleActionResult>('POST', `/maintenance/schedules/${schedule.id}/done`);
  announceSchedulesChanged();
  return result;
}

// What happened, for the toast.
export function actionMessage(result: MaintenanceScheduleActionResult, timezone: string, started: boolean): string {
  const room = result.schedule.room.roomNumber;
  const first = started
    ? result.issue?.blocksRoom
      ? `Work started. Room ${room} is under maintenance until the issue is resolved.`
      : `Work started on room ${room}.`
    : `${result.schedule.title} marked done for room ${room}.`;
  return result.nextDueAt ? `${first} Next: ${formatDateTimeIn(result.nextDueAt, timezone)}.` : first;
}

// The section: counts, the upcoming list or history, and the dialogs.
export function ScheduledMaintenance({ rooms, timezone, onIssueCreated }: { rooms: MaintenanceRoomOption[]; timezone: string; onIssueCreated: () => void }) {
  const [view, setView] = useState<'scheduled' | 'history'>('scheduled');
  const list = useApiQuery<MaintenanceScheduleList>('/maintenance/schedules', { view });
  const [editing, setEditing] = useState<MaintenanceScheduleView | 'new' | null>(null);
  const [starting, setStarting] = useState<MaintenanceScheduleView | null>(null);
  const [cancelling, setCancelling] = useState<MaintenanceScheduleView | null>(null);
  const notify = useNotify();
  const reload = list.reload;
  const bulkDelete: BulkDelete = {
    kind: ['scheduled maintenance', 'scheduled maintenance records'],
    rows: (list.data?.items ?? []).map((schedule) => ({ id: schedule.id, name: `Room ${schedule.room.roomNumber} · ${schedule.title}`, path: `/maintenance/schedules/${schedule.id}` })),
    description: view === 'scheduled' ? 'It is deleted with all its future dates and reminders. This cannot be undone.' : 'It leaves the history. This cannot be undone.',
    onDeleted: announceSchedulesChanged,
  };
  const rowDelete = useRowDelete(bulkDelete);

  // Reload when the popup handles a reminder.
  useSchedulesChanged(reload);

  async function done(schedule: MaintenanceScheduleView) {
    try {
      notify(actionMessage(await markScheduleDone(schedule), timezone, false));
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  const counts = list.data?.counts;
  return (
    <section aria-label="Scheduled maintenance" className="ui-list-panel">
      <div className="ui-list-header flex flex-wrap items-center gap-3">
        <h2 className="ui-section-title m-0">Scheduled maintenance</h2>
        {counts && counts.overdue > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 dark:bg-red-950 dark:text-red-200">{counts.overdue} overdue</span>}
        <div role="tablist" aria-label="Scheduled maintenance view" className="flex flex-wrap gap-2">
          {(['scheduled', 'history'] as const).map((value) => (
            <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => setView(value)} className="ui-filter-pill">
              {value === 'scheduled' ? `Upcoming${counts ? ` (${counts.scheduled})` : ''}` : 'History'}
            </button>
          ))}
        </div>
        <Button className="ml-auto" size="sm" onClick={() => setEditing('new')}>
          Schedule maintenance
        </Button>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={reload} /> : null}
      {list.loading && !list.data ? <LoadingState /> : null}
      {list.data && list.data.items.length === 0 && <EmptyState message={view === 'scheduled' ? 'Nothing scheduled. Plan regular work such as AC servicing, and CloudMyHotel reminds you when it is due.' : 'No completed or cancelled maintenance yet.'} />}
      {list.data && list.data.items.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable bulkDelete={bulkDelete} aria-label={view === 'scheduled' ? 'Upcoming maintenance' : 'Maintenance history'}>
            <thead>
              <tr>
                <th>Room</th>
                <th>Work</th>
                <th>{view === 'scheduled' ? 'Due' : 'Status'}</th>
                <th>Repeats</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((schedule) => (
                <tr key={schedule.id} data-testid={`schedule-${schedule.room.roomNumber}`}>
                  <td>
                    <div className="font-semibold">{schedule.room.roomNumber}</div>
                    <div className="text-xs text-slate-500">{schedule.room.roomTypeName}</div>
                  </td>
                  <td>
                    <div className="font-semibold">{schedule.title}</div>
                    <div className="text-xs text-slate-500">
                      {MAINTENANCE_CATEGORY_LABELS[schedule.category]}
                      {schedule.notes ? ` · ${schedule.notes}` : ''}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-sm">
                    {view === 'scheduled' ? (
                      <>
                        <div className={schedule.overdue ? 'font-semibold text-red-600' : ''}>{formatDateTimeIn(schedule.dueAt, timezone)}</div>
                        <div className="text-xs text-slate-500">{schedule.overdue ? 'Overdue' : schedule.reminding ? 'Reminding now' : `Reminder ${MAINTENANCE_REMIND_LABELS[schedule.remindBeforeMinutes]?.toLowerCase() ?? ''}`}</div>
                      </>
                    ) : (
                      <>
                        <div>{schedule.status === 'COMPLETED' ? 'Completed' : 'Cancelled'}</div>
                        {schedule.lastDoneAt && <div className="text-xs text-slate-500">Last done {formatDateTimeIn(schedule.lastDoneAt, timezone)} by {schedule.lastDoneBy ?? '—'}</div>}
                      </>
                    )}
                  </td>
                  <td className="text-sm">{MAINTENANCE_REPEAT_LABELS[schedule.repeat]}</td>
                  <td className="text-right">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {view === 'scheduled' && (
                        <>
                        <Button size="sm" onClick={() => setStarting(schedule)} aria-label={`Start ${schedule.title} in room ${schedule.room.roomNumber}`}>
                          Start
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => void done(schedule)} aria-label={`Mark ${schedule.title} done in room ${schedule.room.roomNumber}`}>
                          Mark done
                        </Button>
                        <Button size="sm" variant="soft" onClick={() => setEditing(schedule)} aria-label={`Edit ${schedule.title} in room ${schedule.room.roomNumber}`}>
                          Edit
                        </Button>
                        <Button size="sm" variant="softDanger" onClick={() => setCancelling(schedule)} aria-label={`Cancel ${schedule.title} in room ${schedule.room.roomNumber}`}>
                          Cancel
                        </Button>
                        </>
                      )}
                      <RowActions label={`Actions for ${schedule.title} in room ${schedule.room.roomNumber}`} actions={rowDelete.actions(schedule.id)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}

      {editing !== null && (
        <ScheduleDialog
          key={editing === 'new' ? 'new' : editing.id}
          schedule={editing === 'new' ? null : editing}
          rooms={rooms}
          timezone={timezone}
          onClose={() => setEditing(null)}
          onSaved={(saved, isNew) => {
            notify(isNew ? `Scheduled for room ${saved.room.roomNumber}: ${formatDateTimeIn(saved.dueAt, timezone)}.` : 'Scheduled maintenance updated.');
            announceSchedulesChanged();
          }}
        />
      )}
      {rowDelete.dialog}
      <StartScheduleDialog
        schedule={starting}
        roomOccupied={Boolean(starting && rooms.find((room) => room.id === starting.room.id)?.occupied)}
        onClose={() => setStarting(null)}
        onStarted={(result) => {
          notify(actionMessage(result, timezone, true));
          onIssueCreated();
        }}
      />
      <ConfirmDialog
        open={cancelling !== null}
        tone="danger"
        title={cancelling ? `Cancel ${cancelling.title} for room ${cancelling.room.roomNumber}?` : 'Cancel scheduled maintenance?'}
        description={cancelling?.repeat !== 'NONE' ? 'All future dates are cancelled and there are no more reminders.' : 'There will be no reminder.'}
        confirmLabel="Cancel maintenance"
        onClose={() => setCancelling(null)}
        onConfirm={async () => {
          await apiRequest('POST', `/maintenance/schedules/${cancelling!.id}/cancel`);
          notify('Scheduled maintenance cancelled.');
          announceSchedulesChanged();
        }}
      />
    </section>
  );
}

// Calls `onChange` whenever schedules change anywhere in the app (the latest callback, subscribed once).
export function useSchedulesChanged(onChange: () => void) {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    const handler = () => latest.current();
    window.addEventListener(MAINTENANCE_SCHEDULES_CHANGED, handler);
    return () => window.removeEventListener(MAINTENANCE_SCHEDULES_CHANGED, handler);
  }, []);
}

// "Start work" popup: whether the room goes out of service (not possible while a guest is in it).
export function StartScheduleDialog({ schedule, roomOccupied, onClose, onStarted }: { schedule: MaintenanceScheduleView | null; roomOccupied: boolean; onClose: () => void; onStarted: (result: MaintenanceScheduleActionResult) => void }) {
  const [blocksRoom, setBlocksRoom] = useState(true);
  const canBlock = !roomOccupied;
  return (
    <ConfirmDialog
      open={schedule !== null}
      title={schedule ? `Start ${schedule.title} in room ${schedule.room.roomNumber}?` : 'Start maintenance?'}
      description={schedule && schedule.repeat !== 'NONE' ? `A maintenance issue is registered, and the next date is set (${MAINTENANCE_REPEAT_LABELS[schedule.repeat].toLowerCase()}).` : 'A maintenance issue is registered for the room.'}
      confirmLabel="Start work"
      onClose={() => {
        setBlocksRoom(true);
        onClose();
      }}
      onConfirm={async () => {
        const result = await startSchedule(schedule!, blocksRoom && canBlock);
        setBlocksRoom(true);
        onStarted(result);
      }}
    >
      <label className={`flex items-start gap-2 text-sm ${canBlock ? '' : 'opacity-60'}`}>
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={blocksRoom && canBlock} disabled={!canBlock} onChange={(e) => setBlocksRoom(e.target.checked)} />
        <span>
          <span className="font-semibold">Put the room under maintenance until it is fixed</span>
          <span className="block text-xs text-slate-500">{canBlock ? 'Resolve the issue on this page when the work is finished.' : 'A guest is in this room, so it stays in service.'}</span>
        </span>
      </label>
    </ConfirmDialog>
  );
}

// "Schedule maintenance" / "Edit" form.
function ScheduleDialog({ schedule, rooms, timezone, onClose, onSaved }: { schedule: MaintenanceScheduleView | null; rooms: MaintenanceRoomOption[]; timezone: string; onClose: () => void; onSaved: (saved: MaintenanceScheduleView, isNew: boolean) => void }) {
  // A new schedule starts tomorrow at 10:00, hotel time.
  const [initial] = useState(() => (schedule ? hotelParts(schedule.dueAt, timezone) : { date: hotelParts(new Date(Date.now() + 86_400_000), timezone).date, time: '10:00' }));
  const [roomId, setRoomId] = useState(schedule?.room.id ?? '');
  const [category, setCategory] = useState<MaintenanceCategory | ''>(schedule?.category ?? '');
  const [title, setTitle] = useState(schedule?.title ?? '');
  const [notes, setNotes] = useState(schedule?.notes ?? '');
  const [dueDate, setDueDate] = useState(initial.date);
  const [dueTime, setDueTime] = useState(initial.time);
  const [remind, setRemind] = useState(schedule?.remindBeforeMinutes ?? 60);
  const [repeat, setRepeat] = useState<MaintenanceRepeat>(schedule?.repeat ?? 'NONE');

  return (
    <ConfirmDialog
      open
      title={schedule ? `Edit ${schedule.title}` : 'Schedule maintenance'}
      confirmLabel={schedule ? 'Save changes' : 'Schedule'}
      onClose={onClose}
      onConfirm={async () => {
        const problems: string[] = [];
        if (!schedule && !roomId) problems.push('Choose a room.');
        if (!category) problems.push('Choose the kind of work.');
        if (title.trim().length < 3) problems.push('Name the work (at least 3 characters).');
        if (!dueDate || !dueTime) problems.push('Choose the date and time.');
        if (problems.length > 0) throw new FormValidationError(problems);
        const body = { category, title: title.trim(), notes: notes.trim() || null, dueDate, dueTime, remindBeforeMinutes: remind, repeat };
        const saved = schedule
          ? await apiRequest<MaintenanceScheduleView>('PATCH', `/maintenance/schedules/${schedule.id}`, { body })
          : await apiRequest<MaintenanceScheduleView>('POST', '/maintenance/schedules', { body: { ...body, roomId } });
        onSaved(saved, !schedule);
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="schedule-room" label="Room number" required>
          <select id="schedule-room" className={inputClass} value={roomId} disabled={Boolean(schedule)} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">Choose a room</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.roomNumber} · {room.roomTypeName}
              </option>
            ))}
          </select>
        </Field>
        <Field id="schedule-category" label="Kind of work" required>
          <select id="schedule-category" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}>
            <option value="">Choose</option>
            {MAINTENANCE_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="schedule-title" label="Work" required>
        <input id="schedule-title" className={inputClass} maxLength={120} placeholder="AC servicing" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="schedule-date" label="Date" required>
          <input id="schedule-date" type="date" className={inputClass} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field id="schedule-time" label="Time" required>
          <input id="schedule-time" type="time" className={inputClass} value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
        </Field>
        <Field id="schedule-remind" label="Remind me">
          <select id="schedule-remind" className={inputClass} value={remind} onChange={(e) => setRemind(Number(e.target.value))}>
            {MAINTENANCE_REMIND_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_REMIND_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="schedule-repeat" label="Repeats">
          <select id="schedule-repeat" className={inputClass} value={repeat} onChange={(e) => setRepeat(e.target.value as MaintenanceRepeat)}>
            {MAINTENANCE_REPEATS.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_REPEAT_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="schedule-notes" label="Notes (optional)">
        <input id="schedule-notes" className={inputClass} maxLength={500} placeholder="Vendor: Cool Air, 98xxxxxx" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}
