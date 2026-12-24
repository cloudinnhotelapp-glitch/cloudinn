// Conference Hall page of the business app (/conference-hall, owner request 2026-11-27): the active location's hall
// bookings as a list (search, hall, status, and date filters; pages) or a day view (each hall's bookings on one day).
// Every front-desk role books, edits, and completes; cancelling is for Admins and Managers. The API checks again.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { HALL_BOOKING_STATUS_LABELS, HALL_BOOKING_STATUSES, HALL_RATE_TYPE_LABELS, type ConferenceHallView, type HallBookingList, type HallBookingView, formatClock } from '@hms/shared';
import { DateRangeField } from '@/components/ui/date-range-field';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { addDays, formatDay, hotelToday } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { CancelHallBookingDialog, CompleteHallBookingDialog } from './hall-booking-dialogs';

// Link style of the primary "New booking" action.
const PRIMARY_LINK = 'inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-brand-600';

// Loads the halls and renders the List / Day view switch.
export function HallBookingsView() {
  const { info, can } = useBusinessSession();
  const allowed = can('reservations.manage');
  const [view, setView] = useState<'list' | 'day'>('list');
  const halls = useApiQuery<ConferenceHallView[]>(allowed ? '/conference-halls' : null);
  const [completing, setCompleting] = useState<HallBookingView | null>(null);
  const [cancelling, setCancelling] = useState<HallBookingView | null>(null);
  const [version, setVersion] = useState(0);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to conference hall bookings." />;
  const timezone = info.locations.find((l) => l.id === info.activeLocationId)?.timezone;
  const today = hotelToday(timezone);
  const noHalls = halls.data && halls.data.length === 0;

  // The row actions a booking offers (each only when its status and the role allow).
  const actions = (b: HallBookingView): RowAction[] => [
    { label: 'View booking', icon: 'eye', tone: 'blue', href: `/conference-hall/${b.id}` },
    ...(b.status === 'CONFIRMED'
      ? ([
          { label: 'Edit booking', icon: 'edit', tone: 'emerald', href: `/conference-hall/${b.id}/edit` },
          { label: 'Mark completed', icon: 'checkCircle', tone: 'emerald', onSelect: () => setCompleting(b) },
          ...(can('reservations.cancel') ? ([{ label: 'Cancel booking', icon: 'close', tone: 'red', onSelect: () => setCancelling(b) }] satisfies RowAction[]) : []),
        ] satisfies RowAction[])
      : []),
  ];
  const changed = () => setVersion((value) => value + 1);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="ui-page-title">Conference Hall</h1>
        {!noHalls && (
          <Link href="/conference-hall/new" className={PRIMARY_LINK}>
            <Icon name="plus" className="h-5 w-5" />
            New booking
          </Link>
        )}
      </div>
      {halls.error ? <ErrorState error={halls.error} onRetry={halls.reload} /> : null}
      {noHalls ? (
        <EmptyState
          message={
            can('conferenceHalls.manage')
              ? 'No conference halls yet. Add your halls in Settings → Property Setup → Conference Halls, then book them here.'
              : 'No conference halls yet. An Admin or Manager adds them in Settings → Property Setup.'
          }
        />
      ) : (
        <>
          <nav aria-label="Conference hall views" className="flex flex-wrap items-center gap-2">
            <button type="button" className="ui-filter-pill" aria-current={view === 'list' ? 'page' : undefined} onClick={() => setView('list')}>
              Bookings list
            </button>
            <button type="button" className="ui-filter-pill" aria-current={view === 'day' ? 'page' : undefined} onClick={() => setView('day')}>
              Day view
            </button>
          </nav>
          {view === 'list' ? (
            <BookingsList key={version} halls={halls.data ?? []} today={today} actions={actions} />
          ) : (
            <DayView key={version} halls={halls.data ?? []} today={today} actions={actions} />
          )}
        </>
      )}
      <CompleteHallBookingDialog booking={completing} onClose={() => setCompleting(null)} onDone={changed} />
      <CancelHallBookingDialog booking={cancelling} onClose={() => setCancelling(null)} onDone={changed} />
    </section>
  );
}

// Props shared by the two views.
interface ViewProps {
  halls: ConferenceHallView[];
  today: string;
  actions: (b: HallBookingView) => RowAction[];
}

