// The business's Refer & Earn page (/refer-earn, owner request 2026-12-12: "CloudMyHotel – Business Referral & Cashback
// Program"). An Admin of a business with an active subscription gets a unique referral code and link to share (copy or
// WhatsApp). A new business that registers through the link is linked to this business; when that business pays its
// first eligible subscription, this business earns cashback in its referral wallet and the new business gets the joining
// offer. The page shows the totals, the wallet, every referral (name and subscription status only) and the wallet
// history. Read-only: cashback is approved and used by the CloudMyHotel administrator. The API checks "referrals.view".
'use client';

import {
  BUSINESS_REFERRAL_STATUS_LABELS,
  REFERRAL_CASHBACK_STATUS_LABELS,
  REFERRAL_WALLET_TRANSACTION_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  type SubscriptionStatus,
  type OwnReferralDashboard,
  type ReferralWalletView,
} from '@hms/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel, SummaryCard } from '@/components/ui/summary-card';
import { useBusinessSession } from '@/features/business/business-session';
import { formatAmounts, formatMoney } from '@/features/super-admin/subscriptions/subscription-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime } from '@/lib/format';

// The page inside the business app: business Admins only (the feature is switched on per business by the Super Admin).
export function ReferEarnView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('referrals.view')) return <EmptyState message="Only the business Admin can see Refer & Earn." />;
  return <ReferEarnPage />;
}

function ReferEarnPage() {
  const { data, error, loading, reload } = useApiQuery<OwnReferralDashboard>('/referrals');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  const earned = data.wallets.map((wallet) => ({ currency: wallet.currency, amount: wallet.totalEarned }));
  const available = data.wallets.map((wallet) => ({ currency: wallet.currency, amount: wallet.available }));
  const pendingCash = data.wallets.filter((wallet) => Number(wallet.pending) > 0).map((wallet) => ({ currency: wallet.currency, amount: wallet.pending }));
  return (
    <section className="flex flex-col gap-6">
      <ShareCard data={data} />
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5" aria-label="Referral totals">
        <SummaryCard label="Total Referrals" value={data.totals.referrals} icon="groups" tone="blue" detail="Businesses that joined with your link" />
        <SummaryCard label="Pending" value={data.totals.pending} icon="pending" tone="amber" detail="Waiting for their first eligible payment" />
        <SummaryCard label="Successful" value={data.totals.successful} icon="checkCircle" tone="green" detail="Subscribed and rewarded" />
        <SummaryCard label="Cashback Earned" value={earned.length ? formatAmounts(earned) : '—'} icon="payments" tone="violet" detail={pendingCash.length ? `${formatAmounts(pendingCash)} waiting for approval` : 'Credited to your wallet'} />
        <SummaryCard label="Available Balance" value={available.length ? formatAmounts(available) : '—'} icon="wallet" tone="green" detail="Usable towards your CloudMyHotel subscription" />
      </dl>
      {data.wallets.length > 1 && <WalletTable wallets={data.wallets} />}
      <ReferralsTable data={data} />
      <TransactionsTable data={data} />
      <HowItWorks data={data} />
    </section>
  );
}

// The code and link with Copy and WhatsApp share, or why there is none yet.
function ShareCard({ data }: { data: OwnReferralDashboard }) {
  if (!data.code || !data.linkPath) {
    return (
      <div role="status" data-testid="referral-unavailable" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
        <p className="m-0 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
          <Icon name="gift" className="h-5 w-5 text-brand-600" />
          Your referral link is not available yet
        </p>
        <p className="m-0 mt-1">{data.unavailableReason ?? 'The referral program is not running at the moment.'}</p>
      </div>
    );
  }
  // The data loads in the browser, so the page origin is known here.
  const link = typeof window === 'undefined' ? data.linkPath : `${window.location.origin}${data.linkPath}`;
  const message = [
    'I use CloudMyHotel to run my hotel and I recommend it.',
    data.offerText ? `Join with my referral link and get ${data.offerText} on your first subscription:` : 'Join with my referral link:',
    link,
    `Referral code: ${data.code}`,
  ].join('\n');
  return (
    <div className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5 dark:border-brand-800 dark:from-brand-950/40 dark:to-slate-900">
      <div className="flex flex-col gap-1">
        <p className="m-0 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <Icon name="gift" className="h-5 w-5 text-brand-600" />
          Invite other hotels to CloudMyHotel
        </p>
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">
          {data.cashbackText ? `You earn ${data.cashbackText}` : 'You earn cashback'} when a business you refer pays its first eligible subscription.
          {data.offerText ? ` They get ${data.offerText}.` : ''}
        </p>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <CopyField label="Referral Code" value={data.code} mono testId="referral-code" />
        <CopyField label="Referral Link" value={link} testId="referral-link" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="whatsapp" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')}>
          <Icon name="send" className="h-4 w-4" />
          Share on WhatsApp
        </Button>
      </div>
    </div>
  );
}

