// Inventory page (/inventory, owner request 2026-11-20): the active location's items with their stock count, type, and
// stock status. Admins and Managers add and edit items and adjust stock with a reason; every role with access sees each
// item's stock history. Checkout takes each consumable out of stock by itself, 1 per adult unless changed (owner request
// 2026-12-21); anything else a guest used is recorded on the checkout page (StayConsumptionPanel), not here.
'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  INVENTORY_ITEM_TYPE_LABELS,
  INVENTORY_ITEM_TYPES,
  INVENTORY_MAX_PER_ADULT,
  INVENTORY_MAX_STOCK,
  INVENTORY_MOVEMENT_KIND_LABELS,
  INVENTORY_STOCK_STATUS_LABELS,
  type InventoryItemHistory,
  type InventoryItemType,
  type InventoryItemView,
} from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Field, inputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { PagedRows } from '@/components/ui/paged-rows';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { announceInventoryChanged } from '@/lib/inventory-events';

// Whole numbers from 0 up to the limit.
const WHOLE = /^\d+$/;

// Reads a stock field: a whole number from 0 to the limit, or null when it is not one.
function stockValue(text: string): number | null {
  const value = text.trim();
  if (!WHOLE.test(value)) return null;
  const number = Number(value);
  return number <= INVENTORY_MAX_STOCK ? number : null;
}

