// Assets page (owner request 2026-11-30: "record hotel assets/equipment such as fan, AC, refrigerator, etc., along with
// warranty/guarantee document scans, shop/vendor name, purchase details, and other relevant information"): the active
// location's equipment register with counters (warranty ending soon, expired, under repair; a counter filters the list),
// search and filters, add / edit, delete, and each item's private document scans. Admins and Managers.
'use client';

import { useState, type FormEvent } from 'react';
import {
  ASSET_CATEGORIES,
  ASSET_CATEGORY_LABELS,
  ASSET_COVERAGE_LABELS,
  ASSET_COVERAGE_STATE_LABELS,
  ASSET_COVERAGE_STATES,
  ASSET_STATUS_LABELS,
  ASSET_STATUSES,
  type AssetCategory,
  type AssetCoverageState,
  type AssetList,
  type AssetRoomOption,
  type AssetStatus,
  type AssetView,
} from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { PastelTile } from '@/components/ui/pastel-tile';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { AssetDocumentsDialog } from './asset-documents-dialog';
import { AssetFormDialog } from './asset-form-dialog';

// Colours of the warranty and condition labels.
const COVERAGE_TONE: Record<AssetCoverageState, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
  EXPIRING: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  EXPIRED: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200',
  NONE: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};
const STATUS_TONE: Record<AssetStatus, string> = {
  IN_USE: 'text-emerald-700 dark:text-emerald-300',
  UNDER_REPAIR: 'text-amber-700 dark:text-amber-300',
  NOT_IN_USE: 'text-slate-500',
  DISPOSED: 'text-slate-400 line-through',
};

