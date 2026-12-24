// One date range field in place of separate From / To dates (owner request 2026-12-23 "change these to one field date
// range selection instead of from and to date selection site wide"). The field shows the range ("1 Dec 2026 – 23 Dec
// 2026"); clicking it opens a calendar: the first click picks the first day, the second the last day (picked backwards,
// the two swap). The popup also has typed From / To dates (keyboard and screen-reader friendly), optional quick ranges,
// and a clear button when an empty range is allowed. The From / To inputs keep the ids `${idBase}-from` / `${idBase}-to`.
'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { compactInputClass } from './fields';
import { Icon } from './icons';

// A range of calendar dates as "YYYY-MM-DD" (both ends included); '' means not set.
export interface DateRange {
  from: string;
  to: string;
}

// A quick range offered in the popup.
export interface DateRangePreset {
  label: string;
  range: DateRange;
}

export interface DateRangeFieldProps {
  // Base of the ids: the button is `${idBase}-range`, the typed dates `${idBase}-from` and `${idBase}-to`.
  idBase: string;
  // What the range is for ("Dates", "Check-out date"); shown above the field unless hideLabel.
  label: string;
  value: DateRange;
  onChange: (range: DateRange) => void;
  min?: string;
  max?: string;
  presets?: DateRangePreset[];
  // Offers a button that empties the range (lists where "all dates" is allowed).
  clearable?: boolean;
  clearLabel?: string;
  // Text when no date is chosen.
  placeholder?: string;
  hideLabel?: boolean;
  // Label beside the field (row filters) instead of above it.
  inlineLabel?: boolean;
  fromLabel?: string;
  toLabel?: string;
  // Which edge of the field the popup lines up with.
  align?: 'start' | 'end';
  className?: string;
  buttonClassName?: string;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);
// "1 Dec 2026" for a "YYYY-MM-DD" date.
export const formatRangeDay = (day: string) => dayLabel.format(toTime(day));
// Today on this device as "YYYY-MM-DD".
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const monthStartOf = (day: string) => `${day.slice(0, 7)}-01`;
function shiftMonth(monthStart: string, by: number): string {
  const date = new Date(toTime(monthStart));
  date.setUTCMonth(date.getUTCMonth() + by);
  return toDay(date.getTime());
}

// The text shown in the field.
export function rangeText(range: DateRange, placeholder = 'Any dates'): string {
  if (range.from && range.to) return range.from === range.to ? formatRangeDay(range.from) : `${formatRangeDay(range.from)} – ${formatRangeDay(range.to)}`;
  if (range.from) return `From ${formatRangeDay(range.from)}`;
  if (range.to) return `Until ${formatRangeDay(range.to)}`;
  return placeholder;
}

// Common quick ranges worked out from a "today".
export function commonPresets(today: string): DateRangePreset[] {
  const monthStart = monthStartOf(today);
  const lastMonthEnd = toDay(toTime(monthStart) - DAY_MS);
  return [
    { label: 'Today', range: { from: today, to: today } },
    { label: 'Last 7 days', range: { from: toDay(toTime(today) - 6 * DAY_MS), to: today } },
    { label: 'This month', range: { from: monthStart, to: today } },
    { label: 'Last month', range: { from: monthStartOf(lastMonthEnd), to: lastMonthEnd } },
  ];
}

