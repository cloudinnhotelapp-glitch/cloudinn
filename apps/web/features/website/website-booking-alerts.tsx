// "New website bookings" notification on the right edge of every business page (NotificationDock) (owner request
// 2026-12-21: an alert for staff when a website booking comes in). A message appears once per booking on each device; the
// tab with the count stays until a staff member marks each booking as seen, for everyone at the location. The tab is only
// there while bookings are new. Shown to users who handle reservations ("reservations.manage"). Refreshes on every page
// change, every minute, and on window focus.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { NewWebsiteBooking, NewWebsiteBookings } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';

const REFRESH_MS = 60_000;
// Remembers the bookings this device already showed a message for (the latest 200).
const ANNOUNCED_KEY = 'cloudinn.websiteBookings.announced';

// The bookings this device has not announced yet; they are remembered as announced.
function notAnnounced(items: NewWebsiteBooking[]): NewWebsiteBooking[] {
  try {
    const known = JSON.parse(window.localStorage.getItem(ANNOUNCED_KEY) ?? '[]') as string[];
    const fresh = items.filter((item) => !known.includes(item.reservationId));
    if (fresh.length > 0) window.localStorage.setItem(ANNOUNCED_KEY, JSON.stringify([...known, ...fresh.map((item) => item.reservationId)].slice(-200)));
    return fresh;
  } catch {
    return [];
  }
}

// One booking: who, when, which rooms, a call link, and "Mark as seen".
function BookingRow({ booking, onOpen, onSeen }: { booking: NewWebsiteBooking; onOpen: () => void; onSeen: () => void }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const markSeen = async () => {
    setBusy(true);
    try {
      await apiRequest('POST', `/website-bookings/${booking.reservationId}/seen`);
      onSeen();
    } catch {
      notify('Could not mark the booking as seen. Try again.', 'error');
      setBusy(false);
    }
  };
  return (
    <li className="px-4 py-3" data-testid={`website-booking-${booking.reservationNumber}`}>
      <Link href={`/reservations/${booking.reservationId}`} onClick={onOpen} className="block truncate text-sm font-semibold text-slate-800 no-underline hover:text-brand-700 dark:text-slate-100">
        {booking.guestName}
      </Link>
      <span className="block text-xs text-slate-500">
        {booking.reservationNumber} · {formatDay(booking.checkInDate)} to {formatDay(booking.checkOutDate)}
      </span>
      <span className="block text-xs text-slate-500">{booking.rooms.join(', ')}</span>
      <span className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {booking.phone ? (
          <a href={`tel:${booking.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 no-underline dark:text-brand-300">
            <Icon name="phone" className="h-4 w-4" />
            {booking.phone}
          </a>
        ) : (
          <span className="text-xs text-slate-500">No phone saved</span>
        )}
        <Button size="sm" variant="soft" busy={busy} onClick={() => void markSeen()} aria-label={`Mark ${booking.guestName}'s booking as seen`}>
          Mark as seen
        </Button>
      </span>
    </li>
  );
}

// Renders the tab and its panel, or nothing while there are no new website bookings.
export function WebsiteBookingAlerts() {
  const { info, can } = useBusinessSession();
  const locationId = info?.activeLocationId ?? null;
  const allowed = Boolean(locationId) && can('reservations.manage');
  const pathname = usePathname();
  const notify = useNotify();
  const { data, reload } = useApiQuery<NewWebsiteBookings>(allowed ? '/website-bookings/new' : null);
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();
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

  // Announces bookings this device has not shown yet, in one message.
  useEffect(() => {
    if (!data) return;
    const fresh = notAnnounced(data.items);
    if (fresh.length === 1) notify(`New website booking from ${fresh[0]!.guestName}, check-in ${formatDay(fresh[0]!.checkInDate)}.`, 'info');
    else if (fresh.length > 1) notify(`${fresh.length} new website bookings.`, 'info');
  }, [data, notify]);

  // Closes the panel on a page change, and when the last booking is marked as seen.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }
  if (open && count === 0) setOpen(false);

  // Closes on Escape or a click outside while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    const onClick = (event: MouseEvent) => !wrapper.current?.contains(event.target as Node) && setOpen(false);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  if (!allowed || !data || count === 0) return null;
  const label = `New website bookings: ${count}`;

  return (
    <div ref={wrapper} className="pointer-events-auto relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="relative grid h-11 w-10 place-items-center rounded-l-2xl border border-r-0 border-blue-200 bg-blue-50 text-blue-700 shadow-lg transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
      >
        <Icon name="globe" className="h-[22px] w-[22px] animate-heartbeat motion-reduce:animate-none" />
        <span
          data-testid="website-booking-count"
          className="absolute -left-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-blue-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white tabular-nums dark:ring-slate-950"
        >
          {count}
        </span>
      </button>
      {open && (
        <section
          id={panelId}
          aria-label="New website bookings"
          className="fixed inset-x-3 top-1/2 z-50 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-full sm:mr-3 sm:w-[24rem] dark:border-slate-700 dark:bg-slate-900"
        >
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <Icon name="globe" className="h-5 w-5 text-blue-700 dark:text-blue-300" />
            <h2 className="m-0 flex-1 text-sm font-extrabold text-slate-800 dark:text-white">New website bookings</h2>
            <button type="button" aria-label="Close new website bookings" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-lg border-0 bg-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <Icon name="close" className="h-4 w-4" />
            </button>
          </header>
          <p className="m-0 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">Call the guest to confirm, then mark the booking as seen.</p>
          <ul aria-label="Bookings not seen yet" className="m-0 max-h-[min(24rem,calc(100vh/var(--app-zoom,1)-11rem))] list-none divide-y divide-slate-100 overflow-y-auto p-0 dark:divide-slate-800">
            {data.items.map((booking) => (
              <BookingRow key={booking.reservationId} booking={booking} onOpen={() => setOpen(false)} onSeen={reload} />
            ))}
          </ul>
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
