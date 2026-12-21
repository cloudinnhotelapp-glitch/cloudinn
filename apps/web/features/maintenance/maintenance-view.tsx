// Maintenance page (owner request 2026-11-29: "Add a Maintenance menu to register complaints/issues against a specific
// room number. After room maintenance change to available"). Staff register an issue for a room of the active location
// (the room goes out of service until fixed, unless unticked), start work, and resolve it; when the room's last issue
// is resolved the room is available again. The server checks the rules again.
'use client';

import { useState, type FormEvent } from 'react';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_PRIORITY_LABELS,
  MAINTENANCE_STATUS_LABELS,
  type MaintenanceCategory,
  type MaintenanceIssueView,
  type MaintenanceList,
  type MaintenancePriority,
  type MaintenanceResolveResult,
  type MaintenanceRoomOption,
} from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { FormDrawer } from '@/components/ui/form-drawer';
import { Field, FormErrors, inputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { PastelTile } from '@/components/ui/pastel-tile';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { ScheduledMaintenance, useSchedulesChanged } from './maintenance-schedules';

// Colours of the priority and status labels.
const PRIORITY_TONE: Record<MaintenancePriority, string> = {
  LOW: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  NORMAL: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200',
  HIGH: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  URGENT: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200',
};
const STATUS_TONE = {
  OPEN: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
} as const;

// The page: counters, the register form, and the list.
export function MaintenanceView() {
  const { info, can } = useBusinessSession();
  const allowed = can('maintenance.manage');
  const [view, setView] = useState<'open' | 'resolved'>('open');
  const [search, setSearch] = useState('');
  const list = useApiQuery<MaintenanceList>(allowed ? '/maintenance/issues' : null, { view, search: search.trim() || undefined });
  const rooms = useApiQuery<MaintenanceRoomOption[]>(allowed ? '/maintenance/rooms' : null);
  const [resolving, setResolving] = useState<MaintenanceIssueView | null>(null);
  // The issue list comes first; "Register issue" opens the form in a side panel (owner request 2026-12-19).
  const [registering, setRegistering] = useState(false);
  const notify = useNotify();
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone ?? 'UTC';
  // Starting scheduled work (here or in the reminder popup) registers an issue and may take a room out of service.
  useSchedulesChanged(() => {
    list.reload();
    rooms.reload();
  });

  // Reloads the list and the room choices after a change.
  const reload = () => {
    list.reload();
    rooms.reload();
  };
  const bulkDelete: BulkDelete = {
    kind: ['issue', 'issues'],
    rows: (list.data?.items ?? []).map((issue) => ({ id: issue.id, name: `Room ${issue.room.roomNumber} · ${MAINTENANCE_CATEGORY_LABELS[issue.category]}`, path: `/maintenance/issues/${issue.id}` })),
    description: view === 'open' ? 'The issue is deleted, and its room is available again unless another open issue keeps it under maintenance. This cannot be undone.' : 'The issue leaves the history. This cannot be undone.',
    onDeleted: reload,
  };
  const rowDelete = useRowDelete(bulkDelete);

  if (!allowed) return <EmptyState message="You do not have access to maintenance." />;

  // Starts work on an issue.
  async function start(issue: MaintenanceIssueView) {
    try {
      await apiRequest('POST', `/maintenance/issues/${issue.id}/start`);
      notify(`Work started on room ${issue.room.roomNumber}.`);
      reload();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  const counts = list.data?.counts;
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="ui-page-title">Maintenance</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Register complaints and repairs for a room, and schedule regular maintenance with reminders. A room under maintenance is available again once its issues are resolved.</p>
        </div>
        <Button className="ml-auto" onClick={() => setRegistering(true)}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Register issue
        </Button>
      </div>

      <ul aria-label="Maintenance counts" className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
        <li>
          <PastelTile tone="peach" icon="build" value={counts?.open ?? 0} label="Open" labelInside />
        </li>
        <li>
          <PastelTile tone="blue" icon="clipboard" value={counts?.inProgress ?? 0} label="In progress" labelInside />
        </li>
        <li>
          <PastelTile tone="red" icon="alertTriangle" value={counts?.roomsOutOfService ?? 0} label="Rooms under maintenance" labelInside />
        </li>
        <li>
          <PastelTile tone="green" icon="checkCircle" value={counts?.resolved ?? 0} label="Resolved" labelInside />
        </li>
      </ul>

      <FormDrawer open={registering} title="Register issue" onClose={() => setRegistering(false)}>
        <RegisterIssue
          rooms={rooms.data ?? []}
          loading={rooms.loading && !rooms.data}
          onSaved={() => {
            setRegistering(false);
            reload();
          }}
        />
      </FormDrawer>

      <section aria-label="Maintenance issues" className="ui-list-panel">
        <div className="ui-list-header flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Show" className="flex flex-wrap gap-2">
            {(['open', 'resolved'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={view === value}
                onClick={() => setView(value)}
                className="ui-filter-pill"
              >
                {value === 'open' ? 'Open issues' : 'Resolved'}
              </button>
            ))}
          </div>
          <label className="sr-only" htmlFor="maintenance-search">
            Search issues
          </label>
          <input id="maintenance-search" className={`${searchInputClass} ml-auto max-w-xs`} placeholder="Room number or issue" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.loading && !list.data ? <LoadingState /> : null}
        {list.data && list.data.items.length === 0 && <EmptyState message={view === 'open' ? 'No open issues. All rooms are in order.' : 'No resolved issues yet.'} />}
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable bulkDelete={bulkDelete} aria-label={view === 'open' ? 'Open issues' : 'Resolved issues'}>
              <thead>
                <tr>
                  <th>Room</th>
                  <th>Issue</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>{view === 'open' ? 'Reported' : 'Resolved'}</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((issue) => (
                  <tr key={issue.id} data-testid={`issue-${issue.room.roomNumber}`}>
                    <td>
                      <div className="font-semibold">{issue.room.roomNumber}</div>
                      <div className="text-xs text-slate-500">
                        {issue.room.roomTypeName}{issue.room.floorName ? ` · ${issue.room.floorName}` : ''}
                      </div>
                    </td>
                    <td>
                      <div className="font-semibold">{MAINTENANCE_CATEGORY_LABELS[issue.category]}</div>
                      <div className="text-sm text-slate-600 dark:text-slate-300">{issue.description}</div>
                      {issue.blocksRoom && issue.status !== 'RESOLVED' && <div className="mt-1 text-xs font-semibold text-red-600">Room under maintenance</div>}
                      {issue.resolutionNote && <div className="mt-1 text-xs text-slate-500">Done: {issue.resolutionNote}</div>}
                    </td>
                    <td>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${PRIORITY_TONE[issue.priority]}`}>{MAINTENANCE_PRIORITY_LABELS[issue.priority]}</span>
                    </td>
                    <td>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[issue.status]}`}>{MAINTENANCE_STATUS_LABELS[issue.status]}</span>
                    </td>
                    <td className="whitespace-nowrap text-sm">
                      {formatDateTimeIn(view === 'open' ? issue.reportedAt : (issue.resolvedAt ?? issue.reportedAt), timezone)}
                      <div className="text-xs text-slate-500">by {view === 'open' ? issue.reportedBy : (issue.resolvedBy ?? '—')}</div>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {issue.status === 'OPEN' && (
                          <Button size="sm" variant="secondary" onClick={() => void start(issue)} aria-label={`Start work on room ${issue.room.roomNumber}`}>
                            Start
                          </Button>
                        )}
                        {issue.status !== 'RESOLVED' && (
                          <Button size="sm" onClick={() => setResolving(issue)} aria-label={`Resolve issue in room ${issue.room.roomNumber}`}>
                            Resolve
                          </Button>
                        )}
                        <RowActions label={`Actions for issue in room ${issue.room.roomNumber}`} actions={rowDelete.actions(issue.id)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
      </section>

      {/* Planned work with popup reminders (owner request 2026-12-11). */}
      <ScheduledMaintenance rooms={rooms.data ?? []} timezone={timezone} onIssueCreated={reload} />

      {rowDelete.dialog}
      <ResolveDialog
        issue={resolving}
        onClose={() => setResolving(null)}
        onResolved={(result) => {
          notify(result.roomAvailableAgain ? `Issue resolved. Room ${result.issue.room.roomNumber} is available again.` : `Issue resolved. Room ${result.issue.room.roomNumber} stays under maintenance for its other open issues.`);
          reload();
        }}
      />
    </section>
  );
}

// "Register issue" form.
function RegisterIssue({ rooms, loading, onSaved }: { rooms: MaintenanceRoomOption[]; loading: boolean; onSaved: () => void }) {
  const notify = useNotify();
  const [roomId, setRoomId] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory | ''>('');
  const [priority, setPriority] = useState<MaintenancePriority>('NORMAL');
  const [description, setDescription] = useState('');
  const [blocksRoom, setBlocksRoom] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const room = rooms.find((r) => r.id === roomId);
  // A room with a guest in it cannot be taken out of service.
  const canBlock = !room?.occupied;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!roomId) problems.push('Choose a room.');
    if (!category) problems.push('Choose the kind of issue.');
    if (description.trim().length < 3) problems.push('Describe the issue (at least 3 characters).');
    setErrors(problems);
    if (problems.length > 0) return;
    setSaving(true);
    try {
      await apiRequest('POST', '/maintenance/issues', { body: { roomId, category, priority, description: description.trim(), blocksRoom: blocksRoom && canBlock } });
      notify(blocksRoom && canBlock ? `Issue registered. Room ${room?.roomNumber} is under maintenance until it is fixed.` : `Issue registered for room ${room?.roomNumber}.`);
      setRoomId('');
      setCategory('');
      setPriority('NORMAL');
      setDescription('');
      setBlocksRoom(true);
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form aria-label="Register issue" className="flex flex-col gap-4" onSubmit={(e) => void submit(e)} noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="maintenance-room" label="Room number" required>
          <select id="maintenance-room" className={inputClass} value={roomId} disabled={loading} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">{loading ? 'Loading rooms…' : 'Choose a room'}</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.roomNumber} · {r.roomTypeName}
                {r.occupied ? ' (guest in house)' : r.outOfService ? ' (under maintenance)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field id="maintenance-category" label="Kind of issue" required>
          <select id="maintenance-category" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}>
            <option value="">Choose</option>
            {MAINTENANCE_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="maintenance-description" label="Complaint / issue" required>
        <textarea id="maintenance-description" className={`${inputClass} min-h-20`} maxLength={1000} placeholder="Bathroom tap leaking" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      {/* Required fields first (owner request 2026-12-01): Priority (it has a default) comes after the complaint. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="maintenance-priority" label="Priority">
          <select id="maintenance-priority" className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value as MaintenancePriority)}>
            {MAINTENANCE_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_PRIORITY_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className={`flex items-start gap-2 text-sm ${canBlock ? '' : 'opacity-60'}`}>
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={blocksRoom && canBlock} disabled={!canBlock} onChange={(e) => setBlocksRoom(e.target.checked)} />
        <span>
          <span className="font-semibold">Put the room under maintenance until it is fixed</span>
          <span className="block text-xs text-slate-500">
            {canBlock ? 'The room cannot be booked or checked in until the issue is resolved; it is available again after that.' : 'A guest is in this room, so it stays in service. The issue is still recorded.'}
          </span>
        </span>
      </label>
      <FormErrors messages={errors} />
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Register issue'}
        </Button>
      </div>
    </form>
  );
}

// "Resolve" popup with an optional note.
function ResolveDialog({ issue, onClose, onResolved }: { issue: MaintenanceIssueView | null; onClose: () => void; onResolved: (result: MaintenanceResolveResult) => void }) {
  const [note, setNote] = useState('');
  return (
    <ConfirmDialog
      open={issue !== null}
      title={issue ? `Resolve issue in room ${issue.room.roomNumber}?` : 'Resolve issue?'}
      description={issue?.blocksRoom ? 'The room becomes available again unless another open issue keeps it under maintenance.' : 'The issue is marked as resolved.'}
      confirmLabel="Mark resolved"
      onClose={() => {
        setNote('');
        onClose();
      }}
      onConfirm={async () => {
        const result = await apiRequest<MaintenanceResolveResult>('POST', `/maintenance/issues/${issue!.id}/resolve`, { body: { note: note.trim() || null } });
        setNote('');
        onResolved(result);
      }}
    >
      {issue && (
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">
          {MAINTENANCE_CATEGORY_LABELS[issue.category]}: {issue.description}
        </p>
      )}
      <Field id="maintenance-resolve-note" label="What was done (optional)">
        <input id="maintenance-resolve-note" maxLength={500} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}
