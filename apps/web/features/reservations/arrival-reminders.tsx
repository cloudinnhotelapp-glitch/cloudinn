// "Arrival reminders" notification on the right edge of every business page (NotificationDock) (owner request 2026-12-09:
// "for advance booking popup notifications 2 days before check-in and click to send WhatsApp reminders to that guest
// whatsapp"): a tab with the number of confirmed bookings checking in within 2 days that have not had their reminder,
// and a panel listing each with a WhatsApp button. On the Dashboard the panel pops open by itself once a day per location
// while bookings are due (closing it keeps it closed until the next day; other pages show only the tab and its count). Staff check the number and the prepared message; WhatsApp
// opens with it (staff send it themselves; CloudMyHotel sends nothing) and the booking is marked as reminded. Shown to users
// who handle reservations ("reservations.manage"). Refreshes on every page change, every minute, and on window focus.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { ARRIVAL_REMINDER_DAYS, arrivalReminderMessage, type ArrivalReminder, type ArrivalReminders } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDay } from './reservation-format';

const REFRESH_MS = 60_000;
// Remembers the day the panel last popped open by itself, per location.
const AUTO_OPEN_KEY = 'cloudinn.arrivalReminders.autoOpened';

// Today at the hotel ("YYYY-MM-DD").
function hotelToday(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Whether the panel already popped open today at this location (and records it when `mark` is set).
function autoOpenedToday(locationId: string, today: string, mark = false): boolean {
  try {
    const seen = JSON.parse(window.localStorage.getItem(AUTO_OPEN_KEY) ?? '{}') as Record<string, string>;
    if (seen[locationId] === today) return true;
    if (mark) window.localStorage.setItem(AUTO_OPEN_KEY, JSON.stringify({ ...seen, [locationId]: today }));
    return false;
  } catch {
    return false;
  }
}

// One booking's WhatsApp button: the prepared reminder, then the booking is marked as reminded.
function ReminderWhatsAppButton({ reminder, hotel, onDone }: { reminder: ArrivalReminder; hotel: { name: string; phone: string | null }; onDone: () => void }) {
  const uid = useId();
  const notify = useNotify();
  return (
    <SendOnWhatsApp
      label="WhatsApp"
      buttonSize="sm"
      buttonLabel={`Send arrival reminder to ${reminder.guestName}`}
      guestName={reminder.guestName}
      phone={reminder.phone}
      message={arrivalReminderMessage(reminder, hotel)}
      idPrefix={`${uid}-phone`}
      messageTestId="arrival-reminder-message"
      onOpened={async () => {
        await apiRequest('POST', `/arrival-reminders/${reminder.reservationId}/sent`);
        notify(`Arrival reminder sent to ${reminder.guestName}.`);
        onDone();
      }}
    />
  );
}

// Renders the tab and its panel, or nothing for users without reservations.
export function ArrivalReminderAlerts() {
  const { info, can } = useBusinessSession();
  const locationId = info?.activeLocationId ?? null;
  const allowed = Boolean(locationId) && can('reservations.manage');
  const pathname = usePathname();
  const reminders = useApiQuery<ArrivalReminders>(allowed ? '/arrival-reminders' : null);
  const { reload } = reminders;
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const timezone = info?.locations.find((l) => l.id === locationId)?.timezone ?? 'UTC';
  const data = reminders.data;
  const count = data?.total ?? 0;

  // Refreshes on every page change and location switch, then every minute and whenever the window regains focus.
  useEffect(() => {
    if (!allowed) return;
    reload();
    const timer = window.setInterval(reload, REFRESH_MS);
    window.addEventListener('focus', reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, [allowed, reload, pathname, locationId]);

  // Pops the panel open on the Dashboard once a day per location while bookings are due.
  useEffect(() => {
    if (!locationId || count === 0 || pathname !== '/dashboard') return;
    if (autoOpenedToday(locationId, hotelToday(timezone), true)) return;
    const timer = window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [count, locationId, timezone, pathname]);

  // Closes the panel on a page change.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }

  // Closes on Escape or a click outside while open (not while the WhatsApp popup is open over it).
  useEffect(() => {
    if (!open) return;
    const popupOpen = () => Boolean(wrapper.current?.querySelector('dialog[open]'));
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !popupOpen() && setOpen(false);
    const onClick = (event: MouseEvent) => !wrapper.current?.contains(event.target as Node) && !popupOpen() && setOpen(false);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  // Shown only while bookings are due (owner request 2026-12-22 "only show if any arrivals reminders there"), like New website bookings.
  if (!allowed || !data || count === 0) return null;
  const label = data ? `Arrival reminders: ${count} due` : 'Arrival reminders';

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={`relative grid h-11 w-10 place-items-center rounded-l-2xl border border-r-0 shadow-lg transition-colors ${
          count > 0
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            : 'border-shell-line bg-white text-slate-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
        }`}
      >
        <Icon name="calendarCheck" filled={count > 0} className="h-[22px] w-[22px]" />
        {count > 0 && (
          <span
            data-testid="arrival-reminder-count"
            className="absolute -left-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-emerald-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white tabular-nums dark:ring-slate-950"
          >
            {count}
          </span>
        )}
      </button>
      {open && (
        <section
          id={panelId}
          aria-label="Arrival reminders"
          className="fixed inset-x-3 top-1/2 z-50 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-full sm:mr-3 sm:w-[28rem] dark:border-slate-700 dark:bg-slate-900"
        >
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <Icon name="calendarCheck" className="h-5 w-5 text-emerald-700 dark:text-emerald-300" />
            <h2 className="m-0 flex-1 text-sm font-extrabold text-slate-800 dark:text-white">Arrival reminders</h2>
            <span className="text-xs font-semibold text-slate-500">{data ? `${count} due` : '…'}</span>
            <button type="button" aria-label="Close arrival reminders" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-lg border-0 bg-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <Icon name="close" className="h-4 w-4" />
            </button>
          </header>
          <p className="m-0 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
            Advance bookings checking in within {ARRIVAL_REMINDER_DAYS} days. Send each guest a WhatsApp reminder.
          </p>
          <div className="max-h-[min(24rem,calc(100vh/var(--app-zoom,1)-11rem))] overflow-y-auto">
            {reminders.error && !data ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-red-600">Could not load the arrival reminders.</p>
            ) : !data ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">Loading…</p>
            ) : count === 0 ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">No guests need an arrival reminder now.</p>
            ) : (
              <ul aria-label="Due for an arrival reminder" className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-slate-800">
                {data.items.map((reminder) => (
                  <li key={reminder.reservationId} className="flex items-center gap-3 px-4 py-2.5" data-testid={`arrival-reminder-${reminder.reservationNumber}`}>
                    {/* Sizes to its text with generous room on both sides, so "Tomorrow" or "In 12 days" never touches the edges (owner requests 2026-12-13 "fix padding", "add spacing"). */}
                    <span data-testid="arrival-reminder-when" className="inline-flex h-10 min-w-[6rem] shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-emerald-50 px-4 text-center text-[11px] font-bold leading-tight text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {reminder.daysToCheckIn === 1 ? 'Tomorrow' : `In ${reminder.daysToCheckIn} days`}
                    </span>
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/reservations/${reminder.reservationId}`}
                        onClick={() => setOpen(false)}
                        className="block truncate text-sm font-semibold text-slate-800 no-underline hover:text-brand-700 dark:text-slate-100"
                      >
                        {reminder.guestName}
                      </Link>
                      <span className="block truncate text-xs text-slate-500">
                        {reminder.reservationNumber} · {formatDay(reminder.checkInDate)}
                        {reminder.rooms.length > 0 ? ` · ${reminder.rooms.join(', ')}` : ''}
                        {reminder.phone ? '' : ' · no phone saved'}
                      </span>
                    </span>
                    <ReminderWhatsAppButton reminder={reminder} hotel={{ name: data.hotelName, phone: data.hotelPhone }} onDone={reload} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link
            href="/reservations"
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 no-underline hover:bg-slate-50 dark:border-slate-800 dark:text-brand-300 dark:hover:bg-slate-800"
          >
            Open Reservations
          </Link>
        </section>
      )}
    </div>
  );
}
