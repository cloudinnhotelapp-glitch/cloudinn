// Business list for the Super Admin: search, status filter, pagination, the "New business" button (it opens the setup page
// /super-admin/businesses/new, owner request 2026-11-16; old ?add=1 links open it too), and Delete (archive). The status
// filter's "Archived" shows archived businesses with "Delete permanently" (owner request 2026-11-27).
'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { BusinessSummary, Paginated } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Icon } from '@/components/ui/icons';
import { DeleteRecordDialog, type DeleteTarget } from '@/components/ui/delete-record';
import { RowActions } from '@/components/ui/row-actions';
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { ArchivedTable } from '@/features/archive/archived-list-view';
import { formatDateTime } from '@/lib/format';

// Loads and shows one page of businesses with the chosen filters.
export function BusinessListView() {
  const router = useRouter();
  // New business is a page of its own now (owner request 2026-11-16); old links with ?add=1 open it.
  const addRequested = useSearchParams().get('add') === '1';
  useEffect(() => {
    if (addRequested) router.replace('/super-admin/businesses/new');
  }, [addRequested, router]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  // Original page size of this list (users can change it with "Rows per page").
  const [pageSize, setPageSize] = useState<number>(20);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const showArchived = status === 'ARCHIVED';
  const { data, error, loading, reload } = useApiQuery<Paginated<BusinessSummary>>(showArchived ? null : '/super-admin/businesses', {
    search,
    status,
    page,
    pageSize,
  });

  // Applies the search text and returns to the first page.
  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">Businesses</h1>
        <Link
          href="/super-admin/businesses/new"
          className="inline-flex items-center gap-2 rounded-xl border-0 bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-brand-600"
        >
          <Icon name="plus" className="h-5 w-5" />
          New business
        </Link>
      </div>

      <div className="ui-list-panel">
        <form onSubmit={applySearch} role="search" className="flex flex-wrap gap-2">
          <label htmlFor="business-search" className="sr-only">
            Search businesses
          </label>
          <div className="relative flex w-full min-w-[160px] flex-1 items-center sm:w-[280px] sm:flex-none">
            <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
          <input
              id="business-search"
              className={searchInputClass}
              placeholder="Search name or email"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <label htmlFor="business-status" className="sr-only">
            Status
          </label>
          <select
            id="business-status"
            className={compactInputClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <button type="submit" className="inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold transition-colors border border-[#0f172a] bg-[#0f172a] text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600">
            Search
          </button>
        </form>
  
        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingState /> : null}
        {showArchived && <ArchivedTable apiBase="/super-admin/archived" kind="BUSINESS" search={search} canPurge />}
        {!showArchived && data && data.items.length === 0 && <EmptyState message="No businesses match these filters." />}
        {!showArchived && data && data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              bulkDelete={{
                kind: ['business', 'businesses'],
                rows: data.items.map((business) => ({ id: business.id, name: business.name, path: `/super-admin/businesses/${business.id}` })),
                check: 'deletion-check',
                onDeleted: reload,
              }}
            >
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Locations</th>
                  <th>Users</th>
                  <th>Contact</th>
                  <th>Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((business) => (
                  <tr key={business.id}>
                    <td>
                      <Link href={`/super-admin/businesses/${business.id}`} className="font-medium underline-offset-2 hover:underline">
                        {business.name}
                      </Link>
                    </td>
                    <td>
                      <StatusBadge status={business.status} />
                    </td>
                    <td className="tabular-nums">{business.locationCount}</td>
                    <td className="tabular-nums">{business.userCount}</td>
                    <td>{business.contactEmail ?? '—'}</td>
                    <td>{formatDateTime(business.createdAt)}</td>
                    <td className="text-right">
                        <RowActions
                          label={`Actions for business ${business.name}`}
                          actions={[
                            { label: 'Edit business', icon: 'edit', tone: 'blue', href: `/super-admin/businesses/${business.id}` },
                            { label: 'Delete business', icon: 'trash', tone: 'red', onSelect: () => setDeleting({
                            kind: 'business',
                            name: business.name,
                            details: [`${business.locationCount} location${business.locationCount === 1 ? '' : 's'} · ${business.userCount} user${business.userCount === 1 ? '' : 's'}`, business.contactEmail ?? ''],
                            checkPath: `/super-admin/businesses/${business.id}/deletion-check`,
                            deletePath: `/super-admin/businesses/${business.id}`,
                          }) },
                          ]}
                        />
                      </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {!showArchived && data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }} />}
      </div>
      <DeleteRecordDialog target={deleting} onClose={() => setDeleting(null)} onDeleted={reload} />
    </section>
  );
}
