// "Enquiry reminders" notification on the right edge of every business page (NotificationDock) (owner request 2026-11-30: "After 3 days, show
// a notification/reminder, and allow staff to click the notification to send a WhatsApp message to the customer"): a
// bell-style button with the number of enquiries due for a follow-up at the active location, and a panel listing each
// with a WhatsApp button. Shown to users who handle enquiries ("enquiries.manage"). Refreshes on every page change,
// every minute, and when the window regains focus.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { EnquiryReminders } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { EnquiryWhatsAppButton } from './enquiry-whatsapp';

const REFRESH_MS = 60_000;

// Today at the hotel ("YYYY-MM-DD").
function hotelToday(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Renders the button and its panel, or nothing for users without enquiries.
export function EnquiryReminderAlerts() {
  const { info, can } = useBusinessSession();
  const allowed = Boolean(info?.activeLocationId) && can('enquiries.manage');
  const pathname = usePathname();
  const reminders = useApiQuery<EnquiryReminders>(allowed ? '/enquiries/reminders' : null);
  const { reload } = reminders;
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone ?? 'UTC';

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
  }, [allowed, reload, pathname, info?.activeLocationId]);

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

  if (!allowed) return null;
  const data = reminders.data;
  const count = data?.total ?? 0;
  const label = data ? `Enquiry follow-ups: ${count} due` : 'Enquiry follow-ups';
  const today = hotelToday(timezone);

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
            ? 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
            : 'border-shell-line bg-white text-slate-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
        }`}
      >
        <Icon name="enquiry" filled={count > 0} className="h-[22px] w-[22px]" />
        {count > 0 && (
          <span
            data-testid="enquiry-reminder-count"
            className="absolute -left-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-sky-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white tabular-nums dark:ring-slate-950"
          >
            {count}
          </span>
        )}
      </button>
      {open && (
        <section
          id={panelId}
          aria-label="Enquiry follow-ups"
          className="fixed inset-x-3 top-1/2 z-50 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-full sm:mr-3 sm:w-[26rem] dark:border-slate-700 dark:bg-slate-900"
        >
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <Icon name="enquiry" className="h-5 w-5 text-sky-700 dark:text-sky-300" />
            <h2 className="m-0 flex-1 text-sm font-extrabold text-slate-800 dark:text-white">Enquiry follow-ups</h2>
            <span className="text-xs font-semibold text-slate-500">{data ? `${count} due` : '…'}</span>
            {/* A close button like the other side popups (owner request 2026-12-22 "add close button to these"). */}
            <button type="button" aria-label="Close enquiry follow-ups" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-lg border-0 bg-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <Icon name="close" className="h-4 w-4" />
            </button>
          </header>
          <div className="max-h-[min(24rem,calc(100vh/var(--app-zoom,1)-9rem))] overflow-y-auto">
            {reminders.error && !data ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-red-600">Could not load the follow-ups.</p>
            ) : !data ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">Loading…</p>
            ) : count === 0 ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">No enquiries are due for a follow-up.</p>
            ) : (
              <ul aria-label="Due for a follow-up" className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-slate-800">
                {data.items.map((enquiry) => (
                  <li key={enquiry.id} className="flex items-center gap-3 px-4 py-2.5" data-testid={`enquiry-reminder-${enquiry.id}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{enquiry.customerName}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {enquiry.phone} · enquired {formatDay(enquiry.enquiryDate)}
                        {enquiry.checkInDate ? ` · for ${formatDay(enquiry.checkInDate)}` : ''}
                      </span>
                    </span>
                    <EnquiryWhatsAppButton enquiry={enquiry} hotel={{ name: data.hotelName, phone: data.hotelPhone, currencyCode: data.currencyCode }} today={today} onDone={reload} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link
            href="/enquiries"
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 no-underline hover:bg-slate-50 dark:border-slate-800 dark:text-brand-300 dark:hover:bg-slate-800"
          >
            Open Enquiries
          </Link>
        </section>
      )}
    </div>
  );
}
