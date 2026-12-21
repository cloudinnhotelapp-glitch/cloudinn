// Shared frame of the Google Business Profile pages (owner request 2026-12-11): the page heading, the connection status
// from /google-business/status, and a clear message instead of the page when something is missing (the server has no
// Google OAuth client, the business has not connected Google, Google asks to reconnect, or the active location is not
// linked to a Google location). Display only: the API checks permissions and tenancy on every request.
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { GOOGLE_CONNECTION_STATUS_LABELS, type GoogleBusinessStatus, type GoogleLocationMapping } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';

export interface GoogleFrameContext {
  status: GoogleBusinessStatus;
  mapping: GoogleLocationMapping | null;
  canManage: boolean;
  reloadStatus: () => void;
}

interface GoogleFrameProps {
  title: string;
  description: string;
  /** The page works on the active location's Google location (most pages); false for Overview, Notifications, and Settings. */
  needsMapping?: boolean;
  actions?: (ctx: GoogleFrameContext) => ReactNode;
  children: (ctx: GoogleFrameContext) => ReactNode;
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const linkButtonClass =
  'ui-btn inline-flex min-h-10 items-center gap-2 rounded-xl border border-transparent bg-brand-500 px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-brand-600';

export function GoogleFrame({ title, description, needsMapping = true, actions, children }: GoogleFrameProps) {
  const { info, can } = useBusinessSession();
  const allowed = Boolean(info) && can('googleBusiness.view');
  const status = useApiQuery<GoogleBusinessStatus>(allowed ? '/google-business/status' : null);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to Google Business Profile." />;
  const canManage = can('googleBusiness.manage');
  const ctx: GoogleFrameContext | null = status.data ? { status: status.data, mapping: status.data.activeMapping, canManage, reloadStatus: status.reload } : null;

  return (
    <section className="flex flex-col gap-5" data-testid="google-business-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="ui-page-title">{title}</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">{description}</p>
        </div>
        {ctx && actions ? <div className="flex flex-wrap gap-2">{actions(ctx)}</div> : null}
      </div>
      {status.error ? <ErrorState error={status.error} onRetry={status.reload} /> : null}
      {status.loading && !status.data ? <LoadingState /> : null}
      {ctx ? <Gate ctx={ctx} needsMapping={needsMapping}>{children(ctx)}</Gate> : null}
    </section>
  );
}

function Gate({ ctx, needsMapping, children }: { ctx: GoogleFrameContext; needsMapping: boolean; children: ReactNode }) {
  const { status, mapping, canManage } = ctx;
  const settings = (label: string) =>
    canManage ? (
      <Link href="/google-business/settings" className={linkButtonClass}>
        <Icon name="settings" className="h-4 w-4" />
        {label}
      </Link>
    ) : undefined;
  if (!status.configured) {
    return (
      <Alert tone="warning" title="Google Business Profile is not set up on this CloudMyHotel server yet">
        CloudMyHotel’s Google Cloud project and OAuth client still have to be configured by the CloudMyHotel team. Nothing is sent to Google until then.
      </Alert>
    );
  }
  if (!needsMapping) return <>{children}</>;
  if (!status.connection || status.connection.status === 'DISCONNECTED') {
    return (
      <Alert tone="info" title="Connect your Google account" action={settings('Open Settings')}>
        {canManage ? 'Connect the Google account that manages your hotel’s Business Profile, then link it to this location.' : 'An Admin has to connect the business’s Google account first.'}
      </Alert>
    );
  }
  if (status.connection.status === 'NEEDS_RECONNECT') {
    return (
      <Alert tone="error" title="Google needs you to reconnect" action={settings('Reconnect')}>
        {status.connection.lastError ?? 'Google no longer accepts CloudMyHotel’s access.'}
      </Alert>
    );
  }
  if (!mapping) {
    return (
      <Alert tone="info" title="This location is not linked to Google yet" action={settings('Link a Google location')}>
        {canManage ? 'Choose which Google Business Profile location belongs to the location you are working in.' : 'An Admin has to link this location to its Google Business Profile.'}
      </Alert>
    );
  }
  return <>{children}</>;
}

/** Connection, mapping, and last synchronization in one line. */
export function ConnectionLine({ status, mapping }: { status: GoogleBusinessStatus; mapping: GoogleLocationMapping | null }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
      <span>Google account: {status.connection ? `${status.connection.googleEmail ?? 'connected'} (${GOOGLE_CONNECTION_STATUS_LABELS[status.connection.status]})` : 'not connected'}</span>
      {mapping ? <span>Google location: {mapping.title}</span> : null}
      {mapping ? <span>Last synchronized: {formatWhen(mapping.lastSyncedAt)}</span> : null}
    </p>
  );
}

/** A card section. */
export function Card({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="ui-card flex flex-col gap-4 p-5">
      {title || action ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** "Read again from Google" with a notice of when the copy was made. */
export function StaleNotice({ message }: { message: string | null | undefined }) {
  return message ? <Alert tone="warning" title="Showing the last copy">{message}</Alert> : null;
}
