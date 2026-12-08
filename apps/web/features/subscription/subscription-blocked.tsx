// What a business user (or Staff member) sees while the business's subscription does not allow access (owner request
// 2026-12-04): the reason, the business name, the dates, and a Renew Subscription button that explains how to renew.
// Display only: the API refuses every other request itself.
'use client';

import { useState, type ReactNode } from 'react';
import { SUBSCRIPTION_STATE_LABELS, type SubscriptionAccess } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { formatDay } from '@/features/reservations/reservation-format';

// Props: the business, the subscription answer from the session, and the log-out action.
export interface SubscriptionBlockedProps {
  businessName: string;
  subscription: SubscriptionAccess;
  onLogout: () => void;
  loggingOut?: boolean;
  /** A button placed between Renew Subscription and Log out (owner request 2026-12-07: "View transaction details"). */
  middleAction?: ReactNode;
  /** Shown below the buttons (for example the transaction tables). */
  children?: ReactNode;
}

// Shows why the business cannot use CloudInn and how to renew.
export function SubscriptionBlocked({ businessName, subscription, onLogout, loggingOut = false, middleAction, children }: SubscriptionBlockedProps) {
  const [showRenewal, setShowRenewal] = useState(false);
  const expired = subscription.state === 'EXPIRED';
  // Red for an expired subscription (owner request 2026-12-07 "use red color for expired"); amber for the other states.
  const tone = expired
    ? {
        icon: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
        title: 'text-red-700 dark:text-red-300',
        label: 'text-red-600 dark:text-red-300',
        alert: 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100',
      }
    : {
        icon: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
        title: 'text-slate-900 dark:text-white',
        label: 'text-slate-500',
        alert: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
      };
  return (
    <section aria-labelledby="subscription-title" className="flex flex-col gap-3" data-testid="subscription-blocked">
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${tone.icon}`}>
          <Icon name="alertTriangle" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h1 id="subscription-title" className={`m-0 text-xl font-black ${tone.title}`}>
            {expired ? 'Subscription expired' : subscription.state === 'SUSPENDED' ? 'Account suspended' : subscription.state === 'NOT_STARTED' ? 'Subscription not started' : 'Subscription not active'}
          </h1>
          <p className={`m-0 mt-0.5 text-xs font-semibold ${tone.label}`}>{SUBSCRIPTION_STATE_LABELS[subscription.state]}</p>
        </div>
      </div>

      <p role="alert" className={`m-0 rounded-xl border px-3 py-2 text-sm leading-relaxed ${tone.alert}`}>
        {subscription.message}
      </p>

      <dl className="m-0 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Business</dt>
          <dd className="m-0 mt-0.5 text-sm font-semibold text-slate-900 dark:text-white" data-testid="subscription-business">{businessName}</dd>
        </div>
        {expired && subscription.previousEndDate && (
          <div className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subscription ended on</dt>
            <dd className="m-0 mt-0.5 text-sm font-semibold text-red-700 dark:text-red-300" data-testid="subscription-end-date">{formatDay(subscription.previousEndDate)}</dd>
          </div>
        )}
        {subscription.state === 'NOT_STARTED' && subscription.startDate && (
          <div className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subscription starts on</dt>
            <dd className="m-0 mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{formatDay(subscription.startDate)}</dd>
          </div>
        )}
      </dl>

      {showRenewal && (
        <div id="renewal-instructions" className="rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-2 text-[13px] leading-snug text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          <p className="m-0 font-semibold text-slate-900 dark:text-white">How to renew</p>
          <ol className="m-0 mt-1.5 list-decimal space-y-1 pl-5">
            <li>Contact your CloudInn administrator (Super Admin) and ask to renew the subscription for {businessName}.</li>
            <li>Make the payment the administrator asks for, and keep the payment receipt or transaction reference.</li>
            <li>Once the administrator records the payment and activates the subscription, sign in again to continue using CloudInn.</li>
          </ol>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={showRenewal}
          aria-controls="renewal-instructions"
          onClick={() => setShowRenewal((open) => !open)}
          className="inline-flex items-center gap-2 rounded-xl border-0 bg-brand-500 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-600"
        >
          <Icon name="payments" className="h-5 w-5" />
          Renew Subscription
        </button>
        {middleAction}
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          aria-busy={loggingOut || undefined}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
        >
          <Icon name="logOut" className="h-5 w-5" />
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </div>
      {children}
    </section>
  );
}
