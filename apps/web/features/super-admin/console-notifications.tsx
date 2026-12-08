// Notifications in the Super Admin header (owner request 2026-12-07 "notification display on header"): a bell with the
// number of unread reseller notifications (new referrals, withdrawal requests, …) and a panel with the latest ones, each
// opening its page, "Mark all read", and a link to the Reseller Dashboard. It refreshes on every page change, every
// minute, when the window regains focus, and when the dashboard marks them read.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { ResellerNotificationFeed } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

const REFRESH_MS = 60_000;
const FEED = '/super-admin/resellers/notifications';
/** Sent on window after notifications are marked read anywhere in the console, so the bell follows. */
export const CONSOLE_NOTIFICATIONS_CHANGED = 'console-notifications-changed';

export function ConsoleNotifications({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const feed = useApiQuery<ResellerNotificationFeed>(enabled ? FEED : null);
  const { reload } = feed;
  const [open, setOpen] = useState(false);
  const [marking, setMarking] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!enabled) return;
    reload();
    const timer = window.setInterval(reload, REFRESH_MS);
    window.addEventListener('focus', reload);
    window.addEventListener(CONSOLE_NOTIFICATIONS_CHANGED, reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener(CONSOLE_NOTIFICATIONS_CHANGED, reload);
    };
  }, [enabled, reload, pathname]);

  // Closes the panel on a page change.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }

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

  async function markAllRead() {
    setMarking(true);
    try {
      await apiRequest('POST', '/super-admin/resellers/notifications/read');
      window.dispatchEvent(new Event(CONSOLE_NOTIFICATIONS_CHANGED));
    } finally {
      setMarking(false);
    }
  }

  if (!enabled) return null;
  const unread = feed.data?.unread ?? 0;
  const items = feed.data?.items ?? [];
  const label = unread > 0 ? `Notifications: ${unread} new` : 'Notifications';

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={`relative grid h-11 w-11 place-items-center rounded-xl border bg-white transition-colors dark:bg-slate-900 ${
          unread > 0 ? 'border-brand-200 text-brand-600 hover:bg-brand-50 dark:border-brand-800 dark:text-brand-300' : 'border-slate-200 text-slate-500 hover:text-brand-600 dark:border-slate-700 dark:text-slate-300'
        }`}
      >
        <Icon name="bell" filled={unread > 0} className="h-[22px] w-[22px]" />
        {unread > 0 && (
          <span
            data-testid="console-notification-count"
            className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white tabular-nums dark:ring-slate-950"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <section
          id={panelId}
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem] dark:border-slate-700 dark:bg-slate-900"
        >
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <Icon name="bell" className="h-5 w-5 text-brand-600 dark:text-brand-300" />
            <h2 className="m-0 flex-1 text-sm font-extrabold text-slate-800 dark:text-white">Notifications{unread > 0 ? ` (${unread} new)` : ''}</h2>
            {unread > 0 && (
              <button type="button" disabled={marking} onClick={() => void markAllRead()} className="border-0 bg-transparent p-0 text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-60 dark:text-brand-300">
                Mark all read
              </button>
            )}
          </header>
          <div className="max-h-[min(26rem,calc(100vh/var(--app-zoom,1)-10rem))] overflow-y-auto">
            {feed.error && !feed.data ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-red-600">Could not load the notifications.</p>
            ) : !feed.data ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">Loading…</p>
            ) : items.length === 0 ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">No notifications yet.</p>
            ) : (
              <ul className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-slate-800">
                {items.map((n) => {
                  const body = (
                    <>
                      <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-500" aria-label="New" />}
                        {n.title}
                      </span>
                      <span className="mt-0.5 block text-[13px] text-slate-600 dark:text-slate-300">{n.body}</span>
                      <span className="mt-0.5 block text-xs text-slate-400">{formatDateTime(n.createdAt)}</span>
                    </>
                  );
                  return (
                    <li key={n.id} className={n.read ? '' : 'bg-brand-50/50 dark:bg-brand-950/20'}>
                      {n.link ? (
                        <Link href={n.link} onClick={() => setOpen(false)} className="block px-4 py-3 no-underline hover:bg-slate-50 dark:hover:bg-slate-800">
                          {body}
                        </Link>
                      ) : (
                        <div className="px-4 py-3">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <Link
            href="/super-admin/resellers"
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 no-underline hover:bg-slate-50 dark:border-slate-800 dark:text-brand-300 dark:hover:bg-slate-800"
          >
            Open the Reseller Dashboard
          </Link>
        </section>
      )}
    </div>
  );
}