// The filtered list, paged in the browser. Starts with today onward.
function BookingsList({ halls, today, actions }: ViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [hallId, setHallId] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const bookings = useApiQuery<HallBookingList>('/conference-hall-bookings', { search, hallId, status, from, to });
  const items = bookings.data?.items ?? [];
  const lastPage = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, lastPage);
  const paged = items.slice((current - 1) * pageSize, current * pageSize);
  const filter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };
  // Only cancelled bookings without a payment can be deleted; the others are bills or still ahead.
  const { can } = useBusinessSession();
  const bulkDelete: BulkDelete | undefined = can('reservations.cancel')
    ? {
        kind: ['cancelled booking', 'cancelled bookings'],
        rows: paged.filter((b) => b.status === 'CANCELLED' && Number(b.paidAmount) === 0).map((b) => ({ id: b.id, name: `${b.bookingNumber} · ${b.guestName}`, path: `/conference-hall-bookings/${b.id}` })),
        description: 'The cancelled booking is deleted. This cannot be undone.',
        onDeleted: bookings.reload,
      }
    : undefined;
  const rowDelete = useRowDelete(bulkDelete);
  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  return (
    <div className="ui-list-panel">
      <div className="flex flex-wrap items-center gap-2">
        <form onSubmit={applySearch} role="search" className="flex min-w-[16rem] flex-1 gap-2">
          <label htmlFor="hall-booking-search" className="sr-only">
            Search hall bookings
          </label>
          <div className="relative flex min-w-0 flex-1 items-center sm:max-w-[280px]">
            <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
            <input id="hall-booking-search" className={searchInputClass} placeholder="Number, guest, company, or phone" maxLength={100} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" className="rounded-full! py-2!">
            Search
          </Button>
        </form>
        <div className="w-full sm:w-44">
          <label htmlFor="hall-booking-hall" className="sr-only">
            Hall
          </label>
          <select id="hall-booking-hall" className={`${compactInputClass} w-full`} value={hallId} onChange={(e) => filter(setHallId)(e.target.value)}>
            <option value="">All halls</option>
            {halls.map((hall) => (
              <option key={hall.id} value={hall.id}>
                {hall.name}
              </option>
            ))}
          </select>
        </div>
        <div className="w-full sm:w-40">
          <label htmlFor="hall-booking-status" className="sr-only">
            Status
          </label>
          <select id="hall-booking-status" className={`${compactInputClass} w-full`} value={status} onChange={(e) => filter(setStatus)(e.target.value)}>
            <option value="">All statuses</option>
            {HALL_BOOKING_STATUSES.map((value) => (
              <option key={value} value={value}>
                {HALL_BOOKING_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          {/* One date range field (owner request 2026-12-23; separate From / To dates before). */}
          <DateRangeField
            idBase="hall-booking"
            label="Dates"
            inlineLabel
            value={{ from, to }}
            onChange={(range) => {
              setFrom(range.from);
              setTo(range.to);
              setPage(1);
            }}
            clearable
            align="end"
            className="w-full sm:w-auto"
            buttonClassName="flex-1 sm:w-[16rem] sm:flex-none"
          />
        </div>
      </div>

      {bookings.error ? <ErrorState error={bookings.error} onRetry={bookings.reload} /> : null}
      {bookings.loading && !bookings.data ? <LoadingState /> : null}
      {bookings.data && items.length === 0 && <EmptyState message={search || hallId || status || to || from !== today ? 'No hall bookings match these filters.' : 'No hall bookings from today onward.'} />}
      {bookings.data?.truncated && <p className="m-0 text-xs text-amber-700">Only the first 500 bookings are shown. Narrow the dates to see the rest.</p>}
      {paged.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable bulkDelete={bulkDelete}>
            <thead>
              <tr>
                <th>Booking</th>
                <th>Date and time</th>
                <th>Hall</th>
                <th>Guest</th>
                <th>Attendees</th>
                <th>Total</th>
                <th>Paid / Balance</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((b) => (
                <tr key={b.id} data-testid="hall-booking-row">
                  <td>
                    <Link href={`/conference-hall/${b.id}`} className="whitespace-nowrap font-semibold text-brand-600 no-underline hover:underline dark:text-brand-300">
                      {b.bookingNumber}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap">
                    {formatDay(b.date)}
                    <span className="block text-xs text-slate-500">
                      {formatClock(b.startTime)}–{formatClock(b.endTime)} · {HALL_RATE_TYPE_LABELS[b.rateType]}
                    </span>
                  </td>
                  <td>{b.hallName}</td>
                  <td>
                    <span className="font-medium">{b.guestName}</span>
                    <span className="block text-xs text-slate-500">{[b.companyName, b.phone].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className="tabular-nums">{b.attendees}</td>
                  <td className="tabular-nums">{b.total}</td>
                  <td className="tabular-nums whitespace-nowrap">
                    {b.paidAmount}
                    <span className="block text-xs text-slate-500">Balance {b.balance}</span>
                  </td>
                  <td>
                    <StatusBadge status={b.status} label={HALL_BOOKING_STATUS_LABELS[b.status]} />
                  </td>
                  <td className="text-right">
                    <RowActions label={`Actions for booking ${b.bookingNumber}`} actions={[...actions(b), ...rowDelete.actions(b.id)]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      {rowDelete.dialog}
      <Pagination page={current} pageSize={pageSize} total={items.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
    </div>
  );
}

// One day, with a card per active hall (and any inactive hall that has bookings that day) listing its bookings by time.
function DayView({ halls, today, actions }: ViewProps) {
  const router = useRouter();
  const [day, setDay] = useState(today);
  const bookings = useApiQuery<HallBookingList>('/conference-hall-bookings', { from: day, to: day });
  const byHall = useMemo(() => {
    const map = new Map<string, HallBookingView[]>();
    for (const b of bookings.data?.items ?? []) map.set(b.hallId, [...(map.get(b.hallId) ?? []), b]);
    return map;
  }, [bookings.data]);
  const shown = halls.filter((hall) => hall.isActive || byHall.has(hall.id));

  return (
    <div className="ui-list-panel">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>
          <Icon name="chevronLeft" className="h-5 w-5" />
        </Button>
        <label htmlFor="hall-day" className="sr-only">
          Day
        </label>
        <input id="hall-day" type="date" className={`${compactInputClass} w-44 pr-4!`} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <Button variant="secondary" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>
          <Icon name="chevronRight" className="h-5 w-5" />
        </Button>
        {day !== today && (
          <Button variant="secondary" onClick={() => setDay(today)}>
            Today
          </Button>
        )}
        <span className="ml-auto text-sm font-semibold text-slate-600 dark:text-slate-300">{formatDay(day)}</span>
      </div>
      {bookings.error ? <ErrorState error={bookings.error} onRetry={bookings.reload} /> : null}
      {bookings.loading && !bookings.data ? <LoadingState /> : null}
      {bookings.data && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((hall) => {
            const list = byHall.get(hall.id) ?? [];
            return (
              <section key={hall.id} aria-label={`${hall.name} on ${day}`} data-testid="hall-day-card" className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="m-0 text-sm font-bold text-slate-800 dark:text-white">{hall.name}</h2>
                  <span className="text-xs text-slate-500">{hall.capacity} seats</span>
                </div>
                {list.length === 0 ? (
                  <p className="m-0 text-sm text-slate-500">Free all day.</p>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {list.map((b) => (
                      <li key={b.id} className={`flex items-start gap-2 rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800 ${b.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                        <button type="button" className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left" onClick={() => router.push(`/conference-hall/${b.id}`)}>
                          <span className="block font-semibold tabular-nums text-slate-800 dark:text-white">
                            {formatClock(b.startTime)}–{formatClock(b.endTime)}
                          </span>
                          <span className="block truncate text-slate-600 dark:text-slate-300">
                            {b.guestName}
                            {b.companyName ? ` · ${b.companyName}` : ''}
                          </span>
                          <span className="mt-1 inline-block">
                            <StatusBadge status={b.status} label={HALL_BOOKING_STATUS_LABELS[b.status]} />
                          </span>
                        </button>
                        <RowActions label={`Actions for booking ${b.bookingNumber}`} actions={actions(b)} />
                      </li>
                    ))}
                  </ul>
                )}
                {hall.isActive && day >= today && (
                  <Link href={`/conference-hall/new?hallId=${hall.id}&date=${day}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 no-underline hover:underline dark:text-brand-300">
                    <Icon name="plus" className="h-[18px] w-[18px]" />
                    Book {hall.name}
                  </Link>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
