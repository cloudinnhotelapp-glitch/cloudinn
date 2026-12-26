// Conference hall list of one location with add, edit, activate, and deactivate (owner request 2026-11-27). Used on the
// business app's Property Setup (Admins and Managers manage; others only see) and on the Super Admin's business page,
// through `apiBase` ("" for the active location, "/super-admin/locations/:id" for the console).
'use client';

import { useState } from 'react';
import type { ConferenceHallView } from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { ListFilters, useListFilter } from '@/components/ui/list-filters';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { RowActions, RowEditButton } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { cleanMoney } from '@/lib/money-input';

// Same money rule as the server: non-negative, up to 2 decimals.
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// Form values for one hall.
interface HallForm {
  name: string;
  capacity: string;
  hourlyRate: string;
  halfDayRate: string;
  fullDayRate: string;
  notes: string;
}

// Converts a hall (or nothing) into form values.
function toForm(hall: ConferenceHallView | null): HallForm {
  return {
    name: hall?.name ?? '',
    capacity: hall ? String(hall.capacity) : '',
    hourlyRate: hall?.hourlyRate ?? '',
    halfDayRate: hall?.halfDayRate ?? '',
    fullDayRate: hall?.fullDayRate ?? '',
    notes: hall?.notes ?? '',
  };
}

// Text a hall is searched by.
const hallText = (hall: ConferenceHallView) => `${hall.name} ${hall.notes ?? ''}`;

// Props: where the halls API is, and whether the user may change halls.
export interface HallsManagerProps {
  apiBase: string;
  canManage: boolean;
  /** Whether Add hall is offered (defaults to canManage; only the Super Admin adds halls, owner request 2026-12-24). */
  canAdd?: boolean;
  /** Called after a hall is added, edited, activated, or deactivated. */
  onChanged?: () => void | Promise<void>;
}

