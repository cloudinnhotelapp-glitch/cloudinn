// Dashboard of the Classic Theme (owner request 2026-11-20): a practical front-desk screen that answers "what do I need
// to do right now?". The room status list first, then today's operations as plain numbers, then today's arrivals and
// departures as compact tables with the action for each guest. Everything comes from the existing APIs and links into the existing
// workflows; nothing here changes what a user may do (each section is shown only with its permission, as in Modern).
'use client';

import Link from 'next/link';
import type { BusinessDashboard, CheckInArrival, InHouseStay } from '@hms/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatDay, formatGuests, hotelToday } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { useT } from '@/lib/i18n/language';
import { useBusinessSession } from './business-session';
import { RoomStatusBoardView } from './room-status-board-view';
import { formatClock } from '@hms/shared';

// Classes of the small action links in the tables.
const ACTION = 'ui-btn ui-btn-primary inline-flex items-center rounded bg-brand-500 px-3 py-1 text-xs font-semibold text-white no-underline hover:bg-brand-600';

// The Classic dashboard.
export function ClassicDashboard() {
  const { info, can } = useBusinessSession();
  const t = useT();
  const location = info?.locations.find((l) => l.id === info.activeLocationId);
  const today = hotelToday(location?.timezone);
  return (
    // data-dashboard: the Classic Theme refresh of 2026-12-09 leaves the dashboards as they are (owner: "dont change dashboard style").
    <div data-dashboard className="classic-dashboard flex flex-col gap-5">
      {/* The rooms first (owner request 2026-11-24), then Today's Operations, then arrivals and departures. The room board
          brings the page title with Refresh beside it; it has no "Room Status" heading of its own (owner request 2026-12-18). */}
      {can('roomStatus.view') ? (
        <RoomStatusBoardView idPrefix="classic-board" />
      ) : (
        <div>
          <h1 className="ui-page-title">{t('Dashboard')}</h1>
          <p className="m-0 text-sm text-slate-600">
            {location ? `${location.name} · ` : ''}
            {t('Today: {date}', { date: formatDay(today) })}
          </p>
        </div>
      )}
      <TodaysOperations />
      {can('stays.checkInOut') && (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <TodaysArrivals today={today} />
          <TodaysDepartures />
        </div>
      )}
    </div>
  );
}