function CopyField({ label, value, mono = false, testId }: { label: string; value: string; mono?: boolean; testId: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    let done = false;
    try {
      await navigator.clipboard.writeText(value);
      done = true;
    } catch {
      // Older browsers and pages without clipboard access: copy through a hidden text box.
      const box = document.createElement('textarea');
      box.value = value;
      box.setAttribute('readonly', '');
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.appendChild(box);
      box.select();
      done = document.execCommand('copy');
      box.remove();
    }
    setCopied(done);
    if (done) window.setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
        <p data-testid={testId} className={`m-0 truncate text-sm font-semibold text-slate-900 dark:text-white ${mono ? 'font-mono tracking-widest' : ''}`} title={value}>
          {value}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy ${label.toLowerCase()}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 dark:text-brand-300 dark:hover:bg-brand-950"
      >
        <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function WalletTable({ wallets }: { wallets: ReferralWalletView[] }) {
  return (
    <Panel title="Wallet" icon="wallet">
      <div className="ui-table-wrap">
        <table className="ui-table" aria-label="Referral wallet">
          <thead>
            <tr>
              <th>Currency</th>
              <th>Available</th>
              <th>Waiting for Approval</th>
              <th>Total Earned</th>
              <th>Used</th>
              <th>Expired</th>
            </tr>
          </thead>
          <tbody>
            {wallets.map((wallet) => (
              <tr key={wallet.currency}>
                <td className="font-medium">{wallet.currency}</td>
                <td className="font-semibold tabular-nums">{formatMoney(wallet.currency, wallet.available)}</td>
                <td className="tabular-nums">{formatMoney(wallet.currency, wallet.pending)}</td>
                <td className="tabular-nums">{formatMoney(wallet.currency, wallet.totalEarned)}</td>
                <td className="tabular-nums">{formatMoney(wallet.currency, wallet.totalUsed)}</td>
                <td className="tabular-nums">{formatMoney(wallet.currency, wallet.totalExpired)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ReferralsTable({ data }: { data: OwnReferralDashboard }) {
  return (
    <Panel title="Your Referrals" icon="groups">
      {data.referrals.length === 0 ? (
        <EmptyState message="No referrals yet." hint={data.code ? 'Share your referral link with other hotel owners to get started.' : undefined} />
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Your referrals">
            <thead>
              <tr>
                <th>Business</th>
                <th>Joined</th>
                <th>Referral</th>
                <th>Subscription</th>
                <th>Cashback</th>
              </tr>
            </thead>
            <tbody>
              {data.referrals.map((row) => (
                <tr key={row.id}>
                  <td className="font-medium">{row.referredBusinessName}</td>
                  <td>{formatDateTime(row.createdAt)}</td>
                  <td>
                    <StatusBadge status={row.status} label={BUSINESS_REFERRAL_STATUS_LABELS[row.status]} />
                  </td>
                  <td>{row.subscriptionStatus ? (SUBSCRIPTION_STATUS_LABELS[row.subscriptionStatus as SubscriptionStatus] ?? row.subscriptionStatus) : 'Not subscribed yet'}</td>
                  <td>
                    {row.cashback ? (
                      <span className="flex flex-col gap-1">
                        <span className="font-semibold tabular-nums">{formatMoney(row.cashback.currency, row.cashback.amount)}</span>
                        <StatusBadge status={row.cashback.status} label={REFERRAL_CASHBACK_STATUS_LABELS[row.cashback.status]} />
                      </span>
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
  );
}

function TransactionsTable({ data }: { data: OwnReferralDashboard }) {
  return (
    <Panel title="Wallet History" icon="receipt">
      {data.transactions.length === 0 ? (
        <EmptyState message="No wallet transactions yet." />
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Wallet history">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Details</th>
                <th>Amount</th>
                <th>Balance After</th>
              </tr>
            </thead>
            <tbody>
              {data.transactions.map((row) => {
                const amount = Number(row.amount) !== 0 ? row.amount : row.pendingChange;
                const negative = amount.startsWith('-');
                return (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td className="font-medium">{REFERRAL_WALLET_TRANSACTION_LABELS[row.type]}</td>
                    <td className="max-w-[24rem] whitespace-normal text-slate-600 dark:text-slate-300">{row.description}</td>
                    <td className={`font-semibold tabular-nums ${negative ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                      {negative ? '' : '+'}
                      {formatMoney(row.currency, amount)}
                      {Number(row.amount) === 0 && Number(row.pendingChange) !== 0 ? <span className="ml-1 text-xs font-normal text-slate-500">(pending)</span> : null}
                    </td>
                    <td className="tabular-nums">{formatMoney(row.currency, row.balanceAfter)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function HowItWorks({ data }: { data: OwnReferralDashboard }) {
  return (
    <Panel title="How It Works" icon="help">
      <ol className="m-0 grid list-decimal gap-2 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
        <li>Share your referral link or code with another hotel or business.</li>
        <li>They register with CloudMyHotel through your link (or give your code when they sign up).</li>
        <li>
          When they pay their first eligible subscription, you earn {data.cashbackText ?? 'cashback'}
          {data.offerText ? ` and they get ${data.offerText}` : ''}.
        </li>
        <li>No cashback is given for registration alone, and a refunded subscription cancels the reward.</li>
      </ol>
    </Panel>
  );
}