// Loads the halls and renders the table plus the add/edit and status dialogs.
export function HallsManager({ apiBase, canManage, canAdd = canManage, onChanged }: HallsManagerProps) {
  const notify = useNotify();
  const { data, error, loading, reload } = useApiQuery<ConferenceHallView[]>(`${apiBase}/conference-halls`);
  const filters = useListFilter(data, hallText);
  const [editing, setEditing] = useState<{ hall: ConferenceHallView | null } | null>(null);
  const [form, setForm] = useState<HallForm>(toForm(null));
  const [toggling, setToggling] = useState<ConferenceHallView | null>(null);

  const bulkDelete: BulkDelete | undefined = canManage
    ? {
        kind: ['hall', 'halls'],
        rows: filters.paged.map((hall) => ({ id: hall.id, name: hall.name, path: `${apiBase}/conference-halls/${hall.id}` })),
        description: 'Only a hall that was never booked can be deleted. Deactivate a hall that has bookings.',
        onDeleted: () => {
          reload();
          void onChanged?.();
        },
      }
    : undefined;
  const rowDelete = useRowDelete(bulkDelete);

  // Updates one form field.
  const set = (key: keyof HallForm) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  // Opens the form for a new or an existing hall.
  function open(hall: ConferenceHallView | null) {
    setForm(toForm(hall));
    setEditing({ hall });
  }

  // Validates and saves the hall.
  async function save() {
    const problems: string[] = [];
    if (form.name.trim().length < 2) problems.push('Enter the hall name (at least 2 characters).');
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 5000) problems.push('Seats must be a whole number from 1 to 5,000.');
    if (!MONEY.test(form.hourlyRate.trim())) problems.push('Enter the hourly rate, for example 1500.');
    if (!MONEY.test(form.halfDayRate.trim())) problems.push('Enter the half-day rate, for example 5000.');
    if (!MONEY.test(form.fullDayRate.trim())) problems.push('Enter the full-day rate, for example 9000.');
    if (problems.length > 0) throw new FormValidationError(problems);
    const body = {
      name: form.name.trim(),
      capacity,
      hourlyRate: form.hourlyRate.trim(),
      halfDayRate: form.halfDayRate.trim(),
      fullDayRate: form.fullDayRate.trim(),
      notes: form.notes.trim(),
    };
    if (editing?.hall) await apiRequest('PATCH', `${apiBase}/conference-halls/${editing.hall.id}`, { body });
    else await apiRequest('POST', `${apiBase}/conference-halls`, { body });
    notify(editing?.hall ? 'Conference hall saved.' : 'Conference hall added.');
    reload();
    void onChanged?.();
  }

  return (
    <section aria-labelledby="halls-heading" className="ui-list-panel">
      <div className="ui-list-header flex items-center justify-between gap-3">
        <h2 id="halls-heading" className="ui-section-title">
          Conference halls
        </h2>
        {canAdd && (
          <Button onClick={() => open(null)}>
            <Icon name="plus" className="h-5 w-5" />
            Add hall
          </Button>
        )}
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && data.length > 0 && (
        <ListFilters idPrefix="halls" searchLabel="Search halls" search={filters.search} onSearch={filters.setSearch} status={filters.status} onStatus={filters.setStatus} />
      )}
      {data && data.length === 0 && (
        <EmptyState message={canAdd ? 'No conference halls. They are optional: add one only if this hotel has a conference or meeting hall to book.' : canManage ? 'No conference halls at this location. To add one, contact CloudMyHotel support.' : 'No conference halls at this location.'} />
      )}
      {data && data.length > 0 && filters.visible.length === 0 && <EmptyState message="No halls match these filters." />}
      {filters.visible.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable bulkDelete={bulkDelete}>
            <thead>
              <tr>
                <th>Hall</th>
                <th>Seats</th>
                <th>Hourly</th>
                <th>Half day</th>
                <th>Full day</th>
                <th>Upcoming</th>
                <th>Status</th>
                {canManage && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filters.paged.map((hall) => (
                <tr key={hall.id}>
                  <td>
                    <span className="font-medium">{hall.name}</span>
                    {hall.notes && <span className="block text-xs text-slate-500">{hall.notes}</span>}
                  </td>
                  <td className="tabular-nums">{hall.capacity}</td>
                  <td className="tabular-nums">{hall.hourlyRate}</td>
                  <td className="tabular-nums">{hall.halfDayRate}</td>
                  <td className="tabular-nums">{hall.fullDayRate}</td>
                  <td className="tabular-nums">{hall.upcomingBookings}</td>
                  <td>
                    <StatusBadge status={hall.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  {canManage && (
                    <td className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <RowEditButton label={`Edit hall ${hall.name}`} onClick={() => open(hall)} />
                        <RowActions
                          label={`Actions for hall ${hall.name}`}
                          actions={[
                            hall.isActive
                              ? { label: 'Deactivate hall', icon: 'toggleOff', tone: 'amber', onSelect: () => setToggling(hall) }
                              : { label: 'Activate hall', icon: 'toggleOn', tone: 'emerald', onSelect: () => setToggling(hall) },
                            ...rowDelete.actions(hall.id),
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
      <Pagination page={filters.page} pageSize={filters.pageSize} total={filters.visible.length} onPageChange={filters.setPage} onPageSizeChange={filters.setPageSize} />

      {rowDelete.dialog}
      <ConfirmDialog
        open={editing !== null}
        title={editing?.hall ? `Edit ${editing.hall.name}` : 'Add conference hall'}
        confirmLabel={editing?.hall ? 'Save hall' : 'Add hall'}
        onClose={() => setEditing(null)}
        onConfirm={save}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px]">
          <Field id="hall-name" label="Name" required>
            <input id="hall-name" className={inputClass} maxLength={80} value={form.name} onChange={(e) => set('name')(e.target.value)} />
          </Field>
          <Field id="hall-capacity" label="Seats" required>
            <input id="hall-capacity" inputMode="numeric" className={inputClass} value={form.capacity} onChange={(e) => set('capacity')(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field id="hall-hourly" label="Hourly rate" required>
            <input id="hall-hourly" inputMode="decimal" className={inputClass} value={form.hourlyRate} onChange={(e) => set('hourlyRate')(cleanMoney(e.target.value))} />
          </Field>
          <Field id="hall-half" label="Half-day rate" required>
            <input id="hall-half" inputMode="decimal" className={inputClass} value={form.halfDayRate} onChange={(e) => set('halfDayRate')(cleanMoney(e.target.value))} />
          </Field>
          <Field id="hall-full" label="Full-day rate" required>
            <input id="hall-full" inputMode="decimal" className={inputClass} value={form.fullDayRate} onChange={(e) => set('fullDayRate')(cleanMoney(e.target.value))} />
          </Field>
        </div>
        <Field id="hall-notes" label="Notes" hint="For example: projector, sound system, stage.">
          <input id="hall-notes" className={inputClass} maxLength={500} value={form.notes} onChange={(e) => set('notes')(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={toggling !== null}
        title={toggling?.isActive ? `Deactivate ${toggling?.name}?` : `Activate ${toggling?.name}?`}
        description={toggling?.isActive ? 'An inactive hall cannot be booked. A hall with upcoming bookings cannot be deactivated.' : 'The hall can be booked again.'}
        confirmLabel={toggling?.isActive ? 'Deactivate hall' : 'Activate hall'}
        tone={toggling?.isActive ? 'danger' : 'primary'}
        onClose={() => setToggling(null)}
        onConfirm={async () => {
          await apiRequest('POST', `${apiBase}/conference-halls/${toggling!.id}/${toggling!.isActive ? 'deactivate' : 'activate'}`);
          notify(toggling!.isActive ? 'Conference hall deactivated.' : 'Conference hall activated.');
          reload();
          void onChanged?.();
        }}
      />
    </section>
  );
}
