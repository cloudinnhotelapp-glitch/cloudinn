// The charts of the report pages (owner request 2026-12-21 "all report section use report style like graph chart pie chart
// etc"): a day-by-day chart (lines or columns), a pie chart drawn as a ring, and a ranked bar list. They draw only figures
// the report already has; the tables stay below them with the exact amounts. Every point shows its values on hover, touch,
// or with the arrow keys. The colours were checked for colour-blind readers in light and dark; a colour is never the only
// way to tell two things apart, as each has its name beside it.
'use client';

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { formatDay } from '@/features/reservations/reservation-format';

// The colours in their fixed order; the seventh is the grey of "Other".
const COLORS =
  '[--chart-1:#00b894] [--chart-2:#257de0] [--chart-3:#f47230] [--chart-4:#6a4ce2] [--chart-5:#f2a600] [--chart-6:#ee7fac] [--chart-7:#94a3b8] dark:[--chart-1:#00a888] dark:[--chart-2:#338ced] dark:[--chart-3:#e76624] dark:[--chart-4:#9887ef] dark:[--chart-5:#d28e05] dark:[--chart-6:#e24d8b] dark:[--chart-7:#64748b]';
const SLOTS = 6;
const color = (slot: number) => `var(--chart-${slot})`;

// A short amount or count for the scale: 950, 12K, 6.35L, 2Cr in rupees; 12K, 1.5M elsewhere.
export function compactNumber(value: number, currency?: string): string {
  const steps: [number, string][] = currency === 'INR' ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  const size = Math.abs(value);
  for (const [step, unit] of steps) if (size >= step) return `${Number((value / step).toFixed(2))}${unit}`;
  return String(Number(value.toFixed(1)));
}

// Round scale lines that cover the values and zero.
function scale(values: number[], whole: boolean): number[] {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  let step = ([1, 2, 2.5, 5, 10].find((n) => n * power >= raw) ?? 10) * power;
  if (whole) step = Math.max(1, Math.ceil(step));
  const ticks: number[] = [];
  for (let n = Math.floor(low / step); n <= Math.ceil(high / step); n++) ticks.push(n * step);
  return ticks.length > 1 ? ticks : [0, step];
}

// "3 Dec" for a date.
const shortDay = (date: string) => formatDay(date).replace(/ \d{4}$/, '');

