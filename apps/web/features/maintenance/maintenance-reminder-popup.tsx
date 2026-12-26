// Popup reminders for scheduled room maintenance (owner request 2026-12-11), on every page of the business app for users
// who handle maintenance ("maintenance.manage": Admin, Manager, Receptionist). When the reminder time of a schedule at the
// active location has come, a popup lists it with Start work, Mark done, and Snooze. Snoozing (also closing the popup)
// hides that reminder on this browser for an hour, or until tomorrow morning; a snooze ends early when the schedule's due
// time changes. Reminders are read from GET /maintenance/reminders on every page change, every minute, and when the
// window regains focus.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { MAINTENANCE_CATEGORY_LABELS, type MaintenanceScheduleView } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { errorMessages } from '@/lib/api-client';
import { actionMessage, dueText, hotelParts, markScheduleDone, startSchedule, useSchedulesChanged } from './maintenance-schedules';

const REFRESH_MS = 60_000;
const HOUR_MS = 3_600_000;

// Snoozes on this browser, per user: schedule id -> the due time it was snoozed for and until when.
type Snoozes = Record<string, { dueAt: string; until: number }>;
const snoozeKey = (userId: string) => `hms.maintenanceSnooze.${userId}`;

const SNOOZE_CHANGED = 'hms:maintenance-snooze-changed';

// The stored snoozes as text (the store's snapshot); "{}" on the server and when storage is unavailable.
function readRaw(userId: string): string {
  try {
    return (userId && window.localStorage.getItem(snoozeKey(userId))) || '{}';
  } catch {
    return '{}';
  }
}

function parseSnoozes(raw: string, now: number): Snoozes {
  try {
    const parsed = JSON.parse(raw) as Snoozes;
    // Expired snoozes are dropped.
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => value && typeof value.until === 'number' && value.until > now));
  } catch {
    return {};
  }
}

function writeSnoozes(userId: string, snoozes: Snoozes) {
  try {
    window.localStorage.setItem(snoozeKey(userId), JSON.stringify(snoozes));
  } catch {
    // Private mode or full storage: the reminder simply comes back on the next check.
  }
  window.dispatchEvent(new Event(SNOOZE_CHANGED));
}

// Snooze changes in this tab (SNOOZE_CHANGED) and in other tabs (storage).
function subscribeSnoozes(onChange: () => void) {
  window.addEventListener(SNOOZE_CHANGED, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(SNOOZE_CHANGED, onChange);
    window.removeEventListener('storage', onChange);
  };
}

// 09:00 tomorrow at the hotel, as a timestamp (close enough across a daylight-saving change for a snooze).
function tomorrowMorning(timezone: string): number {
  const now = new Date();
  const { time } = hotelParts(now, timezone);
  const [hours, minutes] = time.split(':').map(Number) as [number, number];
  const minutesToMidnight = 24 * 60 - (hours * 60 + minutes);
  return now.getTime() + (minutesToMidnight + 9 * 60) * 60_000;
}

