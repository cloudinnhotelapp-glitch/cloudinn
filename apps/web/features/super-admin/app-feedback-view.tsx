'use client';
// The Super Admin's App Feedback page (/super-admin/app-feedback, owner request 2026-12-11): how business users rate
// CloudMyHotel (the monthly popup from the 15th and the account menu). Choose a month (or all time) and a rating; the tiles
// show the count, the average, and each face's share; the list shows each rating with its suggestion.
import { useState } from 'react';
import { APP_FEEDBACK_FACES, APP_FEEDBACK_RATINGS, APP_FEEDBACK_SOURCE_LABELS, type AppFeedbackOverview, type AppFeedbackRating } from '@hms/shared';
import { inputClass } from '@/components/ui/fields';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime, titleCase } from '@/lib/format';
import { PageTitle } from './resellers/reseller-console-views';

// "December 2026" for "2026-12".
function monthName(period: string): string {
  const [year, month] = period.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function AppFeedbackView() {
  const [period, setPeriod] = useState('');
  const [rating, setRating] = useState('');
  const data = useApiQuery<AppFeedbackOverview>('/super-admin/app-feedback', { period: period || undefined, rating: rating || undefined });
  const o = data.data;
  const total = o?.summary.count ?? 0;

  return (
    <section className="flex flex-col gap-5">
      <PageTitle title="App Feedback" />
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Month
          <select className={`${inputClass} min-w-48`} value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="">All time</option>
            {(o?.months ?? []).map((m) => (
              <option key={m.period} value={m.period}>
                {monthName(m.period)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Rating
          <select className={`${inputClass} min-w-40`} value={rating} onChange={(e) => setRating(e.target.value)}>
            <option value="">All ratings</option>
            {APP_FEEDBACK_RATINGS.map((r) => (
              <option key={r} value={r}>
                {APP_FEEDBACK_FACES[r].emoji} {APP_FEEDBACK_FACES[r].label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {data.error ? <ErrorState error={data.error} onRetry={data.reload} /> : null}
      {data.loading && !o ? <LoadingState /> : null}
      {o ? (
        <>
          <dl aria-label="Feedback summary" className="m-0 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <div className="ui-card p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ratings</dt>
              <dd className="m-0 mt-1 text-2xl font-bold tabular-nums">{total}</dd>
              <dd className="m-0 text-xs text-slate-500">{o.summary.withComment} with written feedback</dd>
            </div>
            <div className="ui-card p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Average</dt>
              <dd className="m-0 mt-1 text-2xl font-bold tabular-nums">{o.summary.average === null ? '—' : `${o.summary.average.toFixed(2)} / 4`}</dd>
              <dd className="m-0 text-xs text-slate-500">4 is 😍 Love it</dd>
            </div>
            {[...APP_FEEDBACK_RATINGS].reverse().map((r) => {
              const count = o.summary.byRating[r];
              const share = total === 0 ? 0 : Math.round((count / total) * 100);
              return (
                <div key={r} className="ui-card p-4" data-testid={`feedback-tile-${r}`}>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <span aria-hidden>{APP_FEEDBACK_FACES[r].emoji}</span> {APP_FEEDBACK_FACES[r].label}
                  </dt>
                  <dd className="m-0 mt-1 text-2xl font-bold tabular-nums">{count}</dd>
                  <dd className="m-0 mt-2" aria-label={`${share}% of ratings`}>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${share}%` }} />
                    </div>
                    <span className="text-xs text-slate-500">{share}%</span>
                  </dd>
                </div>
              );
            })}
          </dl>

          <div className="ui-card overflow-x-auto p-0">
            {o.items.length === 0 ? (
              <EmptyState message="No ratings yet. Business users are asked every month from the 15th, and can rate any time from their account menu." icon="star" />
            ) : (
              <table className="w-full text-left text-sm" aria-label="Ratings">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">Rating</th>
                    <th className="px-4 py-3">Experience</th>
                    <th className="px-4 py-3">Suggestion</th>
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">From</th>
                  </tr>
                </thead>
                <tbody>
                  {o.items.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100 align-top dark:border-slate-800">
                      <td className="whitespace-nowrap px-4 py-2.5">{formatDateTime(item.createdAt)}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span aria-hidden className="mr-1 text-lg">
                          {APP_FEEDBACK_FACES[item.rating as AppFeedbackRating].emoji}
                        </span>
                        {APP_FEEDBACK_FACES[item.rating as AppFeedbackRating].label}
                      </td>
                      <td className="max-w-sm px-4 py-2.5">{item.experience ?? <span className="text-slate-400">—</span>}</td>
                      <td className="max-w-sm px-4 py-2.5">{item.comment ?? <span className="text-slate-400">—</span>}</td>
                      <td className="px-4 py-2.5 font-semibold">{item.business.name}</td>
                      <td className="px-4 py-2.5">
                        {item.user?.name ?? <span className="text-slate-400">Deleted user</span>}
                        <span className="block text-xs text-slate-500">{titleCase(item.role)}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{APP_FEEDBACK_SOURCE_LABELS[item.source]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
