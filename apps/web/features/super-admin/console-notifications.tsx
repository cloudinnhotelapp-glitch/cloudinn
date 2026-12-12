// Notifications in the Super Admin header, one button per topic (owner requests 2026-12-07 "notification display on
// header", 2026-12-09 "expiring soon customer (10 days before) also need to show notification", and 2026-12-09
// "seperate notofication for each one"):
// - Subscriptions ending soon: Active subscriptions ending within 10 days with no renewal, each opening the business's
//   subscription page. Live: they stay until the business is renewed (no "read" state).
// - Sales leads: no header button (owner request 2026-12-09 "remove this from header and display notification red count
//   to left menu"): useNewSalesLeads gives the unread count for the Leads menu entry, and opening Leads marks them read.
// - Reseller notifications: new referrals, withdrawal requests, …, with a link to the Reseller Dashboard.
// Each button shows its own count and opens its own panel (one open at a time). Lists refresh on every page change, every
// minute, when the window regains focus, and when the Reseller Dashboard marks its notifications read.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { APP_FEEDBACK_ADMIN_LINK, SALES_LEAD_NOTIFICATION_LINK, type AppFeedbackUnseen, type ConsoleNotificationTopic, type ResellerNotificationFeed, type SubscriptionsEndingSoon } from '@hms/shared';
import { Icon, type IconName } from '@/components/ui/icons';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { formatDay } from '@/features/reservations/reservation-format';

const REFRESH_MS = 60_000;
const FEED = '/super-admin/resellers/notifications';
const ENDING = '/super-admin/subscriptions/ending-soon';
/** Sent on window after notifications are marked read anywhere in the console, so the header buttons follow. */
export const CONSOLE_NOTIFICATIONS_CHANGED = 'console-notifications-changed';

type PanelId = 'ending-soon' | ConsoleNotificationTopic;

/** The Leads menu entry's count: unread sales lead notifications; they are marked read while the Leads page is open. */
export function useNewSalesLeads(enabled: boolean): number {
  const pathname = usePathname();
  const feed = useApiQuery<ResellerNotificationFeed>(enabled ? FEED : null, { topic: 'leads' });
  useLiveReload(enabled, feed.reload, pathname);
  const unread = feed.data?.unread ?? 0;
  const onLeads = pathname === SALES_LEAD_NOTIFICATION_LINK || pathname.startsWith(`${SALES_LEAD_NOTIFICATION_LINK}/`);
  useEffect(() => {
    if (!enabled || !onLeads || unread === 0) return;
    void apiRequest('POST', `${FEED}/read?topic=leads`).then(() => window.dispatchEvent(new Event(CONSOLE_NOTIFICATIONS_CHANGED)));
  }, [enabled, onLeads, unread]);
  return unread;
}

/** The App Feedback menu entry's count: ratings since this Super Admin last opened the page (owner request 2026-12-11:
 *  "if anything new comes red count with numbers for feedback"); opening the page clears it. */
export function useNewAppFeedback(enabled: boolean): number {
  const pathname = usePathname();
  const unseen = useApiQuery<AppFeedbackUnseen>(enabled ? `${APP_FEEDBACK_ADMIN_LINK}/unseen` : null);
  useLiveReload(enabled, unseen.reload, pathname);
  const count = unseen.data?.count ?? 0;
  const onPage = pathname === APP_FEEDBACK_ADMIN_LINK || pathname.startsWith(`${APP_FEEDBACK_ADMIN_LINK}/`);
  useEffect(() => {
    if (!enabled || !onPage || count === 0) return;
    void apiRequest('POST', `${APP_FEEDBACK_ADMIN_LINK}/seen`).then(() => window.dispatchEvent(new Event(CONSOLE_NOTIFICATIONS_CHANGED)));
  }, [enabled, onPage, count]);
  return count;
}

// "today", "tomorrow", "in 5 days"
function whenEnds(daysLeft: number): string {
  return daysLeft <= 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
}

// Reloads a list on every page change, every minute, on focus, and when notifications are marked read elsewhere.
function useLiveReload(enabled: boolean, reload: () => void, pathname: string) {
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
}

// One header button with its count and panel.
function HeaderPanel({
  id,
  label,
  icon,
  count,
  tone,
  open,
  onToggle,
  onClose,
  action,
  footer,
  children,
}: {
  id: PanelId;
  label: string;
  icon: IconName;
  count: number;
  /** Colour of the count and the button while it has items. */
  tone: 'rose' | 'amber';
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const name = count > 0 ? `${label}: ${count} new` : label;

  // Closes on Escape or a click outside while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    const onClick = (event: MouseEvent) => !wrapper.current?.contains(event.target as Node) && onClose();
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open, onClose]);

  const active = tone === 'amber' ? 'border-amber-200 text-amber-600 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300' : 'border-brand-200 text-brand-600 hover:bg-brand-50 dark:border-brand-800 dark:text-brand-300';
  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        aria-label={name}
        title={name}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={`relative grid h-11 w-11 place-items-center rounded-xl border bg-white transition-colors dark:bg-slate-900 ${count > 0 ? active : 'border-slate-200 text-slate-500 hover:text-brand-600 dark:border-slate-700 dark:text-slate-300'}`}
      >
        <Icon name={icon} filled={count > 0} className="h-[22px] w-[22px]" />
        {count > 0 && (
          <span
            data-testid={`console-${id}-count`}
            className={`absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white tabular-nums dark:ring-slate-950 ${tone === 'amber' ? 'bg-amber-500' : 'bg-rose-600'}`}
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <section
          id={panelId}
          aria-label={label}
          className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem] dark:border-slate-700 dark:bg-slate-900"
        >
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <Icon name={icon} className={`h-5 w-5 ${tone === 'amber' ? 'text-amber-600 dark:text-amber-300' : 'text-brand-600 dark:text-brand-300'}`} />
            <h2 className="m-0 flex-1 text-sm font-extrabold text-slate-800 dark:text-white">
              {label}
              {count > 0 ? ` (${count})` : ''}
            </h2>
            {action}
          </header>
          <div className="max-h-[min(26rem,calc(100vh/var(--app-zoom,1)-10rem))] overflow-y-auto">{children}</div>
          {footer}
        </section>
      )}
    </div>
  );
}