// Renders the popup when reminders are due, or nothing.
export function MaintenanceReminderPopup() {
  const { info, can } = useBusinessSession();
  const allowed = Boolean(info?.activeLocationId) && can('maintenance.manage');
  const userId = info?.user.id ?? '';
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone ?? 'UTC';
  const pathname = usePathname();
  const reminders = useApiQuery<MaintenanceScheduleView[]>(allowed ? '/maintenance/reminders' : null);
  const { reload } = reminders;
  const raw = useSyncExternalStore(subscribeSnoozes, () => readRaw(userId), () => '{}');
  // The time snoozes are compared with; the minute timer moves it on.
  const [now, setNow] = useState(() => Date.now());
  const snoozes = parseSnoozes(raw, now);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  // Rooms where taking the room out of service was refused (a guest is in): offer to start without it.
  const [occupied, setOccupied] = useState<Record<string, true>>({});
  const notify = useNotify();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Refreshes on page changes, every minute, when the window regains focus, and when schedules change elsewhere.
  useEffect(() => {
    if (!allowed) return;
    reload();
    const timer = window.setInterval(() => {
      reload();
      setNow(Date.now());
    }, REFRESH_MS);
    const onFocus = () => reload();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [allowed, pathname, reload]);
  useSchedulesChanged(reload);

  // A snooze counts only for the due time it was given for.
  const due = (reminders.data ?? []).filter((item) => {
    const snooze = snoozes[item.id];
    return !(snooze && snooze.dueAt === item.dueAt);
  });
  const show = allowed && due.length > 0;

  // Opens or closes the native modal dialog.
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (show && !element.open) {
      element.showModal();
      element.focus();
    }
    if (!show && element.open) element.close();
  }, [show]);

  const snooze = useCallback(
    (items: MaintenanceScheduleView[], until: number) => {
      if (!userId) return;
      const current = Date.now();
      const next = { ...parseSnoozes(readRaw(userId), current) };
      for (const item of items) next[item.id] = { dueAt: item.dueAt, until };
      writeSnoozes(userId, next);
      setNow(current);
    },
    [userId],
  );

  async function act(item: MaintenanceScheduleView, action: 'start' | 'startInService' | 'done') {
    setBusy(item.id);
    setErrors((current) => ({ ...current, [item.id]: [] }));
    try {
      const result = action === 'done' ? await markScheduleDone(item) : await startSchedule(item, action === 'start');
      notify(actionMessage(result, timezone, action !== 'done'));
      reload();
    } catch (error) {
      const messages = errorMessages(error);
      if (action === 'start' && messages.some((message) => /guest in house/i.test(message))) setOccupied((current) => ({ ...current, [item.id]: true }));
      setErrors((current) => ({ ...current, [item.id]: messages }));
      reload();
    } finally {
      setBusy(null);
    }
  }

  if (!allowed) return null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      data-testid="maintenance-reminder-popup"
      // Escape (or the close button) snoozes everything shown for an hour, so the popup does not come straight back.
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        snooze(due, Date.now() + HOUR_MS);
      }}
      className="pointer-events-auto ui-scroll m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border-0 bg-white p-0 text-slate-800 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex max-h-[90vh] flex-col">
        <header className="flex items-start gap-3 border-b border-slate-200 p-5 dark:border-slate-700">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <Icon name="build" className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="m-0 text-lg font-bold">
              {due.length === 1 ? 'Maintenance reminder' : `${due.length} maintenance reminders`}
            </h2>
            <p className="m-0 mt-0.5 text-sm text-slate-500">Scheduled room maintenance is due.</p>
          </div>
          <button type="button" aria-label="Close and remind me in 1 hour" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800" onClick={() => snooze(due, Date.now() + HOUR_MS)}>
            <Icon name="close" className="h-5 w-5" />
          </button>
        </header>
        <ul className="ui-scroll m-0 flex list-none flex-col gap-3 overflow-y-auto p-5">
          {due.map((item) => (
            <li key={item.id} data-testid={`maintenance-reminder-${item.room.roomNumber}`} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="flex items-start gap-3">
                <span className={`grid h-10 w-12 shrink-0 place-items-center rounded-xl text-sm font-extrabold tabular-nums ${item.overdue ? 'bg-[#f9d5d3] text-[#b4232c] dark:bg-red-950/70 dark:text-red-300' : 'bg-[#fdecc8] text-[#8a5a00] dark:bg-amber-950/70 dark:text-amber-300'}`}>{item.room.roomNumber}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{item.title}</div>
                  <div className="text-xs text-slate-500">
                    {MAINTENANCE_CATEGORY_LABELS[item.category]} · {item.room.roomTypeName}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </div>
                  <div className={`mt-1 text-sm font-medium ${item.overdue ? 'text-red-600' : 'text-amber-700 dark:text-amber-300'}`}>{dueText(item, timezone)}</div>
                </div>
              </div>
              <FormErrors messages={errors[item.id] ?? []} />
              <div className="mt-3 flex flex-wrap gap-2">
                {occupied[item.id] ? (
                  <Button size="sm" disabled={busy !== null} onClick={() => void act(item, 'startInService')}>
                    Start without taking the room out
                  </Button>
                ) : (
                  <Button size="sm" disabled={busy !== null} onClick={() => void act(item, 'start')} aria-label={`Start ${item.title} in room ${item.room.roomNumber}`}>
                    Start work
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void act(item, 'done')} aria-label={`Mark ${item.title} done in room ${item.room.roomNumber}`}>
                  Mark done
                </Button>
                <Button size="sm" variant="soft" disabled={busy !== null} onClick={() => snooze([item], Date.now() + HOUR_MS)} aria-label={`Remind me about room ${item.room.roomNumber} in 1 hour`}>
                  In 1 hour
                </Button>
                <Button size="sm" variant="soft" disabled={busy !== null} onClick={() => snooze([item], tomorrowMorning(timezone))} aria-label={`Remind me about room ${item.room.roomNumber} tomorrow`}>
                  Tomorrow
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 dark:border-slate-700">
          <Link href="/maintenance" className="text-sm font-semibold text-brand-600 no-underline hover:underline" onClick={() => snooze(due, Date.now() + HOUR_MS)}>
            Open Maintenance
          </Link>
          <Button variant="secondary" onClick={() => snooze(due, Date.now() + HOUR_MS)}>
            Remind me later
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
