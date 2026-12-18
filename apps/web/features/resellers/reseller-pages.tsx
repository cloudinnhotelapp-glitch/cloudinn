// Pages of the reseller app (owner request 2026-12-07): Dashboard, My Referrals, Commission Wallet, Withdrawal Requests,
// Transaction History, My Profile, and Change Password. Every list comes from the API, which limits it to the signed-in
// reseller; amounts are shown per currency and never added across currencies.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import {
  RESELLER_APPLICATION_STATUS_LABELS,
  RESELLER_COMMISSION_STATUS_LABELS,
  RESELLER_PAYOUT_METHOD_LABELS,
  RESELLER_PAYOUT_METHODS,
  RESELLER_TRANSACTION_TYPE_LABELS,
  RESELLER_WITHDRAWAL_STATUS_LABELS,
  type Paginated,
  type ResellerCommissionRow,
  type ResellerDashboard,
  type ResellerOwnReferral,
  type ResellerPayoutMethod,
  type ResellerProfile,
  type ResellerTransactionRow,
  type ResellerWalletView,
  type ResellerWithdrawalRow,
  type SubscriptionCurrency,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { PhoneInput } from '@/components/ui/phone-input';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel, SummaryCard } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { formatDay } from '@/features/reservations/reservation-format';
import { ReferralForm } from './referral-form';
import { money } from './reseller-format';
import { quoteSize, quoteTotal } from './reseller-quote';
import { RESELLER_PATHS, useResellerSession } from './reseller-session';
import { ResellerSummaryPanel, useCanAddBusiness } from './reseller-portfolio-pages';

// Page heading with an optional action on the right.
function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="ui-page-title">{title}</h1>
      {action}
    </div>
  );
}

// A paged list loaded from the API.
function usePaged<T>(path: string, query: Record<string, string | number | undefined> = {}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const state = useApiQuery<Paginated<T>>(path, { ...query, page, pageSize });
  const pagination = state.data ? (
    <Pagination
      page={state.data.page}
      pageSize={state.data.pageSize}
      total={state.data.total}
      onPageChange={setPage}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
    />
  ) : null;
  return { ...state, pagination, setPage };
}

// One card per currency wallet.
export function WalletCards({ wallets }: { wallets: ResellerWalletView[] }) {
  if (wallets.length === 0) return <EmptyState message="No commission yet." hint="Commission appears here when a business you referred pays for CloudMyHotel." icon="payments" />;
  return (
    <div className="flex flex-col gap-3">
      {wallets.map((w) => (
        <dl key={w.currency} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5" aria-label={`${w.currency} wallet`}>
          <SummaryCard label={`Available (${w.currency})`} value={money(w.currency, w.available)} icon="payments" tone="green" detail="Can be withdrawn" />
          <SummaryCard label={`Pending (${w.currency})`} value={money(w.currency, w.pending)} icon="pending" tone="amber" detail="Waiting for approval" />
          <SummaryCard label={`In withdrawal (${w.currency})`} value={money(w.currency, w.reserved)} icon="send" tone="sky" detail="Requested, not yet paid" />
          <SummaryCard label={`Total earned (${w.currency})`} value={money(w.currency, w.totalEarned)} icon="star" tone="violet" detail="Credited commission" />
          <SummaryCard label={`Withdrawn (${w.currency})`} value={money(w.currency, w.totalWithdrawn)} icon="checkCircle" tone="slate" detail="Paid to you" />
        </dl>
      ))}
    </div>
  );
}

