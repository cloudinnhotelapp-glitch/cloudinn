// Reservations page of the business app (/reservations: booked reservations only) and the Walk-in Check-ins page
// (/walk-ins: walk-in check-ins only; owner request 2026-11-12), for the active location. A booking leaves the
// Reservations page once its guest checks in (owner request 2026-12-14); the Check-in and Check-out pages list it from then
// on. Search by reservation number, guest name, or phone; filter by status, stay dates, and room type; sort; paginate; and view, edit, record an advance, or
// cancel from the row menu (each offered only when the role and status allow it; the API checks again). No guest ID
// details are shown here.
//
// The walk-in list speaks of stays, not bookings (owner request 2026-11-17, "walkin checkin and reservations are little
// confusing"): a walk-in is saved as a reservation, but its guest is already in the room, so the list shows "Booking no.",
// "Total" and "Paid / Balance" instead of "Reservation", "Estimated total" and "Advance", leaves out the Source column
// (always "Walk-in"), and its row menu offers View stay, Add extra bed, Check out, and Record payment.
//
// For Admins (who delete bookings), the status filter's "Archived" shows the location's deleted bookings with "Delete
// permanently" (owner request 2026-11-27).
'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import {
  BOOKING_SOURCE_LABELS,
  GROUP_TYPE_LABELS,
  RESERVATION_STATUS_LABELS,
  RESERVATION_STATUSES,
  type Paginated,
  type ReservationListItem,
  type RoomTypeDetail,
  formatClock,
} from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { DateRangeField } from '@/components/ui/date-range-field';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { DataTransferButtons } from '@/features/data-transfer/data-transfer-buttons';
import { useApiQuery } from '@/hooks/use-api-query';
import { ArchivedTable } from '@/features/archive/archived-list-view';
import { advanceBadge, formatDay, formatGuests, formatMoney, nightsBetween } from './reservation-format';
import { AddExtraBedsDialog, extraBedsAddedMessage, type ExtraBedTarget } from './add-extra-beds-dialog';
import { ShiftRoomDialog, type ShiftRoomTarget } from './shift-room-dialog';
import { CancelReservationDialog, DELETE_BOOKINGS_NOTE, DeleteBookingDialog, PaymentDialog, type DeleteTarget, type ReservationSummary } from './reservation-dialogs';

// Builds the popup summary from a list row.
function summaryFromRow(r: ReservationListItem): ReservationSummary {
  return {
    id: r.id,
    reservationNumber: r.reservationNumber,
    guestName: r.guest.fullName,
    checkInDate: r.checkInDate,
    checkOutDate: r.checkOutDate,
    adults: r.adults,
    children: r.children,
    rooms: r.rooms.map((room) => room.roomNumber),
    total: r.estimate.total,
    paid: r.estimate.paid,
    outstanding: r.estimate.outstanding,
    currencyCode: r.estimate.currencyCode,
  };
}

// What each page shows.
const KINDS = {
  BOOKED: { id: 'reservation', title: 'Reservations', empty: 'No reservations yet. Create the first one to get started.' },
  // The Check-in menu lists the guests checked in now, walk-ins and booked (owner request 2026-11-29: "checkin only checked
  // in list, checkout checked out list"); checked-out stays are on the Check-out page.
  WALK_IN: { id: 'walk-in', title: 'Check-in', empty: 'No guests are checked in right now.' },
} as const;

// The GRC numbers of a booking's checked-in rooms, e.g. "2026-2027/1, 2026-2027/2".
function grcNumbers(r: ReservationListItem): string {
  return r.rooms.flatMap((room) => (room.stay?.grcNumber ? [room.stay.grcNumber] : [])).join(', ');
}