// Card frame with a heading.
export function ChartCard({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} data-testid="report-chart" className={`ui-card flex min-w-0 flex-col gap-4 p-4 ${COLORS} ${className}`}>
      <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">{title}</h2>
      {children}
    </section>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => <p className="m-0 flex min-h-32 flex-1 items-center justify-center text-center text-sm text-slate-500">{children}</p>;

export interface DaySeries {
  name: string;
  /** One value per day. */
  values: number[];
}

// Values by day: lines for one or two amounts to compare, columns for a single one. The pointer (or the arrow keys) picks a
// day, and one box shows all its values.
export function DayChart({ days, series, kind = 'line', format, axis, whole = false, empty }: { days: string[]; series: DaySeries[]; kind?: 'line' | 'column'; format: (value: number) => string; axis: (value: number) => string; whole?: boolean; empty: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  if (days.length === 0 || series.every((entry) => entry.values.every((value) => value === 0))) return <Nothing>{empty}</Nothing>;
  const ticks = scale(series.flatMap((entry) => entry.values), whole);
  const low = ticks[0]!;
  const high = ticks[ticks.length - 1]!;
  // Percentages of the plot: a day sits in the middle of its own band.
  const x = (index: number) => ((index + 0.5) / days.length) * 100;
  const y = (value: number) => ((high - value) / (high - low)) * 100;
  const every = Math.max(1, Math.ceil(days.length / 6));
  const active = picked === null || picked >= days.length ? null : picked;

  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setPicked(Math.max(0, Math.min(days.length - 1, Math.floor(((event.clientX - box.left) / box.width) * days.length))));
  }
  function key(event: KeyboardEvent) {
    const move = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Escape') setPicked(null);
    if (!move) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(days.length - 1, active === null ? (move > 0 ? 0 : days.length - 1) : active + move)));
  }
  const summary = (index: number) => `${formatDay(days[index]!)}: ${series.map((entry) => `${entry.name} ${format(entry.values[index] ?? 0)}`).join(', ')}`;

  return (
    <div className="flex flex-col gap-3">
      {series.length > 1 && (
        <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-slate-600 dark:text-slate-300">
          {series.map((entry, index) => (
            <li key={entry.name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ background: color(index + 1) }} />
              {entry.name}
            </li>
          ))}
        </ul>
      )}
      {/* Time runs left to right in every language. */}
      <div dir="ltr" className="flex gap-2 pt-2">
        <div aria-hidden="true" className="relative h-48 lg:h-64 w-10 shrink-0 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>
              {axis(tick)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="group"
            tabIndex={0}
            aria-label={`By day, ${series.map((entry) => entry.name).join(' and ')}. Use the left and right arrow keys.`}
            className="relative h-48 lg:h-64 touch-pan-y rounded outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setPicked(null)}
            onKeyDown={key}
            onBlur={() => setPicked(null)}
          >
            {ticks.map((tick) => (
              <span key={tick} aria-hidden="true" className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-slate-300 dark:border-slate-600' : 'border-slate-100 dark:border-slate-800'}`} style={{ top: `${y(tick)}%` }} />
            ))}
            {active !== null && kind === 'line' && <span aria-hidden="true" className="absolute inset-y-0 w-px bg-slate-300 dark:bg-slate-600" style={{ left: `${x(active)}%` }} />}
            {kind === 'line' ? (
              <>
                <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                  {series.length === 1 && <polygon points={`${x(0)},${y(0)} ${series[0]!.values.map((value, i) => `${x(i)},${y(value)}`).join(' ')} ${x(days.length - 1)},${y(0)}`} style={{ fill: color(1) }} opacity="0.1" />}
                  {series.map((entry, index) => (
                    <polyline key={entry.name} points={entry.values.map((value, i) => `${x(i)},${y(value)}`).join(' ')} fill="none" style={{ stroke: color(index + 1) }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                  ))}
                </svg>
                {/* The picked day, and always the last one. */}
                {series.map((entry, index) =>
                  [...new Set([days.length - 1, ...(active === null ? [] : [active])])].map((day) => (
                    <span key={`${entry.name}-${day}`} aria-hidden="true" className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white dark:ring-slate-900" style={{ left: `${x(day)}%`, top: `${y(entry.values[day] ?? 0)}%`, background: color(index + 1) }} />
                  )),
                )}
              </>
            ) : (
              series[0]!.values.map((value, index) => (
                <span key={days[index]} aria-hidden="true" className="absolute flex justify-center px-px" style={{ left: `${(index / days.length) * 100}%`, width: `${100 / days.length}%`, top: `${y(Math.max(0, value))}%`, height: `${Math.abs(y(value) - y(0))}%` }}>
                  <span className={`h-full w-full max-w-6 transition-opacity ${value < 0 ? 'rounded-b' : 'rounded-t'} ${active !== null && active !== index ? 'opacity-50' : ''}`} style={{ background: color(1) }} />
                </span>
              ))
            )}
            {active !== null && (
              <div aria-hidden="true" className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs leading-relaxed text-white shadow-lg dark:bg-slate-700" style={x(active) > 50 ? { right: `calc(${100 - x(active)}% + 10px)` } : { left: `calc(${x(active)}% + 10px)` }}>
                <span className="block text-slate-300">{formatDay(days[active]!)}</span>
                {series.map((entry, index) => (
                  <span key={entry.name} className="flex items-center gap-1.5">
                    <span className="h-0.5 w-3 rounded-full" style={{ background: color(index + 1) }} />
                    <strong className="tabular-nums">{format(entry.values[active] ?? 0)}</strong>
                    <span className="text-slate-300">{entry.name}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div aria-hidden="true" className="relative mt-2 h-4 text-[11px] text-slate-500 dark:text-slate-400">
            {days.map((day, index) =>
              index % every === 0 ? (
                <span key={day} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(index)}%` }}>
                  {shortDay(day)}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </div>
      <p role="status" className="sr-only">
        {active !== null ? summary(active) : ''}
      </p>
    </div>
  );
}

export interface Slice {
  label: string;
  value: number;
}

const RADIUS = 41;
const AROUND = 2 * Math.PI * RADIUS;

// A pie chart drawn as a ring, with the total in the middle and every part's name, value, and share beside it. More than
// six parts: the smallest are added up as "Other". Parts below zero cannot be drawn; they stay in the list.
export function PieChart({ label, slices, format, center, caption, empty }: { label: string; slices: Slice[]; format: (value: number) => string; center: (value: number) => string; caption: string; empty: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const used = slices.filter((slice) => slice.value !== 0);
  if (used.length === 0) return <Nothing>{empty}</Nothing>;
  let parts = used.map((slice, index) => ({ ...slice, slot: index + 1 }));
  if (parts.length > SLOTS) {
    const kept = [...parts].sort((a, b) => b.value - a.value).slice(0, SLOTS - 1);
    const rest = parts.filter((part) => !kept.includes(part));
    parts = [...kept.map((part, index) => ({ ...part, slot: index + 1 })), { label: `Other (${rest.length})`, value: rest.reduce((sum, part) => sum + part.value, 0), slot: SLOTS + 1 }];
  }
  const drawn = parts.filter((part) => part.value > 0);
  const all = drawn.reduce((sum, part) => sum + part.value, 0);
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const active = picked === null ? undefined : parts[picked];
  const share = (value: number) => {
    const percent = (value / all) * 100;
    return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
  };
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4">
      <div className="relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="15" className="stroke-slate-100 dark:stroke-slate-800" />
          {drawn.map((part, index) => {
            const before = drawn.slice(0, index).reduce((sum, entry) => sum + entry.value, 0);
            const length = (part.value / all) * AROUND;
            // A small gap between neighbours, never on a full ring.
            const gap = drawn.length > 1 ? Math.min(1.2, length / 2) : 0;
            const at = parts.indexOf(part);
            return (
              <circle
                key={part.label}
                cx="50"
                cy="50"
                r={RADIUS}
                fill="none"
                strokeWidth="15"
                strokeDasharray={`${length - gap} ${AROUND - length + gap}`}
                strokeDashoffset={-(before / all) * AROUND}
                style={{ stroke: color(part.slot) }}
                className={`transition-opacity ${picked !== null && picked !== at ? 'opacity-40' : ''}`}
                onPointerEnter={() => setPicked(at)}
                onPointerLeave={() => setPicked(null)}
              />
            );
          })}
        </svg>
        <p className="pointer-events-none absolute inset-0 m-0 flex flex-col items-center justify-center px-8 text-center text-xl font-bold text-slate-900 dark:text-white">
          {center(active ? active.value : total)}
          <span className="max-w-full truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">{active ? active.label : caption}</span>
        </p>
      </div>
      <ul aria-label={label} className="m-0 flex w-full list-none flex-col gap-0.5 p-0 text-sm">
        {parts.map((part, index) => (
          <li key={part.label} onPointerEnter={() => setPicked(index)} onPointerLeave={() => setPicked(null)} className={`flex items-center gap-2 rounded-lg px-2 py-1 ${picked === index ? 'bg-slate-50 dark:bg-slate-800' : ''}`}>
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ background: color(part.slot) }} />
            <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200" title={part.label}>
              {part.label}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">{format(part.value)}</span>
            <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{part.value > 0 ? share(part.value) : '–'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface BarItem {
  label: string;
  /** One value per series, in the order of `names`. */
  values: number[];
}

// Named bars, one row each (two bars per row to compare two values), with the value beside each bar.
export function BarChart({ label, items, names = [], format, limit = 10, empty }: { label: string; items: BarItem[]; names?: string[]; format: (value: number) => string; limit?: number; empty: string }) {
  const largest = Math.max(0, ...items.flatMap((item) => item.values));
  if (largest === 0) return <Nothing>{empty}</Nothing>;
  const shown = items.slice(0, limit);
  return (
    <div className="flex flex-col gap-3">
      {names.length > 1 && (
        <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-slate-600 dark:text-slate-300">
          {names.map((name, index) => (
            <li key={name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: color(index + 1) }} />
              {name}
            </li>
          ))}
        </ul>
      )}
      <ul aria-label={label} className="m-0 flex list-none flex-col gap-3 p-0">
        {shown.map((item, row) => (
          <li key={`${item.label}-${row}`} className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-sm font-medium text-slate-700 dark:text-slate-200" title={item.label}>
              {item.label}
            </span>
            {item.values.map((value, index) => (
              <span key={index} className="flex items-center gap-2" title={names[index] ? `${names[index]}: ${format(value)}` : undefined}>
                {/* The bar takes its share of the space left of the widest value. */}
                <span aria-hidden="true" className="min-w-0 flex-1">
                  <span className="block h-3 rounded-r" style={{ width: `${Math.max(value > 0 ? 0.5 : 0, (value / largest) * 100)}%`, background: color(index + 1) }} />
                </span>
                <span className="w-28 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                  {names[index] && <span className="sr-only">{names[index]}: </span>}
                  {format(value)}
                </span>
              </span>
            ))}
          </li>
        ))}
      </ul>
      {items.length > shown.length && <p className="m-0 text-xs text-slate-500">The first {shown.length} of {items.length}; the table has everyone.</p>}
    </div>
  );
}
