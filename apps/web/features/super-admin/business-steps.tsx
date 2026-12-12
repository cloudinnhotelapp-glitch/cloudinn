// Pieces shared by the Super Admin's New business setup page and the business page (owner request 2026-11-26: "business
// view and edit same like add page"): the numbered step buttons, the step card, and the location picker of the floor,
// room type, and room steps.
'use client';

import type { ReactNode } from 'react';
import type { LocationDetail } from '@hms/shared';
import { compactInputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';

// One step: its address value, label, and icon.
export interface BusinessStep {
  id: string;
  label: string;
  icon: IconName;
}

// The numbered step buttons in one row with every label in full (owner request 2026-11-27: "adjust in single line with
// full text display not ..."): each button is as wide as its label, the row shares out any spare width, and on screens
// too narrow for all of them the row scrolls sideways instead of cutting names. Steps that cannot open yet are disabled.
export function StepNav<T extends BusinessStep>({ label, steps, current, onSelect, isLocked }: { label: string; steps: readonly T[]; current: T['id']; onSelect: (id: T['id']) => void; isLocked?: (step: T) => boolean }) {
  return (
    <nav aria-label={label}>
      <ol className="m-0 flex list-none gap-0.5 overflow-x-auto p-0 pb-1" data-testid="step-row">
        {steps.map((item, i) => {
          const selected = item.id === current;
          return (
            <li key={item.id} className="flex-auto">
              <button
                type="button"
                disabled={isLocked?.(item) ?? false}
                aria-current={selected ? 'step' : undefined}
                onClick={() => onSelect(item.id)}
                className={`flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-[5px] py-2 text-left text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  selected
                    ? 'border-brand-500 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-950 dark:text-brand-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${selected ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                  {i + 1}
                </span>
                <Icon name={item.icon} className="hidden h-4 w-4 shrink-0 2xl:block" />
                <StepLabel text={item.label} />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// A step label; a trailing "(optional)" is shown smaller and lighter so the row stays on one line.
function StepLabel({ text }: { text: string }) {
  const match = /^(.*?)\s*(\(optional\))$/.exec(text);
  if (!match) return <span>{text}</span>;
  return (
    <span>
      {match[1]} <span className="text-[11px] font-normal opacity-75">{match[2]}</span>
    </span>
  );
}

// One step's card: "Step n of m", the title, an optional action beside it, and the content.
export function StepCard({ number, total, title, action, children }: { number: number; total: number; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="business-step-title" data-testid="business-step" className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="m-0 text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-300">
            Step {number} of {total}
          </p>
          <h2 id="business-step-title" className="m-0 mt-1 text-lg font-extrabold text-slate-900 dark:text-white">
            {title}
          </h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// The location picker of the floor, room type, and room steps.
export function StepLocationPicker({ id, locations, value, onChange }: { id: string; locations: readonly LocationDetail[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-slate-700 dark:text-slate-200">
        Location
      </label>
      <select id={id} className={`${compactInputClass} w-auto min-w-56`} value={value} onChange={(e) => onChange(e.target.value)}>
        {locations.map((location) => (
          <option key={location.id} value={location.id}>
            {location.name}
          </option>
        ))}
      </select>
    </div>
  );
}
