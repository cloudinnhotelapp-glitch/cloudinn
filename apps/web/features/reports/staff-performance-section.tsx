// Staff Performance section of the Reports page (owner request 2026-11-29): who collected the most and did the most
// check-ins in the chosen range, credited to the staff on duty at the time by their attendance (see the note under the
// table for the rule). Uses the same range as the rest of the Reports page.
'use client';

import type { StaffPerformance } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { titleCase } from '@/lib/format';
import { BarChart, ChartCard } from './charts';

// A count that may be shared (1.5 check-ins).
const count = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

// The section; `range` is the Reports page's range (null: the API's default, this month).
export function StaffPerformanceSection({ range }: { range: { from: string; to: string } | null }) {
  const report = useApiQuery<StaffPerformance>('/reports/staff-performance', range ?? undefined);
  const data = report.data;
  const money = (value: string) => formatMoney(value, data?.currencyCode ?? 'INR');

  return (
    <section aria-labelledby="staff-performance-title" className="ui-card flex min-w-0 flex-col gap-4 p-4">
      <div>
        <h2 id="staff-performance-title" className="m-0 text-base font-bold text-slate-900 dark:text-white">
          Staff Performance
        </h2>
        <p className="m-0 mt-1 text-xs text-slate-500">Amounts collected and check-ins, credited to the staff on duty at the time (from staff attendance).</p>
      </div>
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {report.loading && !data ? <LoadingState /> : null}
      {data && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Highlight
              testId="top-collector"
              icon="payments"
              title="Highest amount collected"
              who={data.topCollector?.names.join(', ') ?? 'No payments yet'}
              value={data.topCollector ? money(data.topCollector.amount) : '—'}
            />
            <Highlight
              testId="top-check-ins"
              icon="key"
              title="Most check-ins"
              who={data.topCheckIns?.names.join(', ') ?? 'No check-ins yet'}
              value={data.topCheckIns ? `${count(data.topCheckIns.count)} check-in${data.topCheckIns.count === 1 ? '' : 's'}` : '—'}
            />
          </div>
          {/* One person has nobody to be compared with; the figures above and the table say it already. */}
          {data.staff.length > 1 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard title="Collected by staff">
                <BarChart label="Amount collected by staff" items={[...data.staff].sort((a, b) => Number(b.amountCollected) - Number(a.amountCollected)).map((row) => ({ label: row.name, values: [Math.max(0, Number(row.amountCollected))] }))} format={(value) => money(value.toFixed(2))} empty="No payments yet." />
              </ChartCard>
              <ChartCard title="Check-ins by staff">
                <BarChart label="Check-ins by staff" items={[...data.staff].sort((a, b) => b.checkIns - a.checkIns).map((row) => ({ label: row.name, values: [row.checkIns] }))} format={count} empty="No check-ins yet." />
              </ChartCard>
            </div>
          )}
          {data.staff.length === 0 ? (
            <EmptyState message="No staff attendance in this period." />
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label="Staff performance">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th className="text-right">Amount collected</th>
                    <th className="text-right">Payments</th>
                    <th className="text-right">Check-ins</th>
                    <th className="text-right">Hours on duty</th>
                  </tr>
                </thead>
                <tbody>
                  {data.staff.map((row) => (
                    <tr key={row.userId}>
                      <td>
                        <div className="font-semibold">{row.name}</div>
                        <div className="text-xs text-slate-500">{titleCase(row.role)}</div>
                      </td>
                      <td className="text-right tabular-nums">{money(row.amountCollected)}</td>
                      <td className="text-right tabular-nums">{count(row.payments)}</td>
                      <td className="text-right tabular-nums">{count(row.checkIns)}</td>
                      <td className="text-right tabular-nums">{row.hoursOnDuty.toFixed(1)}</td>
                    </tr>
                  ))}
                  {(data.notOnDuty.payments > 0 || data.notOnDuty.checkIns > 0) && (
                    <tr data-testid="not-on-duty">
                      <td>
                        <div className="font-semibold">Not on duty</div>
                        <div className="text-xs text-slate-500">Nobody had punched in at the time</div>
                      </td>
                      <td className="text-right tabular-nums">{money(data.notOnDuty.amount)}</td>
                      <td className="text-right tabular-nums">{data.notOnDuty.payments}</td>
                      <td className="text-right tabular-nums">{data.notOnDuty.checkIns}</td>
                      <td />
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <th>Total</th>
                    <th className="text-right tabular-nums">{money(data.totals.amount)}</th>
                    <th className="text-right tabular-nums">{data.totals.payments}</th>
                    <th className="text-right tabular-nums">{data.totals.checkIns}</th>
                    <th />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="m-0 text-xs text-slate-500">
            Each payment (less any reversal) and each check-in goes to the person whose login recorded it if they were on duty at that moment; otherwise to the front-desk staff on
            duty then (shared equally when several were on duty, so a count can be 0.5); if nobody was on duty it is shown as &ldquo;Not on duty&rdquo;.
          </p>
        </>
      )}
    </section>
  );
}

// One highlight card: the winner and the figure.
function Highlight({ testId, icon, title, who, value }: { testId: string; icon: 'payments' | 'key'; title: string; who: string; value: string }) {
  return (
    <div data-testid={testId} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/40">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-200">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
        <div className="truncate font-bold text-slate-900 dark:text-white">{who}</div>
        <div className="text-sm tabular-nums text-slate-600 dark:text-slate-300">{value}</div>
      </div>
    </div>
  );
}
