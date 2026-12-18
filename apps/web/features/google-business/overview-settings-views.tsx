// Overview and Settings pages of Google Business Profile (owner request 2026-12-11).
// Overview: connection, the active location's Google location, its rating summary, unread notifications, synchronization,
// and links to every page. Settings (Admins): connect the Google account (OAuth 2.0 on Google's own consent screen; CloudMyHotel
// never sees the password and tokens never reach the browser), finish the connection when Google sends the browser back,
// link Google locations to CloudMyHotel locations, register real-time notifications, synchronize, and disconnect.
'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CONNECTION_STATUS_LABELS, type GoogleAccountOption, type GoogleAvailableLocation, type GoogleBusinessStatus, type GoogleLocationMapping } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { Card, ConnectionLine, formatWhen, GoogleFrame } from './google-frame';

const PAGES: { href: string; label: string; icon: IconName; text: string }[] = [
  { href: '/google-business/profile', label: 'Business Profile', icon: 'storefront', text: 'Name, description, phone, website, and address on Google.' },
  { href: '/google-business/maps', label: 'Google Maps', icon: 'mapPin', text: 'How the hotel appears on Google Maps.' },
  { href: '/google-business/reviews', label: 'Reviews', icon: 'reviews', text: 'Read Google reviews and reply to them.' },
  { href: '/google-business/media', label: 'Photos & Videos', icon: 'image', text: 'Photos on the Business Profile; upload new ones.' },
  { href: '/google-business/posts', label: 'Google Posts', icon: 'campaign', text: 'Updates, offers, and events on Google.' },
  { href: '/google-business/hours', label: 'Opening Hours', icon: 'schedule', text: 'Weekly hours, special days, and temporary closure.' },
  { href: '/google-business/hotel-information', label: 'Hotel Information', icon: 'hotel', text: 'Check-in and check-out times and hotel details.' },
  { href: '/google-business/performance', label: 'Performance & Analytics', icon: 'insights', text: 'Views, calls, direction requests, and clicks.' },
];

/** Starts the Google sign-in (Admins). */
function useConnect() {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    connect: async () => {
      setBusy(true);
      try {
        const { url } = await apiRequest<{ url: string }>('POST', '/google-business/connect');
        window.location.assign(url);
      } catch (error) {
        notify(errorMessages(error).join(' '), 'error');
        setBusy(false);
      }
    },
  };
}

function SyncButton({ onDone }: { onDone: () => void }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await apiRequest<{ ok: boolean; message: string }>('POST', '/google-business/sync');
          notify(result.message, result.ok ? 'success' : 'error');
          onDone();
        } catch (error) {
          notify(errorMessages(error).join(' '), 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="sync" className="h-4 w-4" />
      Sync now
    </Button>
  );
}

export function GoogleOverviewView() {
  return (
    <GoogleFrame
      title="Google Business Profile"
      description="Manage your hotel’s Google Business Profile with Google’s official APIs."
      needsMapping={false}
      actions={(ctx) => (ctx.canManage && ctx.mapping && ctx.status.connection?.status === 'ACTIVE' ? <SyncButton onDone={ctx.reloadStatus} /> : null)}
    >
      {({ status, mapping, canManage }) => <Overview status={status} mapping={mapping} canManage={canManage} />}
    </GoogleFrame>
  );
}

