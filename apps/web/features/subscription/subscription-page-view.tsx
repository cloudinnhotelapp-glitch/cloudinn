// The business subscription page (/subscription, owner request 2026-12-04): reads the session from the API (the server's
// date decides, never the browser's) and shows why the business cannot use CloudMyHotel. When the subscription allows access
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
  const [switching, setSwitching] = useState<string | null>(null);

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
  // Each location has its own subscription, so the user may move to another location that is paid.
  const otherLocations = info.locations.filter((l) => l.id !== info.activeLocationId);
  async function switchTo(locationId: string) {
    setSwitching(locationId);
    try {
      const next = await apiRequest<BusinessSessionInfo>('POST', '/auth/active-location', { body: { locationId } });
      if (next.subscription.access) startFresh('/dashboard');
      else setInfo(next);
    } catch (caught) {
      setError(caught);
    } finally {
      setSwitching(null);
    }
  }
  // "View transaction details" sits between Renew Subscription and Log out (owner request 2026-12-07); the tables open below.
  return (
    <SubscriptionBlocked
      businessName={info.business.name}
      subscription={info.subscription}
      onLogout={() => void logout()}
      loggingOut={loggingOut}
      locationSwitch={
        otherLocations.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">Switch location</p>
            <div className="flex flex-wrap gap-2">
              {otherLocations.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  disabled={switching !== null}
                  aria-busy={switching === l.id || undefined}
                  onClick={() => void switchTo(l.id)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-brand-300 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {switching === l.id ? 'Switching…' : l.name}
                </button>
              ))}
            </div>
          </div>
        ) : undefined
      }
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