// Loads one page of reservations and renders the toolbar, table, and popups.
export function ReservationsListView({ kind = 'BOOKED' }: { kind?: keyof typeof KINDS }) {
  const page_ = KINDS[kind];
  const notify = useNotify();
  const { info, can } = useBusinessSession();
  const allowed = can('reservations.manage');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [cancelling, setCancelling] = useState<ReservationSummary | null>(null);
  const [paying, setPaying] = useState<ReservationSummary | null>(null);
  const [addingBeds, setAddingBeds] = useState<ExtraBedTarget | null>(null);
  // Moving a guest in house to another room (owner request 2026-11-30).
  const [shifting, setShifting] = useState<ShiftRoomTarget | null>(null);
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone;
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const walkIn = kind === 'WALK_IN';
  const showArchived = status === 'ARCHIVED' && can('reservations.delete');
  // The Check-in page: every checked-in reservation (walk-in or booked) and nothing else.
  const query = walkIn ? { status: 'CHECKED_IN', search, from, to, roomTypeId, sort, page, pageSize } : { kind, search, status, from, to, roomTypeId, sort, page, pageSize };
  const reservations = useApiQuery<Paginated<ReservationListItem>>(allowed && !showArchived ? '/reservations' : null, query);
  const roomTypes = useApiQuery<RoomTypeDetail[]>(allowed ? '/room-types' : null);

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to reservations." />;

  // Applies a filter value and returns to the first page.
  const filter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  // Applies the search text.
  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  const filtered = Boolean(search || status || from || to || roomTypeId);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ui-page-title">{page_.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Export every check-in and import past stays from the old system, for Admins and Managers (owner request 2026-11-19). */}
          {/* The guests in house can be exported from the Check-in list; past stays are imported on the Check-out page (owner request 2026-11-29). */}
          {walkIn && can('data.transfer') && <DataTransferButtons kind="in-house" onImported={reservations.reload} />}
          {/* Export, and import of bookings from an old system, for Admins and Managers (owner request 2026-12-22 "import and export data to these list tables"). */}
          {!walkIn && can('data.transfer') && <DataTransferButtons kind="reservations" onImported={reservations.reload} />}
          <Link href={kind === 'WALK_IN' ? '/check-in/walk-in' : '/room-reservation'} className="ui-transfer-btn inline-flex shrink-0 items-center gap-2 rounded-xl border border-transparent bg-brand-500 px-4 py-2 text-sm leading-5 font-semibold text-white no-underline transition-colors hover:bg-brand-600">
            <Icon name="plus" className="h-5 w-5" />
            {kind === 'WALK_IN' ? 'New check-in' : 'New reservation'}
          </Link>
        </div>
      </div>

      <div className="ui-list-panel">
        {/* Search, status, room type, dates, and sort sit in one line on wide screens (owner request 2026-12-13 "make table
            filters in one line"): the selects are a little narrower, and the search box gives up its width first. */}
        <div className="flex flex-wrap items-center gap-2 min-[1400px]:flex-nowrap" data-testid="list-filters">
          <form onSubmit={applySearch} role="search" className="flex min-w-[14rem] flex-1 gap-2 min-[1400px]:min-w-0">
            <label htmlFor={`${page_.id}-search`} className="sr-only">
              {walkIn ? 'Search checked-in guests' : 'Search reservations'}
            </label>
            <div className="relative flex min-w-0 flex-1 items-center sm:max-w-[280px]">
              <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
              <input
                id={`${page_.id}-search`}
                className={searchInputClass}
                placeholder="Number, guest name, or phone"
                maxLength={100}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" className="rounded-full! py-2!">
              Search
            </Button>
          </form>
          <div className="w-full shrink-0 sm:w-40">
            <label htmlFor={`${page_.id}-status-filter`} className="sr-only">
              Status
            </label>
            <select id={`${page_.id}-status-filter`} className={`${compactInputClass} w-full`} value={status} onChange={(e) => filter(setStatus)(e.target.value)}>
              <option value="">{walkIn ? 'Checked in now' : 'Reserved'}</option>
              {!walkIn &&
                // Checked-in and checked-out bookings are on the Check-in and Check-out pages (owner request 2026-12-14); the default
                // "Reserved" shows confirmed bookings only (owner request 2026-12-22).
                RESERVATION_STATUSES.filter((value) => value !== 'CHECKED_IN' && value !== 'CHECKED_OUT' && value !== 'CONFIRMED').map((value) => (
                  <option key={value} value={value}>
                    {RESERVATION_STATUS_LABELS[value]}
                  </option>
                ))}
              {can('reservations.delete') && <option value="ARCHIVED">Archived</option>}
            </select>
          </div>
          <div className="w-full shrink-0 sm:w-40">
            <label htmlFor={`${page_.id}-room-type-filter`} className="sr-only">
              Room type
            </label>
            <select id={`${page_.id}-room-type-filter`} className={`${compactInputClass} w-full`} value={roomTypeId} onChange={(e) => filter(setRoomTypeId)(e.target.value)}>
              <option value="">All room types</option>
              {roomTypes.data?.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
            {/* One date range field (owner request 2026-12-23; separate From / To dates before). */}
            <DateRangeField
              idBase={page_.id}
              label="Dates"
              inlineLabel
              value={{ from, to }}
              onChange={(range) => {
                setFrom(range.from);
                setTo(range.to);
                setPage(1);
              }}
              clearable
              className="w-full sm:w-auto"
              buttonClassName="flex-1 sm:w-[16rem] sm:flex-none"
            />
          </div>
          <div className="w-full shrink-0 sm:w-40">
            <label htmlFor={`${page_.id}-sort`} className="sr-only">
              Sort by
            </label>
            <select id={`${page_.id}-sort`} className={`${compactInputClass} w-full`} value={sort} onChange={(e) => filter(setSort)(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="checkInAsc">Check-in (soonest)</option>
              <option value="checkInDesc">Check-in (latest)</option>
              <option value="number">{walkIn ? 'Booking number' : 'Reservation number'}</option>
            </select>
          </div>
        </div>

        {reservations.error ? <ErrorState error={reservations.error} onRetry={reservations.reload} /> : null}
        {reservations.loading && !reservations.data ? <LoadingState /> : null}
        {showArchived && <ArchivedTable apiBase="/archived" kind="RESERVATION" search={search} canPurge={can('archive.purge')} />}
        {!showArchived && reservations.data && reservations.data.items.length === 0 && (
          <EmptyState message={filtered ? (walkIn ? 'No checked-in guests match these filters.' : 'No reservations match these filters.') : page_.empty} />
        )}
        {!showArchived && reservations.data && reservations.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              bulkDelete={
                can('reservations.delete')
                  ? {
                      kind: walkIn ? ['booking', 'bookings'] : ['reservation', 'reservations'],
                      rows: reservations.data.items.map((r) => ({ id: r.id, name: `${r.reservationNumber} · ${r.guest.fullName}`, path: `/reservations/${r.id}` })),
                      description: DELETE_BOOKINGS_NOTE,
                      onDeleted: reservations.reload,
                    }
                  : undefined
              }
            >
              <thead>
                <tr>
                  <th>{walkIn ? 'GRC / Booking no.' : 'Reservation'}</th>
                  <th>Guest</th>
                  <th>Rooms</th>
                  <th>Stay</th>
                  <th>Guests</th>
                  <th>Status</th>
                  {!walkIn && <th>Source</th>}
                  <th className="text-right">{walkIn ? 'Total' : 'Estimated total'}</th>
                  <th>{walkIn ? 'Paid / Balance' : 'Advance'}</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reservations.data.items.map((r) => {
                  const summary = summaryFromRow(r);
                  const confirmed = r.status === 'CONFIRMED';
                  // On the Check-in list the stay opens under Check-in (owner question 2026-11-29).
                  const detailHref = walkIn ? `/walk-ins/${r.id}` : `/reservations/${r.id}`;
                  const actions: RowAction[] = [{ label: walkIn ? 'View stay' : 'View reservation', icon: 'eye', tone: 'blue', href: detailHref }];
                  // Walk-ins: extra beds and checkout for each room whose guest is still in it.
                  if (walkIn && can('stays.checkInOut')) {
                    for (const room of r.rooms) {
                      const stay = room.stay;
                      if (stay?.status !== 'IN_HOUSE') continue;
                      const which = r.rooms.length > 1 ? ` (room ${room.roomNumber})` : '';
                      if (room.maxExtraBeds > 0) {
                        actions.push({
                          label: `Add extra bed${which}`,
                          icon: 'bed',
                          tone: 'emerald',
                          onSelect: () => setAddingBeds({ stayId: stay.id, roomNumber: room.roomNumber, extraBeds: stay.extraBeds, maxExtraBeds: room.maxExtraBeds, extraBedRate: stay.extraBedRate, currencyCode: r.estimate.currencyCode }),
                        });
                      }
                      // Shift room (owner request 2026-11-30): the same move as on the Room Dashboard.
                      actions.push({
                        label: `Shift room${which}`,
                        icon: 'swap',
                        tone: 'blue',
                        onSelect: () => setShifting({ stayId: stay.id, roomNumber: room.roomNumber, checkOutDate: r.checkOutDate, currencyCode: r.estimate.currencyCode, timezone }),
                      });
                      actions.push({ label: `Check out${which}`, icon: 'departures', tone: 'amber', href: `/check-out/stays/${stay.id}` });
                    }
                  }
                  if (confirmed) actions.push({ label: 'Edit reservation', icon: 'edit', tone: 'emerald', href: `/reservations/${r.id}/edit` });
                  if ((confirmed || r.status === 'CHECKED_IN') && can('payments.record')) {
                    actions.push({ label: 'Record payment', icon: 'plus', tone: 'purple', onSelect: () => setPaying(summary) });
                  }
                  if (confirmed && can('reservations.cancel')) actions.push({ label: 'Cancel reservation', icon: 'close', tone: 'red', onSelect: () => setCancelling(summary) });
                  // Admins delete a booking from the lists (owner request 2026-11-20).
                  if (can('reservations.delete')) {
                    const target: DeleteTarget = {
                      id: r.id,
                      reservationNumber: r.reservationNumber,
                      guestName: r.guest.fullName,
                      rooms: r.rooms.map((room) => room.roomNumber),
                      inHouse: r.rooms.some((room) => room.stay?.status === 'IN_HOUSE'),
                      walkIn: r.source === 'WALK_IN',
                    };
                    actions.push({ label: target.walkIn ? 'Delete walk-in' : 'Delete reservation', icon: 'trash', tone: 'red', onSelect: () => setDeleting(target) });
                  }
                  const badge = advanceBadge(r.estimate.advanceStatus);
                  return (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">
                        {/* GRC numbers for check-ins; the booking number only for reservations (owner request 2026-11-29: a check-in is known by its GRC number, e.g. 2026-2027/1; the booking number is kept for reservations only). */}
                        <Link href={detailHref} className="font-semibold text-slate-900 underline-offset-2 hover:underline dark:text-white">
                          {walkIn && r.source === 'WALK_IN' ? grcNumbers(r) || r.reservationNumber : r.reservationNumber}
                        </Link>
                        {walkIn && r.source !== 'WALK_IN' && grcNumbers(r) && <div className="text-xs text-slate-500">GRC {grcNumbers(r)}</div>}
                      </td>
                      <td>
                        <div className="font-medium">{r.guest.fullName}</div>
                        <div className="text-xs text-slate-500">{r.guest.phone ?? '—'}</div>
                        {/* Group reservations are marked with the group's name and type (owner request 2026-12-24). */}
                        {r.group && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300 mt-1" data-testid="group-badge" title={`${GROUP_TYPE_LABELS[r.group.type]} group`}>
                            <Icon name="groups" className="h-3.5 w-3.5" />
                            {r.group.name}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="font-medium">{r.rooms.map((room) => room.roomNumber).join(', ')}</div>
                        <div className="text-xs text-slate-500">{[...new Set(r.rooms.map((room) => room.roomTypeName))].join(', ')}</div>
                      </td>
                      <td className="whitespace-nowrap">
                        <div>{formatDay(r.checkInDate)}</div>
                        <div className="text-xs text-slate-500">
                          {r.hourly ? (
                            `${formatClock(r.checkInTime)}–${formatClock(r.checkOutTime)} · ${r.hourly.hours} hours (hourly)`
                          ) : (
                            <>
                              to {formatDay(r.checkOutDate)} · {nightsBetween(r.checkInDate, r.checkOutDate)} night{nightsBetween(r.checkInDate, r.checkOutDate) === 1 ? '' : 's'}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap">{formatGuests(r.adults, r.children)}</td>
                      <td>
                        <StatusBadge status={r.status} label={RESERVATION_STATUS_LABELS[r.status]} />
                      </td>
                      {!walkIn && <td className="whitespace-nowrap">{r.source ? BOOKING_SOURCE_LABELS[r.source] : '—'}</td>}
                      <td className="whitespace-nowrap text-right tabular-nums">
                        {formatMoney(r.estimate.total, r.estimate.currencyCode)}
                        {/* Extra beds and other extras are added to the bill at checkout. */}
                        {walkIn && r.status === 'CHECKED_IN' && <div className="text-xs text-slate-500">Final at checkout</div>}
                      </td>
                      {walkIn ? (
                        <td className="whitespace-nowrap tabular-nums">
                          <div>{formatMoney(r.estimate.paid, r.estimate.currencyCode)} paid</div>
                          <div className={`text-xs ${Number(r.estimate.outstanding) > 0 ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-500'}`}>
                            Balance {formatMoney(r.estimate.outstanding, r.estimate.currencyCode)}
                          </div>
                        </td>
                      ) : (
                        <td className="whitespace-nowrap">
                          <StatusBadge status={badge.status} label={badge.label} />
                          {r.estimate.advanceStatus !== 'NONE' && (
                            <div className="mt-1 text-xs tabular-nums text-slate-500">{formatMoney(r.estimate.paid, r.estimate.currencyCode)}</div>
                          )}
                        </td>
                      )}
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {/* Check out each room whose guest is still in it, straight from the Check-in list (owner request 2026-11-29). */}
                          {walkIn &&
                            can('stays.checkInOut') &&
                            r.rooms
                              .filter((room) => room.stay?.status === 'IN_HOUSE')
                              .map((room) => (
                                <Link
                                  key={room.stay!.id}
                                  href={`/check-out/stays/${room.stay!.id}`}
                                  aria-label={`Check out room ${room.roomNumber}`}
                                  className="whitespace-nowrap rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-amber-600"
                                >
                                  Check out{r.rooms.length > 1 ? ` ${room.roomNumber}` : ''}
                                </Link>
                              ))}
                          <RowActions label={r.source === 'WALK_IN' ? `Actions for walk-in ${r.reservationNumber}` : `Actions for reservation ${r.reservationNumber}`} actions={actions} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </div>
        )}
        {!showArchived && reservations.data && (
          <Pagination
            page={reservations.data.page}
            pageSize={reservations.data.pageSize}
            total={reservations.data.total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>

      <CancelReservationDialog
        summary={cancelling}
        onClose={() => setCancelling(null)}
        onDone={(r) => {
          notify(`Reservation ${r.reservationNumber} cancelled.`);
          reservations.reload();
        }}
      />
      <DeleteBookingDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        onDone={(t) => {
          notify(`${t.walkIn ? 'Walk-in' : 'Reservation'} ${t.reservationNumber} deleted.`);
          reservations.reload();
        }}
      />
      <AddExtraBedsDialog
        target={addingBeds}
        onClose={() => setAddingBeds(null)}
        onDone={(result) => {
          notify(extraBedsAddedMessage(result));
          reservations.reload();
        }}
      />
      <ShiftRoomDialog
        target={shifting}
        onClose={() => setShifting(null)}
        onDone={(result) => {
          notify(`Guest moved from room ${result.fromRoomNumber} to room ${result.toRoomNumber}. The new price applies from tonight.`);
          reservations.reload();
        }}
      />
      <PaymentDialog
        summary={paying}
        onClose={() => setPaying(null)}
        onDone={(r) => {
          notify(`Payment recorded for ${r.reservationNumber}.`);
          reservations.reload();
        }}
      />
    </section>
  );
}
