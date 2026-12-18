// The Super Admin's Referral Program (/super-admin/referrals, owner request 2026-12-12: "CloudMyHotel – Business Referral &
// Cashback Program"). Three tabs:
// - Referrals: every referral (pending, successful, rejected, expired, cancelled) with its offer and cashback; approve
//   or reject cashback that waits for approval, and reject a pending referral.
// - Wallets: each business's referral wallet; manual adjustments (add, deduct, used for a subscription) with a reason,
//   recorded in the wallet history and the audit log.
// - Settings: switch the program on or off and set the cashback, the joining offer and the eligibility rules.
// The API validates everything again and gives every reward only once.
'use client';

import {
  BUSINESS_REFERRAL_STATUSES,
  BUSINESS_REFERRAL_STATUS_LABELS,
  REFERRAL_ADJUSTMENT_TYPES,
  REFERRAL_CASHBACK_STATUS_LABELS,
  REFERRAL_OFFER_TYPES,
  REFERRAL_OFFER_TYPE_LABELS,
  REFERRAL_WALLET_TRANSACTION_LABELS,
  referralCashbackText,
  referralOfferText,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_PLAN_LABELS,
  type BusinessReferralStatus,
  type Paginated,
  type ReferralAdjustmentType,
  type ReferralOfferType,
  type ReferralProgramSettings,
  type ReferralRecordRow,
  type ReferralRecordSummary,
  type ReferralRewardType,
  type ReferralWalletRow,
  type ReferralWalletTransactionRow,
  type SubscriptionCurrency,
  type SubscriptionPlan,
} from '@hms/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass, SearchField } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel, SummaryCard } from '@/components/ui/summary-card';
import { formatMoney } from '@/features/super-admin/subscriptions/subscription-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

type Tab = 'referrals' | 'wallets' | 'settings';
const TABS: { key: Tab; label: string }[] = [
  { key: 'referrals', label: 'Referrals' },
  { key: 'wallets', label: 'Wallets' },
  { key: 'settings', label: 'Settings' },
];

const MONEY_TEXT = /^\d{1,8}(\.\d{1,2})?$/;

export function ReferralProgramView() {
  const [tab, setTab] = useState<Tab>('referrals');
  const settings = useApiQuery<ReferralProgramSettings>('/super-admin/referrals/settings');
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">Referral Program</h1>
        {settings.data && <StatusBadge status={settings.data.enabled ? 'ACTIVE' : 'INACTIVE'} label={settings.data.enabled ? 'Program on' : 'Program off'} />}
      </div>
      <div role="tablist" aria-label="Referral program sections" className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-700">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${tab === item.key ? 'border-brand-500 text-brand-700 dark:text-brand-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'referrals' && <ReferralsTab />}
      {tab === 'wallets' && <WalletsTab />}
      {tab === 'settings' &&
        (settings.error ? (
          <ErrorState error={settings.error} onRetry={settings.reload} />
        ) : settings.data ? (
          <SettingsTab key={settings.data.updatedAt ?? 'new'} settings={settings.data} onSaved={settings.reload} />
        ) : (
          <LoadingState />
        ))}
    </section>
  );
}

// ───────────── Referrals ─────────────

type ReferralFilter = BusinessReferralStatus | 'WAITING' | '';

const SUMMARY_KEY: Record<BusinessReferralStatus, keyof ReferralRecordSummary> = {
  PENDING: 'pending',
  SUCCESSFUL: 'successful',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
};