// Renders the page.
export function InventoryView() {
  const { info, can } = useBusinessSession();
  const notify = useNotify();
  const allowed = Boolean(info) && can('inventory.view');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [itemType, setItemType] = useState('');
  const items = useApiQuery<InventoryItemView[]>(allowed ? '/inventory/items' : null, { search, itemType });
  const [editing, setEditing] = useState<InventoryItemView | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState<InventoryItemView | null>(null);
  const [viewing, setViewing] = useState<InventoryItemView | null>(null);
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone ?? 'UTC';

  const bulkDelete: BulkDelete | undefined = can('inventory.manage')
    ? {
        kind: ['item', 'items'],
        rows: (items.data ?? []).map((item) => ({ id: item.id, name: item.name, path: `/inventory/items/${item.id}` })),
        description: 'The item leaves the inventory and is no longer taken out of stock at checkout. Its stock history is kept: adding an item with the same name brings it back.',
        onDeleted: () => {
          items.reload();
          announceInventoryChanged();
        },
      }
    : undefined;
  const rowDelete = useRowDelete(bulkDelete);

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to inventory." />;
  const canManage = can('inventory.manage');

  // Applies the search text.
  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(input.trim());
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ui-page-title">Inventory</h1>
        </div>
        {canManage && (
          <Button className="min-h-11" onClick={() => setEditing('new')}>
            <Icon name="plus" className="h-5 w-5" />
            Add Item
          </Button>
        )}
      </div>

      <section aria-label="Inventory items" className="ui-list-panel">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="ui-section-title m-0 mr-auto">Items</h2>
          <label htmlFor="inventory-type" className="sr-only">
            Item type
          </label>
          <select id="inventory-type" className={`${inputClass} w-auto! py-2!`} value={itemType} onChange={(e) => setItemType(e.target.value)}>
            <option value="">All types</option>
            {INVENTORY_ITEM_TYPES.map((type) => (
              <option key={type} value={type}>
                {INVENTORY_ITEM_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          <form onSubmit={apply} role="search" className="flex min-w-[16rem] gap-2">
            <label htmlFor="inventory-search" className="sr-only">
              Search items
            </label>
            <div className="relative flex min-w-0 flex-1 items-center sm:w-[260px]">
              <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
              <input id="inventory-search" className={searchInputClass} placeholder="Item name" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" className="rounded-full! py-2!">
              Search
            </Button>
          </form>
        </div>
        {items.error ? <ErrorState error={items.error} onRetry={items.reload} /> : null}
        {items.loading && !items.data ? <LoadingState /> : null}
        {items.data && items.data.length === 0 && <EmptyState message={search || itemType ? 'No items match this search.' : 'No inventory items yet.'} />}
        {items.data && items.data.length > 0 && (
          <PagedRows items={items.data}>
            {(pageRows) => (
              <div className="ui-table-wrap">
                <DataTable bulkDelete={bulkDelete && { ...bulkDelete, rows: bulkDelete.rows.filter((row) => pageRows.some((item) => item.id === row.id)) }} aria-label="Inventory">
                  <thead>
                    <tr>
                      <th>Item Name</th>
                      <th className="text-right">Stock Count</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((item) => {
                      const actions: RowAction[] = [];
                      if (canManage) {
                        actions.push({ label: 'Edit', icon: 'edit', tone: 'emerald', onSelect: () => setEditing(item) });
                        actions.push({ label: 'Adjust stock', icon: 'swap', tone: 'blue', onSelect: () => setAdjusting(item) });
                      }
                      actions.push({ label: 'Stock history', icon: 'list', tone: 'purple', onSelect: () => setViewing(item) }, ...rowDelete.actions(item.id));
                      return (
                        <tr key={item.id}>
                          <td className="font-semibold">{item.name}</td>
                          <td className="text-right font-semibold tabular-nums">
                            {item.stockCount}
                            {item.minimumStock !== null && <div className="text-xs font-normal text-slate-500">Min. {item.minimumStock}</div>}
                          </td>
                          <td>
                            {INVENTORY_ITEM_TYPE_LABELS[item.itemType]}
                            {item.quantityPerAdult !== null && <div className="text-xs text-slate-500">{item.quantityPerAdult === 0 ? 'Recorded by hand' : `${item.quantityPerAdult} per adult at checkout`}</div>}
                          </td>
                          <td>
                            <StatusBadge status={item.status} label={INVENTORY_STOCK_STATUS_LABELS[item.status]} />
                          </td>
                          <td className="text-right">
                            <RowActions label={`Actions for ${item.name}`} actions={actions} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </DataTable>
              </div>
            )}
          </PagedRows>
        )}
      </section>

      {rowDelete.dialog}
      <ItemDialog
        item={editing}
        onClose={() => setEditing(null)}
        onDone={(saved, created) => {
          notify(created ? `${saved.name} added.` : `${saved.name} saved.`);
          items.reload();
          announceInventoryChanged();
        }}
      />
      <AdjustDialog
        item={adjusting}
        onClose={() => setAdjusting(null)}
        onDone={(saved) => {
          notify(`Stock of ${saved.name} is now ${saved.stockCount}.`);
          items.reload();
          announceInventoryChanged();
        }}
      />
      <HistoryDialog item={viewing} timezone={timezone} onClose={() => setViewing(null)} />
    </section>
  );
}

// "Add Item" and "Edit item" popup: name, stock count, type, and an optional minimum for the low-stock warning. A changed
// stock count asks for an optional reason, kept in the stock history.
function ItemDialog({ item, onClose, onDone }: { item: InventoryItemView | 'new' | null; onClose: () => void; onDone: (saved: InventoryItemView, created: boolean) => void }) {
  const uid = useId();
  const editing = item !== null && item !== 'new' ? item : null;
  const [name, setName] = useState('');
  const [stock, setStock] = useState('');
  const [type, setType] = useState<InventoryItemType | ''>('');
  const [minimum, setMinimum] = useState('');
  const [perAdult, setPerAdult] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (item === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the popup is opened
    setName(editing?.name ?? '');
    setStock(editing ? String(editing.stockCount) : '');
    setType(editing?.itemType ?? '');
    setMinimum(editing?.minimumStock !== null && editing?.minimumStock !== undefined ? String(editing.minimumStock) : '');
    setPerAdult(String(editing?.quantityPerAdult ?? 1));
    setReason('');
  }, [item, editing]);
  const stockChanged = editing !== null && stock.trim() !== String(editing.stockCount);

  return (
    <ConfirmDialog
      open={item !== null}
      title={editing ? `Edit ${editing.name}` : 'Add Item'}
      confirmLabel={editing ? 'Save item' : 'Add item'}
      onClose={onClose}
      onConfirm={async () => {
        const problems: string[] = [];
        const count = stockValue(stock);
        const min = minimum.trim() === '' ? null : stockValue(minimum);
        if (!name.trim()) problems.push('Enter the item name.');
        if (count === null) problems.push(`Stock count: enter a whole number from 0 to ${INVENTORY_MAX_STOCK.toLocaleString('en-IN')}.`);
        if (!type) problems.push('Choose Consumable or Reusable.');
        if (minimum.trim() !== '' && min === null) problems.push('Minimum stock: enter a whole number, or leave it empty.');
        const each = type === 'CONSUMABLE' ? stockValue(perAdult) : null;
        if (type === 'CONSUMABLE' && (each === null || each > INVENTORY_MAX_PER_ADULT)) problems.push(`Used per adult: enter a whole number from 0 to ${INVENTORY_MAX_PER_ADULT}.`);
        if (problems.length) throw new FormValidationError(problems);
        const body = { name: name.trim(), stockCount: count, itemType: type, minimumStock: min, ...(each !== null ? { quantityPerAdult: each } : {}) };
        const saved = editing
          ? await apiRequest<InventoryItemView>('PATCH', `/inventory/items/${editing.id}`, { body: { ...body, ...(stockChanged && reason.trim() ? { reason: reason.trim() } : {}) } })
          : await apiRequest<InventoryItemView>('POST', '/inventory/items', { body });
        onDone(saved, !editing);
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id={`${uid}-name`} label="Item Name" required>
            <input id={`${uid}-name`} className={inputClass} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Field id={`${uid}-stock`} label="Stock Count" required>
          <input id={`${uid}-stock`} className={inputClass} inputMode="numeric" maxLength={7} value={stock} onChange={(e) => setStock(e.target.value)} />
        </Field>
        <Field id={`${uid}-minimum`} label="Low stock at (optional)" hint="Shown as Low Stock at or below this count.">
          <input id={`${uid}-minimum`} className={inputClass} inputMode="numeric" maxLength={7} value={minimum} onChange={(e) => setMinimum(e.target.value)} />
        </Field>
        <fieldset className="m-0 border-0 p-0 sm:col-span-2">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Item Type <span className="text-red-500">*</span>
          </legend>
          <div role="radiogroup" aria-label="Item Type" className="flex flex-wrap gap-2">
            {INVENTORY_ITEM_TYPES.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={type === value}
                onClick={() => setType(value)}
                className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                  type === value
                    ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {INVENTORY_ITEM_TYPE_LABELS[value]}
              </button>
            ))}
          </div>
        </fieldset>
        {type === 'CONSUMABLE' && (
          <div className="sm:col-span-2">
            <Field id={`${uid}-per-adult`} label="Used per adult" required hint="Taken out of stock at every checkout: 1 means 2 adults use 2. Enter 0 to record use by hand only.">
              <input id={`${uid}-per-adult`} className={inputClass} inputMode="numeric" maxLength={3} value={perAdult} onChange={(e) => setPerAdult(e.target.value)} />
            </Field>
          </div>
        )}
        {stockChanged && (
          <div className="sm:col-span-2">
            <Field id={`${uid}-reason`} label="Reason for the new stock count (optional)">
              <input id={`${uid}-reason`} className={inputClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}

type AdjustMode = 'add' | 'remove' | 'set';
const ADJUST_MODES: { value: AdjustMode; label: string }[] = [
  { value: 'add', label: 'Add stock' },
  { value: 'remove', label: 'Remove stock' },
  { value: 'set', label: 'Set counted stock' },
];

// "Adjust stock" popup: add (received), remove (damaged, lost), or set the counted stock, always with a reason.
function AdjustDialog({ item, onClose, onDone }: { item: InventoryItemView | null; onClose: () => void; onDone: (saved: InventoryItemView) => void }) {
  const uid = useId();
  const [mode, setMode] = useState<AdjustMode>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    if (item) setMode('add');
    setAmount('');
    setReason('');
  }, [item]);
  const value = stockValue(amount);
  const next = item && value !== null ? (mode === 'add' ? item.stockCount + value : mode === 'remove' ? item.stockCount - value : value) : null;

  return (
    <ConfirmDialog
      open={item !== null}
      title={`Adjust stock of ${item?.name ?? ''}`}
      confirmLabel="Save adjustment"
      onClose={onClose}
      onConfirm={async () => {
        const problems: string[] = [];
        if (value === null || (mode !== 'set' && value === 0)) problems.push(mode === 'set' ? 'Enter the counted stock as a whole number.' : 'Enter a whole number greater than 0.');
        else if (next !== null && next < 0) problems.push(`Stock cannot go below 0. There ${item!.stockCount === 1 ? 'is' : 'are'} only ${item!.stockCount} in stock.`);
        if (reason.trim().length < 3) problems.push('Enter a reason for the adjustment of at least 3 characters.');
        if (problems.length) throw new FormValidationError(problems);
        const body = mode === 'set' ? { newStock: value, reason: reason.trim() } : { change: mode === 'add' ? value : -value!, reason: reason.trim() };
        onDone(await apiRequest<InventoryItemView>('POST', `/inventory/items/${item!.id}/adjustments`, { body }));
      }}
    >
      <div className="flex flex-col gap-4">
        <div role="radiogroup" aria-label="Adjustment" className="flex flex-wrap gap-2">
          {ADJUST_MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={mode === option.value}
              onClick={() => setMode(option.value)}
              className={`cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                mode === option.value
                  ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <Field id={`${uid}-amount`} label={mode === 'set' ? 'Counted stock' : mode === 'add' ? 'Quantity to add' : 'Quantity to remove'} required>
          <input id={`${uid}-amount`} className={inputClass} inputMode="numeric" maxLength={7} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field id={`${uid}-reason`} label="Reason" required>
          <input id={`${uid}-reason`} className={inputClass} maxLength={500} placeholder="For example: New stock received" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {item && (
          <p data-testid="adjust-preview" className="m-0 rounded-xl bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {item.stockCount} → {next !== null && next >= 0 ? next : '?'}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}

// Stock history popup (built on the native <dialog> element): every change of the item's stock, newest first.
function HistoryDialog({ item, timezone, onClose }: { item: InventoryItemView | null; timezone: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = item !== null;
  const history = useApiQuery<InventoryItemHistory>(item ? `/inventory/items/${item.id}/history` : null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => () => ref.current?.close(), []);

  return (
    <dialog
      ref={ref}
      aria-label={item ? `Stock history of ${item.name}` : 'Stock history'}
      tabIndex={-1}
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      className="ui-drawer w-full max-w-lg overflow-hidden border-0 bg-white p-0 text-slate-900 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      {item && (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6 dark:border-slate-800">
            <div>
              <h2 className="m-0 text-xl font-bold">Stock history of {item.name}</h2>
              <p className="m-0 mt-1 text-sm text-slate-500">
                {INVENTORY_ITEM_TYPE_LABELS[item.itemType]} · {item.stockCount} in stock
              </p>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="cursor-pointer rounded-xl border-0 bg-transparent p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <Icon name="close" className="h-6 w-6" />
            </button>
          </div>
          <div className="overflow-y-auto p-6">
            {history.error ? <ErrorState error={history.error} onRetry={history.reload} /> : null}
            {history.loading && !history.data ? <LoadingState /> : null}
            {history.data && history.data.movements.length === 0 && <EmptyState message="No stock changes yet." />}
            {history.data && history.data.movements.length > 0 && (
              <div className="ui-table-wrap">
                <table className="ui-table" aria-label="Stock history">
                  <thead>
                    <tr>
                      <th>Date and time</th>
                      <th>Change</th>
                      <th className="text-right">Previous</th>
                      <th className="text-right">New</th>
                      <th>Reason</th>
                      <th>User</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.data.movements.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap">{formatDateTimeIn(m.createdAt, timezone)}</td>
                        <td className={`whitespace-nowrap font-semibold tabular-nums ${m.change < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {m.change > 0 ? `+${m.change}` : m.change}
                          <div className="text-xs font-normal text-slate-500">{INVENTORY_MOVEMENT_KIND_LABELS[m.kind]}</div>
                        </td>
                        <td className="text-right tabular-nums">{m.previousStock}</td>
                        <td className="text-right font-semibold tabular-nums">{m.newStock}</td>
                        <td>
                          {m.reason ?? '—'}
                          {m.roomNumber && <div className="text-xs text-slate-500">Room {m.roomNumber}</div>}
                        </td>
                        <td>{m.userName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
