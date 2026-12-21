// Form building blocks: a labelled field wrapper, shared input styles, a search field, and a box listing form errors.
// Values follow the reference app's forms: slate-50 filled inputs with a slate-200 border and 12px radius, an emerald focus
// ring, 12px uppercase semibold slate-500 labels with a red asterisk, and pill-shaped search and filter controls.
import type { InputHTMLAttributes, ReactNode } from 'react';
import { Icon } from './icons';

// Shared Tailwind classes for text inputs, selects, and text areas (reference: px-4 py-2.5 border-slate-200 rounded-xl
// text-sm bg-slate-50). Focus shows one border in the brand colour, with no extra ring (owner request 2026-11-27).
export const inputClass =
  'ui-input w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-brand-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-red-400 aria-[invalid=true]:bg-red-50/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

// Pill-shaped filter control for toolbars (reference: py-2 border-slate-200 rounded-full text-sm bg-slate-50); sized to
// its content unless a width is added.
export const compactInputClass =
  'ui-input rounded-full border border-slate-200 bg-slate-50 py-2 pl-4 pr-8 text-sm text-slate-700 outline-none transition-colors focus:border-brand-500 focus:bg-white dark:focus:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

// Pill-shaped search box without an icon, for toolbars that submit on Enter (reference: py-2 rounded-full bg-slate-50).
export const searchPillClass =
  'ui-input rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-700 placeholder:text-slate-400 outline-none transition-colors focus:border-brand-500 focus:bg-white dark:focus:bg-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

// Pill-shaped search box with room for the leading search icon (reference: w-[280px] py-2 pl-9 pr-4 rounded-full).
// "ui-search" (no styles) marks it as a search box, so its text is not capitalised (components/form-capitalize.tsx).
export const searchInputClass =
  'ui-input ui-search w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-sm text-slate-700 placeholder:text-slate-400 outline-none transition-colors focus:border-brand-500 focus:bg-white dark:focus:bg-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

// Props for a labelled field.
export interface FieldProps {
  id: string;
  /** Usually plain text; may hold a shorter phone version of the text (see the registration room types). */
  label: ReactNode;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}

// Wraps one input with its label, optional hint, and validation message (linked for screen readers).
export function Field({ id, label, error, hint, required, children }: FieldProps) {
  return (
    // data-field marks it for FormErrors, which puts a message naming this label in the slot below the input.
    <div data-field="" className="flex flex-col gap-1.5">
      <label htmlFor={id} className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
        {/* The asterisk is visual only, so screen readers announce the plain label text. */}
        {required && (
          <span aria-hidden="true" className="text-red-500">
            {' *'}
          </span>
        )}
      </label>
      {children}
      <div data-field-error-slot="" className="contents" />
      {hint && !error && (
        <p id={`${id}-hint`} className="text-[12px] leading-snug text-slate-400">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-center gap-1 text-[12px] font-medium text-red-600">
          <Icon name="error" className="h-3.5 w-3.5" />
          {error}
        </p>
      )}
    </div>
  );
}

// Shown below the field each message names, with the rest in a small box (owner request 2026-12-18); see form-errors.tsx.
export { FormErrors } from './form-errors';

// Pill search box with a leading magnifier icon (the reference's table search); the label is for screen readers.
export function SearchField({ id, label, className = '', ...rest }: { id: string; label: string; className?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
      <input id={id} type="search" className={searchInputClass} {...rest} />
    </div>
  );
}

// The required fields of a form, first and together in one bordered box (owner request 2026-12-13 "all form fields
// required fields at top of the form and make it one box"; owner answer "yes" to doing it on the business forms). A
// fieldset named by its title; the optional fields follow below it. "className" sets the layout inside (by default the
// two-column field grid).
export function RequiredFields({ title = 'Required details', children, className = 'grid grid-cols-1 gap-4 sm:grid-cols-2' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    // Fields inside the box are white so they stand out from its tinted background (owner request 2026-12-18 "required box
    // fields background change to white for visible"); read-only, disabled and invalid fields keep their own look.
    <fieldset
      data-testid="required-fields"
      className="ui-required-box m-0 min-w-0 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/40 [&_.ui-input:not([readonly]):not(:disabled):not([aria-invalid=true])]:bg-white! dark:[&_.ui-input:not([readonly]):not(:disabled):not([aria-invalid=true])]:bg-slate-900!"
    >
      <legend className="sr-only">{title}</legend>
      <p aria-hidden="true" className="m-0 mb-3 text-sm font-bold text-slate-800 dark:text-white">
        {title}
      </p>
      <div className={className}>{children}</div>
    </fieldset>
  );
}
