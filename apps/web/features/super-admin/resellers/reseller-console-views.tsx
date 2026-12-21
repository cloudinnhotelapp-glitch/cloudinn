// Super Admin Reseller Management (owner request 2026-12-07): Reseller Dashboard, Coupon Management, Reseller Applications,
// Reseller Accounts, Commission Management, Wallet & Payouts, Transaction History, and Pricing. Every figure comes from the API;
// amounts stay per currency.
'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  RESELLER_APPLICATION_STATUS_LABELS,
  RESELLER_BULK_PACKAGE_UNITS,
  RESELLER_COMMISSION_BASES,
  RESELLER_DEFAULT_COMMISSION,
  RESELLER_COMMISSION_BASIS_LABELS,
  RESELLER_COMMISSION_STATUS_LABELS,
  RESELLER_COMMISSION_STATUSES,
  RESELLER_COMMISSION_TYPE_LABELS,
  RESELLER_COMMISSION_TYPES,
  RESELLER_PRICING_PERIOD_LABELS,
  RESELLER_PRICING_PERIODS,
  resellerQuote,
  RESELLER_TRANSACTION_TYPE_LABELS,
  RESELLER_TYPE_LABELS,
  RESELLER_TRANSACTION_TYPES,
  RESELLER_WITHDRAWAL_STATUS_LABELS,
  RESELLER_WITHDRAWAL_STATUSES,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PLAN_LABELS,
  type Paginated,
  type ResellerAccountRow,
  type ResellerApplicationRow,
  type ResellerCommissionBasis,
  type ResellerCommissionRow,
  type ResellerCommissionType,
  type ResellerCouponStatus,
  type ResellerCouponView,
  type ResellerPricing,
  type ResellerBulkPackageUnits,
  type ResellerPricingPeriod,
  type ResellerTransactionRow,
  type ResellerTransactionType,
  type ResellerWalletView,
  type ResellerWithdrawalRow,
  type SubscriptionCurrency,
  type SuperAdminResellerDashboard,
} from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel, SummaryCard } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { CONSOLE_NOTIFICATIONS_CHANGED } from '../console-notifications';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { formatDay } from '@/features/reservations/reservation-format';
import { commissionRule, money, todayLocal } from '@/features/resellers/reseller-format';
import { CommissionTable, TransactionTable, WithdrawalTable } from '@/features/resellers/reseller-pages';
import { quoteSize, quoteTotal } from '@/features/resellers/reseller-quote';
import { FeatureVideosPanel } from './feature-videos-editor';
import { LocationRequestsPanel, MarkCommissionPaidDialog, ResellerStatsPanel } from './reseller-management-views';

const API = '/super-admin/resellers';

// ───────────── Shared pieces ─────────────

export function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="ui-page-title">{title}</h1>
      {action}
    </div>
  );
}

export function FilterPills<T extends string>({ label, options, labels, value, onChange }: { label: string; options: readonly T[]; labels: Record<T, string>; value: T | ''; onChange: (value: T | '') => void }) {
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

export function SearchBox({ id, label, onSearch }: { id: string; label: string; onSearch: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <form
      role="search"
      aria-label={label}
      className="flex flex-wrap gap-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSearch(value.trim());
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative flex w-full min-w-[160px] flex-1 items-center sm:w-[320px] sm:flex-none">
        <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
        <input id={id} className={searchInputClass} placeholder={label} value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <button type="submit" className="inline-flex items-center rounded-full border border-[#0f172a] bg-[#0f172a] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:hover:bg-slate-600">
        Search
      </button>
    </form>
  );
}

// A paged list with filters held in state; changing a filter returns to page 1.
export function usePaged<T>(path: string, filters: Record<string, string | undefined>) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const state = useApiQuery<Paginated<T>>(path, { ...filters, page, pageSize });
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
  return { ...state, pagination, firstPage: () => setPage(1) };
}

export function ListStates<T>({
  state,
  empty,
}: {
  state: {
    data?: Paginated<T>;
    error: unknown;
    loading: boolean;
    reload: () => void;
  };
  empty: string;
}) {
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;
  if (state.loading && !state.data) return <LoadingState />;
  if (state.data && state.data.items.length === 0) return <EmptyState message={empty} />;
  return null;
}

// ───────────── Reseller Dashboard ─────────────

