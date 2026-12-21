// Offers page (/offers, owner request 2026-12-07: "add offer image title description and send on guest whatsapp one by
// one without api show tracking list like count sent unsent"). Admins and Managers add offers (on /offers/new: image,
// title, description) and delete them; every front-desk role opens an offer's list to send it to guests one by one with
// WhatsApp's click to chat. Each card shows how many guests were sent the offer and how many not yet. The server checks
// files and permissions again.
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { type GuestOfferSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, apiRequest } from '@/lib/api-client';

export function OffersView() {
  const { info, can } = useBusinessSession();
  const notify = useNotify();
  const allowed = Boolean(info) && can('offers.view');
  const offers = useApiQuery<GuestOfferSummary[]>(allowed ? '/offers' : null);
  const [removing, setRemoving] = useState<GuestOfferSummary | null>(null);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to promotions." />;
  const canManage = can('offers.manage');
  const canSend = can('offers.send');

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="ui-page-title">Promotions</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Send promotions to guests one by one on WhatsApp. Only guests who agreed to receive offers are listed.</p>
        </div>
        {/* The Add offer page (owner request 2026-12-07: image, title, description and the guest list side by side). */}
        {canManage && (
          <Link href="/offers/new" className="ui-btn ui-btn-primary ml-auto inline-flex min-h-11 items-center gap-2 rounded-xl border border-transparent bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-brand-600">
            <Icon name="plus" className="h-5 w-5" />
            Add promotion
          </Link>
        )}
      </div>
      {offers.error ? <ErrorState error={offers.error} onRetry={offers.reload} /> : null}
      {offers.loading && !offers.data ? <LoadingState /> : null}
      {/* Says how to send a photo (owner question 2026-12-07 "attached photo send to guest whatsapp"): the photo is added
          with the offer, and only Admins and Managers can add one. */}
      {offers.data && offers.data.length === 0 && (
        <EmptyState
          message="No promotions yet."
          hint={canManage ? 'Add a promotion with its photo, title, and description, then open it to send the photo and message to each guest on WhatsApp.' : 'An Admin or Manager adds promotions with their photo. Once one is added, you can send it to guests here.'}
        />
      )}
      {offers.data && offers.data.length > 0 && (
        <ul aria-label="Promotions" className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
          {offers.data.map((offer) => (
            <li key={offer.id} className="ui-card flex flex-col overflow-hidden" data-testid={`offer-${offer.id}`}>
              <OfferImage offer={offer} />
              <div className="flex flex-1 flex-col gap-2 p-4">
                <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">{offer.title}</h2>
                {offer.description && <p className="m-0 line-clamp-3 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{offer.description}</p>}
                <dl className="m-0 grid grid-cols-3 gap-2 text-center" aria-label={`Counts for ${offer.title}`}>
                  <Count label="Guests" value={offer.counts.total} tone="text-slate-800 dark:text-slate-100" />
                  <Count label="Sent" value={offer.counts.sent} tone="text-emerald-700 dark:text-emerald-300" />
                  <Count label="Not sent" value={offer.counts.unsent} tone="text-amber-700 dark:text-amber-300" />
                </dl>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  {canSend && (
                    <Link href={`/offers/${offer.id}`} className="ui-btn ui-btn-primary inline-flex items-center gap-2 rounded-xl border border-transparent bg-brand-500 px-3.5 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-brand-600">
                      <Icon name="send" className="h-4 w-4" />
                      Send to guests
                    </Link>
                  )}
                  {canManage && (
                    <Button variant="secondary" size="sm" aria-label={`Delete ${offer.title}`} onClick={() => setRemoving(offer)}>
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title="Delete promotion"
        description={removing ? `Delete “${removing.title}”? It leaves this list and its link stops working for guests. Who it was sent to is kept.` : ''}
        confirmLabel="Delete"
        onConfirm={async () => {
          await apiRequest('DELETE', `/offers/${removing!.id}`);
          notify('Promotion deleted.');
          offers.reload();
        }}
        onClose={() => setRemoving(null)}
      />
    </section>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-1.5 dark:bg-slate-800">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`m-0 text-lg font-bold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

// Loads the private image through the signed-in route.
export function OfferImage({ offer, className = 'aspect-video w-full object-cover' }: { offer: Pick<GuestOfferSummary, 'id' | 'title'>; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    apiBlob(`/offers/${offer.id}/image`)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [offer.id]);
  // eslint-disable-next-line @next/next/no-img-element -- a private image held only in this browser's memory
  return url ? <img src={url} alt={offer.title} className={className} /> : <div className={`${className} bg-slate-100 dark:bg-slate-800`} />;
}
