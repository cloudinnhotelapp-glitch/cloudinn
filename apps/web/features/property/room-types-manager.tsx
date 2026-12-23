// Room-type list with add, edit, activate, deactivate, and delete actions (Super Admin), or read-only for business users.
// Hourly prices (owner request 2026-12-10): the price of the first 3 hours and of each further hour; both or neither.
'use client';

import { useState } from 'react';
import { ROOM_BED_TYPE_LABELS, ROOM_BED_TYPES, ROOM_COOLING_LABELS, ROOM_COOLINGS, roomFeaturesText, type RoomBedType, type RoomCooling, type RoomTypeDetail } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Pagination } from '@/components/ui/pagination';
import { Icon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DeleteRecordDialog, type DeleteTarget } from '@/components/ui/delete-record';
import { RowActions, RowEditButton, type RowAction } from '@/components/ui/row-actions';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { ListFilters, useListFilter } from '@/components/ui/list-filters';
import { useApiQuery } from '@/hooks/use-api-query';
import { ArchivedTable, superAdminLocationId } from '@/features/archive/archived-list-view';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import type { PropertyManagerProps } from './floors-manager';
import { cleanMoney } from '@/lib/money-input';

// Same money rule as the server: non-negative, up to 2 decimals.
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// Text a room type is searched by (name and description).
const roomTypeText = (type: RoomTypeDetail) => `${type.name} ${type.description ?? ''}`;

// Form values for one room type.
interface RoomTypeForm {
  name: string;
  description: string;
  defaultCapacity: string;
  defaultStandardRate: string;
  defaultExtraBedRate: string;
  hourlyBaseRate: string;
  hourlyExtraRate: string;
  cooling: RoomCooling | '';
  bedType: RoomBedType | '';
}

// Converts a room type (or nothing) into form values.
function toForm(type: RoomTypeDetail | null): RoomTypeForm {
  return {
    name: type?.name ?? '',
    description: type?.description ?? '',
    defaultCapacity: String(type?.defaultCapacity ?? 2),
    defaultStandardRate: type?.defaultStandardRate ?? '',
    defaultExtraBedRate: type?.defaultExtraBedRate ?? '0',
    hourlyBaseRate: type?.hourlyBaseRate ?? '',
    hourlyExtraRate: type?.hourlyExtraRate ?? '',
    cooling: type?.cooling ?? '',
    bedType: type?.bedType ?? '',
  };
}