function Overview({ status, mapping, canManage }: { status: GoogleBusinessStatus; mapping: GoogleLocationMapping | null; canManage: boolean }) {
  const { connect, busy } = useConnect();
  const connected = status.connection?.status === 'ACTIVE';
  return (
    <div className="flex flex-col gap-5">
      {!connected && (
        <Alert
          tone={status.connection?.status === 'NEEDS_RECONNECT' ? 'error' : 'info'}
          title={status.connection?.status === 'NEEDS_RECONNECT' ? 'Google needs you to reconnect' : 'Not connected to Google yet'}
          action={
            canManage ? (
              <Button busy={busy} onClick={connect}>
                <Icon name="link" className="h-4 w-4" />
                {status.connection?.status === 'NEEDS_RECONNECT' ? 'Reconnect' : 'Connect Google Account'}
              </Button>
            ) : undefined
          }
        >
          {status.connection?.lastError ?? (canManage ? 'Sign in with the Google account that manages your hotel’s Business Profile.' : 'An Admin has to connect the business’s Google account.')}
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Google account" value={status.connection ? GOOGLE_CONNECTION_STATUS_LABELS[status.connection.status] : 'Not connected'} detail={status.connection?.googleEmail ?? undefined} />
        <Tile label="This location on Google" value={mapping?.title ?? 'Not linked'} detail={mapping ? `Last synchronized ${formatWhen(mapping.lastSyncedAt)}` : undefined} />
        <Tile
          label="Google rating"
          value={mapping?.averageRating != null ? `${mapping.averageRating.toFixed(1)} ★` : '—'}
          detail={mapping?.totalReviewCount != null ? `${mapping.totalReviewCount} reviews on Google` : 'Shown after the reviews are read from Google'}
        />
        <Tile label="Unread notifications" value={String(status.unreadNotifications)} href="/google-business/notifications" />
      </div>
      {mapping?.syncStatus === 'FAILED' && mapping.lastError ? <Alert tone="warning" title="The last synchronization did not finish">{mapping.lastError}</Alert> : null}
      <ConnectionLine status={status} mapping={mapping} />
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 xl:grid-cols-4" aria-label="Google Business Profile pages">
        {PAGES.map((page) => (
          <li key={page.href}>
            <Link href={page.href} className="ui-card flex h-full items-start gap-3 p-4 text-inherit no-underline transition-colors hover:border-brand-300">
              <Icon name={page.icon} className="h-6 w-6 text-brand-600" />
              <span>
                <span className="block text-sm font-bold text-slate-900 dark:text-white">{page.label}</span>
                <span className="block text-xs text-slate-500">{page.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tile({ label, value, detail, href }: { label: string; value: string; detail?: string; href?: string }) {
  const body = (
    <>
      <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <span className="mt-1 block truncate text-xl font-bold text-slate-900 dark:text-white">{value}</span>
      {detail ? <span className="mt-0.5 block truncate text-xs text-slate-500">{detail}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className="ui-card block p-4 text-inherit no-underline hover:border-brand-300">
      {body}
    </Link>
  ) : (
    <div className="ui-card p-4">{body}</div>
  );
}

// ───────────── Settings ─────────────

const OAUTH_ERRORS: Record<string, string> = {
  invalid_state: 'The Google sign-in link expired or was already used. Click Connect Google Account again.',
  access_denied: 'Google access was not allowed. Click Connect Google Account and choose Allow to continue.',
  no_refresh_token: 'Google did not grant lasting access. Remove CloudMyHotel from your Google account’s third-party access, then connect again.',
  scope_missing: 'The permission to manage your Business Profile was not granted. Connect again and tick the Business Profile permission.',
  token_exchange_failed: 'Google did not complete the sign-in. Try connecting again.',
  google_error: 'Google reported a problem during sign-in. Try connecting again.',
};

export function GoogleSettingsView() {
  return (
    <GoogleFrame title="Google Business Profile Settings" description="Connect the Google account, link Google locations to your CloudMyHotel locations, and set up notifications." needsMapping={false}>
      {(ctx) => <Settings status={ctx.status} canManage={ctx.canManage} reload={ctx.reloadStatus} />}
    </GoogleFrame>
  );
}

function Settings({ status, canManage, reload }: { status: GoogleBusinessStatus; canManage: boolean; reload: () => void }) {
  const notify = useNotify();
  const router = useRouter();
  const params = useSearchParams();
  const { connect, busy } = useConnect();
  const [completing, setCompleting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [unmapping, setUnmapping] = useState<GoogleLocationMapping | null>(null);
  const completed = useRef(false);
  const oauthError = params.get('google') === 'error' ? (OAUTH_ERRORS[params.get('reason') ?? ''] ?? OAUTH_ERRORS.google_error) : null;

  // Google sent the browser back: finish the connection with the one-time code (once).
  useEffect(() => {
    const ref = params.get('ref');
    if (params.get('google') !== 'connect' || !ref || completed.current || !canManage) return;
    completed.current = true;
    setCompleting(true);
    apiRequest<GoogleBusinessStatus>('POST', '/google-business/oauth/complete', { body: { ref } })
      .then(() => notify('Google account connected.', 'success'))
      .catch((error: unknown) => notify(errorMessages(error).join(' '), 'error'))
      .finally(() => {
        setCompleting(false);
        router.replace('/google-business/settings');
        reload();
      });
  }, [params, canManage, notify, router, reload]);

  if (!canManage) return <EmptyState message="Only Admins can change Google Business Profile settings." />;
  if (completing) return <LoadingState label="Finishing the Google connection…" />;
  const connection = status.connection;
  const active = connection?.status === 'ACTIVE';

  return (
    <div className="flex flex-col gap-5">
      {oauthError ? <Alert tone="error" title="Google account not connected">{oauthError}</Alert> : null}
      <Card title="Google account">
        {connection && connection.status !== 'DISCONNECTED' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <p className="m-0 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                {connection.googleEmail ?? 'Google account'} <StatusBadge status={connection.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING'} label={GOOGLE_CONNECTION_STATUS_LABELS[connection.status]} />
              </p>
              <p className="m-0 mt-1 text-xs text-slate-500">
                Connected {formatWhen(connection.connectedAt)}
                {connection.connectedByName ? ` by ${connection.connectedByName}` : ''}
              </p>
              {connection.lastError ? <p className="m-0 mt-1 text-xs text-red-600">{connection.lastError}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {!active && (
                <Button busy={busy} onClick={connect}>
                  <Icon name="link" className="h-4 w-4" />
                  Reconnect
                </Button>
              )}
              <Button variant="softDanger" onClick={() => setDisconnecting(true)}>
                <Icon name="linkOff" className="h-4 w-4" />
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              You sign in on Google’s own page and allow CloudMyHotel to manage your Business Profile. CloudMyHotel never sees your Google password; access is stored encrypted on the server and you can disconnect at any time.
            </p>
            <Button busy={busy} onClick={connect}>
              <Icon name="link" className="h-4 w-4" />
              Connect Google Account
            </Button>
          </div>
        )}
      </Card>
      {active ? <LocationMapping status={status} onChanged={reload} onUnmap={setUnmapping} /> : null}
      {active ? <NotificationSetup status={status} onChanged={reload} /> : null}
      <ConfirmDialog
        open={disconnecting}
        tone="danger"
        title="Disconnect Google"
        description="CloudMyHotel’s access to your Google account is revoked and its tokens are deleted. Your Business Profile on Google is not changed, and reply and post history stays in CloudMyHotel."
        confirmLabel="Disconnect"
        onConfirm={async () => {
          await apiRequest('POST', '/google-business/disconnect');
          notify('Google account disconnected.');
          reload();
        }}
        onClose={() => setDisconnecting(false)}
      />
      <ConfirmDialog
        open={unmapping !== null}
        tone="danger"
        title="Unlink Google location"
        description={unmapping ? `Unlink “${unmapping.title}” from ${unmapping.cloudInnLocation.name}? Nothing changes on Google. The copied reviews, photos, and figures are removed from CloudMyHotel; reply and post history is kept.` : ''}
        confirmLabel="Unlink"
        onConfirm={async () => {
          await apiRequest('DELETE', `/google-business/locations/${unmapping!.id}`);
          notify('Google location unlinked.');
          reload();
        }}
        onClose={() => setUnmapping(null)}
      />
    </div>
  );
}

function LocationMapping({ status, onChanged, onUnmap }: { status: GoogleBusinessStatus; onChanged: () => void; onUnmap: (m: GoogleLocationMapping) => void }) {
  const notify = useNotify();
  const { info } = useBusinessSession();
  const accounts = useApiQuery<GoogleAccountOption[]>('/google-business/accounts');
  const [account, setAccount] = useState('');
  const chosenAccount = account || accounts.data?.[0]?.name || '';
  const available = useApiQuery<GoogleAvailableLocation[]>(chosenAccount ? '/google-business/available-locations' : null, chosenAccount ? { account: chosenAccount } : undefined);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const mappedCloudInn = new Set(status.locations.map((l) => l.cloudInnLocation.id));
  const freeLocations = (info?.locations ?? []).filter((l) => !mappedCloudInn.has(l.id));

  return (
    <Card title="Locations">
      {status.locations.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Linked locations">
          {status.locations.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <span className="text-sm">
                <span className="font-semibold text-slate-900 dark:text-white">{m.cloudInnLocation.name}</span>
                <span className="text-slate-500"> ↔ {m.title}</span>
                <span className="block text-xs text-slate-500">
                  Last synchronized {formatWhen(m.lastSyncedAt)}
                  {m.syncStatus === 'FAILED' && m.lastError ? ` · ${m.lastError}` : ''}
                </span>
              </span>
              <Button variant="secondary" size="sm" onClick={() => onUnmap(m)} aria-label={`Unlink ${m.title}`}>
                Unlink
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-slate-500">No CloudMyHotel location is linked to Google yet.</p>
      )}
      {accounts.error ? <ErrorState error={accounts.error} onRetry={accounts.reload} /> : null}
      {accounts.data && accounts.data.length === 0 ? <Alert tone="warning">This Google account manages no Business Profile. Connect the Google account that owns or manages the hotel’s profile.</Alert> : null}
      {accounts.data && accounts.data.length > 0 && freeLocations.length > 0 ? (
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          {accounts.data.length > 1 ? (
            <Field id="gbp-account" label="Google Business Profile account">
              <select id="gbp-account" className={inputClass} value={chosenAccount} onChange={(e) => setAccount(e.target.value)}>
                {accounts.data.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.accountName}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {available.error ? <ErrorState error={available.error} onRetry={available.reload} /> : null}
          {available.loading && !available.data ? <LoadingState /> : null}
          {available.data && available.data.length === 0 ? <p className="m-0 text-sm text-slate-500">This Google account has no locations.</p> : null}
          {available.data && available.data.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Google locations">
              {available.data.map((g) => (
                <li key={g.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-slate-900 dark:text-white">{g.title}</span>
                    <span className="block text-xs text-slate-500">{g.address ?? 'No address on Google'}</span>
                  </span>
                  {g.mappedTo ? (
                    <span className="text-xs font-semibold text-emerald-700">Linked to {g.mappedTo.name}</span>
                  ) : g.unavailable ? (
                    <span className="text-xs text-slate-500">Linked to another CloudMyHotel business</span>
                  ) : (
                    <span className="flex flex-wrap items-center gap-2">
                      <select aria-label={`CloudMyHotel location for ${g.title}`} className={`${inputClass} w-auto`} value={picks[g.name] ?? ''} onChange={(e) => setPicks({ ...picks, [g.name]: e.target.value })}>
                        <option value="">Choose CloudMyHotel location…</option>
                        {freeLocations.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        disabled={!picks[g.name]}
                        busy={saving === g.name}
                        onClick={async () => {
                          setSaving(g.name);
                          try {
                            await apiRequest('POST', '/google-business/locations', { body: { cloudInnLocationId: picks[g.name], googleAccountName: chosenAccount, googleLocationName: g.name } });
                            notify(`${g.title} linked.`, 'success');
                            onChanged();
                            available.reload();
                          } catch (error) {
                            notify(errorMessages(error).join(' '), 'error');
                          } finally {
                            setSaving(null);
                          }
                        }}
                      >
                        Link
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function NotificationSetup({ status, onChanged }: { status: GoogleBusinessStatus; onChanged: () => void }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return (
    <Card title="Real-time notifications">
      {status.pubsubConfigured ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            {status.connection?.notificationsRegisteredAt
              ? `Google sends new reviews and profile updates to CloudMyHotel as they happen (registered ${formatWhen(status.connection.notificationsRegisteredAt)}).`
              : 'Ask Google to tell CloudMyHotel about new reviews and profile updates as they happen. Without it, CloudMyHotel still checks Google regularly.'}
          </p>
          <Button
            variant="secondary"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await apiRequest('POST', '/google-business/notifications/subscribe');
                notify('Notifications registered with Google.', 'success');
                onChanged();
              } catch (error) {
                notify(errorMessages(error).join(' '), 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name="bell" className="h-4 w-4" />
            {status.connection?.notificationsRegisteredAt ? 'Register again' : 'Turn on notifications'}
          </Button>
        </div>
      ) : (
        <p className="m-0 text-sm text-slate-500">Real-time notifications are not set up on this CloudMyHotel server. CloudMyHotel checks Google regularly instead.</p>
      )}
    </Card>
  );
}