function ReferralsTab() {
  const notify = useNotify();
  const [filter, setFilter] = useState<ReferralFilter>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [decision, setDecision] = useState<{ kind: 'approve' | 'rejectCashback' | 'rejectReferral'; row: ReferralRecordRow } | null>(null);
  const [reason, setReason] = useState('');
  const list = useApiQuery<Paginated<ReferralRecordRow> & { summary: ReferralRecordSummary }>('/super-admin/referrals', {
    page,
    pageSize,
    status: filter && filter !== 'WAITING' ? filter : undefined,
    cashback: filter === 'WAITING' ? 'WAITING' : undefined,
    search: search.trim() || undefined,
  });
  const summary = list.data?.summary;
  const pills: { key: ReferralFilter; label: string; count?: number }[] = [
    { key: '', label: 'All' },
    { key: 'WAITING', label: 'Cashback to approve', count: summary?.cashbackWaiting },
    ...BUSINESS_REFERRAL_STATUSES.map((status) => ({ key: status as ReferralFilter, label: BUSINESS_REFERRAL_STATUS_LABELS[status], count: summary?.[SUMMARY_KEY[status]] })),
  ];
  function close() {
    setDecision(null);
    setReason('');
  }
  return (
    <div className="flex flex-col gap-4">
      {summary && (
        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="Referral totals">
          <SummaryCard label="Pending" value={summary.pending} icon="pending" tone="amber" detail="Waiting for the first eligible payment" />
          <SummaryCard label="Successful" value={summary.successful} icon="checkCircle" tone="green" detail="Rewarded" />
          <SummaryCard label="Cashback to Approve" value={summary.cashbackWaiting} icon="wallet" tone="violet" detail="Needs your decision" />
          <SummaryCard label="Closed" value={summary.rejected + summary.expired + summary.cancelled} icon="close" tone="rose" detail="Rejected, expired or cancelled" />
        </dl>
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filter referrals" className="flex flex-wrap gap-2">
          {pills.map((pill) => (
            <button
              key={pill.key || 'all'}
              type="button"
              aria-pressed={filter === pill.key}
              onClick={() => {
                setFilter(pill.key);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${filter === pill.key ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}
            >
              {pill.label}
              {pill.count !== undefined ? ` (${pill.count})` : ''}
            </button>
          ))}
        </div>
        <SearchField
          id="referral-search"
          label="Search by business or code"
          placeholder="Search business or code"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="lg:w-72"
        />
      </div>
      <Panel title="Referrals" icon="groups">
        {list.error ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <LoadingState />
        ) : list.data.items.length === 0 ? (
          <EmptyState message="No referrals found." hint={filter || search ? 'Try another filter.' : 'Referrals appear here when a new business registers with a referral link or code.'} />
        ) : (
          <>
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label="Referrals">
                <thead>
                  <tr>
                    <th>Referred Business</th>
                    <th>Referred By</th>
                    <th>Status</th>
                    <th>Joining Offer</th>
                    <th>Cashback</th>
                    <th>Date</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((row) => (
                    <tr key={row.id}>
                      <td className="font-medium">
                        <Link href={`/super-admin/businesses/${row.referred.id}`} className="hover:underline">
                          {row.referred.name}
                        </Link>
                      </td>
                      <td>
                        <span className="flex flex-col">
                          <Link href={`/super-admin/businesses/${row.referrer.id}`} className="font-medium hover:underline">
                            {row.referrer.name}
                          </Link>
                          <span className="font-mono text-xs text-slate-500">{row.code}</span>
                        </span>
                      </td>
                      <td>
                        <span className="flex flex-col gap-1">
                          <StatusBadge status={row.status} label={BUSINESS_REFERRAL_STATUS_LABELS[row.status]} />
                          {row.closedReason && <span className="max-w-[16rem] whitespace-normal text-xs text-slate-500">{row.closedReason}</span>}
                          {row.status === 'PENDING' && row.expiresAt && <span className="text-xs text-slate-500">Valid until {formatDateTime(row.expiresAt)}</span>}
                        </span>
                      </td>
                      <td className="text-sm">{offerCell(row)}</td>
                      <td>
                        {row.cashback ? (
                          <span className="flex flex-col gap-1">
                            <span className="font-semibold tabular-nums">{formatMoney(row.cashback.currency, row.cashback.amount)}</span>
                            <StatusBadge status={row.cashback.status} label={REFERRAL_CASHBACK_STATUS_LABELS[row.cashback.status]} />
                            {row.cashback.reason && <span className="max-w-[16rem] whitespace-normal text-xs text-slate-500">{row.cashback.reason}</span>}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{formatDateTime(row.createdAt)}</td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-2">
                          {row.cashback?.status === 'PENDING_APPROVAL' && (
                            <>
                              <Button size="sm" onClick={() => setDecision({ kind: 'approve', row })}>
                                Approve
                              </Button>
                              <Button size="sm" variant="softDanger" onClick={() => setDecision({ kind: 'rejectCashback', row })}>
                                Reject cashback
                              </Button>
                            </>
                          )}
                          {row.status === 'PENDING' && (
                            <Button size="sm" variant="softDanger" onClick={() => setDecision({ kind: 'rejectReferral', row })}>
                              Reject referral
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={list.data.page}
              pageSize={list.data.pageSize}
              total={list.data.total}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </>
        )}
      </Panel>
      <ConfirmDialog
        open={decision !== null}
        title={decision?.kind === 'approve' ? 'Approve cashback?' : decision?.kind === 'rejectCashback' ? 'Reject cashback?' : 'Reject referral?'}
        description={decision ? decisionText(decision) : undefined}
        confirmLabel={decision?.kind === 'approve' ? 'Approve' : 'Reject'}
        tone={decision?.kind === 'approve' ? 'primary' : 'danger'}
        confirmDisabled={decision?.kind !== 'approve' && reason.trim().length < 3}
        onClose={close}
        onConfirm={async () => {
          if (!decision) return;
          const cashbackId = decision.row.cashback?.id;
          if (decision.kind === 'approve' && cashbackId) {
            await apiRequest('POST', `/super-admin/referrals/cashback/${cashbackId}/approve`);
            notify('Cashback approved and credited.');
          } else if (decision.kind === 'rejectCashback' && cashbackId) {
            await apiRequest('POST', `/super-admin/referrals/cashback/${cashbackId}/reject`, { body: { reason: reason.trim() } });
            notify('Cashback rejected.');
          } else if (decision.kind === 'rejectReferral') {
            await apiRequest('POST', `/super-admin/referrals/${decision.row.id}/reject`, { body: { reason: reason.trim() } });
            notify('Referral rejected.');
          }
          close();
          list.reload();
        }}
      >
        {decision && decision.kind !== 'approve' && (
          <Field id="referral-reason" label="Reason" required hint="Recorded in the audit log.">
            <textarea id="referral-reason" className={inputClass} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </ConfirmDialog>
    </div>
  );
}

function decisionText(decision: { kind: 'approve' | 'rejectCashback' | 'rejectReferral'; row: ReferralRecordRow }): string {
  const { row } = decision;
  if (decision.kind === 'approve') return `${row.cashback ? formatMoney(row.cashback.currency, row.cashback.amount) : 'The cashback'} moves to ${row.referrer.name}'s available balance.`;
  if (decision.kind === 'rejectCashback') return `${row.referrer.name} will not receive this cashback. ${row.referred.name} keeps its joining offer.`;
  return `${row.referred.name} will no longer count as referred by ${row.referrer.name}. No offer or cashback will be given.`;
}

function offerCell(row: ReferralRecordRow): string {
  if (!row.offer || row.offer.type === 'NONE') return '—';
  if (row.offer.appliedAt) {
    if (row.offer.type === 'FREE_DAYS') return `${row.offer.freeDays ?? 0} free days given`;
    return row.offer.discount && row.offer.currency ? `${formatMoney(row.offer.currency, row.offer.discount)} off given` : 'Given';
  }
  if (!row.offer.value) return '—';
  if (row.offer.type === 'FREE_DAYS') return `${Number(row.offer.value)} free days (not used yet)`;
  if (row.offer.type === 'PERCENT') return `${Number(row.offer.value)}% off (not used yet)`;
  return row.offer.currency ? `${formatMoney(row.offer.currency, row.offer.value)} off (not used yet)` : '—';
}

// ───────────── Wallets ─────────────

const EMPTY_ADJUSTMENT = { type: 'ADJUSTMENT_CREDIT' as ReferralAdjustmentType, amount: '', reason: '' };

function WalletsTab() {
  const notify = useNotify();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [adjusting, setAdjusting] = useState<ReferralWalletRow | null>(null);
  const [history, setHistory] = useState<ReferralWalletRow | null>(null);
  const [form, setForm] = useState(EMPTY_ADJUSTMENT);
  const list = useApiQuery<Paginated<ReferralWalletRow>>('/super-admin/referrals/wallets', { page, pageSize, search: search.trim() || undefined });
  function close() {
    setAdjusting(null);
    setForm(EMPTY_ADJUSTMENT);
  }
  const amountValid = MONEY_TEXT.test(form.amount.trim()) && Number(form.amount) > 0;
  return (
    <div className="flex flex-col gap-4">
      <SearchField
        id="wallet-search"
        label="Search by business"
        placeholder="Search business"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
        className="sm:w-72"
      />
      <Panel title="Referral Wallets" icon="wallet">
        {list.error ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <LoadingState />
        ) : list.data.items.length === 0 ? (
          <EmptyState message="No referral wallets yet." hint="A wallet opens when a business earns its first cashback." />
        ) : (
          <>
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label="Referral wallets">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th>Available</th>
                    <th>Waiting for Approval</th>
                    <th>Total Earned</th>
                    <th>Used</th>
                    <th>Expired</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((row) => (
                    <tr key={`${row.businessId}-${row.currency}`}>
                      <td>
                        <span className="flex flex-col">
                          <span className="font-medium">{row.businessName}</span>
                          {row.code && <span className="font-mono text-xs text-slate-500">{row.code}</span>}
                        </span>
                      </td>
                      <td className="font-semibold tabular-nums">{formatMoney(row.currency, row.available)}</td>
                      <td className="tabular-nums">{formatMoney(row.currency, row.pending)}</td>
                      <td className="tabular-nums">{formatMoney(row.currency, row.totalEarned)}</td>
                      <td className="tabular-nums">{formatMoney(row.currency, row.totalUsed)}</td>
                      <td className="tabular-nums">{formatMoney(row.currency, row.totalExpired)}</td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button size="sm" variant="soft" onClick={() => setHistory(row)}>
                            History
                          </Button>
                          <Button size="sm" onClick={() => setAdjusting(row)}>
                            Adjust
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={list.data.page}
              pageSize={list.data.pageSize}
              total={list.data.total}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </>
        )}
      </Panel>
      {history && <WalletHistory key={history.businessId} wallet={history} onClose={() => setHistory(null)} />}
      <ConfirmDialog
        open={adjusting !== null}
        title="Adjust referral wallet"
        description={adjusting ? `${adjusting.businessName} · available ${formatMoney(adjusting.currency, adjusting.available)}` : undefined}
        confirmLabel="Save adjustment"
        size="lg"
        confirmDisabled={!amountValid || form.reason.trim().length < 3}
        onClose={close}
        onConfirm={async () => {
          if (!adjusting) return;
          await apiRequest('POST', `/super-admin/referrals/wallets/${adjusting.businessId}/adjustments`, { body: { type: form.type, currency: adjusting.currency, amount: form.amount.trim(), reason: form.reason.trim() } });
          notify('Wallet adjusted.');
          close();
          list.reload();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="adjust-type" label="Adjustment" required>
            <select id="adjust-type" className={inputClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ReferralAdjustmentType })}>
              {REFERRAL_ADJUSTMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {REFERRAL_WALLET_TRANSACTION_LABELS[type]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="adjust-amount" label={`Amount (${adjusting?.currency ?? ''})`} required hint={form.type === 'ADJUSTMENT_CREDIT' ? undefined : 'Cannot be more than the available balance.'}>
            <input id="adjust-amount" inputMode="decimal" className={inputClass} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="adjust-reason" label="Reason" required hint="Shown in the business's wallet history and the audit log.">
              <textarea id="adjust-reason" className={inputClass} rows={2} maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}

function WalletHistory({ wallet, onClose }: { wallet: ReferralWalletRow; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const list = useApiQuery<Paginated<ReferralWalletTransactionRow>>(`/super-admin/referrals/wallets/${wallet.businessId}/transactions`, { page, pageSize: 20 });
  return (
    <Panel
      title={`Wallet History · ${wallet.businessName}`}
      icon="receipt"
      action={
        <Button size="sm" variant="soft" onClick={onClose}>
          Close
        </Button>
      }
    >
      {list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <LoadingState />
      ) : list.data.items.length === 0 ? (
        <EmptyState message="No wallet transactions yet." />
      ) : (
        <>
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Wallet history">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Details</th>
                  <th>Available Change</th>
                  <th>Pending Change</th>
                  <th>Balance After</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td className="font-medium">{REFERRAL_WALLET_TRANSACTION_LABELS[row.type]}</td>
                    <td className="max-w-[24rem] whitespace-normal text-slate-600 dark:text-slate-300">{row.description}</td>
                    <td className="tabular-nums">{formatMoney(row.currency, row.amount)}</td>
                    <td className="tabular-nums">{formatMoney(row.currency, row.pendingChange)}</td>
                    <td className="tabular-nums">{formatMoney(row.currency, row.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPageChange={setPage} />
        </>
      )}
    </Panel>
  );
}

// ───────────── Settings ─────────────

interface SettingsForm {
  enabled: boolean;
  cashbackType: ReferralRewardType;
  cashbackValue: string;
  cashbackCurrency: SubscriptionCurrency;
  cashbackMaxAmount: string;
  offerType: ReferralOfferType;
  offerValue: string;
  offerCurrency: SubscriptionCurrency;
  minTermMonths: string;
  eligiblePlans: SubscriptionPlan[];
  minPaymentAmount: string;
  requireApproval: boolean;
  cashbackExpiryDays: string;
  maxReferralsPerBusiness: string;
  referralValidityDays: string;
}

function toForm(settings: ReferralProgramSettings): SettingsForm {
  const optional = (value: number | null) => (value === null ? '' : String(value));
  return {
    enabled: settings.enabled,
    cashbackType: settings.cashbackType,
    cashbackValue: settings.cashbackValue,
    cashbackCurrency: settings.cashbackCurrency,
    cashbackMaxAmount: settings.cashbackMaxAmount ?? '',
    offerType: settings.offerType,
    offerValue: settings.offerType === 'FREE_DAYS' ? String(Number(settings.offerValue)) : settings.offerValue,
    offerCurrency: settings.offerCurrency,
    minTermMonths: String(settings.minTermMonths),
    eligiblePlans: settings.eligiblePlans,
    minPaymentAmount: settings.minPaymentAmount ?? '',
    requireApproval: settings.requireApproval,
    cashbackExpiryDays: optional(settings.cashbackExpiryDays),
    maxReferralsPerBusiness: optional(settings.maxReferralsPerBusiness),
    referralValidityDays: optional(settings.referralValidityDays),
  };
}

function SettingsTab({ settings, onSaved }: { settings: ReferralProgramSettings; onSaved: () => void }) {
  const notify = useNotify();
  const [form, setForm] = useState<SettingsForm>(() => toForm(settings));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const cashbackPreview = MONEY_TEXT.test(form.cashbackValue.trim())
    ? referralCashbackText({ cashbackType: form.cashbackType, cashbackValue: form.cashbackValue.trim(), cashbackCurrency: form.cashbackCurrency, cashbackMaxAmount: form.cashbackType === 'PERCENT' && MONEY_TEXT.test(form.cashbackMaxAmount.trim()) ? form.cashbackMaxAmount.trim() : null })
    : null;
  const offerPreview = form.offerType !== 'NONE' && MONEY_TEXT.test(form.offerValue.trim()) ? referralOfferText({ type: form.offerType, value: form.offerValue.trim(), currency: form.offerCurrency }) : null;
  const whole = (text: string) => (text.trim() ? Number(text.trim()) : null);
  async function save() {
    setSaving(true);
    setErrors([]);
    try {
      await apiRequest('PUT', '/super-admin/referrals/settings', {
        body: {
          enabled: form.enabled,
          cashbackType: form.cashbackType,
          cashbackValue: form.cashbackValue.trim(),
          cashbackCurrency: form.cashbackCurrency,
          cashbackMaxAmount: form.cashbackType === 'PERCENT' ? form.cashbackMaxAmount.trim() || null : null,
          offerType: form.offerType,
          offerValue: form.offerType === 'NONE' ? '0' : form.offerValue.trim(),
          offerCurrency: form.offerCurrency,
          minTermMonths: whole(form.minTermMonths) ?? 1,
          eligiblePlans: form.eligiblePlans,
          minPaymentAmount: form.minPaymentAmount.trim() || null,
          requireApproval: form.requireApproval,
          cashbackExpiryDays: whole(form.cashbackExpiryDays),
          maxReferralsPerBusiness: whole(form.maxReferralsPerBusiness),
          referralValidityDays: whole(form.referralValidityDays),
        },
      });
      notify('Referral program saved.');
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="flex flex-col gap-4"
      aria-label="Referral program settings"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FormErrors messages={errors} />
      <Panel title="Program" icon="gift">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
          <span>
            <span className="block font-semibold text-slate-900 dark:text-white">Referral program is on</span>
            <span className="block text-slate-500">While it is off, no new referral is linked and no reward is given. Referrals already linked keep their status.</span>
          </span>
        </label>
        <p className="m-0 mt-3 text-xs text-slate-500">A business also needs the “Refer &amp; Earn” feature allowed (Businesses → the business → Features) to see its referral page.</p>
      </Panel>

      <Panel title="Cashback for the Referring Business" icon="wallet">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="cashback-type" label="Cashback type" required>
            <select id="cashback-type" className={inputClass} value={form.cashbackType} onChange={(e) => set('cashbackType', e.target.value as ReferralRewardType)}>
              <option value="FIXED">Fixed amount</option>
              <option value="PERCENT">Percentage of the payment</option>
            </select>
          </Field>
          <Field id="cashback-value" label={form.cashbackType === 'PERCENT' ? 'Cashback (%)' : 'Cashback amount'} required>
            <input id="cashback-value" inputMode="decimal" className={inputClass} value={form.cashbackValue} onChange={(e) => set('cashbackValue', e.target.value)} />
          </Field>
          <Field id="cashback-currency" label="Wallet currency" required>
            <select id="cashback-currency" className={inputClass} value={form.cashbackCurrency} onChange={(e) => set('cashbackCurrency', e.target.value as SubscriptionCurrency)}>
              {SUBSCRIPTION_CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </Field>
          {form.cashbackType === 'PERCENT' && (
            <Field id="cashback-max" label="Maximum cashback" hint="Empty: no limit.">
              <input id="cashback-max" inputMode="decimal" className={inputClass} value={form.cashbackMaxAmount} onChange={(e) => set('cashbackMaxAmount', e.target.value)} />
            </Field>
          )}
          <Field id="cashback-expiry" label="Cashback expires after (days)" hint="Empty: never expires.">
            <input id="cashback-expiry" inputMode="numeric" className={inputClass} value={form.cashbackExpiryDays} onChange={(e) => set('cashbackExpiryDays', e.target.value)} />
          </Field>
        </div>
        <label className="mt-4 flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={form.requireApproval} onChange={(e) => set('requireApproval', e.target.checked)} />
          <span>
            <span className="block font-semibold text-slate-900 dark:text-white">Cashback needs my approval</span>
            <span className="block text-slate-500">When off, cashback is credited as soon as the referred business&apos;s eligible payment is recorded.</span>
          </span>
        </label>
        {cashbackPreview && (
          <p className="m-0 mt-3 text-sm text-slate-600 dark:text-slate-300">
            Referrer earns: <strong>{cashbackPreview}</strong>
          </p>
        )}
      </Panel>

      <Panel title="Joining Offer for the New Business" icon="offer">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="offer-type" label="Joining offer" required>
            <select id="offer-type" className={inputClass} value={form.offerType} onChange={(e) => set('offerType', e.target.value as ReferralOfferType)}>
              {REFERRAL_OFFER_TYPES.map((type) => (
                <option key={type} value={type}>
                  {REFERRAL_OFFER_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </Field>
          {form.offerType !== 'NONE' && (
            <Field id="offer-value" label={form.offerType === 'PERCENT' ? 'Discount (%)' : form.offerType === 'FREE_DAYS' ? 'Free days' : 'Discount amount'} required>
              <input id="offer-value" inputMode="decimal" className={inputClass} value={form.offerValue} onChange={(e) => set('offerValue', e.target.value)} />
            </Field>
          )}
          {form.offerType === 'FIXED' && (
            <Field id="offer-currency" label="Offer currency" required hint="Given only on a payment in this currency.">
              <select id="offer-currency" className={inputClass} value={form.offerCurrency} onChange={(e) => set('offerCurrency', e.target.value as SubscriptionCurrency)}>
                {SUBSCRIPTION_CURRENCIES.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <p className="m-0 mt-3 text-xs text-slate-500">
          A discount is shown on the invoice of the new business&apos;s first eligible payment (record the amount actually received, after the discount). Free days are added to the end of that subscription.
        </p>
        {offerPreview && (
          <p className="m-0 mt-2 text-sm text-slate-600 dark:text-slate-300">
            New business gets: <strong>{offerPreview}</strong>
          </p>
        )}
      </Panel>

      <Panel title="Eligibility and Limits" icon="shield">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="min-term" label="Minimum subscription (months)" hint="1: any length.">
            <input id="min-term" inputMode="numeric" className={inputClass} value={form.minTermMonths} onChange={(e) => set('minTermMonths', e.target.value)} />
          </Field>
          <Field id="min-payment" label="Minimum payment" hint="Empty: any amount.">
            <input id="min-payment" inputMode="decimal" className={inputClass} value={form.minPaymentAmount} onChange={(e) => set('minPaymentAmount', e.target.value)} />
          </Field>
          <Field id="max-referrals" label="Referral limit per business" hint="Empty: no limit.">
            <input id="max-referrals" inputMode="numeric" className={inputClass} value={form.maxReferralsPerBusiness} onChange={(e) => set('maxReferralsPerBusiness', e.target.value)} />
          </Field>
          <Field id="referral-validity" label="Referral valid for (days)" hint="Time to make the first payment. Empty: no limit.">
            <input id="referral-validity" inputMode="numeric" className={inputClass} value={form.referralValidityDays} onChange={(e) => set('referralValidityDays', e.target.value)} />
          </Field>
        </div>
        <fieldset className="m-0 mt-4 border-0 p-0">
          <legend className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">Eligible plans</legend>
          <div className="flex flex-wrap gap-4">
            {SUBSCRIPTION_PLANS.map((plan) => (
              <label key={plan} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={form.eligiblePlans.includes(plan)}
                  onChange={(e) => set('eligiblePlans', e.target.checked ? [...form.eligiblePlans, plan] : form.eligiblePlans.filter((p) => p !== plan))}
                />
                {SUBSCRIPTION_PLAN_LABELS[plan]}
              </label>
            ))}
          </div>
          <p className="m-0 mt-2 text-xs text-slate-500">None ticked: every plan is eligible.</p>
        </fieldset>
      </Panel>

      <div className="flex justify-end gap-2">
        <Button
          variant="soft"
          onClick={() => {
            setForm(toForm(settings));
            setErrors([]);
          }}
        >
          Reset
        </Button>
        <Button type="submit" busy={saving}>
          Save settings
        </Button>
      </div>
    </form>
  );
}
