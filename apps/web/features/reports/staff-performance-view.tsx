// Staff Performance page (/reports/staff-performance, owner request 2026-12-22 "add new menu under reports to view staff
// perfomance"): the Staff Performance report of the Reports page on its own, with the same date range choice. It is
// credited by staff attendance, so it needs the Attendance feature.
'use client';

import { useState } from 'react';
import { Alert, EmptyState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay, hotelToday } from '@/features/reservations/reservation-format';
import { type Range, ReportRangePicker } from './report-range';
import { StaffPerformanceSection } from './staff-performance-section';

// Renders the page.
export function StaffPerformanceView() {
  const { info, can, hasFeature } = useBusinessSession();
  // No range chosen yet: the API's default, this month up to today.
  const [range, setRange] = useState<Range | null>(null);
  const [rangeError, setRangeError] = useState('');
  const location = info?.locations.find((l) => l.id === info.activeLocationId);
  const today = hotelToday(location?.timezone);
  const shown: Range = range ?? { from: `${today.slice(0, 7)}-01`, to: today };

  if (!can('reports.view')) return <EmptyState message="You do not have access to reports." />;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="ui-page-title">Staff Performance</h1>
          <p className="ui-page-subtitle">
            {location ? `${location.name} · ` : ''}
            {formatDay(shown.from)} – {formatDay(shown.to)}
          </p>
        </div>
        {hasFeature('attendance') && <ReportRangePicker today={today} shown={shown} onChoose={setRange} onError={setRangeError} />}
      </div>
      {rangeError && <Alert tone="error">{rangeError}</Alert>}
      {hasFeature('attendance') ? <StaffPerformanceSection range={range} ownPage /> : <EmptyState message="Staff Performance is worked out from staff attendance, which is not turned on for this business." />}
    </section>
  );
}