// Renders the field and its popup.
export function DateRangeField({
  idBase,
  label,
  value,
  onChange,
  min,
  max,
  presets,
  clearable = false,
  clearLabel = 'Clear dates',
  placeholder = 'Any dates',
  hideLabel = false,
  inlineLabel = false,
  fromLabel = 'From',
  toLabel = 'To',
  align = 'start',
  className = '',
  buttonClassName = '',
}: DateRangeFieldProps) {
  const [open, setOpen] = useState(false);
  // The first day picked in the calendar while waiting for the second click.
  const [pending, setPending] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthStartOf(value.from || value.to || localToday()));
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  // Where the popup sits on screen. It is fixed to the screen so a card or table that hides its overflow cannot cut it
  // off; it opens below the field, or above it when there is no room below, and stays inside the screen.
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const labelId = useId();
  const valueId = useId();

  // Closes on a click outside or Escape (focus goes back to the field).
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  // Works out the popup's place from the field. The app zoom (CSS zoom on the page) is taken out by comparing the
  // field's size on screen with its layout size.
  useLayoutEffect(() => {
    if (!open) return;
    function measure() {
      const field = button.current;
      const box = popup.current;
      if (!field || !box) return;
      const rect = field.getBoundingClientRect();
      const zoom = field.offsetWidth ? rect.width / field.offsetWidth : 1;
      const screenWidth = window.innerWidth / zoom;
      const screenHeight = window.innerHeight / zoom;
      const width = box.offsetWidth;
      const height = box.offsetHeight;
      const fieldTop = rect.top / zoom;
      const fieldBottom = rect.bottom / zoom;
      let left = align === 'end' ? rect.right / zoom - width : rect.left / zoom;
      left = Math.max(8, Math.min(left, screenWidth - width - 8));
      let top = fieldBottom + 6;
      if (top + height > screenHeight - 8 && fieldTop - 6 - height >= 8) top = fieldTop - 6 - height;
      setPlace({ top, left });
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, align, pending]);

  function close() {
    setPlace(null);
    setOpen(false);
    setPending(null);
    setHovered(null);
  }

  function toggle() {
    if (open) return close();
    setMonth(monthStartOf(value.from || value.to || localToday()));
    setOpen(true);
  }

  // Picks a day: the first click starts the range, the second ends it and closes the popup.
  function pick(day: string) {
    if (!pending) {
      setPending(day);
      return;
    }
    const [from, to] = day < pending ? [day, pending] : [pending, day];
    onChange({ from, to });
    close();
  }

  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  // The weeks of the shown month, Monday first; days of other months are blank.
  const weeks = useMemo(() => {
    const first = toTime(month);
    const lead = (new Date(first).getUTCDay() + 6) % 7;
    const next = toTime(shiftMonth(month, 1));
    const cells: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let time = first; time < next; time += DAY_MS) cells.push(toDay(time));
    while (cells.length % 7) cells.push(null);
    const rows: (string | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [month]);

  // The range drawn in the calendar: the chosen one, or the one being picked.
  const shown: DateRange = pending ? (hovered && hovered < pending ? { from: hovered, to: pending } : { from: pending, to: hovered ?? pending }) : value;
  const today = localToday();
  const text = rangeText(value, placeholder);
  const labelClass = inlineLabel ? 'text-xs font-semibold text-slate-500' : 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500';

  return (
    <div ref={wrapper} className={`relative ${inlineLabel ? 'flex items-center gap-2' : ''} ${className}`}>
      <span id={labelId} className={hideLabel ? 'sr-only' : labelClass}>
        {label}
      </span>
      <button
        ref={button}
        id={`${idBase}-range`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${valueId}`}
        data-testid="date-range-field"
        onClick={toggle}
        className={`${compactInputClass} flex min-w-0 cursor-pointer items-center gap-2 text-start ${buttonClassName}`}
      >
        <Icon name="calendar" className="h-[18px] w-[18px] shrink-0 text-slate-400" />
        <span id={valueId} className={`min-w-0 flex-1 truncate ${value.from || value.to ? '' : 'text-slate-400'}`}>
          {text}
        </span>
        <Icon name="chevronDown" className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          ref={popup}
          role="dialog"
          aria-label={label}
          style={place ? { top: place.top, left: place.left } : { top: 0, left: 0, visibility: 'hidden' }}
          className={`fixed z-50 flex w-[min(19.5rem,calc(100vw-2rem))] flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100`}
        >
          {presets && presets.length > 0 && (
            <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="ui-filter-pill"
                  aria-pressed={preset.range.from === value.from && preset.range.to === value.to}
                  onClick={() => {
                    onChange(preset.range);
                    close();
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
              {fromLabel}
              <input
                id={`${idBase}-from`}
                type="date"
                className={`${compactInputClass} min-w-0 px-2! text-xs!`}
                value={value.from}
                min={min}
                max={value.to || max}
                onChange={(e) => {
                  setPending(null);
                  onChange({ from: e.target.value, to: value.to });
                  if (e.target.value) setMonth(monthStartOf(e.target.value));
                }}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
              {toLabel}
              <input
                id={`${idBase}-to`}
                type="date"
                className={`${compactInputClass} min-w-0 px-2! text-xs!`}
                value={value.to}
                min={value.from || min}
                max={max}
                onChange={(e) => {
                  setPending(null);
                  onChange({ from: value.from, to: e.target.value });
                }}
              />
            </label>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border-none bg-transparent text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <Icon name="chevronLeft" className="h-[18px] w-[18px]" />
              </button>
              <span className="text-sm font-bold" aria-live="polite">
                {monthLabel.format(toTime(month))}
              </span>
              <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border-none bg-transparent text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <Icon name="chevronRight" className="h-[18px] w-[18px]" />
              </button>
            </div>
            <table className="w-full border-collapse text-center text-xs" role="grid" aria-label={monthLabel.format(toTime(month))} onMouseLeave={() => setHovered(null)}>
              <thead>
                <tr>
                  {WEEKDAYS.map((day) => (
                    <th key={day} scope="col" className="pb-1 text-[11px] font-semibold text-slate-400">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week, row) => (
                  <tr key={row}>
                    {week.map((day, col) => {
                      if (!day) return <td key={col} />;
                      const edge = day === shown.from || day === shown.to;
                      const inside = Boolean(shown.from && shown.to && day > shown.from && day < shown.to);
                      return (
                        <td key={col} className={`p-0 ${inside ? 'bg-emerald-50 dark:bg-emerald-900/30' : ''}`}>
                          <button
                            type="button"
                            disabled={!allowed(day)}
                            aria-label={formatRangeDay(day)}
                            aria-pressed={edge}
                            onClick={() => pick(day)}
                            onMouseEnter={() => pending && setHovered(day)}
                            className={`h-8 w-full cursor-pointer rounded-lg border-none text-xs transition-colors disabled:cursor-not-allowed disabled:text-slate-300 dark:disabled:text-slate-600 ${
                              edge ? 'bg-emerald-600 font-bold text-white' : `bg-transparent hover:bg-emerald-100 dark:hover:bg-emerald-900/50 ${day === today ? 'font-bold text-emerald-700 dark:text-emerald-300' : ''}`
                            }`}
                          >
                            {Number(day.slice(8))}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="m-0 mt-1 text-[11px] text-slate-400">{pending ? 'Now pick the last day.' : 'Pick the first day, then the last day.'}</p>
          </div>
          {clearable && (value.from || value.to) && (
            <button
              type="button"
              onClick={() => {
                onChange({ from: '', to: '' });
                close();
              }}
              className="cursor-pointer self-start border-none bg-transparent p-0 text-xs font-semibold text-emerald-700 hover:underline"
            >
              {clearLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
