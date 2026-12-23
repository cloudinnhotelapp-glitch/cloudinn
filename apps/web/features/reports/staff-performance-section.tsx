// Staff Performance section of the Reports page (owner request 2026-11-29): who collected the most and did the most
// check-ins in the chosen range, credited to the staff on duty at the time by their attendance (see the note under the
// table for the rule). Uses the same range as the rest of the Reports page. A clean, modern look (owner request
// 2026-12-22 "change ui style with modern attractive clean"): totals on top, two winner cards, then a leaderboard where
// each person's share of the amount collected is shown as a bar.
'use client';

import type { StaffPerformance } from '@hms/shared';
import { Icon, type IconName } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { titleCase } from '@/lib/format';
import { BarChart, ChartCard } from './charts';

// A count that may be shared (1.5 check-ins).
const count = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

// Up to two initials for a person's round badge.
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');

// The section; `range` is the chosen range (null: the API's default, this month). On its own page (`ownPage`) the page
// heading names it, so the section shows no heading of its own.
export function StaffPerformanceSection({ range, ownPage = false }: { range: { from: string; to: string } | null; ownPage?: boolean }) {
  const report = useApiQuery<StaffPerformance>('/reports/staff-performance', range ?? undefined);
  const data = report.data;
  const money = (value: string) => formatMoney(value, data?.currencyCode ?? 'INR');
  const total = Math.max(0, Number(data?.totals.amount ?? 0));
  const share = (amount: string) => (total > 0 ? Math.max(0, Math.min(100, (Number(amount) / total) * 100)) : 0);
  const topAmount = data?.topCollector?.amount;
  const ranked = data ? [...data.staff].sort((a, b) => Number(b.amountCollected) - Number(a.amountCollected) || b.checkIns - a.checkIns) : [];

  return (
    <section {...(ownPage ? { 'aria-label': 'Staff Performance' } : { 'aria-labelledby': 'staff-performance-title' })} className="ui-card flex min-w-0 flex-col gap-5 p-5">
      {!ownPage && (
        <div>
          <h2 id="staff-performance-title" className="m-0 text-base font-bold text-slate-900 dark:text-white">
            Staff Performance
          </h2>
          <p className="m-0 mt-1 text-xs text-slate-500">Amounts collected and check-ins, credited to the staff on duty at the time (from staff attendance).</p>
        </div>
      )}
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {report.loading && !data ? <LoadingState /> : null}
      {data && (
        <div className={`flex flex-col gap-5 transition-opacity ${report.loading ? 'opacity-60' : ''}`} aria-busy={report.loading}>
          <ul aria-label="Staff performance totals" className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
            <Total icon="payments" tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200" label="Total collected" value={money(data.totals.amount)} />
            <Total icon="receipt" tone="bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-200" label="Payments" value={count(data.totals.payments)} />
            <Total icon="key" tone="bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-200" label="Check-ins" value={count(data.totals.checkIns)} />
            <Total icon="groups" tone="bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200" label="Staff on duty" value={String(data.staff.length)} />
          </ul>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Highlight
              testId="top-collector"
              icon="payments"
              look="money"
              title="Highest amount collected"
              who={data.topCollector?.names.join(', ') ?? 'No payments yet'}
              value={data.topCollector ? money(data.topCollector.amount) : '—'}
              found={Boolean(data.topCollector)}
            />
            <Highlight
              testId="top-check-ins"
              icon="key"
              look="checkIns"
              title="Most check-ins"
              who={data.topCheckIns?.names.join(', ') ?? 'No check-ins yet'}
              value={data.topCheckIns ? `${count(data.topCheckIns.count)} check-in${data.topCheckIns.count === 1 ? '' : 's'}` : '—'}
              found={Boolean(data.topCheckIns)}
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
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[640px] border-collapse text-sm" aria-label="Staff performance">
                <thead>
                  <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                    <th className="px-4 py-3 font-semibold">Staff</th>
                    <th className="px-4 py-3 font-semibold">Amount collected</th>
                    <th className="px-4 py-3 text-right font-semibold">Payments</th>
                    <th className="px-4 py-3 text-right font-semibold">Check-ins</th>
                    <th className="px-4 py-3 text-right font-semibold">Hours on duty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ranked.map((row, index) => (
                    <tr key={row.userId} className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${index === 0 && topAmount !== undefined ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                            {initials(row.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900 dark:text-white">{row.name}</div>
                            <div className="text-xs text-slate-500">{titleCase(row.role)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Share amount={money(row.amountCollected)} percent={share(row.amountCollected)} tone="bg-emerald-500" />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">{count(row.payments)}</td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex min-w-8 justify-center rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-violet-700 dark:bg-violet-950 dark:text-violet-200">{count(row.checkIns)}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">{row.hoursOnDuty.toFixed(1)} h</td>
                    </tr>
                  ))}
                  {(data.notOnDuty.payments > 0 || data.notOnDuty.checkIns > 0) && (
                    <tr data-testid="not-on-duty" className="bg-slate-50/50 dark:bg-slate-900/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-dashed border-slate-300 text-slate-400 dark:border-slate-600">
                            <Icon name="schedule" className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-700 dark:text-slate-200">Not on duty</div>
                            <div className="text-xs text-slate-500">Nobody had punched in at the time</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Share amount={money(data.notOnDuty.amount)} percent={share(data.notOnDuty.amount)} tone="bg-slate-400" />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">{data.notOnDuty.payments}</td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex min-w-8 justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">{data.notOnDuty.checkIns}</span>
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50 font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800/60 dark:text-white">
                    <th className="px-4 py-3 text-left">Total</th>
                    <th className="px-4 py-3 text-left tabular-nums">{money(data.totals.amount)}</th>
                    <th className="px-4 py-3 text-right tabular-nums">{data.totals.payments}</th>
                    <th className="px-4 py-3 text-right tabular-nums">{data.totals.checkIns}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <p className="m-0 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
            <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <span>
              Each payment (less any reversal) and each check-in goes to the person whose login recorded it if they were on duty at that moment; otherwise to the front-desk staff on duty then (shared equally when several were on duty, so a count can be 0.5); if nobody was on duty it is shown as &ldquo;Not on duty&rdquo;.
            </span>
          </p>
        </div>
      )}
    </section>
  );
}

// One total on top: an icon, the figure, and what it is.
function Total({ icon, tone, label, value }: { icon: IconName; tone: string; label: string; value: string }) {
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div className="truncate text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{value}</div>
      </div>
    </li>
  );
}

// A person's amount with their share of the total as a thin bar.
function Share({ amount, percent, tone }: { amount: string; percent: number; tone: string }) {
  return (
    <div className="flex min-w-40 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{amount}</span>
        <span className="text-xs tabular-nums text-slate-500">{Math.round(percent)}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

// The colours of the two winner cards.
const LOOKS = {
  money: { card: 'from-emerald-50 to-white border-emerald-100 dark:from-emerald-950/50 dark:to-slate-900 dark:border-emerald-900', chip: 'bg-emerald-600 text-white', label: 'text-emerald-700 dark:text-emerald-300' },
  checkIns: { card: 'from-violet-50 to-white border-violet-100 dark:from-violet-950/50 dark:to-slate-900 dark:border-violet-900', chip: 'bg-violet-600 text-white', label: 'text-violet-700 dark:text-violet-300' },
} as const;

// One winner card: the person's initials, their name, and the figure. Only the name is bold (tests read it).
function Highlight({ testId, icon, look, title, who, value, found }: { testId: string; icon: IconName; look: keyof typeof LOOKS; title: string; who: string; value: string; found: boolean }) {
  const colours = LOOKS[look];
  return (
    <div data-testid={testId} className={`relative flex items-center gap-4 overflow-hidden rounded-2xl border bg-gradient-to-br p-5 ${colours.card}`}>
      <span aria-hidden="true" className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-sm font-semibold shadow-sm ${found ? colours.chip : 'bg-slate-100 text-slate-400 dark:bg-slate-800'}`}>
        {found ? initials(who) : <Icon name={icon} className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${colours.label}`}>
          <Icon name={found ? 'award' : icon} className="h-3.5 w-3.5" />
          {title}
        </div>
        <div className="mt-0.5 truncate text-lg font-bold text-slate-900 dark:text-white">{who}</div>
        <div className="text-sm font-medium tabular-nums text-slate-600 dark:text-slate-300">{value}</div>
      </div>
    </div>
  );
}
