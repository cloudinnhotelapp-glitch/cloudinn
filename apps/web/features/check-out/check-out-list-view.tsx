// Check-out page of the business app (/check-out): the guests who have checked out at the active location, newest first
// (owner request 2026-11-29: "checkin only checked in list, checkout checked out list"), searchable by guest name,
// reservation, room, GRC, or bill number, and filtered by check-out date (From / To, owner request 2026-12-21), with each stay's bill (total, balance, and a link to it). Guests still in house
// are checked out from the Check-in list or the room board. Past stays are imported and exported here.
'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { CheckedOutStay, Paginated } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { DataTransferButtons } from '@/features/data-transfer/data-transfer-buttons';
import { formatDateTimeIn, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';

// A date box's value once its year is complete (typing a year gives 0002, 0020, … on the way); otherwise no filter.
const wholeDate = (value: string) => (value >= '2000' ? value : '');

// Renders the search, the date filter, and the checked-out list.
export function CheckOutListView() {
  const { info, can } = useBusinessSession();
  const allowed = can('stays.checkInOut');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const stays = useApiQuery<Paginated<CheckedOutStay>>(info && allowed ? '/check-out/checked-out' : null, { search, from: wholeDate(from), to: wholeDate(to), page, pageSize });
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone ?? 'UTC';

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to check-out." />;

  // Applies the search text.
  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(input.trim());
    setPage(1);
  }

  // Applies a From or To date at once and returns to the first page.
  function changeDates(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    setPage(1);
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="ui-page-title">Check-out</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Guests who have checked out. Guests still in house are checked out from the Check-in list.</p>
        </div>
        {/* Past stays: export, and import from another system, for Admins and Managers (owner request 2026-11-19). */}
        {can('data.transfer') && (
          <div className="flex flex-wrap gap-2">
            <DataTransferButtons kind="stays" onImported={stays.reload} />
          </div>
        )}
      </div>

      <div className="ui-list-panel">
        <form onSubmit={apply} role="search" className="flex flex-wrap gap-2">
          <label htmlFor="checked-out-search" className="sr-only">
            Search checked-out guests
          </label>
          <div className="relative flex min-w-0 flex-1 items-center sm:max-w-[320px]">
            <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
            <input id="checked-out-search" className={searchInputClass} placeholder="Guest, room, booking, GRC, or bill" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" className="rounded-full! py-2!">
            Search
          </Button>
          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto" role="group" aria-label="Check-out date">
            <label htmlFor="checked-out-from" className="text-xs font-semibold text-slate-500">
              From
            </label>
            <input id="checked-out-from" type="date" className={`${compactInputClass} min-w-0 flex-1 pr-4!`} max={wholeDate(to) || undefined} value={from} onChange={(e) => changeDates(e.target.value, to)} />
            <label htmlFor="checked-out-to" className="text-xs font-semibold text-slate-500">
              To
            </label>
            <input id="checked-out-to" type="date" className={`${compactInputClass} min-w-0 flex-1 pr-4!`} min={wholeDate(from) || undefined} value={to} onChange={(e) => changeDates(from, e.target.value)} />
            {(from || to) && (
              <Button variant="ghost" size="sm" onClick={() => changeDates('', '')}>
                Clear dates
              </Button>
            )}
          </div>
        </form>

        {stays.error ? <ErrorState error={stays.error} onRetry={stays.reload} /> : null}
        {stays.loading && !stays.data ? <LoadingState /> : null}
        {stays.data && stays.data.items.length === 0 && <EmptyState message={search || wholeDate(from) || wholeDate(to) ? 'No checked-out guests match this search.' : 'No guests have checked out yet.'} />}
        {stays.data && stays.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Checked-out guests">
              <thead>
                <tr>
                  {/* Serial number (owner request 2026-12-22 "add slno to checkin checkout guest table lists"). */}
                  <th className="w-14 text-center">Sl No</th>
                  <th>Checked out</th>
                  <th>Room</th>
                  <th>Guest</th>
                  <th>GRC / Booking no.</th>
                  <th>Bill</th>
                  <th className="text-right">Total</th>
                  <th>Balance</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {stays.data.items.map((stay, index) => {
                  const due = stay.bill ? Number(stay.bill.balance) > 0 : false;
                  // View details after check-out (owner request 2026-12-14 "after checkout view details option to this list"):
                  // the stay's page with the guest, rooms, payments, and bills; and the bill itself when there is one.
                  const actions: RowAction[] = [{ label: 'View details', icon: 'eye', tone: 'blue', href: `/reservations/${stay.reservationId}` }];
                  if (stay.bill) actions.push({ label: 'View bill', icon: 'receipt', tone: 'emerald', href: `/bills/${stay.bill.id}` });
                  return (
                    <tr key={stay.stayId}>
                      <td className="text-center tabular-nums text-slate-500">{(stays.data!.page - 1) * stays.data!.pageSize + index + 1}</td>
                      <td className="whitespace-nowrap text-sm">
                        {formatDateTimeIn(stay.checkedOutAt, timezone)}
                        <div className="text-xs text-slate-500">In {formatDateTimeIn(stay.checkedInAt, timezone)}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{stay.roomNumber}</div>
                        <div className="text-xs text-slate-500">{stay.roomTypeName}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{stay.guest.fullName}</div>
                        {stay.guest.phone && <div className="text-xs text-slate-500">{stay.guest.phone}</div>}
                      </td>
                      <td className="text-sm">
                        {/* The GRC number; the booking number only for reservations (owner request 2026-11-29: a check-in is known by its GRC number, e.g. 2026-2027/1; the booking number is kept for reservations only). */}
                        <Link href={`/reservations/${stay.reservationId}`} className="font-semibold underline-offset-2 hover:underline">
                          {stay.grcNumber ? `GRC ${stay.grcNumber}` : stay.reservationNumber}
                        </Link>
                        <div className="text-xs text-slate-500">{stay.walkIn ? 'Walk-in' : `Booking ${stay.reservationNumber}`}</div>
                      </td>
                      <td className="text-sm">
                        {stay.bill ? (
                          <Link href={`/bills/${stay.bill.id}`} className="font-semibold underline-offset-2 hover:underline" aria-label={`View bill ${stay.bill.billNumber ?? ''} of room ${stay.roomNumber}`}>
                            {stay.bill.billNumber ?? 'View bill'}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="text-right tabular-nums">{stay.bill ? formatMoney(stay.bill.total, stay.currencyCode) : '—'}</td>
                      <td className="whitespace-nowrap">
                        {stay.bill && (due ? <StatusBadge status="UNPAID" label={`Due ${formatMoney(stay.bill.balance, stay.currencyCode)}`} /> : <StatusBadge status="PAID" label="Paid" />)}
                      </td>
                      <td className="text-right">
                        <RowActions label={`Actions for room ${stay.roomNumber}, ${stay.guest.fullName}`} actions={actions} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {stays.data && (
          <Pagination
            page={stays.data.page}
            pageSize={stays.data.pageSize}
            total={stays.data.total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>
    </section>
  );
}
