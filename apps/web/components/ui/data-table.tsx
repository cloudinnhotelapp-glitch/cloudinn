// The table of a list whose rows the signed-in person can delete: a checkbox at the start of each such row, one in the
// heading that selects the whole page, and a bar with Delete for the selected rows (owner requests 2026-12-21 "lists tables
// like this checkbox on starting" and "add checkbox only with delete option available"). A list without a delete uses a
// plain <table className="ui-table">; without `bulkDelete` (or with no deletable row on screen) this is the same plain table.
// Write it like a normal table: a <thead>, and a <tbody> whose <tr>s have the record's id as key. The checkboxes go inside
// the first column, before its text, so columns and the phone cards (one line per cell) stay as they are.
// The selection is for the rows on screen: another page, or a filter that hides a row, leaves it out.
'use client';

import { Children, cloneElement, isValidElement, useEffect, useId, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { BulkDeleteDialog, type BulkDelete, type BulkDeleteRow } from './bulk-delete';
import { Icon } from './icons';

type AnyElement = ReactElement<{ children?: ReactNode }>;

const isElement = (node: ReactNode, type: string): node is AnyElement => isValidElement(node) && node.type === type;

// Sent when a row is ticked: a page can hold several lists, and only one of them has a selection (and its bar) at a time.
const SELECTING = 'ui-table-selecting';

const CHECKBOX = 'ui-row-check m-0 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand-600';

// Puts something before the content of a row's first cell. The cell is named by its content alone (id), so a screen reader
// does not read the checkbox out as part of every column or person.
function withLead(row: AnyElement, lead: ReactNode, id: string, extra?: object): ReactNode {
  let done = false;
  const cells = Children.map(row.props.children, (cell) => {
    if (done || !(isElement(cell, 'td') || isElement(cell, 'th'))) return cell;
    done = true;
    return cloneElement(
      cell,
      { 'aria-labelledby': id } as object,
      <div className="ui-select-cell flex items-center gap-3">
        {lead}
        <div id={id} className="min-w-0">
          {cell.props.children}
        </div>
      </div>,
    );
  });
  return cloneElement(row, extra, cells);
}

// Renders the table with its checkboxes, and the bar while something is selected.
export function DataTable({ children, className = '', bulkDelete, ...rest }: ComponentProps<'table'> & { bulkDelete?: BulkDelete }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState<BulkDeleteRow[] | null>(null);
  const baseId = useId();
  const rows = bulkDelete?.rows ?? [];
  const selected = rows.filter((row) => chosen.has(row.id));
  const all = rows.length > 0 && selected.length === rows.length;

  // Clears this selection when another list of the page gets one.
  useEffect(() => {
    const clear = (event: Event) => (event as CustomEvent<string>).detail !== baseId && setChosen(new Set());
    window.addEventListener(SELECTING, clear);
    return () => window.removeEventListener(SELECTING, clear);
  }, [baseId]);
  const choose = (ids: string[]) => {
    window.dispatchEvent(new CustomEvent(SELECTING, { detail: baseId }));
    setChosen(new Set(ids));
  };
  // Selects or clears one row. Rows that are no longer on screen are forgotten.
  const toggle = (id: string, on: boolean) => choose([...selected.map((row) => row.id).filter((other) => other !== id), ...(on ? [id] : [])]);

  const content =
    rows.length === 0
      ? children
      : Children.map(children, (part) => {
          if (isElement(part, 'thead')) {
            const box = (
              <input
                type="checkbox"
                aria-label="Select all rows"
                className={CHECKBOX}
                checked={all}
                ref={(input) => {
                  if (input) input.indeterminate = selected.length > 0 && !all;
                }}
                onChange={(event) => choose(event.target.checked ? rows.map((row) => row.id) : [])}
              />
            );
            return cloneElement(
              part,
              undefined,
              Children.map(part.props.children, (row, index) => (index === 0 && isElement(row, 'tr') ? withLead(row, box, `${baseId}-head`) : row)),
            );
          }
          if (isElement(part, 'tbody')) {
            const body = Children.map(part.props.children, (row, index) => {
              if (!isElement(row, 'tr') || row.key === null) return row;
              const id = row.key;
              // A row that cannot be deleted keeps the space, so the first column stays in line.
              if (!rows.some((other) => other.id === id)) return withLead(row, <span aria-hidden="true" className="w-4 shrink-0" />, `${baseId}-${index}`);
              const on = chosen.has(id);
              const box = <input type="checkbox" aria-label={`Select row ${index + 1}`} className={CHECKBOX} checked={on} onChange={(event) => toggle(id, event.target.checked)} />;
              return withLead(row, box, `${baseId}-${index}`, { 'data-selected': on ? '' : undefined });
            });
            return cloneElement(part, undefined, body);
          }
          return part;
        });

  return (
    <>
      <table className={`ui-table ${className}`.trim()} {...rest}>
        {content}
      </table>
      {selected.length > 0 && (
        <div role="region" aria-label="Selected rows" className="ui-selection-bar fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-slate-900 py-1.5 pl-4 pr-1.5 text-sm font-semibold text-white shadow-xl sm:bottom-6 dark:border dark:border-slate-600 dark:bg-slate-800">
          <span role="status" className="mr-2">
            {selected.length} selected
          </span>
          <button type="button" onClick={() => setDeleting(selected)} className="flex min-h-9 items-center gap-1.5 rounded-full border-0 bg-red-600 px-3 text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Icon name="trash" className="h-[18px] w-[18px]" />
            Delete
          </button>
          <button type="button" onClick={() => setChosen(new Set())} className="flex min-h-9 items-center gap-1.5 rounded-full border-0 bg-transparent px-3 text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Icon name="close" className="h-[18px] w-[18px]" />
            Clear
          </button>
        </div>
      )}
      {bulkDelete && deleting && <BulkDeleteDialog bulk={bulkDelete} selected={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}
