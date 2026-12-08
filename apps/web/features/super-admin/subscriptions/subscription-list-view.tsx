// Super Admin subscription dashboard (/super-admin/subscriptions, owner request 2026-12-04): summary cards, the list of
// businesses with their current subscription, filters (All, Active, Expired, Upcoming Expiry, Suspended, No Subscription),
// and search by business name or ID.
'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { SUBSCRIPTION_FILTER_LABELS, SUBSCRIPTION_FILTERS, SUBSCRIPTION_PLAN_LABELS, type BusinessSubscriptionRow, type Paginated, type SubscriptionFilter, type SubscriptionSummary } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { searchInputClass } from '@/components/ui/fields';
import { Pagination } from '@/components/ui/pagination';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { SummaryCard } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDay } from '@/features/reservations/reservation-format';
import { formatAmounts, stateBadge } from './subscription-format';

// The summary cards.
function SummaryCards() {
  const { data, error, loading, reload } = useApiQuery<SubscriptionSummary>('/super-admin/subscriptions/summary');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6" aria-label="Subscription summary">
      <SummaryCard label="Total Registered Businesses" value={data.totalBusinesses} icon="building" tone="blue" detail={`${data.noSubscription} without a subscription`} />
      <SummaryCard label="Active Subscriptions" value={data.active} icon="checkCircle" tone="green" detail="Can use CloudInn today" />
      <SummaryCard label="Expired Subscriptions" value={data.expired} icon="alertTriangle" tone="rose" detail="Blocked until renewed" />
      <SummaryCard label="Upcoming Expirations" value={data.expiringSoon} icon="calendar" tone="amber" detail="Ending within 30 days" />
      <SummaryCard label="Suspended Businesses" value={data.suspended} icon="lock" tone="slate" detail="Blocked by the Super Admin" />
      <SummaryCard label="Total Payments Received" value={formatAmounts(data.received)} icon="payments" tone="violet" detail="All recorded payments" />
    </dl>
  );
}

// Loads and shows the subscription list with its filters.
export function SubscriptionListView() {
  const [filter, setFilter] = useState<SubscriptionFilter>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const { data, error, loading, reload } = useApiQuery<Paginated<BusinessSubscriptionRow>>('/super-admin/subscriptions', { filter, search, page, pageSize });

  // Applies the search text and returns to the first page.
  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  // Shows one filter, from the first page.
  function chooseFilter(next: SubscriptionFilter) {
    setFilter(next);
    setPage(1);
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="ui-page-title">Subscriptions</h1>
      <SummaryCards />

      <div className="ui-list-panel">
        <div role="group" aria-label="Filter subscriptions" className="flex flex-wrap gap-2">
          {SUBSCRIPTION_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => chooseFilter(option)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                filter === option
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {SUBSCRIPTION_FILTER_LABELS[option]}
            </button>
          ))}
        </div>

        <form onSubmit={applySearch} role="search" aria-label="Find subscriptions" className="flex flex-wrap gap-2">
          <label htmlFor="subscription-search" className="sr-only">
            Search by business name or ID
          </label>
          <div className="relative flex w-full min-w-[160px] flex-1 items-center sm:w-[320px] sm:flex-none">
            <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
            <input id="subscription-search" className={searchInputClass} placeholder="Search business name or ID" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          <button type="submit" className="inline-flex items-center rounded-full border border-[#0f172a] bg-[#0f172a] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:hover:bg-slate-600">
            Search
          </button>
        </form>

        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingState /> : null}
        {data && data.items.length === 0 && <EmptyState message="No businesses match these filters." />}
        {data && data.items.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Plan</th>
                  <th>Payment Amount</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => {
                  const badge = stateBadge(row.state);
                  return (
                    <tr key={row.businessId}>
                      <td>
                        <Link href={`/super-admin/subscriptions/${row.businessId}`} className="font-medium underline-offset-2 hover:underline">
                          {row.businessName}
                        </Link>
                        <p className="m-0 font-mono text-[11px] text-slate-400">{row.businessId.slice(0, 8)}</p>
                      </td>
                      <td>{row.plan ? SUBSCRIPTION_PLAN_LABELS[row.plan] : '—'}</td>
                      <td className="tabular-nums">{formatAmounts(row.paid)}</td>
                      <td>{row.startDate ? formatDay(row.startDate) : '—'}</td>
                      <td>{row.endDate ? formatDay(row.endDate) : '—'}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={badge.status} label={badge.label} />
                          {row.expiringSoon && <StatusBadge status="PENDING" label="Expiring soon" />}
                        </div>
                      </td>
                      <td className="text-right">
                        <RowActions
                          label={`Actions for ${row.businessName}`}
                          actions={[
                            { label: 'View history', icon: 'eye', tone: 'blue', href: `/super-admin/subscriptions/${row.businessId}` },
                            // Edit (owner request 2026-12-06): opens the business's page with the current subscription's edit form.
                            ...(row.state === 'NONE' ? [] : [{ label: 'Edit subscription', icon: 'edit' as const, tone: 'amber' as const, href: `/super-admin/subscriptions/${row.businessId}?edit=current` }]),
                            { label: row.state === 'NONE' ? 'Add subscription' : 'Renew subscription', icon: 'plus', tone: 'emerald', href: `/super-admin/subscriptions/${row.businessId}/new` },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && (
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>
    </section>
  );
}
