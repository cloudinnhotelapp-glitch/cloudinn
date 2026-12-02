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
import { useBusinessSession } from './business-session';
import { RoomStatusBoardView } from './room-status-board-view';

// Classes of the small action links in the tables.
const ACTION = 'ui-btn ui-btn-primary inline-flex items-center rounded bg-brand-500 px-3 py-1 text-xs font-semibold text-white no-underline hover:bg-brand-600';

// The Classic dashboard.
export function ClassicDashboard() {
  const { info, can } = useBusinessSession();
  const location = info?.locations.find((l) => l.id === info.activeLocationId);
  const today = hotelToday(location?.timezone);
  return (
    <div className="classic-dashboard flex flex-col gap-5">
      <div>
        <h1 className="ui-page-title">Dashboard</h1>
        <p className="m-0 text-sm text-slate-600">
          {location ? `${location.name} · ` : ''}Today: {formatDay(today)}
        </p>
      </div>
      {/* Room Status first (owner request 2026-11-24), then Today's Operations, then arrivals and departures. */}
      {can('roomStatus.view') && <RoomStatusBoardView title="Room Status" idPrefix="classic-board" embedded />}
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
  const { can } = useBusinessSession();
  const { data, error, loading, reload } = useApiQuery<BusinessDashboard>('/dashboard');
  const figures: { label: string; value: number | undefined; href?: string }[] = [
    { label: 'Arrivals', value: data?.arrivalsToday, href: can('stays.checkInOut') ? '/check-in' : undefined },
    { label: 'Departures', value: data?.departuresToday, href: can('stays.checkInOut') ? '/walk-ins' : undefined },
    { label: 'Occupied', value: data?.rooms.occupied, href: can('roomStatus.view') ? '/room-status?status=OCCUPIED' : undefined },
    { label: 'Available', value: data?.rooms.available, href: can('roomStatus.view') ? '/room-status?status=AVAILABLE' : undefined },
    { label: 'Needs cleaning', value: data?.rooms.needsCleaning, href: can('roomStatus.view') ? '/room-status?status=NEEDS_CLEANING' : undefined },
    { label: 'Out of service', value: data?.rooms.outOfService, href: can('roomStatus.view') ? '/room-status?status=OUT_OF_SERVICE' : undefined },
    { label: 'Housekeeping tasks', value: data?.pendingHousekeepingTasks, href: can('housekeeping.manage') ? '/housekeeping' : undefined },
    { label: 'Current reservations', value: data?.currentReservations, href: can('reservations.manage') ? '/reservations' : undefined },
  ];
  return (
    <section aria-labelledby="classic-operations" className="ui-card">
      <h2 id="classic-operations" className="classic-panel-head ui-section-title m-0 border-b border-slate-200 px-4 py-2.5">
        Today&apos;s Operations
      </h2>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && (
        <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8" aria-label="Today's operations">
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
  const arrivals = useApiQuery<CheckInArrival[]>('/check-in/arrivals');
  return (
    <section aria-labelledby="classic-arrivals" className="ui-card">
      <div className="classic-panel-head flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
        <h2 id="classic-arrivals" className="ui-section-title m-0">
          Today&apos;s Arrivals
        </h2>
        <Link href="/check-in" className="text-sm font-semibold">
          All arrivals
        </Link>
      </div>
      {arrivals.error ? <ErrorState error={arrivals.error} onRetry={arrivals.reload} /> : null}
      {arrivals.loading && !arrivals.data ? <LoadingState /> : null}
      {arrivals.data && arrivals.data.length === 0 && <EmptyState message="No arrivals are expected today." />}
      {arrivals.data && arrivals.data.length > 0 && (
        <div className="ui-table-wrap rounded-none border-0">
          <table className="ui-table" aria-label="Today's arrivals">
            <thead>
              <tr>
                <th>Guest</th>
                <th>Room</th>
                <th>Arrival</th>
                <th>Guests</th>
                <th>Status</th>
                <th className="text-right">Action</th>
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
                    <td>{late ? formatDay(a.checkInDate) : (a.checkInTime ?? 'Today')}</td>
                    <td>{formatGuests(a.adults, a.children)}</td>
                    <td>{late ? <span className="font-semibold text-red-700">Late</span> : 'Expected'}</td>
                    <td className="text-right">
                      <Link href={`/check-in/reservations/${a.id}`} className={ACTION} aria-label={`Check in ${a.guest.fullName}`}>
                        Check In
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
  const stays = useApiQuery<InHouseStay[]>('/check-out/stays');
  const due = stays.data?.filter((s) => s.dueToday || s.overdue) ?? [];
  return (
    <section aria-labelledby="classic-departures" className="ui-card">
      <div className="classic-panel-head flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
        <h2 id="classic-departures" className="ui-section-title m-0">
          Today&apos;s Departures
        </h2>
        <Link href="/walk-ins" className="text-sm font-semibold">
          All guests in house
        </Link>
      </div>
      {stays.error ? <ErrorState error={stays.error} onRetry={stays.reload} /> : null}
      {stays.loading && !stays.data ? <LoadingState /> : null}
      {stays.data && due.length === 0 && <EmptyState message="No departures are due today." />}
      {due.length > 0 && (
        <div className="ui-table-wrap rounded-none border-0">
          <table className="ui-table" aria-label="Today's departures">
            <thead>
              <tr>
                <th>Guest</th>
                <th>Room</th>
                <th>Check-out</th>
                <th>Status</th>
                <th className="text-right">Action</th>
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
                    {s.expectedCheckOutTime}
                  </td>
                  <td>{s.overdue ? <span className="font-semibold text-red-700">Overdue</span> : 'Due today'}</td>
                  <td className="text-right">
                    <Link href={`/check-out/stays/${s.stayId}`} className={ACTION} aria-label={`Check out room ${s.roomNumber}`}>
                      Check Out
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