// Loads the room types and renders the table plus the add/edit and status dialogs.
export function RoomTypesManager({ apiBase, canManage, canDelete = canManage, editButton = false }: PropertyManagerProps) {
  const notify = useNotify();
  const { data, error, loading, reload } = useApiQuery<RoomTypeDetail[]>(`${apiBase}/room-types`);
  // Super Admin lists also show the location's archived records (status filter "Archived", owner request 2026-11-27).
  const archivedAt = canDelete ? superAdminLocationId(apiBase) : null;
  const filters = useListFilter(data, roomTypeText);
  const showArchived = archivedAt !== null && filters.status === 'ARCHIVED';
  const [editing, setEditing] = useState<{ type: RoomTypeDetail | null } | null>(null);
  const [form, setForm] = useState<RoomTypeForm>(toForm(null));
  const [toggling, setToggling] = useState<RoomTypeDetail | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);

  // Updates one form field.
  const set = (key: keyof RoomTypeForm) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  // Validates and saves the room type.
  async function save() {
    const problems: string[] = [];
    if (form.name.trim().length < 2) problems.push('Enter a name of at least 2 characters.');
    const capacity = Number(form.defaultCapacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) problems.push('Capacity must be a whole number from 1 to 20.');
    if (!MONEY.test(form.defaultStandardRate.trim())) problems.push('Enter the nightly rate, for example 3500.00.');
    if (!MONEY.test(form.defaultExtraBedRate.trim())) problems.push('Enter the extra-bed rate, for example 800 or 0.');
    const hourlyBase = form.hourlyBaseRate.trim();
    const hourlyExtra = form.hourlyExtraRate.trim();
    if ((hourlyBase === '') !== (hourlyExtra === '')) problems.push('Enter both hourly prices (first 3 hours and each extra hour), or leave both empty.');
    else if (hourlyBase && (!MONEY.test(hourlyBase) || !MONEY.test(hourlyExtra))) problems.push('Enter the hourly prices, for example 800 and 200.');
    if (problems.length > 0) throw new FormValidationError(problems);
    const body = {
      cooling: form.cooling || null,
      bedType: form.bedType || null,
      hourlyBaseRate: hourlyBase || null,
      hourlyExtraRate: hourlyExtra || null,
      name: form.name.trim(),
      description: form.description.trim(),
      defaultCapacity: capacity,
      defaultStandardRate: form.defaultStandardRate.trim(),
      defaultExtraBedRate: form.defaultExtraBedRate.trim(),
    };
    if (editing?.type) await apiRequest('PATCH', `${apiBase}/room-types/${editing.type.id}`, { body });
    else await apiRequest('POST', `${apiBase}/room-types`, { body });
    notify(editing?.type ? 'Room type saved.' : 'Room type added.');
    reload();
  }

  return (
    <section aria-labelledby="room-types-heading" className="ui-list-panel">
      <div className="ui-list-header flex items-center justify-between gap-3">
        <h2 id="room-types-heading" className="ui-section-title">
          Room types
        </h2>
        {canManage && (
          <Button
            onClick={() => {
              setForm(toForm(null));
              setEditing({ type: null });
            }}
          >
            <Icon name="plus" className="h-5 w-5" />
            Add room type
          </Button>
        )}
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && (data.length > 0 || archivedAt) && (
        <ListFilters
          idPrefix="room-types"
          searchLabel="Search room types"
          search={filters.search}
          onSearch={filters.setSearch}
          status={filters.status}
          onStatus={filters.setStatus}
          archived={archivedAt !== null}
        />
      )}
      {data && data.length === 0 && !showArchived && <EmptyState message="No room types yet." />}
      {showArchived && <ArchivedTable apiBase="/super-admin/archived" kind="ROOM_TYPE" locationId={archivedAt!} search={filters.search} canPurge />}
      {data && data.length > 0 && !showArchived && filters.visible.length === 0 && <EmptyState message="No room types match these filters." />}
      {filters.visible.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable
            bulkDelete={
              canDelete
                ? {
                    kind: ['room type', 'room types'],
                    rows: filters.paged.map((type) => ({ id: type.id, name: type.name, path: `${apiBase}/room-types/${type.id}` })),
                    check: 'deletion-check',
                    onDeleted: reload,
                  }
                : undefined
            }
          >
            <thead>
              <tr>
                <th>Room type</th>
                <th>AC / Bed</th>
                <th>Capacity</th>
                <th>Nightly rate</th>
                <th>Extra bed</th>
                <th>Hourly</th>
                <th>Rooms</th>
                <th>Status</th>
                {canManage && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filters.paged.map((type) => (
                <tr key={type.id}>
                  <td>
                    <span className="font-medium">{type.name}</span>
                    {type.description && <span className="block text-xs text-slate-500">{type.description}</span>}
                  </td>
                  <td>{roomFeaturesText(type) || <span className="text-slate-400">Not set</span>}</td>
                  <td className="tabular-nums">{type.defaultCapacity}</td>
                  <td className="tabular-nums">{type.defaultStandardRate}</td>
                  <td className="tabular-nums">{type.defaultExtraBedRate}</td>
                  <td className="tabular-nums">{type.hourlyBaseRate ? `${type.hourlyBaseRate} (3 h) + ${type.hourlyExtraRate}/h` : <span className="text-slate-400">Not hourly</span>}</td>
                  <td className="tabular-nums">{type.roomCount}</td>
                  <td>
                    <StatusBadge status={type.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  {canManage && (
                    <td className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {editButton && <RowEditButton label={`Edit room type ${type.name}`} onClick={() => {
                            setForm(toForm(type));
                            setEditing({ type });
                          }} />}
                        <RowActions
                          label={`Actions for room type ${type.name}`}
                          actions={[
                            // Shown as its own pencil button on the business Property Setup page.
                            ...(editButton
                              ? []
                              : ([
                                  {
                                    label: 'Edit room type',
                                    icon: 'edit',
                                    tone: 'emerald',
                                    onSelect: () => {
                                      setForm(toForm(type));
                                      setEditing({ type });
                                    },
                                  },
                                ] satisfies RowAction[])),
                            type.isActive
                              ? { label: 'Deactivate room type', icon: 'toggleOff', tone: 'amber', onSelect: () => setToggling(type) }
                              : { label: 'Activate room type', icon: 'toggleOn', tone: 'emerald', onSelect: () => setToggling(type) },
                            ...(canDelete
                              ? ([
                                {
                                  label: 'Delete room type',
                                  icon: 'trash',
                                  tone: 'red',
                                  onSelect: () =>
                                    setDeleting({
                                      kind: 'room type',
                                      name: type.name,
                                      details: [`Capacity ${type.defaultCapacity} · rate ${type.defaultStandardRate}`, `${type.roomCount} room${type.roomCount === 1 ? '' : 's'}`, type.isActive ? 'Active' : 'Inactive'],
                                      checkPath: `${apiBase}/room-types/${type.id}/deletion-check`,
                                      deletePath: `${apiBase}/room-types/${type.id}`,
                                    }),
                                },
                                ] satisfies RowAction[])
                              : []),
                          ]}
                        />
                        </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      {!showArchived && <Pagination page={filters.page} pageSize={filters.pageSize} total={filters.visible.length} onPageChange={filters.setPage} onPageSizeChange={filters.setPageSize} />}

      <ConfirmDialog
        open={editing !== null}
        title={editing?.type ? `Edit ${editing.type.name}` : 'Add room type'}
        confirmLabel={editing?.type ? 'Save room type' : 'Add room type'}
        onClose={() => setEditing(null)}
        onConfirm={save}
      >
        <Field id="type-name" label="Name" required>
          <input id="type-name" className={inputClass} maxLength={80} value={form.name} onChange={(e) => set('name')(e.target.value)} />
        </Field>
        {/* AC or Non-AC, and the bed, right below the name so the type reads at a glance (owner request 2026-12-22 "add
            ac/non-ac and bed type in room management"); every room of this type shares them. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div role="radiogroup" aria-label="AC / Non-AC" className="flex flex-col gap-1.5">
            <span className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">AC / Non-AC</span>
            <div className="grid grid-cols-2 gap-2">
              {ROOM_COOLINGS.map((cooling) => {
                const on = form.cooling === cooling;
                return (
                  <button
                    key={cooling}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setForm((current) => ({ ...current, cooling: on ? '' : cooling }))}
                    className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 text-sm font-semibold transition-colors ${on ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-200' : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}`}
                  >
                    <Icon name={cooling === 'AC' ? 'snowflake' : 'fan'} className="h-[18px] w-[18px]" />
                    {ROOM_COOLING_LABELS[cooling]}
                  </button>
                );
              })}
            </div>
          </div>
          <Field id="type-bed" label="Bed type">
            <select id="type-bed" className={inputClass} value={form.bedType} onChange={(e) => setForm((current) => ({ ...current, bedType: e.target.value as RoomBedType | '' }))}>
              <option value="">Not set</option>
              {ROOM_BED_TYPES.map((bed) => (
                <option key={bed} value={bed}>
                  {ROOM_BED_TYPE_LABELS[bed]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field id="type-capacity" label="Capacity" required>
            <input id="type-capacity" inputMode="numeric" className={inputClass} value={form.defaultCapacity} onChange={(e) => set('defaultCapacity')(e.target.value)} />
          </Field>
          <Field id="type-rate" label="Nightly rate" required>
            <input id="type-rate" inputMode="decimal" className={inputClass} value={form.defaultStandardRate} onChange={(e) => set('defaultStandardRate')(cleanMoney(e.target.value))} />
          </Field>
          <Field id="type-extra" label="Extra-bed rate">
            <input id="type-extra" inputMode="decimal" className={inputClass} value={form.defaultExtraBedRate} onChange={(e) => set('defaultExtraBedRate')(cleanMoney(e.target.value))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field id="type-hourly-base" label="Hourly: first 3 hours" hint="Leave both empty if not sold by the hour.">
            <input id="type-hourly-base" inputMode="decimal" className={inputClass} value={form.hourlyBaseRate} onChange={(e) => set('hourlyBaseRate')(cleanMoney(e.target.value))} />
          </Field>
          <Field id="type-hourly-extra" label="Hourly: each extra hour">
            <input id="type-hourly-extra" inputMode="decimal" className={inputClass} value={form.hourlyExtraRate} onChange={(e) => set('hourlyExtraRate')(cleanMoney(e.target.value))} />
          </Field>
        </div>
        {/* Optional description after the required fields (owner request 2026-12-01). */}
        <Field id="type-description" label="Description">
          <input id="type-description" className={inputClass} maxLength={500} value={form.description} onChange={(e) => set('description')(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={toggling !== null}
        title={toggling?.isActive ? `Deactivate ${toggling?.name}?` : `Activate ${toggling?.name}?`}
        description={toggling?.isActive ? 'An inactive room type cannot be used for new rooms. Types still used by rooms in service cannot be deactivated.' : 'The room type can be used again.'}
        confirmLabel={toggling?.isActive ? 'Deactivate room type' : 'Activate room type'}
        tone={toggling?.isActive ? 'danger' : 'primary'}
        onClose={() => setToggling(null)}
        onConfirm={async () => {
          await apiRequest('POST', `${apiBase}/room-types/${toggling!.id}/${toggling!.isActive ? 'deactivate' : 'activate'}`);
          notify(toggling!.isActive ? 'Room type deactivated.' : 'Room type activated.');
          reload();
        }}
      />
      {canDelete && <DeleteRecordDialog target={deleting} onClose={() => setDeleting(null)} onDeleted={reload} />}
    </section>
  );
}