// Today's counts as one row of plain figures; the room figures link to the Room Status list filtered by that status.
function TodaysOperations() {
  const { can, hasFeature } = useBusinessSession();
  const t = useT();
  const { data, error, loading, reload } = useApiQuery<BusinessDashboard>('/dashboard');
  const figures: { label: string; value: number | undefined; href?: string }[] = [
    { label: t('Arrivals'), value: data?.arrivalsToday, href: can('stays.checkInOut') ? '/check-in' : undefined },
    { label: t('Departures'), value: data?.departuresToday, href: can('stays.checkInOut') ? '/walk-ins' : undefined },
    { label: t('Occupied'), value: data?.rooms.occupied, href: can('roomStatus.view') ? '/room-status?status=OCCUPIED' : undefined },
    { label: t('Available'), value: data?.rooms.available, href: can('roomStatus.view') ? '/room-status?status=AVAILABLE' : undefined },
    { label: t('Needs cleaning'), value: data?.rooms.needsCleaning, href: can('roomStatus.view') ? '/room-status?status=NEEDS_CLEANING' : undefined },
    { label: t('Maintenance'), value: data?.rooms.outOfService, href: can('roomStatus.view') ? '/room-status?status=OUT_OF_SERVICE' : undefined },
    ...(hasFeature('housekeeping') ? [{ label: t('Housekeeping tasks'), value: data?.pendingHousekeepingTasks, href: can('housekeeping.manage') ? '/housekeeping' : undefined }] : []),
    { label: t('Current reservations'), value: data?.currentReservations, href: can('reservations.manage') ? '/reservations' : undefined },
  ];
  return (
    <section aria-labelledby="classic-operations" className="ui-card">
      <h2 id="classic-operations" className="classic-panel-head ui-section-title m-0 border-b border-slate-200 px-4 py-2.5">
        {t("Today's Operations")}
      </h2>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && (
        <dl className={`m-0 grid grid-cols-2 sm:grid-cols-4 ${figures.length === 8 ? 'xl:grid-cols-8' : 'xl:grid-cols-7'}`} aria-label="Today's operations">
          {figures.map((figure) => (
            <div key={figure.label} className="border-b border-r border-slate-200 px-4 py-3 last:border-r-0">
              <dt className="text-xs font-semibold text-slate-600">{figure.label}</dt>
              <dd className="m-0 mt-0.5 text-2xl font-bold tabular-nums text-slate-900">
                {figure.href ? (
                  <Link href={figure.href} className="text-slate-900 no-underline hover:underline" aria-label={`${figure.label}: ${figure.value ?? 0}`}>
                    {figure.value ?? 0}
                  </Link>
                ) : (
                  (figure.value ?? 0)
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

// Guests due to arrive today (and late arrivals still within their stay), with Check in.
function TodaysArrivals({ today }: { today: string }) {
  const t = useT();
  const arrivals = useApiQuery<CheckInArrival[]>('/check-in/arrivals');
  return (
    <section aria-labelledby="classic-arrivals" className="ui-card">
      <div className="classic-panel-head flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
        <h2 id="classic-arrivals" className="ui-section-title m-0">
          {t("Today's Arrivals")}
        </h2>
        <Link href="/check-in" className="text-sm font-semibold">
          {t('All arrivals')}
        </Link>
      </div>
      {arrivals.error ? <ErrorState error={arrivals.error} onRetry={arrivals.reload} /> : null}
      {arrivals.loading && !arrivals.data ? <LoadingState /> : null}
      {arrivals.data && arrivals.data.length === 0 && <EmptyState message={t('No arrivals are expected today.')} />}
      {arrivals.data && arrivals.data.length > 0 && (
        <div className="ui-table-wrap rounded-none border-0">
          <table className="ui-table" aria-label="Today's arrivals">
            <thead>
              <tr>
                <th>{t('Guest')}</th>
                <th>{t('Room')}</th>
                <th>{t('Arrival')}</th>
                <th>{t('Guests')}</th>
                <th>{t('Status')}</th>
                <th className="text-end">{t('Action')}</th>
              </tr>
            </thead>
            <tbody>
              {arrivals.data.map((a) => {
                const late = a.checkInDate < today;
                return (
                  <tr key={a.id}>
                    <td>
                      {a.guest.fullName}
                      <span className="block text-xs font-normal text-slate-500">{a.reservationNumber}</span>
                    </td>
                    <td>{a.rooms.map((r) => r.roomNumber).join(', ') || '—'}</td>
                    <td>{late ? formatDay(a.checkInDate) : (a.checkInTime ?? t('Today'))}</td>
                    <td>{formatGuests(a.adults, a.children)}</td>
                    <td>{late ? <span className="font-semibold text-red-700">{t('Late')}</span> : t('Expected')}</td>
                    <td className="text-end">
                      <Link href={`/check-in/reservations/${a.id}`} className={ACTION} aria-label={`Check in ${a.guest.fullName}`}>
                        {t('Check In')}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Guests due to leave today or overdue, with Check out.
function TodaysDepartures() {
  const t = useT();
  const stays = useApiQuery<InHouseStay[]>('/check-out/stays');
  const due = stays.data?.filter((s) => s.dueToday || s.overdue) ?? [];
  return (
    <section aria-labelledby="classic-departures" className="ui-card">
      <div className="classic-panel-head flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
        <h2 id="classic-departures" className="ui-section-title m-0">
          {t("Today's Departures")}
        </h2>
        <Link href="/walk-ins" className="text-sm font-semibold">
          {t('All guests in house')}
        </Link>
      </div>
      {stays.error ? <ErrorState error={stays.error} onRetry={stays.reload} /> : null}
      {stays.loading && !stays.data ? <LoadingState /> : null}
      {stays.data && due.length === 0 && <EmptyState message={t('No departures are due today.')} />}
      {due.length > 0 && (
        <div className="ui-table-wrap rounded-none border-0">
          <table className="ui-table" aria-label="Today's departures">
            <thead>
              <tr>
                <th>{t('Guest')}</th>
                <th>{t('Room')}</th>
                <th>{t('Check-out')}</th>
                <th>{t('Status')}</th>
                <th className="text-end">{t('Action')}</th>
              </tr>
            </thead>
            <tbody>
              {due.map((s) => (
                <tr key={s.stayId}>
                  <td>
                    {s.guest.fullName}
                    <span className="block text-xs font-normal text-slate-500">{s.walkIn && s.grcNumber ? `GRC ${s.grcNumber}` : s.reservationNumber}</span>
                  </td>
                  <td>{s.roomNumber}</td>
                  <td>
                    {s.overdue ? `${formatDay(s.expectedCheckOutDate)}, ` : ''}
                    {formatClock(s.expectedCheckOutTime)}
                  </td>
                  <td>{s.overdue ? <span className="font-semibold text-red-700">{t('Overdue')}</span> : t('Due today')}</td>
                  <td className="text-end">
                    <Link href={`/check-out/stays/${s.stayId}`} className={ACTION} aria-label={`Check out room ${s.roomNumber}`}>
                      {t('Check Out')}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
