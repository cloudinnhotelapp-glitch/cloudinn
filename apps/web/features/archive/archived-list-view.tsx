// The Archived list (owner request 2026-11-27): every record removed with Delete waits here with the status Archived,
// and "Delete permanently" removes it from the database after a confirmation that shows what goes with it (or why it
// must stay). ArchivedListView is the full page (/super-admin/archived, /archived); ArchivedTable is the table alone, also
// shown inside a list when its status filter is set to Archived (owner request 2026-11-27, "add archived status to
// filter for list data pages").
'use client';

import { useMemo, useState } from 'react';
import { ARCHIVED_KIND_LABELS, ARCHIVED_KIND_PATHS, type ArchivedItem, type ArchivedKind, type ArchivedList } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { DeleteRecordDialog, type DeleteTarget } from '@/components/ui/delete-record';
import { compactInputClass, SearchField } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime } from '@/lib/format';

// The location of a Super Admin property list ("/super-admin/locations/:id"), or null for the hotel app's own lists
// (hotel users never delete floors, room types, or rooms, so their lists have no Archived filter).
export function superAdminLocationId(apiBase: string): string | null {
  return /^\/super-admin\/locations\/([0-9a-f-]+)$/i.exec(apiBase)?.[1] ?? null;
}

// Props of the full Archived page: the list's API path, the kinds it can hold, whether the user may delete
// permanently, and whether to show the business and location columns (Super Admin).
export interface ArchivedListViewProps {
  apiBase: string;
  kinds: readonly ArchivedKind[];
  canPurge: boolean;
  showPlace?: boolean;
}

// Renders the Archived page: heading, search, type filter, and the table.
export function ArchivedListView({ apiBase, kinds, canPurge, showPlace = false }: ArchivedListViewProps) {
  const [kind, setKind] = useState<'' | ArchivedKind>('');
  const [search, setSearch] = useState('');

  return (
    <section aria-labelledby="archived-heading" className="ui-list-panel">
      <div className="ui-list-header flex flex-col gap-1">
        <h2 id="archived-heading" className="ui-section-title">
          Archived
        </h2>
        <p className="m-0 text-sm text-slate-500">
          Records removed with Delete wait here.{' '}
          {canPurge ? 'Delete permanently removes a record from the database; this cannot be undone.' : 'Only an Admin can delete them permanently.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <SearchField id="archived-search" label="Search archived" className="min-w-[14rem] flex-1" placeholder="Search archived…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {kinds.length > 1 && (
          <div className="w-full sm:w-auto">
            <label htmlFor="archived-kind" className="sr-only">
              Type
            </label>
            <select id="archived-kind" className={`${compactInputClass} w-full sm:w-48`} value={kind} onChange={(e) => setKind(e.target.value as '' | ArchivedKind)}>
              <option value="">All types</option>
              {kinds.map((value) => (
                <option key={value} value={value}>
                  {ARCHIVED_KIND_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <ArchivedTable apiBase={apiBase} canPurge={canPurge} showPlace={showPlace} showType kind={kind || undefined} search={search} />
    </section>
  );
}

// Props of the table: where to load from, optional server filters (Super Admin: business, location), the kind and search
// text to show, and which columns to show.
export interface ArchivedTableProps {
  apiBase: string;
  canPurge: boolean;
  kind?: ArchivedKind;
  search?: string;
  businessId?: string;
  locationId?: string;
  showPlace?: boolean;
  showType?: boolean;
  /** Called after a record was deleted permanently. */
  onPurged?: () => void;
}

// Loads archived records and renders them with "Delete permanently".
export function ArchivedTable({ apiBase, canPurge, kind, search = '', businessId, locationId, showPlace = false, showType = false, onPurged }: ArchivedTableProps) {
  const list = useApiQuery<ArchivedList>(apiBase, { kind, businessId, locationId });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [purging, setPurging] = useState<DeleteTarget | null>(null);

  // Items matching the kind and the search (name, details, business, location).
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (list.data?.items ?? []).filter(
      (item) => (!kind || item.kind === kind) && (!needle || [item.name, ...item.details, item.businessName ?? '', item.locationName ?? ''].join(' ').toLowerCase().includes(needle)),
    );
  }, [list.data, kind, search]);
  const lastPage = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(page, lastPage);
  const paged = visible.slice((current - 1) * pageSize, current * pageSize);

  // Opens "Delete permanently" for one item.
  function purge(item: ArchivedItem) {
    const path = `${apiBase}/${ARCHIVED_KIND_PATHS[item.kind]}/${item.id}`;
    setPurging({
      kind: ARCHIVED_KIND_LABELS[item.kind].toLowerCase(),
      name: item.name,
      details: [...item.details, ...(showPlace ? [item.businessName ?? '', item.locationName ?? ''] : [])].filter(Boolean),
      checkPath: `${path}/purge-check`,
      deletePath: path,
      permanent: true,
    });
  }

  return (
    <>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.data ? <LoadingState /> : null}
      {list.data && list.data.items.length === 0 && <EmptyState message="Nothing is archived. Records you delete appear here." />}
      {list.data && list.data.items.length > 0 && visible.length === 0 && <EmptyState message="No archived records match these filters." />}
      {list.data?.truncated && <p className="m-0 text-xs text-slate-500">Showing the newest 500 archived records.</p>}
      {paged.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable
            aria-label="Archived records"
            bulkDelete={
              canPurge
                ? {
                    kind: ['record permanently', 'records permanently'],
                    rows: paged.map((item) => ({ id: `${item.kind}-${item.id}`, name: item.name, path: `${apiBase}/${ARCHIVED_KIND_PATHS[item.kind]}/${item.id}` })),
                    description: 'This removes the selected records from the database.',
                    check: 'purge-check',
                    onDeleted: () => {
                      list.reload();
                      onPurged?.();
                    },
                  }
                : undefined
            }
          >
            <thead>
              <tr>
                <th>Item</th>
                {showType && <th>Type</th>}
                {showPlace && <th>Business / location</th>}
                <th>Archived on</th>
                <th>Status</th>
                {canPurge && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {paged.map((item) => (
                <tr key={`${item.kind}-${item.id}`} data-testid="archived-row">
                  <td>
                    <span className="font-medium">{item.name}</span>
                    {item.details.length > 0 && <span className="block text-xs text-slate-500">{item.details.join(' · ')}</span>}
                  </td>
                  {showType && <td className="whitespace-nowrap">{ARCHIVED_KIND_LABELS[item.kind]}</td>}
                  {showPlace && (
                    <td>
                      {item.businessName ?? '—'}
                      {item.locationName && <span className="block text-xs text-slate-500">{item.locationName}</span>}
                    </td>
                  )}
                  <td className="whitespace-nowrap tabular-nums">{formatDateTime(item.archivedAt)}</td>
                  <td>
                    <StatusBadge status="ARCHIVED" />
                  </td>
                  {canPurge && (
                    <td className="text-right">
                      <Button variant="softDanger" size="sm" onClick={() => purge(item)} aria-label={`Delete ${ARCHIVED_KIND_LABELS[item.kind].toLowerCase()} ${item.name} permanently`}>
                        <Icon name="trash" className="h-[15px] w-[15px]" />
                        Delete permanently
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      <Pagination
        page={current}
        pageSize={pageSize}
        total={visible.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
      <DeleteRecordDialog
        target={purging}
        onClose={() => setPurging(null)}
        onDeleted={() => {
          setPurging(null);
          list.reload();
          onPurged?.();
        }}
      />
    </>
  );
}
