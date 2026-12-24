// The date range picker of the report pages (the Reports page and Staff Performance): quick ranges (this month, last
// month, last 7 or 30 days) and one date range field (owner request 2026-12-23; separate From / To dates before), at most REPORT_MAX_DAYS days. `shown` is the range on screen; a valid
// choice is passed to `onChoose`, an invalid one is explained through `onError`.
'use client';

import { REPORT_MAX_DAYS } from '@hms/shared';
import { DateRangeField } from '@/components/ui/date-range-field';
import { addDays } from '@/features/reservations/reservation-format';

// A chosen range of hotel dates (both ends included).
export interface Range {
  from: string;
  to: string;
}

// Days from one hotel date to another, both included.
const daysIn = (range: Range) => Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;

// The quick ranges, worked out from today at the hotel.
function presets(today: string): { label: string; range: Range }[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  return [
    { label: 'This month', range: { from: monthStart, to: today } },
    { label: 'Last month', range: { from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd } },
    { label: 'Last 7 days', range: { from: addDays(today, -6), to: today } },
    { label: 'Last 30 days', range: { from: addDays(today, -29), to: today } },
  ];
}

// Checks a range: an error message, or '' when it can be used.
export function rangeProblem(next: Range): string {
  if (next.from > next.to) return 'The first day must not be after the last day.';
  if (daysIn(next) > REPORT_MAX_DAYS) return `A report can cover at most ${REPORT_MAX_DAYS} days.`;
  return '';
}

// The quick range buttons and the From / To dates.
export function ReportRangePicker({ today, shown, onChoose, onError }: { today: string; shown: Range; onChoose: (range: Range) => void; onError: (message: string) => void }) {
  function choose(next: Range) {
    if (!next.from || !next.to) return;
    const problem = rangeProblem(next);
    onError(problem);
    if (!problem) onChoose(next);
  }
  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-2">
        {presets(today).map((preset) => (
          <button key={preset.label} type="button" className="ui-filter-pill" aria-pressed={preset.range.from === shown.from && preset.range.to === shown.to} onClick={() => choose(preset.range)}>
            {preset.label}
          </button>
        ))}
      </div>
      <DateRangeField idBase="report" label="Dates" inlineLabel value={shown} onChange={choose} align="end" className="w-full sm:w-auto" buttonClassName="flex-1 sm:w-[17rem] sm:flex-none" />
    </div>
  );
}