// The page.
export function AssetsView() {
  const { can } = useBusinessSession();
  const allowed = can('assets.manage');
  const notify = useNotify();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AssetCategory | ''>('');
  const [coverage, setCoverage] = useState<AssetCoverageState | ''>('');
  const [status, setStatus] = useState<AssetStatus | ''>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const list = useApiQuery<AssetList>(allowed ? '/assets' : null, { search: search || undefined, category: category || undefined, coverage: coverage || undefined, status: status || undefined, page, pageSize });
  const rooms = useApiQuery<AssetRoomOption[]>(allowed ? '/assets/rooms' : null);
  const [editing, setEditing] = useState<AssetView | 'new' | null>(null);
  const [documentsOf, setDocumentsOf] = useState<AssetView | null>(null);
  const [deleting, setDeleting] = useState<AssetView | null>(null);

  if (!allowed) return <EmptyState message="You do not have access to assets." />;

  // Applies the search text.
  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(input.trim());
    setPage(1);
  }

  // A counter: filters the list by warranty state or condition (again: all).
  function toggle(kind: 'coverage' | 'status' | 'all', value?: string) {
    setPage(1);
    if (kind === 'all') {
      setCoverage('');
      setStatus('');
    } else if (kind === 'coverage') {
      setStatus('');
      setCoverage((old) => (old === value ? '' : (value as AssetCoverageState)));
    } else {
      setCoverage('');
      setStatus((old) => (old === value ? '' : (value as AssetStatus)));
    }
  }

  const data = list.data;
  const counts = data?.counts;
  const currency = data?.currencyCode ?? 'INR';
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="ui-page-title">Assets</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Equipment of this location (AC, fans, refrigerators…) with purchase, shop / vendor, warranty or guarantee, and document scans.</p>
        </div>
        <Button className="ml-auto" onClick={() => setEditing('new')}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Add asset
        </Button>
      </div>

      <ul aria-label="Asset counts" className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
        {(
          [
            ['all', undefined, 'blue', 'briefcase', counts?.assets, 'All assets', !coverage && !status],
            ['coverage', 'EXPIRING', 'peach', 'alertTriangle', counts?.expiring, 'Warranty ending in 30 days', coverage === 'EXPIRING'],
            ['coverage', 'EXPIRED', 'red', 'error', counts?.expired, 'Warranty expired', coverage === 'EXPIRED'],
            ['status', 'UNDER_REPAIR', 'lavender', 'build', counts?.underRepair, 'Under repair', status === 'UNDER_REPAIR'],
          ] as const
        ).map(([kind, value, tone, icon, count, label, selected]) => (
          <li key={label}>
            <button type="button" aria-pressed={selected} aria-label={`${label}: ${count ?? 0}`} className="w-full cursor-pointer border-0 bg-transparent p-0 text-left" onClick={() => toggle(kind, value)}>
              <PastelTile tone={tone} icon={icon} value={count ?? 0} label={label} labelInside selected={selected && kind !== 'all'} />
            </button>
          </li>
        ))}
      </ul>

      <div className="ui-list-panel">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
          <form onSubmit={apply} role="search" className="flex min-w-[16rem] flex-1 gap-2 sm:max-w-[380px]">
            <label htmlFor="asset-search" className="sr-only">
              Search assets
            </label>
            <div className="relative flex min-w-0 flex-1 items-center">
              <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
              <input id="asset-search" className={searchInputClass} placeholder="Item, brand, serial, shop, invoice, room" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" className="rounded-full! py-2!">
              Search
            </Button>
          </form>
          <label htmlFor="asset-category" className="sr-only">
            Kind of item
          </label>
          <select
            id="asset-category"
            className={compactInputClass}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as AssetCategory | '');
              setPage(1);
            }}
          >
            <option value="">All kinds</option>
            {ASSET_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {ASSET_CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
          <label htmlFor="asset-coverage" className="sr-only">
            Warranty
          </label>
          <select
            id="asset-coverage"
            className={compactInputClass}
            value={coverage}
            onChange={(e) => {
              setCoverage(e.target.value as AssetCoverageState | '');
              setPage(1);
            }}
          >
            <option value="">Any warranty</option>
            {ASSET_COVERAGE_STATES.map((value) => (
              <option key={value} value={value}>
                {ASSET_COVERAGE_STATE_LABELS[value]}
              </option>
            ))}
          </select>
          <label htmlFor="asset-status" className="sr-only">
            Condition
          </label>
          <select
            id="asset-status"
            className={compactInputClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as AssetStatus | '');
              setPage(1);
            }}
          >
            <option value="">Any condition</option>
            {ASSET_STATUSES.map((value) => (
              <option key={value} value={value}>
                {ASSET_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </div>

        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.loading && !data ? <LoadingState /> : null}
        {data && data.items.length === 0 && <EmptyState message={search || category || coverage || status ? 'No assets match these filters.' : 'No assets recorded yet. Add the first one.'} />}
        {data && data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              aria-label="Assets"
              bulkDelete={{
                kind: ['asset', 'assets'],
                rows: data.items.map((asset) => ({ id: asset.id, name: asset.name, path: `/assets/${asset.id}` })),
                description: 'They are removed from the register; the records and their documents are kept for the audit trail.',
                onDeleted: list.reload,
              }}
            >
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Where</th>
                  <th>Purchase</th>
                  <th>Warranty / guarantee</th>
                  <th>Documents</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((asset) => (
                  <tr key={asset.id} data-testid={`asset-${asset.id}`}>
                    <td>
                      <div className="font-semibold">{asset.name}</div>
                      <div className="text-xs text-slate-500">
                        {ASSET_CATEGORY_LABELS[asset.category]}
                        {[asset.brand, asset.model].filter(Boolean).length > 0 && ` · ${[asset.brand, asset.model].filter(Boolean).join(' ')}`}
                      </div>
                      {(asset.serialNumber || asset.assetTag) && (
                        <div className="text-xs text-slate-500">{[asset.assetTag && `Tag ${asset.assetTag}`, asset.serialNumber && `S/N ${asset.serialNumber}`].filter(Boolean).join(' · ')}</div>
                      )}
                      <div className={`text-xs font-semibold ${STATUS_TONE[asset.status]}`}>{ASSET_STATUS_LABELS[asset.status]}</div>
                    </td>
                    <td className="text-sm">
                      <div>{asset.room ? `Room ${asset.room.roomNumber}` : (asset.placement ?? '—')}</div>
                      {asset.room && asset.placement && <div className="text-xs text-slate-500">{asset.placement}</div>}
                      {asset.quantity > 1 && <div className="text-xs text-slate-500">Qty {asset.quantity}</div>}
                    </td>
                    <td className="text-sm">
                      {asset.vendorName || asset.purchaseDate || asset.purchasePrice ? (
                        <>
                          <div className="font-semibold">{asset.vendorName ?? '—'}</div>
                          {asset.vendorPhone && <div className="text-xs text-slate-500">{asset.vendorPhone}</div>}
                          <div className="text-xs text-slate-500">
                            {[asset.purchaseDate && formatDay(asset.purchaseDate), asset.purchasePrice && formatMoney(asset.purchasePrice, currency), asset.invoiceNumber && `Inv ${asset.invoiceNumber}`].filter(Boolean).join(' · ')}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="text-sm">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${COVERAGE_TONE[asset.coverageState]}`}>
                        {asset.coverageState === 'NONE' ? ASSET_COVERAGE_STATE_LABELS.NONE : `${ASSET_COVERAGE_LABELS[asset.coverageType!]}: ${ASSET_COVERAGE_STATE_LABELS[asset.coverageState]}`}
                      </span>
                      {asset.coverageEndsOn && <div className="mt-1 text-xs text-slate-500">{asset.coverageState === 'EXPIRED' ? 'Ended' : 'Ends'} {formatDay(asset.coverageEndsOn)}</div>}
                      {asset.serviceContact && <div className="text-xs text-slate-500">{asset.serviceContact}</div>}
                    </td>
                    <td>
                      <Button size="sm" variant="secondary" onClick={() => setDocumentsOf(asset)} aria-label={`Documents of ${asset.name} (${asset.documentCount})`}>
                        <Icon name="file" className="h-4 w-4" />
                        {asset.documentCount}
                      </Button>
                    </td>
                    <td className="text-right">
                      <RowActions
                        label={`Actions for ${asset.name}`}
                        actions={[
                          { label: 'Edit', icon: 'edit', tone: 'blue', onSelect: () => setEditing(asset) },
                          { label: 'Documents', icon: 'file', tone: 'emerald', onSelect: () => setDocumentsOf(asset) },
                          { label: 'Delete asset', icon: 'trash', tone: 'red', onSelect: () => setDeleting(asset) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {data && (
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>

      <AssetFormDialog
        open={editing !== null}
        asset={editing === 'new' ? null : editing}
        rooms={rooms.data ?? []}
        onClose={() => setEditing(null)}
        onSaved={(saved, created, documents) => {
          list.reload();
          const files = documents.uploaded > 0 ? ` with ${documents.uploaded} document${documents.uploaded === 1 ? '' : 's'}` : '';
          notify(`${saved.name} ${created ? 'added' : 'saved'}${files}.`);
          if (documents.failed.length > 0) {
            // The item is saved; the refused files are named, and Documents opens to add them again.
            notify(`Not uploaded: ${documents.failed.join(' ')}`, 'error');
            setDocumentsOf(saved);
          }
        }}
      />
      <AssetDocumentsDialog asset={documentsOf} onClose={() => setDocumentsOf(null)} onChanged={list.reload} />
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        icon="trash"
        title="Delete this asset?"
        description={deleting ? `${deleting.name}. It is removed from the register; the record and its documents are kept for the audit trail.` : ''}
        confirmLabel="Delete asset"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await apiRequest('DELETE', `/assets/${deleting!.id}`);
          notify(`${deleting!.name} deleted.`);
          list.reload();
        }}
      />
    </section>
  );
}
