// "Delete" for the selected rows of a list (owner request 2026-12-21 "add checkbox only with delete option available"): one
// popup that names the records, then the same DELETE request as each row's own Delete, one record after the other. The
// server's rules and permissions stay as they are: a record it refuses is kept and named with the reason.
'use client';

import type { DeletionCheck } from '@hms/shared';
import { useEffect, useState } from 'react';
import { ApiError, apiRequest, errorMessages, FormValidationError } from '@/lib/api-client';
import { ConfirmDialog } from './confirm-dialog';
import { useNotify } from './notifications';
import type { RowAction } from './row-actions';

// One record that can be deleted.
export interface BulkDeleteRow {
  /** The key of its <tr>. */
  id: string;
  /** Name shown in the popup, such as "Room 101". */
  name: string;
  /** API path that DELETE removes or archives. */
  path: string;
}

// How the selected rows of a list are deleted.
export interface BulkDelete {
  /** Lower-case record type for one and for several: ['expense', 'expenses']. */
  kind: [one: string, many: string];
  /** The rows on screen that the signed-in person can delete. */
  rows: BulkDeleteRow[];
  /** What deleting does, when the server does not say it for each record (see check). */
  description?: string;
  /** The server is asked first what happens to each record: `${path}/${check}` answers with a DeletionCheck. */
  check?: 'deletion-check' | 'purge-check';
  /** Called with the ids of the deleted records, when there are any (reload the list). */
  onDeleted: (ids: string[]) => void;
}

// Delete of one row, from its own menu or button: the same popup as for the selected rows. `actions(id)` gives the menu entry
// (nothing for a row that cannot be deleted); render `dialog` once beside the table.
export function useRowDelete(bulk: BulkDelete | undefined) {
  const [chosen, setChosen] = useState<BulkDeleteRow[] | null>(null);
  const find = (id: string) => bulk?.rows.find((row) => row.id === id);
  const ask = (id: string) => {
    const row = find(id);
    if (row) setChosen([row]);
  };
  return {
    ask,
    can: (id: string) => find(id) !== undefined,
    actions: (id: string): RowAction[] => (find(id) ? [{ label: 'Delete', icon: 'trash', tone: 'red', onSelect: () => ask(id) }] : []),
    dialog: bulk && chosen ? <BulkDeleteDialog bulk={bulk} selected={chosen} onClose={() => setChosen(null)} /> : null,
  };
}

// The popup for one selection; mounted while it is open.
export function BulkDeleteDialog({ bulk, selected, onClose }: { bulk: BulkDelete; selected: BulkDeleteRow[]; onClose: () => void }) {
  const notify = useNotify();
  const [rows, setRows] = useState(selected);
  // The server's answer for each record: what happens to it, or why that is not known.
  const [checks, setChecks] = useState<Record<string, DeletionCheck | string>>({});
  const { check } = bulk;

  useEffect(() => {
    if (!check) return;
    let open = true;
    for (const row of selected) {
      apiRequest<DeletionCheck>('GET', `${row.path}/${check}`)
        .catch((error: unknown) => errorMessages(error).join(' '))
        .then((answer) => open && setChecks((current) => ({ ...current, [row.id]: answer })));
    }
    return () => {
      open = false;
    };
  }, [check, selected]);

  // Why a record cannot be deleted, or null.
  const refused = (row: BulkDeleteRow) => {
    const answer = checks[row.id];
    if (typeof answer === 'string') return answer;
    return answer?.action === 'BLOCKED' ? [answer.summary, ...answer.blockers].join(' ') : null;
  };
  const ready = !check || rows.every((row) => checks[row.id] !== undefined);
  const allowed = rows.filter((row) => !refused(row));
  const count = (number: number) => `${number} ${bulk.kind[number === 1 ? 0 : 1]}`;

  // Deletes one after the other. The popup stays open with the refused records, if there are any.
  async function confirm() {
    const done: string[] = [];
    const failed: { row: BulkDeleteRow; why: string }[] = [];
    for (const row of allowed) {
      try {
        await apiRequest('DELETE', row.path);
      } catch (error) {
        // Already gone, for example deleted together with a record before it.
        if (!(error instanceof ApiError && error.status === 404)) {
          failed.push({ row, why: errorMessages(error).join(' ') });
          continue;
        }
      }
      done.push(row.id);
    }
    if (done.length > 0) {
      notify(`${count(done.length)} deleted.`);
      bulk.onDeleted(done);
    }
    if (failed.length > 0) {
      setRows(failed.map(({ row }) => row));
      throw new FormValidationError(failed.map(({ row, why }) => `${row.name}: ${why}`));
    }
  }

  return (
    <ConfirmDialog
      open
      tone="danger"
      icon="trash"
      title={`Delete ${count(rows.length)}?`}
      description={bulk.description}
      confirmLabel={ready && allowed.length > 0 && allowed.length < rows.length ? `Delete ${allowed.length} of ${rows.length}` : 'Delete'}
      confirmDisabled={!ready || allowed.length === 0}
      onConfirm={confirm}
      onClose={onClose}
    >
      <ul aria-label="Selected records" className="ui-scroll m-0 flex max-h-72 list-none flex-col divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-0 text-sm dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800">
        {rows.map((row) => {
          const answer = checks[row.id];
          const why = refused(row);
          return (
            <li key={row.id} className="px-4 py-2.5">
              <span className="font-semibold text-slate-900 dark:text-white">{row.name}</span>
              {check && !answer && <span className="block text-xs text-slate-500">Checking linked records…</span>}
              {why && <span className="block text-xs text-red-700 dark:text-red-300">Not deleted: {why}</span>}
              {!why && typeof answer === 'object' && (
                <span className="block text-xs text-slate-500">
                  {answer.summary}
                  {check === 'purge-check' && answer.linked.length > 0 && ` Deleted with it: ${answer.linked.map((item) => `${item.label}: ${item.count}`).join(' · ')}.`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </ConfirmDialog>
  );
}
