// The business subscription page (/subscription, owner request 2026-12-04): reads the session from the API (the server's
// date decides, never the browser's) and shows why the business cannot use CloudInn. When the subscription allows access
// again, it opens the dashboard. Admins and Managers can also open the business's transaction details here.
'use client';

import { useEffect, useState } from 'react';
import type { BusinessSessionInfo, OwnSubscriptionHistory } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { ApiError, apiGet, apiRequest } from '@/lib/api-client';
import { forgetClosedSidebarGroups } from '@/lib/sidebar-groups';
import { startFresh } from '@/lib/start-fresh';
import { useApiQuery } from '@/hooks/use-api-query';
import { OwnSubscriptionTables } from './own-subscription-view';
import { SubscriptionBlocked } from './subscription-blocked';

// Loads the session and shows the subscription answer.
export function SubscriptionPageView() {
  const [info, setInfo] = useState<BusinessSessionInfo | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showTransactions, setShowTransactions] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiGet<BusinessSessionInfo>('/auth/me')
      .then((me) => {
        if (cancelled) return;
        if (me.subscription.access) startFresh('/dashboard');
        else setInfo(me);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) startFresh('/login');
        else setError(caught);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Ends the session, then loads the login page afresh.
  async function logout() {
    setLoggingOut(true);
    try {
      await apiRequest('POST', '/auth/logout');
    } finally {
      forgetClosedSidebarGroups();
      startFresh('/login');
    }
  }

  if (error) {
    return (
      <ErrorState
        error={error}
        onRetry={() => {
          setError(null);
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
  if (!info) return <LoadingState label="Checking your subscription…" />;
  const canSeeTransactions = info.user.permissions.includes('subscription.view');
  // "View transaction details" sits between Renew Subscription and Log out (owner request 2026-12-07); the tables open below.
  return (
    <SubscriptionBlocked
      businessName={info.business.name}
      subscription={info.subscription}
      onLogout={() => void logout()}
      loggingOut={loggingOut}
      middleAction={
        canSeeTransactions ? (
          <button
            type="button"
            aria-expanded={showTransactions}
            aria-controls="subscription-transactions"
            onClick={() => setShowTransactions((value) => !value)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Icon name="payments" className="h-5 w-5" />
            {showTransactions ? 'Hide transaction details' : 'View transaction details'}
          </button>
        ) : null
      }
    >
      {canSeeTransactions && showTransactions && (
        <div id="subscription-transactions" className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
          <TransactionTables />
        </div>
      )}
    </SubscriptionBlocked>
  );
}

// Loads and shows the tables.
function TransactionTables() {
  const { data, error, loading, reload } = useApiQuery<OwnSubscriptionHistory>('/business-subscription');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  return data ? <OwnSubscriptionTables history={data} /> : null;
}