export function ResellerDashboardView() {
  const { data, error, loading, reload } = useApiQuery<ResellerDashboard>('/reseller/dashboard');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  return (
    <section className="flex flex-col gap-4">
      <PageTitle
        title="Dashboard"
        action={
          <Link href="/reseller/referrals/new" className="no-underline">
            <Button>Register new business</Button>
          </Link>
        }
      />
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="Referrals">
        <SummaryCard label="Total referrals" value={data.referrals.total} icon="building" tone="blue" href="/reseller/referrals" />
        <SummaryCard label="Pending review" value={data.referrals.pending} icon="pending" tone="amber" />
        <SummaryCard label="Approved" value={data.referrals.approved} icon="checkCircle" tone="green" />
        <SummaryCard label="Rejected" value={data.referrals.rejected} icon="alertTriangle" tone="rose" />
      </dl>
      <ResellerSummaryPanel />
      <Panel title="Commission wallet" icon="payments">
        <WalletCards wallets={data.wallets} />
      </Panel>
      <Panel title={`Notifications${data.unread ? ` (${data.unread} new)` : ''}`} icon="bell" action={data.unread ? <MarkRead onDone={reload} /> : undefined}>
        {data.notifications.length === 0 ? (
          <EmptyState message="No notifications yet." icon="bell" />
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {data.notifications.map((n) => (
              <li key={n.id} className="flex flex-col gap-0.5 py-2.5">
                <p className="m-0 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {!n.read && <span className="h-2 w-2 rounded-full bg-brand-500" aria-label="New" />}
                  {n.link ? <Link href={n.link}>{n.title}</Link> : n.title}
                </p>
                <p className="m-0 text-sm text-slate-600 dark:text-slate-300">{n.body}</p>
                <p className="m-0 text-xs text-slate-400">{formatDateTime(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </section>
  );
}

function MarkRead({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      busy={busy}
      onClick={() => {
        setBusy(true);
        void apiRequest('POST', '/reseller/notifications/read').finally(() => {
          setBusy(false);
          onDone();
        });
      }}
    >
      Mark all read
    </Button>
  );
}

export function ResellerRegisterBusinessView() {
  const canAdd = useCanAddBusiness();
  if (canAdd === false)
    return (
      <section className="flex max-w-3xl flex-col gap-4">
        <PageTitle title="Register New Business" />
        <EmptyState message="As a single-business reseller you already have a business referral. To grow it, add locations from My Businesses." icon="building" />
        <Link href="/reseller/businesses" className="self-start no-underline">
          <Button>Go to My Businesses</Button>
        </Link>
      </section>
    );
  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <PageTitle title="Register New Business" />
      <p className="m-0 text-sm text-slate-500">Enter the business details and your coupon code. The referral is saved as Pending Review; CloudMyHotel creates no account until the Super Admin approves it.</p>
      <div className="ui-list-panel">
        <ReferralForm mode="reseller" />
      </div>
    </section>
  );
}

// Status filter buttons.
function FilterPills<T extends string>({ label, options, labels, value, onChange }: { label: string; options: readonly T[]; labels: Record<T, string>; value: T | ''; onChange: (value: T | '') => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {(['', ...options] as (T | '')[]).map((option) => (
        <button
          key={option || 'all'}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
            value === option ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          {option ? labels[option as T] : 'All'}
        </button>
      ))}
    </div>
  );
}

export function ResellerReferralsView() {
  const [status, setStatus] = useState<'' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'>('');
  const { data, error, loading, reload, pagination, setPage } = usePaged<ResellerOwnReferral>('/reseller/referrals', { status: status || undefined });
  return (
    <section className="flex flex-col gap-4">
      <PageTitle
        title="My Referrals"
        action={
          <Link href="/reseller/referrals/new" className="no-underline">
            <Button>Register new business</Button>
          </Link>
        }
      />
      <div className="ui-list-panel">
        <FilterPills
          label="Filter referrals"
          options={['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const}
          labels={RESELLER_APPLICATION_STATUS_LABELS}
          value={status}
          onChange={(next) => {
            setStatus(next);
            setPage(1);
          }}
        />
        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingState /> : null}
        {data && data.items.length === 0 && <EmptyState message="No referrals yet." hint="Register a business with your coupon code to start earning commission." />}
        {data && data.items.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Contact</th>
                  <th>Coupon</th>
                  <th>Quote</th>
                  <th>Submitted</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.id}>
                    <td className="font-medium">{row.businessName}</td>
                    <td>
                      {row.contactName}
                      <p className="m-0 text-xs text-slate-400">{row.email}</p>
                    </td>
                    <td className="font-mono text-xs">{row.couponCode}</td>
                    <td className="tabular-nums">
                      {row.quote ? (
                        <>
                          {money(row.quote.currency, quoteTotal(row.quote))}
                          <p className="m-0 text-xs text-slate-400">
                            {quoteSize(row.quote, row.totalRooms)}{row.quote.commission ? ` · commission ${money(row.quote.commission.currency, row.quote.commission.amount)}` : ''}
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={row.status} label={RESELLER_APPLICATION_STATUS_LABELS[row.status]} />
                        {row.linked && <StatusBadge status="ACTIVE" label="Earning" />}
                      </div>
                      {row.rejectionReason && <p className="m-0 mt-1 text-xs text-rose-600">{row.rejectionReason}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination}
      </div>
    </section>
  );
}

// Commission rows (shared with the console's Commission Management, which adds the reseller and actions).
export function CommissionTable({ rows, showReseller = false, action }: { rows: ResellerCommissionRow[]; showReseller?: boolean; action?: (row: ResellerCommissionRow) => ReactNode }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead>
          <tr>
            {showReseller && <th>Reseller</th>}
            <th>Business / location</th>
            <th>Payment</th>
            <th>Rule</th>
            <th className="text-right">Commission</th>
            <th>Status</th>
            {action && <th className="text-right">Action</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {showReseller && <td className="font-medium">{row.reseller.name}</td>}
              <td className="font-medium">
                {row.business.name}
                {row.location && <p className="m-0 text-xs font-normal text-slate-500">{row.location.name}</p>}
              </td>
              <td className="tabular-nums">
                {money(row.paymentCurrency, row.paymentAmount)}
                <p className="m-0 text-xs text-slate-400">
                  {formatDay(row.paymentDate)}
                  {row.paymentReference ? ` · ${row.paymentReference}` : ''}
                </p>
              </td>
              <td>
                {row.commissionType === 'PERCENTAGE' ? `${Number(row.commissionValue)}%` : `Fixed ${money(row.currency, row.commissionValue)}`}
                {row.renewal && <span className="ms-1 text-xs text-slate-500">· Renewal</span>}
              </td>
              <td className="text-right font-semibold tabular-nums">{money(row.currency, row.amount)}</td>
              <td>
                <StatusBadge status={row.status} label={RESELLER_COMMISSION_STATUS_LABELS[row.status]} />
                {row.cancelReason && <p className="m-0 mt-1 text-xs text-slate-500">{row.cancelReason}</p>}
                {row.payout && (
                  <p className="m-0 mt-1 text-xs text-slate-500">
                    Paid {formatDay(row.payout.paidAt.slice(0, 10))} · {RESELLER_PAYOUT_METHOD_LABELS[row.payout.method]}
                    {row.payout.reference ? ` · ${row.payout.reference}` : ""}
                  </p>
                )}
              </td>
              {action && <td className="text-right">{action(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ResellerWalletPage() {
  const wallets = useApiQuery<ResellerWalletView[]>('/reseller/wallets');
  const commissions = usePaged<ResellerCommissionRow>('/reseller/commissions');
  return (
    <section className="flex flex-col gap-4">
      <PageTitle
        title="Commission Wallet"
        action={
          <Link href="/reseller/withdrawals" className="no-underline">
            <Button variant="secondary">Request withdrawal</Button>
          </Link>
        }
      />
      {wallets.error ? <ErrorState error={wallets.error} onRetry={wallets.reload} /> : wallets.data ? <WalletCards wallets={wallets.data} /> : <LoadingState />}
      <div className="ui-list-panel">
        <h2 className="m-0 text-base font-bold">Commissions</h2>
        {commissions.error ? <ErrorState error={commissions.error} onRetry={commissions.reload} /> : null}
        {commissions.loading && !commissions.data ? <LoadingState /> : null}
        {commissions.data && commissions.data.items.length === 0 && <EmptyState message="No commissions yet." />}
        {commissions.data && commissions.data.items.length > 0 && <CommissionTable rows={commissions.data.items} />}
        {commissions.pagination}
      </div>
    </section>
  );
}

// Withdrawal rows (shared with the console's Wallet & Payouts).
export function WithdrawalTable({ rows, showReseller = false, action }: { rows: ResellerWithdrawalRow[]; showReseller?: boolean; action?: (row: ResellerWithdrawalRow) => ReactNode }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead>
          <tr>
            {showReseller && <th>Reseller</th>}
            <th>Requested</th>
            <th className="text-right">Amount</th>
            <th>Method</th>
            <th>Payment details</th>
            <th>Status</th>
            {action && <th className="text-right">Action</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {showReseller && <td className="font-medium">{row.reseller.name}</td>}
              <td>{formatDateTime(row.createdAt)}</td>
              <td className="text-right font-semibold tabular-nums">{money(row.currency, row.amount)}</td>
              <td>{RESELLER_PAYOUT_METHOD_LABELS[row.method]}</td>
              <td className="max-w-[260px] whitespace-pre-wrap break-words text-xs">
                {row.paymentDetails}
                {row.remarks && <p className="m-0 mt-1 text-slate-400">{row.remarks}</p>}
              </td>
              <td>
                <StatusBadge status={row.status} label={RESELLER_WITHDRAWAL_STATUS_LABELS[row.status]} />
                {row.rejectionReason && <p className="m-0 mt-1 text-xs text-rose-600">{row.rejectionReason}</p>}
                {row.paymentReference && <p className="m-0 mt-1 text-xs text-slate-500">Ref: {row.paymentReference}</p>}
              </td>
              {action && <td className="text-right">{action(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ResellerWithdrawalsView() {
  const notify = useNotify();
  const { profile } = useResellerSession();
  const wallets = useApiQuery<ResellerWalletView[]>('/reseller/wallets');
  const list = usePaged<ResellerWithdrawalRow>('/reseller/withdrawals');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ currency: SubscriptionCurrency | ''; amount: string; method: ResellerPayoutMethod; paymentDetails: string; remarks: string }>({ currency: '', amount: '', method: 'BANK_TRANSFER', paymentDetails: '', remarks: '' });
  const withBalance = (wallets.data ?? []).filter((w) => Number(w.available) > 0);
  const chosen = withBalance.find((w) => w.currency === form.currency) ?? withBalance[0];

  function start() {
    setForm({ currency: withBalance[0]?.currency ?? '', amount: '', method: 'BANK_TRANSFER', paymentDetails: profile?.payoutDetails ?? '', remarks: '' });
    setOpen(true);
  }

  return (
    <section className="flex flex-col gap-4">
      <PageTitle
        title="Withdrawal Requests"
        action={
          <Button onClick={start} disabled={withBalance.length === 0}>
            Request withdrawal
          </Button>
        }
      />
      {wallets.data && (
        <p className="m-0 text-sm text-slate-500">
          Available to withdraw: <strong className="text-slate-900 dark:text-white">{wallets.data.length === 0 ? 'nothing yet' : wallets.data.map((w) => money(w.currency, w.available)).join(' · ')}</strong>
        </p>
      )}
      <div className="ui-list-panel">
        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.loading && !list.data ? <LoadingState /> : null}
        {list.data && list.data.items.length === 0 && <EmptyState message="No withdrawal requests yet." />}
        {list.data && list.data.items.length > 0 && <WithdrawalTable rows={list.data.items} />}
        {list.pagination}
      </div>
      <ConfirmDialog
        open={open}
        title="Request withdrawal"
        confirmLabel="Send request"
        size="lg"
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          await apiRequest('POST', '/reseller/withdrawals', { body: { currency: chosen?.currency, amount: form.amount.trim(), method: form.method, paymentDetails: form.paymentDetails.trim(), remarks: form.remarks.trim() || null } });
          notify('Withdrawal requested. The amount is held until the CloudMyHotel team pays it.');
          setOpen(false);
          wallets.reload();
          list.reload();
        }}
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="withdrawal-currency" label="Wallet" required>
              <select id="withdrawal-currency" className={inputClass} value={chosen?.currency ?? ''} onChange={(e) => setForm({ ...form, currency: e.target.value as SubscriptionCurrency })}>
                {withBalance.map((w) => (
                  <option key={w.currency} value={w.currency}>
                    {w.currency} (available {money(w.currency, w.available)})
                  </option>
                ))}
              </select>
            </Field>
            <Field id="withdrawal-amount" label="Amount" required>
              <input id="withdrawal-amount" inputMode="decimal" className={inputClass} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
          </div>
          <Field id="withdrawal-method" label="Payment method" required>
            <select id="withdrawal-method" className={inputClass} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as ResellerPayoutMethod })}>
              {RESELLER_PAYOUT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {RESELLER_PAYOUT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="withdrawal-details" label="Bank account / UPI details" required>
            <textarea id="withdrawal-details" rows={3} className={inputClass} value={form.paymentDetails} onChange={(e) => setForm({ ...form, paymentDetails: e.target.value })} />
          </Field>
          <Field id="withdrawal-remarks" label="Remarks">
            <input id="withdrawal-remarks" className={inputClass} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </Field>
        </div>
      </ConfirmDialog>
    </section>
  );
}

// Ledger rows (shared with the console's Transaction History).
export function TransactionTable({ rows, showReseller = false }: { rows: ResellerTransactionRow[]; showReseller?: boolean }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead>
          <tr>
            <th>Transaction</th>
            <th>Date</th>
            {showReseller && <th>Reseller</th>}
            <th>Type</th>
            <th>Business / payment</th>
            <th className="text-right">Amount</th>
            <th className="text-right">Balance after</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const change = Number(row.amount) !== 0 ? row.amount : row.pendingChange;
            return (
              <tr key={row.id}>
                <td className="font-mono text-xs">{row.number}</td>
                <td>{formatDateTime(row.createdAt)}</td>
                {showReseller && <td className="font-medium">{row.reseller.name}</td>}
                <td>
                  <StatusBadge status={row.status} label={RESELLER_TRANSACTION_TYPE_LABELS[row.type]} />
                </td>
                <td>
                  {row.businessName ?? '—'}
                  {row.paymentReference && <p className="m-0 text-xs text-slate-400">{row.paymentReference}</p>}
                </td>
                <td className={`text-right font-semibold tabular-nums ${Number(change) < 0 ? 'text-rose-600' : Number(change) > 0 ? 'text-emerald-700 dark:text-emerald-300' : ''}`}>
                  {money(row.currency, change)}
                  {Number(row.amount) === 0 && Number(row.pendingChange) !== 0 && <p className="m-0 text-[11px] font-normal text-slate-400">pending</p>}
                </td>
                <td className="text-right tabular-nums">{money(row.currency, row.balanceAfter)}</td>
                <td className="max-w-[320px] text-xs text-slate-600 dark:text-slate-300">{row.description}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ResellerTransactionsView() {
  const { data, error, loading, reload, pagination } = usePaged<ResellerTransactionRow>('/reseller/transactions');
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Transaction History" />
      <div className="ui-list-panel">
        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingState /> : null}
        {data && data.items.length === 0 && <EmptyState message="No transactions yet." />}
        {data && data.items.length > 0 && <TransactionTable rows={data.items} />}
        {pagination}
      </div>
    </section>
  );
}

export function ResellerProfileView() {
  const notify = useNotify();
  const { profile, setProfile } = useResellerSession();
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');
  const [payoutDetails, setPayoutDetails] = useState(profile?.payoutDetails ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const updated = await apiRequest<ResellerProfile>('PATCH', '/reseller/profile', { body: { phone: phone.trim() || null, address: address.trim() || null, payoutDetails: payoutDetails.trim() || null } });
      setProfile(updated);
      notify('Profile saved.');
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <PageTitle title="My Profile" />
      <dl className="ui-list-panel grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold uppercase text-slate-400">Name</dt>
          <dd className="m-0 font-medium">{profile.name}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase text-slate-400">Email</dt>
          <dd className="m-0 font-medium">{profile.email}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase text-slate-400">Username</dt>
          <dd className="m-0 font-medium">{profile.username}</dd>
        </div>
      </dl>
      <form onSubmit={(event) => void save(event)} className="ui-list-panel flex flex-col gap-4" noValidate>
        <Field id="profile-phone" label="Phone">
          <PhoneInput id="profile-phone" autoComplete="tel" value={phone} onChange={setPhone} />
        </Field>
        <Field id="profile-address" label="Address">
          <textarea id="profile-address" rows={2} className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field id="profile-payout" label="Payout details" hint="Bank account or UPI ID; filled in for your next withdrawal request.">
          <textarea id="profile-payout" rows={3} className={inputClass} value={payoutDetails} onChange={(e) => setPayoutDetails(e.target.value)} />
        </Field>
        <p className="m-0 text-xs text-slate-400">To change your name or email, contact the CloudMyHotel team.</p>
        <FormErrors messages={errors} />
        <div>
          <Button type="submit" busy={busy}>
            Save profile
          </Button>
        </div>
      </form>
    </section>
  );
}

export function ResellerChangePasswordView() {
  const router = useRouter();
  const notify = useNotify();
  const { setProfile } = useResellerSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!current) problems.push('Enter your current password.');
    if (next.length < 12) problems.push('The new password must be at least 12 characters.');
    if (next !== confirm) problems.push('The new passwords do not match.');
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      const updated = await apiRequest<ResellerProfile>('POST', '/reseller/auth/change-password', { body: { currentPassword: current, newPassword: next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      setProfile(updated);
      notify('Password changed. Other sessions were signed out.');
      router.replace(RESELLER_PATHS.dashboard);
    } catch (error) {
      setErrors(errorMessages(error));
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4">
      <h1 className="ui-page-title">Change password</h1>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <Field id="current-password" label="Current password" required>
          <input id="current-password" type="password" autoComplete="current-password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field id="new-password" label="New password" hint="At least 12 characters; not a common password; must not contain your name or email." required>
          <input id="new-password" type="password" autoComplete="new-password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field id="confirm-password" label="Repeat new password" required>
          <input id="confirm-password" type="password" autoComplete="new-password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <FormErrors messages={errors} />
        <Button type="submit" busy={busy}>
          Change password
        </Button>
      </form>
    </section>
  );
}
