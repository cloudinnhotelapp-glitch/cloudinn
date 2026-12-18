// Super Admin subscription dashboard (/super-admin/subscriptions, owner request 2026-12-04): summary cards, the list of
// businesses with their current subscription, filters (All, Active, Expired, Upcoming Expiry, Suspended, No Subscription),
// and search by business name or ID. Expiry management (owner request 2026-12-11): an Expires column (days left, or days
// since it ended), Upcoming Expiry looks 7, 30, 60, or 90 days ahead with the soonest first, and Expired lists the most
// recently ended first; Renew is in each row's actions.
'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import {
  SUBSCRIPTION_EXPIRY_WINDOWS,
  SUBSCRIPTION_FILTER_LABELS,
  SUBSCRIPTION_FILTERS,
  SUBSCRIPTION_URGENT_DAYS,
  subscriptionPlanLabel,
  type BusinessSubscriptionRow,
  type Paginated,
  type SubscriptionExpiryWindow,
  type SubscriptionFilter,
  type SubscriptionState,
  type SubscriptionSummary,
} from '@hms/shared';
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
      <SummaryCard label="Active Subscriptions" value={data.active} icon="checkCircle" tone="green" detail="Can use CloudMyHotel today" />
      <SummaryCard label="Expired Subscriptions" value={data.expired} icon="alertTriangle" tone="rose" detail="Blocked until renewed" />
      <SummaryCard label="Upcoming Expirations" value={data.expiringSoon} icon="calendar" tone="amber" detail="Ending within 30 days" />
      <SummaryCard label="Suspended Businesses" value={data.suspended} icon="lock" tone="slate" detail="Blocked by the Super Admin" />
      <SummaryCard label="Total Payments Received" value={formatAmounts(data.received)} icon="payments" tone="violet" detail="All recorded payments" />
    </dl>
  );
}

// The Expires cell: days left while the subscription runs (red from SUBSCRIPTION_URGENT_DAYS, amber within 30 days), or
// how long ago it ended. Nothing for a business without a subscription.
function ExpiryCell({ daysLeft, state }: { daysLeft: number | null; state: SubscriptionState }) {
  if (daysLeft === null) return <span className="text-slate-400">—</span>;
  if (daysLeft < 0 || state === 'EXPIRED') {
    const ago = Math.max(-daysLeft, 0);
    return <span className="font-semibold text-rose-700 dark:text-rose-300">{ago === 0 ? 'Ended today' : ago === 1 ? 'Ended yesterday' : `Ended ${ago} days ago`}</span>;
  }
  const tone = daysLeft <= SUBSCRIPTION_URGENT_DAYS ? 'text-rose-700 dark:text-rose-300' : daysLeft <= 30 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-200';
  return <span className={`font-semibold tabular-nums ${tone}`}>{daysLeft === 0 ? 'Last day today' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`}</span>;
}

// Loads and shows the subscription list with its filters.
export function SubscriptionListView() {
  const [filter, setFilter] = useState<SubscriptionFilter>('ALL');
  const [within, setWithin] = useState<SubscriptionExpiryWindow>(30);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const { data, error, loading, reload } = useApiQuery<Paginated<BusinessSubscriptionRow>>('/super-admin/subscriptions', { filter, search, page, pageSize, ...(filter === 'EXPIRING' ? { within } : {}) });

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

        {filter === 'EXPIRING' && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="expiry-window" className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Ending within
            </label>
            <select
              id="expiry-window"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900"
              value={within}
              onChange={(e) => {
                setWithin(Number(e.target.value) as SubscriptionExpiryWindow);
                setPage(1);
              }}
            >
              {SUBSCRIPTION_EXPIRY_WINDOWS.map((days) => (
                <option key={days} value={days}>
                  {days} days
                </option>
              ))}
            </select>
            <span className="text-sm text-slate-500">Soonest first; a business leaves the list once its renewal is recorded.</span>
          </div>
        )}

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
            <table className="ui-table" aria-label="Business subscriptions">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Plan</th>
                  <th>Payment Amount</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Expires</th>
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
                      <td>{row.plan ? subscriptionPlanLabel(row.plan, row.termYears) : '—'}</td>
                      <td className="tabular-nums">{formatAmounts(row.paid)}</td>
                      <td>{row.startDate ? formatDay(row.startDate) : '—'}</td>
                      <td>{row.endDate ? formatDay(row.endDate) : '—'}</td>
                      <td>
                        <ExpiryCell daysLeft={row.daysLeft} state={row.state} />
                      </td>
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
                            // The invoice of the latest payment (owner request 2026-12-09: "invoice generate from subscription payment").
                            ...(row.latestPayment
                              ? [
                                  row.latestPayment.invoice
                                    ? { label: `View invoice ${row.latestPayment.invoice.invoiceNumber}`, icon: 'receipt' as const, tone: 'blue' as const, href: `/super-admin/invoices/${row.latestPayment.invoice.id}` }
                                    : { label: 'Generate invoice', icon: 'receipt' as const, tone: 'emerald' as const, href: `/super-admin/invoices/new?paymentId=${row.latestPayment.id}` },
                                ]
                              : []),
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
