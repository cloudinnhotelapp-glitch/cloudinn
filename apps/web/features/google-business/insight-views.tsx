// Performance & Analytics and Notifications pages of Google Business Profile (owner request 2026-12-11).
// Performance shows only the daily metrics Google's Performance API returned for the location (nothing estimated): a
// total per metric with the change from the same number of days before, a small daily bar chart (one series, brand
// colour, a tooltip on every bar), and a monthly table. Notifications lists what Google pushed (new reviews, profile
// updates…), marks them read, and chooses which kinds the business wants.
'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  GOOGLE_DAILY_METRIC_LABELS,
  GOOGLE_NOTIFICATION_TYPE_LABELS,
  GOOGLE_NOTIFICATION_TYPES,
  type GoogleDailyMetric,
  type GoogleNotificationPreferences,
  type GoogleNotificationRow,
  type GoogleNotificationType,
  type GooglePerformanceView,
  type Paginated,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { compactInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { Card, formatWhen, GoogleFrame } from './google-frame';

const day = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => day(new Date(Date.now() - n * 86_400_000));
const RANGES = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 28 days', days: 28 },
  { label: 'Last 90 days', days: 90 },
  { label: 'Last 6 months', days: 180 },
] as const;
const number = new Intl.NumberFormat('en-IN');

// ───────────── Performance ─────────────

export function GooglePerformancePageView() {
  return (
    <GoogleFrame title="Performance & Analytics" description="How guests found and contacted the hotel on Google, as reported by Google.">
      {() => <Performance />}
    </GoogleFrame>
  );
}

