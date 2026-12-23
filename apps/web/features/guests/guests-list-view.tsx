// Guests page of the business app (/guests): search by name, email, phone, or ID number; filter by ID type; sort; page
// through the list; and open or edit a guest from the row menu. There is no Add button here (owner decision): new guests
// are added where they arrive (walk-in and reservation check-in, the reservation form). Guests belong to the business,
// so every location of the business sees the same list. Each guest shows a round picture with the initials, the phone, and
// "ID pending" while no ID is recorded or uploaded, the number of bookings, and what was paid for them; Admins and Managers
// can delete guests (owner requests 2026-12-21). ID numbers are masked here (the full number is on the guest page).
'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { GUEST_DOCUMENT_TYPE_LABELS, GUEST_DOCUMENT_TYPES, type GuestDetail, type GuestListItem, type Paginated } from '@hms/shared';
import { Avatar } from '@/components/ui/avatar';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { RowIconActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { DataTransferButtons } from '@/features/data-transfer/data-transfer-buttons';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { GuestFormDialog } from './guest-form-dialog';

// Loads one page of guests with the chosen filters and renders the toolbar, table, and popups.
export function GuestsListView() {
  const notify = useNotify();
  const { info, can } = useBusinessSession();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [idType, setIdType] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [editing, setEditing] = useState<GuestDetail | null>(null);
  const allowed = can('guests.manage');
  const guests = useApiQuery<Paginated<GuestListItem>>(allowed ? '/guests' : null, { search, idDocumentType: idType, sort, page, pageSize });

  const bulkDelete: BulkDelete | undefined = can('guests.delete')
    ? {
        kind: ['guest', 'guests'],
        rows: (guests.data?.items ?? []).map((guest) => ({ id: guest.id, name: guest.fullName, path: `/guests/${guest.id}` })),
        check: 'deletion-check',
        onDeleted: guests.reload,
      }
    : undefined;
  const rowDelete = useRowDelete(bulkDelete);

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to guests." />;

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

  // Loads the full guest, then opens the edit popup.
  async function openEdit(id: string) {
    setEditing(await apiRequest<GuestDetail>('GET', `/guests/${id}`));
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ui-page-title">Guests</h1>
        </div>
        {/* Export and Import (CSV, including old data) for Admins and Managers (owner request 2026-11-19). */}
        {can('data.transfer') && (
          <div className="flex flex-wrap gap-2">
            <DataTransferButtons kind="guests" onImported={guests.reload} />
          </div>
        )}
      </div>

      <div className="ui-list-panel">
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={applySearch} role="search" className="flex min-w-[16rem] flex-1 gap-2">
            <label htmlFor="guest-search" className="sr-only">
              Search guests
            </label>
            <div className="relative flex min-w-0 flex-1 items-center sm:max-w-[280px]">
              <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
              <input
                id="guest-search"
                className={searchInputClass}
                placeholder="Name, email, phone, ID or GRC number"
                maxLength={100}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" className="rounded-full! py-2!">
              Search
            </Button>
          </form>
          <div className="w-full sm:w-44">
            <label htmlFor="guest-id-type-filter" className="sr-only">
              ID type
            </label>
            <select id="guest-id-type-filter" className={`${compactInputClass} w-full`} value={idType} onChange={(e) => filter(setIdType)(e.target.value)}>
              <option value="">All ID types</option>
              {GUEST_DOCUMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {GUEST_DOCUMENT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-40">
            <label htmlFor="guest-sort" className="sr-only">
              Sort by
            </label>
            <select id="guest-sort" className={`${compactInputClass} w-full`} value={sort} onChange={(e) => filter(setSort)(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        </div>

        {guests.error ? <ErrorState error={guests.error} onRetry={guests.reload} /> : null}
        {guests.loading && !guests.data ? <LoadingState /> : null}
        {guests.data && guests.data.items.length === 0 && (
          <EmptyState message={search || idType ? 'No guests match these filters.' : 'No guests yet. Add the first guest to get started.'} />
        )}
        {guests.data && guests.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable bulkDelete={bulkDelete}>
              <thead>
                <tr>
                  {/* Serial number (owner request 2026-12-22 "add slno to checkin checkout guest table lists"). */}
                  <th className="w-14 text-center">Sl No</th>
                  <th>Guest</th>
                  <th>GRC No</th>
                  <th>Email</th>
                  <th>City / Country</th>
                  <th>ID document</th>
                  <th className="text-center">Total bookings</th>
                  <th className="text-right">Total paid</th>
                  <th>Added</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {guests.data.items.map((guest, index) => (
                  <tr key={guest.id}>
                    <td className="text-center tabular-nums text-slate-500">{(guests.data!.page - 1) * guests.data!.pageSize + index + 1}</td>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={guest.fullName} size="lg" />
                        <div className="min-w-0">
                          <Link href={`/guests/${guest.id}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline dark:text-white">
                            {guest.fullName}
                          </Link>
                          {guest.phone && <div className="whitespace-nowrap text-xs text-slate-500">{guest.phone}</div>}
                          {!guest.idDocumentType && guest.documentCount === 0 && (
                            <div className="mt-1">
                              <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">ID pending</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    {/* The latest registration card number (owner request 2026-12-22 "add grcno"). */}
                    <td className="whitespace-nowrap font-mono text-xs">{guest.latestGrcNumber ?? '—'}</td>
                    <td className="break-all">{guest.email ?? '—'}</td>
                    <td>{[guest.city, guest.country].filter(Boolean).join(', ') || '—'}</td>
                    <td className="whitespace-nowrap">
                      {guest.idDocumentType ? (
                        <>
                          {GUEST_DOCUMENT_TYPE_LABELS[guest.idDocumentType]}
                          <div className="font-mono text-xs text-slate-500">{guest.idDocumentNumberMasked}</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="text-center tabular-nums">{guest.reservationCount}</td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">
                      {guest.totalPaid.length === 0 ? '—' : guest.totalPaid.map((paid) => <div key={paid.currencyCode}>{formatMoney(paid.amount, paid.currencyCode)}</div>)}
                    </td>
                    <td className="whitespace-nowrap">{formatDateTime(guest.createdAt)}</td>
                    <td className="text-right">
                      {/* View and Edit as icons, no "more" menu (owner request 2026-12-22). */}
                      <RowIconActions
                        label={`Actions for guest ${guest.fullName}`}
                        actions={[
                          { label: 'View guest', icon: 'eye', tone: 'blue', href: `/guests/${guest.id}` },
                          // Only Admins and Managers edit a saved guest (owner request 2026-12-22).
                          ...(can('guests.edit') ? [{ label: 'Edit guest', icon: 'edit' as const, tone: 'emerald' as const, onSelect: () => void openEdit(guest.id) }] : []),
                          ...rowDelete.actions(guest.id),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {guests.data && (
          <Pagination
            page={guests.data.page}
            pageSize={guests.data.pageSize}
            total={guests.data.total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>

      {rowDelete.dialog}
      <GuestFormDialog
        open={editing !== null}
        guest={editing}
        canEditNotes={can('guests.notes.view')}
        canUpload={can('guestDocuments.manage')}
        // Upload from the computer or a printer scan, when adding and when editing (owner request 2026-12-01).
        printerScan
        canDeleteFiles={can('guestDocuments.delete')}
        onClose={() => setEditing(null)}
        onSaved={(guest, failedUploads) => {
          setEditing(null);
          notify(`Guest ${guest.fullName} saved.`);
          if (failedUploads.length > 0) notify(failedUploads.join(' '), 'warning');
          guests.reload();
        }}
      />
    </section>
  );
}
