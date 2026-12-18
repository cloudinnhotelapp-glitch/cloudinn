// The business's own subscription transaction details (/my-subscription, owner request 2026-12-04: "Business admin &
// manager can view transaction details"): where the subscription stands, what was paid in all, every subscription, and
// every payment with its receipt. Read-only, for Admins and Managers ("subscription.view"); the API checks the same.
// The tables are also shown on the /subscription page while the business is blocked.
'use client';

import {
  API_BASE_PATH,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  subscriptionPlanLabel,
  SUBSCRIPTION_STATUS_LABELS,
  type OwnSubscriptionHistory,
} from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel, SummaryCard } from '@/components/ui/summary-card';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay } from '@/features/reservations/reservation-format';
import { formatAmounts, formatMoney, stateBadge } from '@/features/super-admin/subscriptions/subscription-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { renewalText } from './subscription-notice';

// The page inside the business app: Admins and Managers only.
export function OwnSubscriptionView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('subscription.view')) return <EmptyState message="Only Admins and Managers can see the subscription details." />;
  return <OwnSubscriptionPage />;
}

// Loads the history and shows it with the summary cards.
function OwnSubscriptionPage() {
  const { data, error, loading, reload } = useApiQuery<OwnSubscriptionHistory>('/business-subscription');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  const badge = stateBadge(data.subscription.state);
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={badge.status} label={badge.label} />
        {data.expiringSoon && <StatusBadge status="PENDING" label="Expiring soon" />}
      </div>
      {data.subscription.renewalDue && data.subscription.daysLeft !== null && data.subscription.endDate && (
        <div role="status" data-testid="renewal-due" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="m-0 font-semibold">
            {renewalText(data.subscription.daysLeft)} ({formatDay(data.subscription.endDate)}).
          </p>
          <p className="m-0 mt-1">Contact your CloudMyHotel administrator (Super Admin) to renew, so the business is not blocked after this date.</p>
        </div>
      )}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4" aria-label="Subscription status">
        <SummaryCard label="Current Plan Ends" value={data.subscription.access && data.subscription.endDate ? formatDay(data.subscription.endDate) : '—'} icon="calendar" tone={data.expiringSoon ? 'amber' : 'green'} detail={data.subscription.access ? 'Renew before this date to avoid interruption' : 'No active subscription today'} />
        <SummaryCard label="Total Paid" value={formatAmounts(data.totalPaid)} icon="payments" tone="violet" detail={`${data.payments.length} ${data.payments.length === 1 ? 'payment' : 'payments'}`} />
        <SummaryCard label="Subscriptions" value={data.subscriptions.length} icon="checkCircle" tone="blue" detail="Including renewals" />
      </dl>
      <OwnSubscriptionTables history={data} />
    </section>
  );
}

// The subscription and payment tables.
export function OwnSubscriptionTables({ history }: { history: OwnSubscriptionHistory }) {
  return (
    <>
      <Panel title="Subscription History" icon="calendar">
        {history.subscriptions.length === 0 ? (
          <EmptyState message="No subscription recorded yet." hint="Contact your CloudMyHotel administrator to subscribe." />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Subscription history">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Status</th>
                  <th>Paid</th>
                  <th>Type</th>
                </tr>
              </thead>
              <tbody>
                {history.subscriptions.map((subscription) => (
                  <tr key={subscription.id}>
                    <td className="font-medium">{subscriptionPlanLabel(subscription.plan, subscription.termYears)}</td>
                    <td>{formatDay(subscription.startDate)}</td>
                    <td>{formatDay(subscription.endDate)}</td>
                    <td>
                      <StatusBadge status={subscription.status} label={SUBSCRIPTION_STATUS_LABELS[subscription.status]} />
                    </td>
                    <td className="tabular-nums">{formatAmounts(subscription.paid)}</td>
                    <td>{subscription.renewal ? 'Renewal' : 'New'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Payment History" icon="payments">
        {history.payments.length === 0 ? (
          <EmptyState message="No payment recorded yet." />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Payment history">
              <thead>
                <tr>
                  <th>Payment Date</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Received By</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {history.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{formatDay(payment.paymentDate)}</td>
                    <td className="font-medium tabular-nums">{formatMoney(payment.currency, payment.amount)}</td>
                    <td>{SUBSCRIPTION_PAYMENT_METHOD_LABELS[payment.method]}</td>
                    <td>{payment.referenceNumber ?? '—'}</td>
                    <td className="font-medium">{payment.receivedBy ?? '—'}</td>
                    <td>
                      {payment.receipt ? (
                        <a href={`${API_BASE_PATH}/business-subscription/payments/${payment.id}/receipt`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                          <Icon name="file" className="h-4 w-4" />
                          View receipt
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