function Performance() {
  const notify = useNotify();
  const [days, setDays] = useState<number>(28);
  // Google's newest figures are usually a few days behind; the range ends yesterday.
  const range = { from: daysAgo(days), to: daysAgo(1) };
  const view = useApiQuery<GooglePerformanceView>('/google-business/performance', range);
  const [busy, setBusy] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const refresh = async () => {
    setBusy(true);
    try {
      await apiRequest('POST', '/google-business/performance/refresh', { query: range });
      notify('Figures read again from Google.', 'success');
      view.reload();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select aria-label="Date range" className={compactInputClass} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {RANGES.map((r) => (
            <option key={r.days} value={r.days}>
              {r.label}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setShowTable(!showTable)} aria-pressed={showTable}>
            <Icon name="list" className="h-4 w-4" />
            {showTable ? 'Show charts' : 'Show table'}
          </Button>
          <Button variant="secondary" busy={busy} onClick={refresh}>
            <Icon name="sync" className="h-4 w-4" />
            Refresh from Google
          </Button>
        </div>
      </div>
      {view.error ? <ErrorState error={view.error} onRetry={view.reload} /> : null}
      {view.loading && !view.data ? <LoadingState /> : null}
      {view.data && view.data.metrics.length === 0 ? (
        <EmptyState message="No figures from Google for these dates yet." hint="Press Refresh from Google. Google only reports days it has complete figures for." icon="insights" />
      ) : null}
      {view.data && view.data.metrics.length > 0 && !showTable ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 xl:grid-cols-3" aria-label="Metrics">
          {view.data.metrics.map((m) => (
            <li key={m.metric} className="ui-card flex flex-col gap-3 p-4" data-testid={`metric-${m.metric}`}>
              <MetricHeader label={m.label} total={m.total} previous={m.previousTotal} />
              <DailyBars label={m.label} daily={m.daily} />
            </li>
          ))}
        </ul>
      ) : null}
      {view.data && view.data.metrics.length > 0 && showTable ? <MetricTable view={view.data} /> : null}
      {view.data && view.data.monthly.length > 0 ? <MonthlyTable view={view.data} /> : null}
      {view.data ? <p className="m-0 text-xs text-slate-500">{view.data.from} to {view.data.to} · Read from Google {formatWhen(view.data.syncedAt)}. Metrics Google did not report are not shown.</p> : null}
    </div>
  );
}

function MetricHeader({ label, total, previous }: { label: string; total: number; previous: number | null }) {
  const change = previous != null && previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
  return (
    <div>
      <p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="m-0 mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{number.format(total)}</span>
        {change != null ? (
          <span className={`flex items-center text-xs font-semibold ${change >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>
            <Icon name={change >= 0 ? 'arrowUp' : 'arrowDown'} className="h-3.5 w-3.5" />
            {Math.abs(change)}% vs previous period
          </span>
        ) : (
          <span className="text-xs text-slate-400">{previous === 0 ? 'none in the previous period' : 'no earlier figures'}</span>
        )}
      </p>
    </div>
  );
}

/** One series of daily bars: thin marks with a 2px gap, rounded tops anchored at the baseline, a tooltip per bar. */
function DailyBars({ label, daily }: { label: string; daily: { date: string; value: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...daily.map((d) => d.value));
  const active = hover !== null ? daily[hover] : null;
  return (
    <div className="relative">
      <div className="flex h-24 items-end gap-[2px] border-b border-slate-200 dark:border-slate-700" role="img" aria-label={`${label}, daily values from ${daily[0]?.date ?? ''} to ${daily.at(-1)?.date ?? ''}`} onMouseLeave={() => setHover(null)}>
        {daily.map((d, i) => (
          <div key={d.date} className="flex h-full min-w-0 flex-1 items-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1}>
            <div className={`w-full rounded-t-[4px] transition-opacity ${hover === null || hover === i ? 'bg-brand-500' : 'bg-brand-500 opacity-40'}`} style={{ height: `${d.value === 0 ? 0 : Math.max(4, (d.value / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>{daily[0]?.date.slice(5)}</span>
        <span>max {number.format(max)}</span>
        <span>{daily.at(-1)?.date.slice(5)}</span>
      </div>
      {active ? (
        <div className="pointer-events-none absolute -top-2 right-0 rounded-lg bg-slate-900 px-2 py-1 text-xs text-white shadow" role="status">
          {active.date}: <strong>{number.format(active.value)}</strong>
        </div>
      ) : null}
    </div>
  );
}

function MetricTable({ view }: { view: GooglePerformanceView }) {
  const dates = view.metrics[0]?.daily.map((d) => d.date) ?? [];
  return (
    <Card title="Daily figures">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-slate-500">
              <th className="py-2 pr-3">Date</th>
              {view.metrics.map((m) => (
                <th key={m.metric} className="py-2 pr-3 text-right">
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dates.map((date) => (
              <tr key={date} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-1.5 pr-3">{date}</td>
                {view.metrics.map((m) => (
                  <td key={m.metric} className="py-1.5 pr-3 text-right tabular-nums">
                    {number.format(m.daily.find((d) => d.date === date)?.value ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function MonthlyTable({ view }: { view: GooglePerformanceView }) {
  const metrics = view.metrics.map((m) => m.metric);
  return (
    <Card title="Monthly totals">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-slate-500">
              <th className="py-2 pr-3">Month</th>
              {metrics.map((m) => (
                <th key={m} className="py-2 pr-3 text-right">
                  {GOOGLE_DAILY_METRIC_LABELS[m]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.monthly.map((row) => (
              <tr key={row.month} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-1.5 pr-3">{new Date(`${row.month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</td>
                {metrics.map((m: GoogleDailyMetric) => (
                  <td key={m} className="py-1.5 pr-3 text-right tabular-nums">
                    {number.format(row.values[m] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ───────────── Notifications ─────────────

export function GoogleNotificationsView() {
  return (
    <GoogleFrame title="Notifications" description="What Google told CloudMyHotel about your Business Profile." needsMapping={false}>
      {(ctx) => <Notifications canManage={ctx.canManage} onRead={ctx.reloadStatus} />}
    </GoogleFrame>
  );
}

function Notifications({ canManage, onRead }: { canManage: boolean; onRead: () => void }) {
  const notify = useNotify();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [unread, setUnread] = useState(false);
  const list = useApiQuery<Paginated<GoogleNotificationRow>>('/google-business/notifications', { page, pageSize, unread: unread ? 'true' : undefined });
  const markRead = async (path: string) => {
    try {
      await apiRequest('POST', path);
      list.reload();
      onRead();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  };
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={unread} onChange={(e) => (setUnread(e.target.checked), setPage(1))} />
          Unread only
        </label>
        <Button variant="secondary" onClick={() => markRead('/google-business/notifications/read-all')}>
          <Icon name="check" className="h-4 w-4" />
          Mark all as read
        </Button>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.data ? <LoadingState /> : null}
      {list.data && list.data.items.length === 0 ? <EmptyState message="No notifications." icon="bell" /> : null}
      {list.data && list.data.items.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Notifications">
          {list.data.items.map((n) => (
            <li key={n.id} className={`ui-card flex flex-wrap items-center justify-between gap-3 p-3 ${n.read ? '' : 'border-l-4 border-l-brand-500'}`}>
              <span className="text-sm">
                <span className={n.read ? 'text-slate-600 dark:text-slate-300' : 'font-semibold text-slate-900 dark:text-white'}>{n.label}</span>
                {n.locationName ? <span className="text-slate-500"> · {n.locationName}</span> : null}
                <span className="block text-xs text-slate-500">{formatWhen(n.createdAt)}</span>
              </span>
              <span className="flex gap-2">
                {n.link ? (
                  <Link href={n.link} className="text-sm font-semibold text-brand-600" onClick={() => (!n.read ? void markRead(`/google-business/notifications/${n.id}/read`) : undefined)}>
                    Open
                  </Link>
                ) : null}
                {!n.read ? (
                  <Button variant="ghost" size="sm" onClick={() => markRead(`/google-business/notifications/${n.id}/read`)}>
                    Mark read
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {list.data && list.data.total > 0 ? <Pagination page={page} pageSize={pageSize} total={list.data.total} onPageChange={setPage} onPageSizeChange={(s) => (setPageSize(s), setPage(1))} /> : null}
      <Preferences canManage={canManage} onSaved={list.reload} />
    </div>
  );
}

function Preferences({ canManage, onSaved }: { canManage: boolean; onSaved: () => void }) {
  const notify = useNotify();
  const prefs = useApiQuery<GoogleNotificationPreferences>('/google-business/notification-preferences');
  const [types, setTypes] = useState<GoogleNotificationType[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!prefs.data) return null;
  const chosen = types ?? prefs.data.types;
  return (
    <Card title="Which notifications to show">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {GOOGLE_NOTIFICATION_TYPES.map((t) => (
          <label key={t} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" disabled={!canManage} checked={chosen.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...chosen, t] : chosen.filter((x) => x !== t))} />
            {GOOGLE_NOTIFICATION_TYPE_LABELS[t]}
          </label>
        ))}
      </div>
      {canManage ? (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            disabled={types === null}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await apiRequest('PUT', '/google-business/notification-preferences', { body: { types: chosen } });
                notify('Notification choices saved.', 'success');
                setTypes(null);
                prefs.reload();
                onSaved();
              } catch (error) {
                notify(errorMessages(error).join(' '), 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Save choices
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
