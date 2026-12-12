'use client';
// The Super Admin's Google Business Profile page (/super-admin/google-business, owner request 2026-12-11): whether the
// integration is configured, connection counts, synchronization results of the last 24 hours, each business's
// connection, and recent Google errors. No tokens and no review content are ever sent here.
import { GOOGLE_CONNECTION_STATUS_LABELS, type GoogleBusinessMonitor } from '@hms/shared';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime } from '@/lib/format';
import { PageTitle } from './resellers/reseller-console-views';

const when = (iso: string | null) => (iso ? formatDateTime(iso) : '—');

export function GoogleBusinessMonitorView() {
  const data = useApiQuery<GoogleBusinessMonitor>('/super-admin/google-business/overview');
  const m = data.data;
  return (
    <section className="flex flex-col gap-5">
      <PageTitle title="Google Business Profile" />
      {data.error ? <ErrorState error={data.error} onRetry={data.reload} /> : null}
      {data.loading && !m ? <LoadingState /> : null}
      {m ? (
        <>
          {!m.configured ? <Alert tone="warning" title="Not configured">GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, and GOOGLE_TOKEN_ENCRYPTION_KEY are not set on the API server, so businesses cannot connect Google.</Alert> : null}
          {m.configured && !m.pubsubConfigured ? <Alert tone="info">Real-time notifications (Pub/Sub) are not configured; businesses are synchronized on the schedule only.</Alert> : null}
          <dl className="m-0 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Connected" value={m.connections.active} />
            <Stat label="Need reconnect" value={m.connections.needsReconnect} />
            <Stat label="Disconnected" value={m.connections.disconnected} />
            <Stat label="Linked locations" value={m.mappedLocations} />
            <Stat label="Syncs OK (24 h)" value={m.successfulSyncs24h} />
            <Stat label="Syncs failed (24 h)" value={m.failedSyncs24h} />
          </dl>
          <p className="m-0 text-xs text-slate-500">Last successful synchronization: {when(m.lastSyncAt)}</p>
          <div className="ui-card overflow-x-auto p-0">
            {m.businesses.length === 0 ? (
              <EmptyState message="No business has connected Google yet." icon="storefront" />
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Locations</th>
                    <th className="px-4 py-3">Last synchronized</th>
                    <th className="px-4 py-3">Last problem</th>
                  </tr>
                </thead>
                <tbody>
                  {m.businesses.map((b) => (
                    <tr key={b.businessId} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-4 py-2.5 font-semibold">{b.businessName}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={b.status === 'ACTIVE' ? 'ACTIVE' : b.status === 'NEEDS_RECONNECT' ? 'PENDING' : 'INACTIVE'} label={GOOGLE_CONNECTION_STATUS_LABELS[b.status]} />
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{b.locations}</td>
                      <td className="px-4 py-2.5">{when(b.lastSyncedAt)}</td>
                      <td className="max-w-md px-4 py-2.5 text-xs text-slate-500">{b.lastError ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="ui-card flex flex-col gap-2 p-4">
            <h2 className="m-0 text-base font-bold">Recent Google errors</h2>
            {m.recentErrors.length === 0 ? (
              <p className="m-0 text-sm text-slate-500">None.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
                {m.recentErrors.map((e) => (
                  <li key={e.id} className="border-b border-slate-50 pb-1.5 dark:border-slate-800">
                    <span className="text-xs text-slate-500">{when(e.at)}</span> · <strong>{e.businessName ?? 'Unknown business'}</strong> · {e.operation}
                    {e.errorCode ? <span className="text-xs text-slate-500"> ({e.errorCode})</span> : null}
                    {e.message ? <span className="block text-xs text-slate-600 dark:text-slate-300">{e.message}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="ui-card p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="m-0 mt-1 text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}