// A stored notification list (sales leads or reseller ones) with "Mark all read".
function FeedPanel({ topic, label, icon, enabled, open, onToggle, onClose, footer }: { topic: ConsoleNotificationTopic; label: string; icon: IconName; enabled: boolean; open: boolean; onToggle: () => void; onClose: () => void; footer?: ReactNode }) {
  const pathname = usePathname();
  const feed = useApiQuery<ResellerNotificationFeed>(enabled ? FEED : null, { topic });
  const [marking, setMarking] = useState(false);
  useLiveReload(enabled, feed.reload, pathname);
  const unread = feed.data?.unread ?? 0;
  const items = feed.data?.items ?? [];

  async function markAllRead() {
    setMarking(true);
    try {
      await apiRequest('POST', `${FEED}/read?topic=${topic}`);
      window.dispatchEvent(new Event(CONSOLE_NOTIFICATIONS_CHANGED));
    } finally {
      setMarking(false);
    }
  }

  return (
    <HeaderPanel
      id={topic}
      label={label}
      icon={icon}
      count={unread}
      tone="rose"
      open={open}
      onToggle={onToggle}
      onClose={onClose}
      footer={footer}
      action={
        unread > 0 && (
          <button type="button" disabled={marking} onClick={() => void markAllRead()} className="border-0 bg-transparent p-0 text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-60 dark:text-brand-300">
            Mark all read
          </button>
        )
      }
    >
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
                  <Link href={n.link} onClick={onClose} className="block px-4 py-3 no-underline hover:bg-slate-50 dark:hover:bg-slate-800">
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
    </HeaderPanel>
  );
}

// Subscriptions ending within 10 days with no renewal.
function EndingSoonPanel({ enabled, open, onToggle, onClose }: { enabled: boolean; open: boolean; onToggle: () => void; onClose: () => void }) {
  const pathname = usePathname();
  const ending = useApiQuery<SubscriptionsEndingSoon>(enabled ? ENDING : null);
  useLiveReload(enabled, ending.reload, pathname);
  const items = ending.data?.items ?? [];

  return (
    <HeaderPanel
      id="ending-soon"
      label="Subscriptions ending soon"
      icon="pending"
      count={items.length}
      tone="amber"
      open={open}
      onToggle={onToggle}
      onClose={onClose}
      footer={
        <Link
          href="/super-admin/subscriptions"
          onClick={onClose}
          className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 no-underline hover:bg-slate-50 dark:border-slate-800 dark:text-brand-300 dark:hover:bg-slate-800"
        >
          Open Subscriptions
        </Link>
      }
    >
      {ending.error && !ending.data ? (
        <p className="m-0 px-4 py-6 text-center text-sm text-red-600">Could not load the subscriptions.</p>
      ) : !ending.data ? (
        <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">Loading…</p>
      ) : items.length === 0 ? (
        <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">No subscription ends in the next {ending.data.days} days.</p>
      ) : (
        <ul aria-label="Subscriptions ending soon" className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {items.map((item) => (
            <li key={item.businessId}>
              <Link href={`/super-admin/subscriptions/${item.businessId}`} onClick={onClose} className="flex items-start gap-3 px-4 py-3 no-underline hover:bg-slate-50 dark:hover:bg-slate-800">
                <Icon name="pending" className={`mt-0.5 h-5 w-5 shrink-0 ${item.daysLeft <= 3 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900 dark:text-white">{item.businessName}</span>
                  <span className="mt-0.5 block text-[13px] text-slate-600 dark:text-slate-300">
                    Subscription ends {whenEnds(item.daysLeft)} ({formatDay(item.endDate)}). Renew it or follow up for payment.
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HeaderPanel>
  );
}

export function ConsoleNotifications({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState<PanelId | null>(null);

  // Closes the panel on a page change.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(null);
  }

  if (!enabled) return null;
  const close = () => setOpen(null);
  const toggle = (id: PanelId) => () => setOpen((current) => (current === id ? null : id));

  return (
    <div className="flex items-center gap-2">
      <EndingSoonPanel enabled={enabled} open={open === 'ending-soon'} onToggle={toggle('ending-soon')} onClose={close} />
      <FeedPanel
        topic="reseller"
        label="Reseller notifications"
        icon="bell"
        enabled={enabled}
        open={open === 'reseller'}
        onToggle={toggle('reseller')}
        onClose={close}
        footer={
          <Link
            href="/super-admin/resellers"
            onClick={close}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 no-underline hover:bg-slate-50 dark:border-slate-800 dark:text-brand-300 dark:hover:bg-slate-800"
          >
            Open the Reseller Dashboard
          </Link>
        }
      />
    </div>
  );
}