export function ResellerConsoleDashboard() {
  const { data, error, loading, reload } = useApiQuery<SuperAdminResellerDashboard>(`${API}/dashboard`);
  // Follows "Mark all read" in the header bell.
  useEffect(() => {
    window.addEventListener(CONSOLE_NOTIFICATIONS_CHANGED, reload);
    return () => window.removeEventListener(CONSOLE_NOTIFICATIONS_CHANGED, reload);
  }, [reload]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Reseller Dashboard" />
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6" aria-label="Reseller summary">
        <SummaryCard label="Pending referrals" value={data.applications.pending} icon="pending" tone="amber" href="/super-admin/resellers/applications" detail={`${data.applications.approved} approved · ${data.applications.rejected} rejected`} />
        <SummaryCard label="Resellers" value={data.resellers.total} icon="users" tone="blue" href="/super-admin/resellers/accounts" detail={`${data.resellers.active} active`} />
        <SummaryCard label="Coupons" value={data.coupons.total} icon="tag" tone="violet" href="/super-admin/resellers/coupons" detail={`${data.coupons.active} active`} />
        <SummaryCard label="Commissions to approve" value={data.commissions.pending} icon="gift" tone="orange" href="/super-admin/resellers/commissions" />
        <SummaryCard label="Withdrawals to review" value={data.withdrawals.requested} icon="send" tone="rose" href="/super-admin/resellers/payouts" detail={`${data.withdrawals.approved} approved, not yet paid`} />
      </dl>
      {data.stats && <ResellerStatsPanel stats={data.stats} />}
      <Panel title="Totals per currency" icon="payments">
        {data.totals.length === 0 ? (
          <EmptyState message="No commission yet." icon="payments" />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th className="text-right">Pending commission</th>
                  <th className="text-right">Credited commission</th>
                  <th className="text-right">Available in wallets</th>
                  <th className="text-right">In withdrawal</th>
                  <th className="text-right">Paid out</th>
                </tr>
              </thead>
              <tbody>
                {data.totals.map((t) => (
                  <tr key={t.currency}>
                    <td className="font-semibold">{t.currency}</td>
                    <td className="text-right tabular-nums">{money(t.currency, t.pendingCommission)}</td>
                    <td className="text-right tabular-nums">{money(t.currency, t.creditedCommission)}</td>
                    <td className="text-right tabular-nums">{money(t.currency, t.available)}</td>
                    <td className="text-right tabular-nums">{money(t.currency, t.reserved)}</td>
                    <td className="text-right tabular-nums">{money(t.currency, t.withdrawn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel
        title={`Notifications${data.unread ? ` (${data.unread} new)` : ''}`}
        icon="bell"
        action={
          data.unread ? (
            <Button variant="secondary" size="sm" onClick={() => void apiRequest('POST', `${API}/notifications/read?topic=reseller`).then(() => window.dispatchEvent(new Event(CONSOLE_NOTIFICATIONS_CHANGED)))}>
              Mark all read
            </Button>
          ) : undefined
        }
      >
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

// ───────────── Coupon Management ─────────────

interface CouponForm {
  name: string;
  code: string;
  description: string;
  commissionType: ResellerCommissionType;
  commissionValue: string;
  fixedCurrency: SubscriptionCurrency;
  commissionBasis: ResellerCommissionBasis;
  renewalCommissionValue: string;
  startDate: string;
  expiryDate: string;
  maxUsage: string;
  status: ResellerCouponStatus;
  /** The reseller the coupon identifies (owner request 2026-12-11); empty for none. */
  resellerId: string;
}

function couponForm(coupon?: ResellerCouponView): CouponForm {
  return {
    name: coupon?.name ?? '',
    code: coupon?.code ?? '',
    description: coupon?.description ?? '',
    // A new coupon starts with the standard commission (owner request 2026-12-10): 20% first payment, 10% renewals.
    commissionType: coupon?.commissionType ?? RESELLER_DEFAULT_COMMISSION.commissionType,
    commissionValue: coupon ? Number(coupon.commissionValue).toString() : RESELLER_DEFAULT_COMMISSION.commissionValue,
    fixedCurrency: coupon?.fixedCurrency ?? 'INR',
    commissionBasis: coupon?.commissionBasis ?? RESELLER_DEFAULT_COMMISSION.commissionBasis,
    renewalCommissionValue: coupon ? (coupon.renewalCommissionValue === null ? '' : Number(coupon.renewalCommissionValue).toString()) : RESELLER_DEFAULT_COMMISSION.renewalCommissionValue,
    startDate: coupon?.startDate ?? todayLocal(),
    expiryDate: coupon?.expiryDate ?? '',
    maxUsage: coupon?.maxUsage?.toString() ?? '',
    status: coupon?.status ?? 'ACTIVE',
    resellerId: coupon?.reseller?.id ?? '',
  };
}

function couponBody(form: CouponForm) {
  return {
    name: form.name.trim(),
    code: form.code.trim().toUpperCase(),
    description: form.description.trim() || null,
    commissionType: form.commissionType,
    commissionValue: form.commissionValue.trim(),
    fixedCurrency: form.commissionType === 'FIXED' ? form.fixedCurrency : null,
    commissionBasis: form.commissionBasis,
    renewalCommissionValue: form.commissionBasis === 'EVERY_PAYMENT' ? form.renewalCommissionValue.trim() || null : null,
    startDate: form.startDate,
    expiryDate: form.expiryDate || null,
    maxUsage: form.maxUsage.trim() ? Number(form.maxUsage) : null,
    status: form.status,
    resellerId: form.resellerId || null,
  };
}

export function CouponManagementView() {
  const notify = useNotify();
  const [status, setStatus] = useState<ResellerCouponStatus | ''>('');
  const [search, setSearch] = useState('');
  const list = usePaged<ResellerCouponView>(`${API}/coupons`, {
    status: status || undefined,
    search: search || undefined,
  });
  const [editing, setEditing] = useState<{
    coupon?: ResellerCouponView;
    form: CouponForm;
  } | null>(null);
  const [toggle, setToggle] = useState<ResellerCouponView | null>(null);
  // Resellers a coupon can belong to.
  const resellers = useApiQuery<Paginated<ResellerAccountRow>>(`${API}/accounts?pageSize=100&status=ACTIVE`);
  const set = (patch: Partial<CouponForm>) => setEditing((current) => (current ? { ...current, form: { ...current.form, ...patch } } : current));

  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Coupon Management" action={<Button onClick={() => setEditing({ form: couponForm() })}>Add coupon</Button>} />
      <div className="ui-list-panel">
        <FilterPills
          label="Filter coupons"
          options={['ACTIVE', 'INACTIVE'] as const}
          labels={{ ACTIVE: 'Active', INACTIVE: 'Inactive' }}
          value={status}
          onChange={(next) => {
            setStatus(next);
            list.firstPage();
          }}
        />
        <SearchBox
          id="coupon-search"
          label="Search coupon name or code"
          onSearch={(value) => {
            setSearch(value);
            list.firstPage();
          }}
        />
        <ListStates state={list} empty="No coupons match these filters." />
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Coupon</th>
                  <th>Commission</th>
                  <th>Valid</th>
                  <th>Usage</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <p className="m-0 font-medium">{c.name}</p>
                      <p className="m-0 font-mono text-xs text-slate-500">{c.code}</p>
                      {c.reseller && <p className="m-0 text-xs text-slate-500">Reseller: {c.reseller.name}</p>}
                    </td>
                    <td>{commissionRule(c)}</td>
                    <td className="text-sm">
                      {formatDay(c.startDate)} – {c.expiryDate ? formatDay(c.expiryDate) : 'no expiry'}
                    </td>
                    <td className="tabular-nums">
                      {c.usage.referrals}
                      {c.maxUsage !== null ? ` / ${c.maxUsage}` : ''} referrals
                      <p className="m-0 text-xs text-slate-400">
                        {c.usage.approved} approved · {c.usage.businesses} earning
                      </p>
                    </td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="text-right">
                      <RowActions
                        label={`Actions for ${c.code}`}
                        actions={[
                          {
                            label: 'Edit coupon',
                            icon: 'edit',
                            tone: 'amber',
                            onSelect: () => setEditing({ coupon: c, form: couponForm(c) }),
                          },
                          {
                            label: c.status === 'ACTIVE' ? 'Deactivate' : 'Activate',
                            icon: c.status === 'ACTIVE' ? 'toggleOff' : 'toggleOn',
                            tone: c.status === 'ACTIVE' ? 'red' : 'emerald',
                            onSelect: () => setToggle(c),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.pagination}
      </div>

      <ConfirmDialog
        open={editing !== null}
        title={editing?.coupon ? `Edit coupon ${editing.coupon.code}` : 'Add coupon'}
        confirmLabel={editing?.coupon ? 'Save coupon' : 'Add coupon'}
        size="xl"
        onClose={() => setEditing(null)}
        onConfirm={async () => {
          if (!editing) return;
          const body = couponBody(editing.form);
          if (editing.coupon)
            await apiRequest('PATCH', `${API}/coupons/${editing.coupon.id}`, {
              body,
            });
          else await apiRequest('POST', `${API}/coupons`, { body });
          notify(editing.coupon ? 'Coupon saved. Referrals already linked keep the rules they were made with.' : 'Coupon added.');
          setEditing(null);
          list.reload();
        }}
      >
        {editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="coupon-name" label="Coupon name" required>
              <input id="coupon-name" className={inputClass} value={editing.form.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field id="coupon-code" label="Coupon code" required hint="3–40 letters, digits, - or _; unique.">
              <input id="coupon-code" className={`${inputClass} font-mono uppercase`} value={editing.form.code} onChange={(e) => set({ code: e.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="coupon-description" label="Description">
                <input id="coupon-description" className={inputClass} value={editing.form.description} onChange={(e) => set({ description: e.target.value })} />
              </Field>
            </div>
            <Field id="coupon-type" label="Commission type" required>
              <select
                id="coupon-type"
                className={inputClass}
                value={editing.form.commissionType}
                onChange={(e) =>
                  set({
                    commissionType: e.target.value as ResellerCommissionType,
                  })
                }
              >
                {RESELLER_COMMISSION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RESELLER_COMMISSION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex gap-2">
              <div className="flex-1">
                <Field id="coupon-value" label={editing.form.commissionType === 'PERCENTAGE' ? 'First payment commission (%)' : 'First payment commission'} required>
                  <input id="coupon-value" inputMode="decimal" className={inputClass} value={editing.form.commissionValue} onChange={(e) => set({ commissionValue: e.target.value })} />
                </Field>
              </div>
              {editing.form.commissionType === 'FIXED' && (
                <Field id="coupon-currency" label="Currency" required>
                  <select
                    id="coupon-currency"
                    className={inputClass}
                    value={editing.form.fixedCurrency}
                    onChange={(e) =>
                      set({
                        fixedCurrency: e.target.value as SubscriptionCurrency,
                      })
                    }
                  >
                    {SUBSCRIPTION_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            <div className="sm:col-span-2">
              <Field id="coupon-basis" label="Commission applies to" required>
                <select
                  id="coupon-basis"
                  className={inputClass}
                  value={editing.form.commissionBasis}
                  onChange={(e) =>
                    set({
                      commissionBasis: e.target.value as ResellerCommissionBasis,
                    })
                  }
                >
                  {RESELLER_COMMISSION_BASES.map((b) => (
                    <option key={b} value={b}>
                      {RESELLER_COMMISSION_BASIS_LABELS[b]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {/* Yearly renewals earn their own value (owner request 2026-12-10: 20% first time, 10% renewals). */}
            {editing.form.commissionBasis === 'EVERY_PAYMENT' && (
              <div className="sm:col-span-2">
                <Field
                  id="coupon-renewal"
                  label={editing.form.commissionType === 'PERCENTAGE' ? 'Renewal commission (%)' : 'Renewal commission'}
                  hint="Earned on each renewal payment after the first. Leave empty to earn the first payment value on renewals too."
                >
                  <input id="coupon-renewal" inputMode="decimal" className={inputClass} value={editing.form.renewalCommissionValue} onChange={(e) => set({ renewalCommissionValue: e.target.value })} />
                </Field>
              </div>
            )}
            <Field id="coupon-start" label="Start date" required>
              <input id="coupon-start" type="date" className={inputClass} value={editing.form.startDate} onChange={(e) => set({ startDate: e.target.value })} />
            </Field>
            <Field id="coupon-expiry" label="Expiry date">
              <input id="coupon-expiry" type="date" className={inputClass} value={editing.form.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} />
            </Field>
            <Field id="coupon-max" label="Maximum usage" hint="Leave empty for no limit. Rejected referrals do not count.">
              <input id="coupon-max" inputMode="numeric" className={inputClass} value={editing.form.maxUsage} onChange={(e) => set({ maxUsage: e.target.value })} />
            </Field>
            <Field id="coupon-status" label="Status" required>
              <select id="coupon-status" className={inputClass} value={editing.form.status} onChange={(e) => set({ status: e.target.value as ResellerCouponStatus })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </Field>
            {/* The coupon identifies its reseller on every referral (it gives the customer no discount); fixed once used. */}
            <div className="sm:col-span-2">
              <Field id="coupon-reseller" label="Reseller" hint={editing.coupon && editing.coupon.usage.referrals > 0 ? 'Fixed: businesses were already referred with this coupon.' : 'The reseller this coupon identifies. Coupons give customers no discount.'}>
                <select id="coupon-reseller" className={inputClass} value={editing.form.resellerId} disabled={Boolean(editing.coupon && editing.coupon.usage.referrals > 0)} onChange={(e) => set({ resellerId: e.target.value })}>
                  <option value="">No reseller</option>
                  {editing.coupon?.reseller && !resellers.data?.items.some((r) => r.id === editing.coupon!.reseller!.id) && <option value={editing.coupon.reseller.id}>{editing.coupon.reseller.name}</option>}
                  {resellers.data?.items.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.username})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={toggle !== null}
        title={toggle?.status === 'ACTIVE' ? `Deactivate ${toggle.code}?` : `Activate ${toggle?.code ?? ''}?`}
        description={toggle?.status === 'ACTIVE' ? 'New referrals cannot use this coupon. Businesses already referred keep earning by their own rules.' : 'New referrals can use this coupon again.'}
        confirmLabel={toggle?.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        tone={toggle?.status === 'ACTIVE' ? 'danger' : 'primary'}
        onClose={() => setToggle(null)}
        onConfirm={async () => {
          if (!toggle) return;
          await apiRequest('PATCH', `${API}/coupons/${toggle.id}`, {
            body: couponBody({
              ...couponForm(toggle),
              status: toggle.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
            }),
          });
          notify(toggle.status === 'ACTIVE' ? 'Coupon deactivated.' : 'Coupon activated.');
          setToggle(null);
          list.reload();
        }}
      />
    </section>
  );
}

// ───────────── Reseller Applications ─────────────

// Confirms deleting a referral (owner request 2026-12-07). The server refuses once commission was earned under its link.
export function DeleteReferralDialog({
  referral,
  onClose,
  onDeleted,
}: {
  referral: {
    id: string;
    businessName: string;
    business: { name: string } | null;
  } | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const notify = useNotify();
  return (
    <ConfirmDialog
      open={referral !== null}
      title={`Delete ${referral?.businessName ?? 'referral'}?`}
      description={
        referral?.business
          ? `The referral and its link to ${referral.business.name} are removed. The business itself and any reseller account are kept. This cannot be undone; the audit log keeps a record.`
          : 'The referral is removed. Any reseller account created from it is kept. This cannot be undone; the audit log keeps a record.'
      }
      confirmLabel="Delete"
      tone="danger"
      icon="trash"
      onClose={onClose}
      onConfirm={async () => {
        if (!referral) return;
        await apiRequest('DELETE', `${API}/applications/${referral.id}`);
        notify('Referral deleted.');
        onDeleted();
      }}
    />
  );
}

export function ApplicationListView() {
  // Business referrals, or Add Location requests for businesses already referred (?tab=locations).
  const tab = useSearchParams().get('tab') === 'locations' ? 'locations' : 'referrals';
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Reseller Applications" />
      <nav className="flex gap-2" aria-label="Application kind">
        <Link href="/super-admin/resellers/applications" className="no-underline" aria-current={tab === 'referrals' ? 'page' : undefined}>
          <Button size="sm" variant={tab === 'referrals' ? 'primary' : 'secondary'}>Business referrals</Button>
        </Link>
        <Link href="/super-admin/resellers/applications?tab=locations" className="no-underline" aria-current={tab === 'locations' ? 'page' : undefined}>
          <Button size="sm" variant={tab === 'locations' ? 'primary' : 'secondary'}>Add Location requests</Button>
        </Link>
      </nav>
      {tab === 'locations' ? <LocationRequestsPanel /> : <ReferralList />}
    </section>
  );
}

function ReferralList() {
  const [deleting, setDeleting] = useState<ResellerApplicationRow | null>(null);
  const [status, setStatus] = useState<'' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'>('PENDING_REVIEW');
  const [search, setSearch] = useState('');
  const list = usePaged<ResellerApplicationRow>(`${API}/applications`, {
    status: status || undefined,
    search: search || undefined,
  });
  return (
    <>
      <div className="ui-list-panel">
        <FilterPills
          label="Filter referrals"
          options={['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const}
          labels={RESELLER_APPLICATION_STATUS_LABELS}
          value={status}
          onChange={(next) => {
            setStatus(next);
            list.firstPage();
          }}
        />
        <SearchBox
          id="application-search"
          label="Search business, contact, email, or coupon"
          onSearch={(value) => {
            setSearch(value);
            list.firstPage();
          }}
        />
        <ListStates state={list} empty="No referrals match these filters." />
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              bulkDelete={{
                kind: ['referral', 'referrals'],
                rows: list.data.items.filter((row) => row.canDelete).map((row) => ({ id: row.id, name: row.businessName, path: `${API}/applications/${row.id}` })),
                description: 'The businesses and any reseller accounts are kept. This cannot be undone; the audit log keeps a record.',
                onDeleted: list.reload,
              }}
            >
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Contact</th>
                  <th>Coupon</th>
                  <th>Quote</th>
                  <th>Reseller</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/super-admin/resellers/applications/${row.id}`} className="font-medium underline-offset-2 hover:underline">
                        {row.businessName}
                      </Link>
                    </td>
                    <td>
                      {row.contactName}
                      <p className="m-0 text-xs text-slate-400">
                        {row.email} · {row.phone}
                      </p>
                    </td>
                    <td className="font-mono text-xs">{row.couponCode}</td>
                    <td className="tabular-nums">
                      {row.quote ? (
                        <>
                          {money(row.quote.currency, quoteTotal(row.quote))}
                          <p className="m-0 text-xs text-slate-400">
                            {quoteSize(row.quote, row.totalRooms)}
                            {row.quote.commission ? ` · commission ${money(row.quote.commission.currency, row.quote.commission.amount)}` : ''}
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td>{row.reseller?.name ?? <span className="text-slate-400">{row.source === 'PUBLIC_FORM' ? 'Public form' : '—'}</span>}</td>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={row.status} label={RESELLER_APPLICATION_STATUS_LABELS[row.status]} />
                        {row.business && <StatusBadge status="ACTIVE" label="Linked" />}
                      </div>
                    </td>
                    <td className="text-right">
                      <RowActions
                        label={`Actions for ${row.businessName}`}
                        actions={[
                          {
                            label: 'Review',
                            icon: 'eye',
                            tone: 'blue',
                            href: `/super-admin/resellers/applications/${row.id}`,
                          },
                          // Not offered once commission was earned under the link (the wallet history depends on it).
                          {
                            label: row.canDelete ? 'Delete' : 'Delete (has commission)',
                            icon: 'trash',
                            tone: 'red',
                            disabled: !row.canDelete,
                            onSelect: () => setDeleting(row),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {list.pagination}
      </div>
      <DeleteReferralDialog
        referral={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null);
          list.reload();
        }}
      />
    </>
  );
}

// ───────────── Reseller Accounts ─────────────

// Confirms deleting a reseller account (owner request 2026-12-07). The server refuses once the reseller has a linked business
// or money history.
export function DeleteResellerDialog({ reseller, onClose, onDeleted }: { reseller: { id: string; name: string; username: string } | null; onClose: () => void; onDeleted: () => void }) {
  const notify = useNotify();
  return (
    <ConfirmDialog
      open={reseller !== null}
      title={`Delete ${reseller?.name ?? 'reseller'}?`}
      description={`${reseller?.name ?? 'The reseller'} is signed out and can no longer sign in. The account is hidden, its email and username (${reseller?.username ?? ''}) become free for a new account, and its referrals stay in Reseller Applications without a reseller. This cannot be undone; the audit log keeps a record.`}
      confirmLabel="Delete"
      tone="danger"
      icon="trash"
      onClose={onClose}
      onConfirm={async () => {
        if (!reseller) return;
        await apiRequest('DELETE', `${API}/accounts/${reseller.id}`);
        notify('Reseller account deleted.');
        onDeleted();
      }}
    />
  );
}

export function AccountListView() {
  const [deleting, setDeleting] = useState<ResellerAccountRow | null>(null);
  const [status, setStatus] = useState<'' | 'ACTIVE' | 'DISABLED'>('');
  const [search, setSearch] = useState('');
  const list = usePaged<ResellerAccountRow>(`${API}/accounts`, {
    status: status || undefined,
    search: search || undefined,
  });
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Reseller Accounts" />
      <p className="m-0 text-sm text-slate-500">Reseller accounts are created from an approved application (Reseller Applications → Create reseller account).</p>
      <div className="ui-list-panel">
        <FilterPills
          label="Filter resellers"
          options={['ACTIVE', 'DISABLED'] as const}
          labels={{ ACTIVE: 'Active', DISABLED: 'Disabled' }}
          value={status}
          onChange={(next) => {
            setStatus(next);
            list.firstPage();
          }}
        />
        <SearchBox
          id="account-search"
          label="Search name, email, username, or phone"
          onSearch={(value) => {
            setSearch(value);
            list.firstPage();
          }}
        />
        <ListStates state={list} empty="No reseller accounts yet." />
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              bulkDelete={{
                kind: ['reseller', 'resellers'],
                rows: list.data.items.filter((row) => row.canDelete).map((row) => ({ id: row.id, name: row.name, path: `${API}/accounts/${row.id}` })),
                description: 'They are signed out and can no longer sign in. The accounts are hidden, their emails and usernames become free for new accounts, and their referrals stay in the list.',
                onDeleted: list.reload,
              }}
            >
              <thead>
                <tr>
                  <th>Reseller</th>
                  <th>Username</th>
                  <th>Type</th>
                  <th>Referrals</th>
                  <th>Last sign-in</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/super-admin/resellers/accounts/${row.id}`} className="font-medium underline-offset-2 hover:underline">
                        {row.name}
                      </Link>
                      <p className="m-0 text-xs text-slate-400">
                        {row.email}
                        {row.phone ? ` · ${row.phone}` : ''}
                      </p>
                    </td>
                    <td className="font-mono text-xs">{row.username}</td>
                    <td>{RESELLER_TYPE_LABELS[row.type]}</td>
                    <td className="tabular-nums">{row.referrals}</td>
                    <td>{row.lastLoginAt ? formatDateTime(row.lastLoginAt) : 'Never'}</td>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="text-right">
                      <RowActions
                        label={`Actions for ${row.name}`}
                        actions={[
                          {
                            label: 'View details',
                            icon: 'eye',
                            tone: 'blue',
                            href: `/super-admin/resellers/accounts/${row.id}`,
                          },
                          // Not offered once the reseller has a linked business or money history (disable the account instead).
                          { label: row.canDelete ? 'Delete' : 'Delete (has business or money history)', icon: 'trash', tone: 'red', disabled: !row.canDelete, onSelect: () => setDeleting(row) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {list.pagination}
      </div>
      <DeleteResellerDialog
        reseller={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null);
          list.reload();
        }}
      />
    </section>
  );
}

// ───────────── Commission Management ─────────────

export function CommissionManagementView() {
  const notify = useNotify();
  const [status, setStatus] = useState<(typeof RESELLER_COMMISSION_STATUSES)[number] | ''>('PENDING');
  const [currency, setCurrency] = useState<SubscriptionCurrency | ''>('');
  const [search, setSearch] = useState('');
  const list = usePaged<ResellerCommissionRow>(`${API}/commissions`, {
    status: status || undefined,
    currency: currency || undefined,
    search: search || undefined,
  });
  const [approving, setApproving] = useState<ResellerCommissionRow | null>(null);
  const [paying, setPaying] = useState<ResellerCommissionRow | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Commission Management" />
      <p className="m-0 text-sm text-slate-500">
        A commission is created for each location whose subscription payment is recorded. Approving it moves it to the reseller&apos;s available balance; Mark paid records the payout; refunding the payment (in Subscriptions) cancels or reverses it.
      </p>
      <div className="ui-list-panel">
        <FilterPills
          label="Filter commissions"
          options={RESELLER_COMMISSION_STATUSES}
          labels={RESELLER_COMMISSION_STATUS_LABELS}
          value={status}
          onChange={(next) => {
            setStatus(next);
            list.firstPage();
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="commission-currency" className="sr-only">
            Currency
          </label>
          <select
            id="commission-currency"
            className={`${inputClass} w-auto`}
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value as SubscriptionCurrency | '');
              list.firstPage();
            }}
          >
            <option value="">All currencies</option>
            {SUBSCRIPTION_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <SearchBox
            id="commission-search"
            label="Search reseller or business"
            onSearch={(value) => {
              setSearch(value);
              list.firstPage();
            }}
          />
        </div>
        <ListStates state={list} empty="No commissions match these filters." />
        {list.data && list.data.items.length > 0 && (
          <CommissionTable
            rows={list.data.items}
            showReseller
            action={(row) =>
              row.status === 'PENDING' ? (
                <Button size="sm" onClick={() => setApproving(row)}>
                  Approve
                </Button>
              ) : row.status === 'APPROVED' ? (
                <Button size="sm" variant="secondary" onClick={() => setPaying(row)}>
                  Mark paid
                </Button>
              ) : null
            }
          />
        )}
        {list.pagination}
      </div>
      <ConfirmDialog
        open={approving !== null}
        title="Approve commission?"
        description={approving ? `${money(approving.currency, approving.amount)} for ${approving.reseller.name} on ${approving.business.name}'s payment moves to their available balance.` : undefined}
        confirmLabel="Approve"
        onClose={() => setApproving(null)}
        onConfirm={async () => {
          if (!approving) return;
          await apiRequest('POST', `${API}/commissions/${approving.id}/approve`);
          notify('Commission approved and credited.');
          setApproving(null);
          list.reload();
        }}
      />
      <MarkCommissionPaidDialog
        commission={paying}
        onClose={() => setPaying(null)}
        onPaid={() => {
          setPaying(null);
          list.reload();
        }}
      />
    </section>
  );
}

// ───────────── Wallet & Payouts ─────────────

type WalletRow = ResellerWalletView & {
  reseller: { id: string; name: string };
};

export function PayoutsView() {
  const notify = useNotify();
  const [status, setStatus] = useState<(typeof RESELLER_WITHDRAWAL_STATUSES)[number] | ''>('REQUESTED');
  const withdrawals = usePaged<ResellerWithdrawalRow>(`${API}/withdrawals`, {
    status: status || undefined,
  });
  const wallets = usePaged<WalletRow>(`${API}/wallets`, {});
  const [action, setAction] = useState<{
    kind: 'approve' | 'reject' | 'paid';
    row: ResellerWithdrawalRow;
  } | null>(null);
  const [text, setText] = useState('');
  const [adjusting, setAdjusting] = useState<WalletRow | null>(null);
  const [adjustment, setAdjustment] = useState({ amount: '', reason: '' });

  const reloadAll = () => {
    withdrawals.reload();
    wallets.reload();
  };

  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Wallet & Payouts" />
      <div className="ui-list-panel">
        <h2 className="m-0 text-base font-bold">Withdrawal requests</h2>
        <FilterPills
          label="Filter withdrawals"
          options={RESELLER_WITHDRAWAL_STATUSES}
          labels={RESELLER_WITHDRAWAL_STATUS_LABELS}
          value={status}
          onChange={(next) => {
            setStatus(next);
            withdrawals.firstPage();
          }}
        />
        <ListStates state={withdrawals} empty="No withdrawal requests match this filter." />
        {withdrawals.data && withdrawals.data.items.length > 0 && (
          <WithdrawalTable
            rows={withdrawals.data.items}
            showReseller
            action={(row) =>
              row.status === 'REQUESTED' || row.status === 'APPROVED' ? (
                <RowActions
                  label={`Actions for ${row.reseller.name}'s withdrawal`}
                  actions={[
                    ...(row.status === 'REQUESTED'
                      ? [
                          {
                            label: 'Approve',
                            icon: 'check' as const,
                            tone: 'emerald' as const,
                            onSelect: () => setAction({ kind: 'approve', row }),
                          },
                        ]
                      : []),
                    ...(row.status === 'APPROVED'
                      ? [
                          {
                            label: 'Mark as paid',
                            icon: 'payments' as const,
                            tone: 'emerald' as const,
                            onSelect: () => (setText(''), setAction({ kind: 'paid', row })),
                          },
                        ]
                      : []),
                    {
                      label: 'Reject',
                      icon: 'close',
                      tone: 'red',
                      onSelect: () => (setText(''), setAction({ kind: 'reject', row })),
                    },
                  ]}
                />
              ) : null
            }
          />
        )}
        {withdrawals.pagination}
      </div>

      <div className="ui-list-panel">
        <h2 className="m-0 text-base font-bold">Reseller wallets</h2>
        <ListStates state={wallets} empty="No wallets yet." />
        {wallets.data && wallets.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Reseller</th>
                  <th>Currency</th>
                  <th className="text-right">Pending</th>
                  <th className="text-right">Available</th>
                  <th className="text-right">In withdrawal</th>
                  <th className="text-right">Total earned</th>
                  <th className="text-right">Withdrawn</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {wallets.data.items.map((w) => (
                  <tr key={`${w.reseller.id}-${w.currency}`}>
                    <td>
                      <Link href={`/super-admin/resellers/accounts/${w.reseller.id}`} className="font-medium underline-offset-2 hover:underline">
                        {w.reseller.name}
                      </Link>
                    </td>
                    <td>{w.currency}</td>
                    <td className="text-right tabular-nums">{money(w.currency, w.pending)}</td>
                    <td className="text-right font-semibold tabular-nums">{money(w.currency, w.available)}</td>
                    <td className="text-right tabular-nums">{money(w.currency, w.reserved)}</td>
                    <td className="text-right tabular-nums">{money(w.currency, w.totalEarned)}</td>
                    <td className="text-right tabular-nums">{money(w.currency, w.totalWithdrawn)}</td>
                    <td className="text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setAdjustment({ amount: '', reason: '' });
                          setAdjusting(w);
                        }}
                      >
                        Adjust
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {wallets.pagination}
      </div>

      <ConfirmDialog
        open={action !== null}
        title={action?.kind === 'approve' ? 'Approve withdrawal?' : action?.kind === 'paid' ? 'Mark withdrawal as paid' : 'Reject withdrawal'}
        description={action ? `${money(action.row.currency, action.row.amount)} to ${action.row.reseller.name} (${action.row.paymentDetails}).` : undefined}
        confirmLabel={action?.kind === 'approve' ? 'Approve' : action?.kind === 'paid' ? 'Mark as paid' : 'Reject'}
        tone={action?.kind === 'reject' ? 'danger' : 'primary'}
        confirmDisabled={action?.kind !== 'approve' && text.trim().length < (action?.kind === 'paid' ? 2 : 3)}
        onClose={() => setAction(null)}
        onConfirm={async () => {
          if (!action) return;
          const path = `${API}/withdrawals/${action.row.id}/${action.kind}`;
          if (action.kind === 'approve') await apiRequest('POST', path);
          else if (action.kind === 'paid')
            await apiRequest('POST', path, {
              body: { paymentReference: text.trim() },
            });
          else await apiRequest('POST', path, { body: { reason: text.trim() } });
          notify(action.kind === 'approve' ? 'Withdrawal approved.' : action.kind === 'paid' ? 'Withdrawal marked as paid.' : 'Withdrawal rejected; the amount is back in the available balance.');
          setAction(null);
          reloadAll();
        }}
      >
        {action && action.kind !== 'approve' && (
          <Field id="withdrawal-action-text" label={action.kind === 'paid' ? 'Payment reference' : 'Reason'} required>
            <input id="withdrawal-action-text" className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={adjusting !== null}
        title={adjusting ? `Adjust ${adjusting.reseller.name}'s ${adjusting.currency} wallet` : 'Adjust wallet'}
        description={adjusting ? `Available now: ${money(adjusting.currency, adjusting.available)}. Use a minus sign to deduct.` : undefined}
        confirmLabel="Save adjustment"
        confirmDisabled={!adjustment.amount.trim() || adjustment.reason.trim().length < 3}
        onClose={() => setAdjusting(null)}
        onConfirm={async () => {
          if (!adjusting) return;
          await apiRequest('POST', `${API}/wallets/adjustments`, {
            body: {
              resellerId: adjusting.reseller.id,
              currency: adjusting.currency,
              amount: adjustment.amount.trim(),
              reason: adjustment.reason.trim(),
            },
          });
          notify('Wallet adjusted.');
          setAdjusting(null);
          reloadAll();
        }}
      >
        <div className="flex flex-col gap-4">
          <Field id="adjust-amount" label="Amount" required>
            <input id="adjust-amount" inputMode="decimal" className={inputClass} value={adjustment.amount} onChange={(e) => setAdjustment({ ...adjustment, amount: e.target.value })} placeholder="-50.00" />
          </Field>
          <Field id="adjust-reason" label="Reason" required>
            <input id="adjust-reason" className={inputClass} value={adjustment.reason} onChange={(e) => setAdjustment({ ...adjustment, reason: e.target.value })} />
          </Field>
        </div>
      </ConfirmDialog>
    </section>
  );
}

// ───────────── Transaction History ─────────────

export function TransactionHistoryView() {
  const [type, setType] = useState<ResellerTransactionType | ''>('');
  const [currency, setCurrency] = useState<SubscriptionCurrency | ''>('');
  const [search, setSearch] = useState('');
  const list = usePaged<ResellerTransactionRow>(`${API}/transactions`, {
    type: type || undefined,
    currency: currency || undefined,
    search: search || undefined,
  });
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Transaction History" />
      <div className="ui-list-panel">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="transaction-type" className="sr-only">
            Type
          </label>
          <select
            id="transaction-type"
            className={`${inputClass} w-auto`}
            value={type}
            onChange={(e) => {
              setType(e.target.value as ResellerTransactionType | '');
              list.firstPage();
            }}
          >
            <option value="">All types</option>
            {RESELLER_TRANSACTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {RESELLER_TRANSACTION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <label htmlFor="transaction-currency" className="sr-only">
            Currency
          </label>
          <select
            id="transaction-currency"
            className={`${inputClass} w-auto`}
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value as SubscriptionCurrency | '');
              list.firstPage();
            }}
          >
            <option value="">All currencies</option>
            {SUBSCRIPTION_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <SearchBox
            id="transaction-search"
            label="Search transaction, reseller, or business"
            onSearch={(value) => {
              setSearch(value);
              list.firstPage();
            }}
          />
        </div>
        <ListStates state={list} empty="No transactions match these filters." />
        {list.data && list.data.items.length > 0 && <TransactionTable rows={list.data.items} showReseller />}
        {list.pagination}
      </div>
    </section>
  );
}

// ───────────── Pricing (owner request 2026-12-07) ─────────────

type PricingForm = {
  currency: SubscriptionCurrency;
  billingPeriod: ResellerPricingPeriod;
  packageRooms: string;
  packagePrice: string;
  extraRoomPrice: string;
  /** Bulk package prices by units (owner request 2026-12-10); empty = not set. */
  bulk: Record<ResellerBulkPackageUnits, string>;
  contactPhone: string;
};

const MONEY_TEXT = /^\d{1,10}(\.\d{1,2})?$/;

function bulkForm(pricing: ResellerPricing | null): Record<ResellerBulkPackageUnits, string> {
  return Object.fromEntries(RESELLER_BULK_PACKAGE_UNITS.map((units) => [units, pricing?.bulkPackages.find((entry) => entry.units === units)?.price ?? ''])) as Record<ResellerBulkPackageUnits, string>;
}

function pricingForm(pricing: ResellerPricing | null): PricingForm {
  return pricing
    ? {
        currency: pricing.currency,
        billingPeriod: pricing.billingPeriod,
        packageRooms: String(pricing.packageRooms),
        packagePrice: pricing.packagePrice,
        extraRoomPrice: pricing.extraRoomPrice,
        bulk: bulkForm(pricing),
        contactPhone: pricing.contactPhone ?? '',
      }
    : {
        currency: 'INR',
        billingPeriod: 'YEARLY',
        packageRooms: '12',
        packagePrice: '',
        extraRoomPrice: '',
        bulk: bulkForm(null),
        contactPhone: '',
      };
}

// The package price used to quote referred businesses: up to N rooms for a fixed price, and a price for each room above N.
export function ResellerPricingView() {
  const { data, error, loading, reload } = useApiQuery<{
    pricing: ResellerPricing | null;
  }>(`${API}/pricing`);
  if (loading && !data) return <LoadingState />;
  if (error || !data) return <ErrorState error={error} onRetry={reload} />;
  // The feature videos of the reseller landing page are chosen here too (owner request 2026-12-10).
  return (
    <div className="flex flex-col gap-4">
      <PricingEditor key={data.pricing?.updatedAt ?? 'new'} pricing={data.pricing} onSaved={reload} />
      <FeatureVideosPanel />
    </div>
  );
}

function PricingEditor({ pricing, onSaved }: { pricing: ResellerPricing | null; onSaved: () => void }) {
  const notify = useNotify();
  const [form, setForm] = useState<PricingForm>(() => pricingForm(pricing));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<PricingForm>) => setForm((current) => ({ ...current, ...patch }));
  const rooms = Number(form.packageRooms);
  const bulkValid = RESELLER_BULK_PACKAGE_UNITS.every((units) => form.bulk[units].trim() === '' || (MONEY_TEXT.test(form.bulk[units].trim()) && Number(form.bulk[units]) > 0));
  const valid = Number.isInteger(rooms) && rooms >= 1 && MONEY_TEXT.test(form.packagePrice.trim()) && Number(form.packagePrice) > 0 && MONEY_TEXT.test(form.extraRoomPrice.trim()) && bulkValid;
  const example = (locations: number[]) =>
    resellerQuote(
      {
        currency: form.currency,
        billingPeriod: form.billingPeriod,
        packageRooms: rooms,
        packagePrice: form.packagePrice.trim(),
        extraRoomPrice: form.extraRoomPrice.trim(),
      },
      locations.map((count, index) => ({ name: `Location ${index + 1}`, rooms: count })),
      null,
    );

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      await apiRequest('PATCH', `${API}/pricing`, {
        body: {
          currency: form.currency,
          billingPeriod: form.billingPeriod,
          packageRooms: rooms,
          packagePrice: form.packagePrice.trim(),
          extraRoomPrice: form.extraRoomPrice.trim(),
          bulkPackages: RESELLER_BULK_PACKAGE_UNITS.map((units) => ({ units, price: form.bulk[units].trim() || null })),
          contactPhone: form.contactPhone.trim() || null,
        },
      });
      notify('Pricing saved.');
      onSaved();
    } catch (failure) {
      setErrors(errorMessages(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Pricing" />
      <p className="m-0 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
        The price of a referred business, per location: each location pays the package price for up to the package rooms, plus the price per extra room above that; the business pays the total of its locations. Resellers see the total and their commission on
        the referral form before they can send a business. Changing the price does not change referrals already sent.
      </p>
      {!pricing && (
        <p className="m-0 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" role="status">
          Pricing is not set yet. Until it is, businesses cannot be registered on the referral form.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Panel title="Package price" icon="payments">
          <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4" noValidate aria-label="Reseller pricing">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="pricing-currency" label="Currency" required>
                <select id="pricing-currency" className={inputClass} value={form.currency} onChange={(e) => set({ currency: e.target.value as SubscriptionCurrency })}>
                  {SUBSCRIPTION_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="pricing-period" label="Billing period" required>
                <select
                  id="pricing-period"
                  className={inputClass}
                  value={form.billingPeriod}
                  onChange={(e) =>
                    set({
                      billingPeriod: e.target.value as ResellerPricingPeriod,
                    })
                  }
                >
                  {RESELLER_PRICING_PERIODS.map((p) => (
                    <option key={p} value={p}>
                      {SUBSCRIPTION_PLAN_LABELS[p]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="pricing-rooms" label="Rooms per location in the package" required hint="For example 12: a location with up to 12 rooms pays the package price.">
                <input id="pricing-rooms" inputMode="numeric" className={inputClass} value={form.packageRooms} onChange={(e) => set({ packageRooms: e.target.value.replace(/[^0-9]/g, '') })} />
              </Field>
              <Field id="pricing-package" label="Package price per location" required>
                <input id="pricing-package" inputMode="decimal" className={inputClass} value={form.packagePrice} onChange={(e) => set({ packagePrice: e.target.value })} placeholder="12000" />
              </Field>
              <div className="sm:col-span-2">
                <Field id="pricing-extra" label={`Price per room above ${rooms >= 1 ? rooms : 'the package'} rooms`} required hint="Added for each room over the package rooms at a location. Enter 0 for no extra charge.">
                  <input id="pricing-extra" inputMode="decimal" className={inputClass} value={form.extraRoomPrice} onChange={(e) => set({ extraRoomPrice: e.target.value })} placeholder="900" />
                </Field>
              </div>
            </div>
            {/* Bulk packages and the contact phone of the reseller landing page (owner request 2026-12-10). */}
            <fieldset className="m-0 flex flex-col gap-3 border-0 border-t border-slate-100 p-0 pt-4 dark:border-slate-800">
              <legend className="mb-1 p-0 pt-4 text-sm font-semibold text-slate-800 dark:text-slate-100">Bulk packages for resellers</legend>
              <p className="m-0 text-xs text-slate-500">
                One unit is one hotel location&apos;s CloudMyHotel subscription for a year. The prices ({form.currency}, for the whole package) are for the CloudMyHotel team only: the reseller landing page shows no prices and asks visitors to contact you.
              </p>
              <div className="grid gap-4 sm:grid-cols-4">
                {RESELLER_BULK_PACKAGE_UNITS.map((units) => (
                  <Field key={units} id={`pricing-bulk-${units}`} label={`${units} units`}>
                    <input
                      id={`pricing-bulk-${units}`}
                      inputMode="decimal"
                      className={inputClass}
                      value={form.bulk[units]}
                      onChange={(e) => set({ bulk: { ...form.bulk, [units]: e.target.value } })}
                    />
                  </Field>
                ))}
              </div>
              <Field id="pricing-phone" label="Contact phone (Call and WhatsApp)" hint="Shown as Call Now and WhatsApp buttons fixed at the bottom of the hotel landing page (/home) and the reseller landing page on phones. Leave empty to hide them.">
                <input id="pricing-phone" type="tel" className={inputClass} value={form.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} placeholder="+91 98470 12345" />
              </Field>
            </fieldset>
            <FormErrors messages={errors} />
            <div>
              <Button type="submit" busy={busy} disabled={!valid}>
                Save pricing
              </Button>
            </div>
            {pricing && <p className="m-0 text-xs text-slate-500">Last changed {formatDateTime(pricing.updatedAt)}.</p>}
          </form>
        </Panel>
        {/* Priced per location (owner request 2026-12-07 "location1: 12 rooms = 12000, location2: 20 rooms = 20000,
            location3: 7 rooms = 12000, 0-12 rooms 12000"): the rule, then a business with three such locations. */}
        <Panel title="Examples" icon="info">
          {valid ? (
            (() => {
              const sample = example([rooms, rooms + 8, Math.max(1, rooms - 5)]);
              const period = RESELLER_PRICING_PERIOD_LABELS[sample.billingPeriod];
              return (
                <div className="flex flex-col gap-3 text-sm" data-testid="pricing-examples">
                  <div className="flex flex-col gap-1 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60" data-testid="pricing-rule">
                    <p className="m-0 font-semibold text-slate-800 dark:text-slate-100">Each location is priced on its own</p>
                    <p className="m-0 flex justify-between gap-3">
                      <span>1–{rooms} rooms</span>
                      <span className="font-semibold tabular-nums">{money(sample.currency, sample.packagePrice)}</span>
                    </p>
                    <p className="m-0 flex justify-between gap-3">
                      <span>Above {rooms} rooms</span>
                      <span className="tabular-nums">
                        + {money(sample.currency, sample.extraRoomPrice)} <span className="text-xs text-slate-500">per extra room</span>
                      </span>
                    </p>
                  </div>
                  <p className="m-0 font-semibold text-slate-800 dark:text-slate-100">Example: a business with {sample.lines?.length ?? 3} locations</p>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {(sample.lines ?? []).map((line, index) => (
                      <li key={index} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">
                        <span>
                          Location {index + 1}: {line.rooms} rooms
                          {line.extraRooms > 0 ? (
                            <span className="text-xs text-slate-500">
                              {' '}
                              ({rooms} + {line.extraRooms} extra)
                            </span>
                          ) : null}
                        </span>
                        <span className="font-semibold tabular-nums">{money(sample.currency, line.amount)}</span>
                      </li>
                    ))}
                    <li className="flex items-baseline justify-between gap-3 pt-1">
                      <span className="font-semibold">Total for the business</span>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                        {money(sample.currency, sample.amount)} <span className="text-xs font-normal text-slate-500">{period}</span>
                      </span>
                    </li>
                  </ul>
                </div>
              );
            })()
          ) : (
            <p className="m-0 text-sm text-slate-500">Enter the package to see examples.</p>
          )}
        </Panel>
      </div>
    </section>
  );
}
