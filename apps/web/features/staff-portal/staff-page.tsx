// Building blocks shared by every Staff Management page (owner reference 2026-12-21 "staff management pages follow this
// layout with our theme"): the page header (breadcrumb, title, description, and the page's actions on the right), the
// figure tiles, the person cell with a round initials picture, and the filter row above a list. Colours are the app's own
// theme tokens, so both themes and dark mode follow.
import type { ReactNode, Ref } from 'react';
import { compactInputClass } from '@/components/ui/fields';
import { Avatar } from '@/components/ui/avatar';
import { Icon, type IconName } from '@/components/ui/icons';

// Breadcrumb, title, and description on the left; the page's buttons and date boxes on the right (below on phones).
export function StaffPageHeader({ title, subtitle, children, actionsRef }: { title: string; subtitle: string; children?: ReactNode; actionsRef?: Ref<HTMLDivElement> }) {
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Breadcrumb">
        <ol className="m-0 flex list-none items-center gap-1.5 p-0 text-xs text-slate-500">
          <li>Staff Management</li>
          <li aria-hidden="true">
            <Icon name="chevronRight" className="h-4 w-4 text-slate-400" />
          </li>
          <li aria-current="page" className="font-semibold text-slate-900 dark:text-white">
            {title}
          </li>
        </ol>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="ui-page-title">{title}</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">{subtitle}</p>
        </div>
        <div ref={actionsRef} className="flex max-w-full flex-wrap items-center gap-2">
          {children}
        </div>
      </div>
    </div>
  );
}

// Tile colours: a faint tint, and a round icon in the stronger colour.
const TILE_TONES = {
  blue: { tile: 'border-blue-100 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/40', icon: 'bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-200' },
  green: { tile: 'border-emerald-100 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/40', icon: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900 dark:text-emerald-200' },
  orange: { tile: 'border-orange-100 bg-orange-50/60 dark:border-orange-900 dark:bg-orange-950/40', icon: 'bg-orange-100 text-orange-600 dark:bg-orange-900 dark:text-orange-200' },
  violet: { tile: 'border-violet-100 bg-violet-50/60 dark:border-violet-900 dark:bg-violet-950/40', icon: 'bg-violet-100 text-violet-600 dark:bg-violet-900 dark:text-violet-200' },
  red: { tile: 'border-red-100 bg-red-50/60 dark:border-red-900 dark:bg-red-950/40', icon: 'bg-red-100 text-red-600 dark:bg-red-900 dark:text-red-200' },
} as const;

// One figure: a round icon, the value, its name, and an optional small note.
export function StatTile({ icon, tone, value, label, note }: { icon: IconName; tone: keyof typeof TILE_TONES; value: ReactNode; label: string; note?: string }) {
  return (
    <div data-testid="staff-stat" className={`flex min-w-0 items-center gap-3 rounded-2xl border p-3 shadow-sm sm:gap-4 sm:p-4 ${TILE_TONES[tone].tile}`}>
      <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full sm:h-12 sm:w-12 ${TILE_TONES[tone].icon}`}>
        <Icon name={icon} className="h-5 w-5 sm:h-6 sm:w-6" />
      </span>
      <dl className="m-0 flex min-w-0 flex-col-reverse">
        <dt className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {label}
          {note && <span className="block text-[11px] font-normal text-slate-500">{note}</span>}
        </dt>
        <dd className="m-0 break-words text-lg font-bold leading-tight tabular-nums text-slate-900 sm:text-2xl dark:text-white">{value}</dd>
      </dl>
    </div>
  );
}

// The Name cell of a staff table: the picture, the name, and small details below it.
export function PersonCell({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={name} />
      <div className="min-w-0">
        <span className="block font-semibold text-slate-900 dark:text-white">{name}</span>
        {children}
      </div>
    </div>
  );
}

// One select in a filter row; its label is for screen readers, as the first choice says what it filters.
export function FilterSelect({ id, label, value, onChange, disabled, children }: { id: string; label: string; value: string; onChange: (value: string) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 max-sm:w-full">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} className={`${compactInputClass} w-full sm:w-auto sm:min-w-40 sm:max-w-56`} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </div>
  );
}

// Clears a page's filters.
export function ResetFilters({ disabled, onReset }: { disabled: boolean; onReset: () => void }) {
  return (
    <button type="button" className="ui-chip-button justify-center py-2.5 max-sm:w-full" disabled={disabled} onClick={onReset}>
      <Icon name="reset" className="h-4 w-4" />
      Reset
    </button>
  );
}

// A date or month box with its label in front, for the page header.
export function HeaderDate({ id, label, type, value, max, onChange }: { id: string; label: string; type: 'date' | 'month'; value: string; max?: string; onChange: (value: string) => void }) {
  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="text-xs font-semibold text-slate-500">
        {label}
      </label>
      <input id={id} type={type} className={`${compactInputClass} pr-3`} value={value} max={max} onChange={(event) => event.target.value && onChange(event.target.value)} />
    </span>
  );
}
