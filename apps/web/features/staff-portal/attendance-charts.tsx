// The two charts of the Attendance Report (owner reference 2026-12-21): Attendance Overview, the attendance rate of each
// weekday of the month, and Status Summary, how the month's staff days were spent. Both are drawn from the report's own
// rows, so they follow its month and department; the table below them has the same figures per person. The rate is
// present days out of present, incomplete, and absent days; approved leave is not counted against anyone.
'use client';

import type { ReactNode } from 'react';
import type { AttendanceReportRow } from '@hms/shared';

// The weekdays in the report's order.
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// The lines of the 0–100% scale.
const TICKS = [100, 75, 50, 25, 0];

// A whole-number percentage, or null when there is nothing to count.
export function attendanceRate(present: number, others: number): number | null {
  return present + others === 0 ? null : Math.round((present / (present + others)) * 100);
}

// Adds up one figure over the rows.
const total = (rows: AttendanceReportRow[], pick: (row: AttendanceReportRow) => number) => rows.reduce((sum, row) => sum + pick(row), 0);

// Card frame with a heading.
function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="ui-card flex min-w-0 flex-col gap-6 p-4 sm:p-5">
      <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">{title}</h2>
      {children}
    </section>
  );
}

// Seven bars, Monday to Sunday. An API that does not send weekdays yet shows them empty.
export function AttendanceOverview({ rows }: { rows: AttendanceReportRow[] }) {
  const days = WEEKDAYS.map((name, index) => {
    const present = total(rows, (row) => row.weekdays?.[index]?.present ?? 0);
    const incomplete = total(rows, (row) => row.weekdays?.[index]?.incomplete ?? 0);
    const absent = total(rows, (row) => row.weekdays?.[index]?.absent ?? 0);
    return { name, present, incomplete, absent, rate: attendanceRate(present, incomplete + absent) };
  });
  return (
    <ChartCard title="Attendance Overview">
      <div className="flex gap-3">
        <div aria-hidden="true" className="relative h-44 w-9 shrink-0 text-[11px] tabular-nums text-slate-500">
          {TICKS.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${tick}%` }}>
              {tick}%
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            {TICKS.map((tick) => (
              <span key={tick} aria-hidden="true" className="absolute inset-x-0 border-t border-slate-100 dark:border-slate-800" style={{ bottom: `${tick}%` }} />
            ))}
            <ul aria-label="Attendance rate by weekday" className="relative m-0 grid h-full list-none grid-cols-7 gap-1 p-0">
              {days.map((day) => (
                <li
                  key={day.name}
                  tabIndex={0}
                  aria-label={day.rate === null ? `${day.name}: no days yet` : `${day.name}: ${day.rate}% (${day.present} present, ${day.incomplete} incomplete, ${day.absent} absent)`}
                  className="group relative flex h-full items-end justify-center rounded outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                >
                  <span aria-hidden="true" className="relative w-full max-w-8 rounded-t bg-brand-500 transition-opacity group-hover:opacity-80" style={{ height: `${day.rate ?? 0}%` }}>
                    <span className="absolute -inset-x-2 bottom-full pb-1 text-center text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">{day.rate === null ? '—' : `${day.rate}%`}</span>
                  </span>
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] leading-relaxed text-white shadow-lg group-last:left-auto group-last:right-0 group-last:translate-x-0 group-hover:block group-focus-visible:block dark:bg-slate-700">
                    <strong className="block">{day.name}</strong>
                    <span className="block">{day.present} present</span>
                    <span className="block">{day.incomplete} incomplete</span>
                    <span className="block">{day.absent} absent</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div aria-hidden="true" className="mt-2 grid grid-cols-7 gap-1 text-center text-xs text-slate-600 dark:text-slate-300">
            {WEEKDAYS.map((name) => (
              <span key={name}>{name.slice(0, 3)}</span>
            ))}
          </div>
        </div>
      </div>
    </ChartCard>
  );
}

// The ring's radius, and its length around.
const RADIUS = 42;
const AROUND = 2 * Math.PI * RADIUS;

// A ring of present, incomplete, and absent days with the attendance rate in the middle, and the figures beside it.
export function StatusSummary({ rows }: { rows: AttendanceReportRow[] }) {
  const present = total(rows, (row) => row.presentDays);
  const incomplete = total(rows, (row) => row.incompleteDays);
  const absent = total(rows, (row) => row.absentDays);
  const leave = total(rows, (row) => row.leaveDays);
  const all = present + incomplete + absent;
  const parts = [
    { label: 'Present', value: present, stroke: 'stroke-emerald-500', dot: 'bg-emerald-500' },
    { label: 'Incomplete', value: incomplete, stroke: 'stroke-amber-400', dot: 'bg-amber-400' },
    { label: 'Absent', value: absent, stroke: 'stroke-rose-500', dot: 'bg-rose-500' },
  ];
  const shown = parts.filter((part) => part.value > 0);
  const rate = attendanceRate(present, incomplete + absent);
  return (
    <ChartCard title="Status Summary">
      <div className="flex flex-1 flex-wrap items-center justify-center gap-x-6 gap-y-4">
        <div className="relative h-36 w-36 shrink-0">
          <svg viewBox="0 0 100 100" aria-hidden="true" className="h-full w-full -rotate-90">
            <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="11" className="stroke-slate-100 dark:stroke-slate-800" />
            {shown.map((part, index) => {
              const before = shown.slice(0, index).reduce((sum, entry) => sum + entry.value, 0);
              const length = (part.value / all) * AROUND;
              // A small gap between neighbours, never on a full ring.
              const gap = shown.length > 1 ? Math.min(1.5, length / 2) : 0;
              return <circle key={part.label} cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="11" strokeDasharray={`${length - gap} ${AROUND - length + gap}`} strokeDashoffset={-(before / all) * AROUND} className={part.stroke} />;
            })}
          </svg>
          <p className="absolute inset-0 m-0 flex flex-col items-center justify-center text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {rate === null ? '—' : `${rate}%`}
            <span className="text-[11px] font-medium text-slate-500">Attendance</span>
          </p>
        </div>
        <ul aria-label="Staff days by status" className="m-0 flex list-none flex-col gap-2.5 p-0 text-sm text-slate-700 dark:text-slate-200">
          {parts.map((part) => (
            <li key={part.label} className="flex items-center gap-2">
              <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-sm ${part.dot}`} />
              <span>{part.label}</span> <strong className="tabular-nums">{part.value}</strong> <span className="text-xs text-slate-500">{part.value === 1 ? 'day' : 'days'}</span>
            </li>
          ))}
          {leave > 0 && <li className="text-xs text-slate-500">Plus {leave} on leave, not counted</li>}
        </ul>
      </div>
    </ChartCard>
  );
}
