// Sending one offer (/offers/:offerId, owner requests 2026-12-07): the offer (picture, title, description, Total / Sent /
// Not sent) in one box; the guests who agreed to receive offers in the next box, one radio each, with who was sent it and
// who not yet (filter and search); and the bar fixed at the bottom with "Send on WhatsApp" for the chosen guest
// ("offer page … guest list with radio button, button fixed like image"). WhatsApp's click to chat opens with the
// prepared message; staff send it themselves, and CloudMyHotel records it as sent (it cannot know whether WhatsApp delivered
// it), then the next guest not sent yet is chosen. "?guest=<id>" (from Save & send on the Add offer page) opens WhatsApp
// for that guest at once. When the business has WhatsApp Business set up (owner request 2026-12-07 "send image directly to
// whatsapp"), "Send on WhatsApp" sends the offer, picture included, straight to the guest from the business's number.
'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { offerMessage, type OfferRecipientFilter, type OfferRecipientList, type OfferRecipientRow, propertyLabel } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { PastelTile } from '@/components/ui/pastel-tile';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTime } from '@/lib/format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, apiRequest, errorMessages } from '@/lib/api-client';
import { GuestRadioCard, OfferActionBar } from './offer-layout';
import { OfferImage } from './offers-view';

const PAGE_SIZE = 8;
const FILTERS: [OfferRecipientFilter, string][] = [
  ['ALL', 'All'],
  ['UNSENT', 'Not sent'],
  ['SENT', 'Sent'],
];

function SentBadge({ row }: { row: OfferRecipientRow }) {
  return row.sent ? (
    <span
      className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200"
      title={row.lastSentAt ? `${formatDateTime(row.lastSentAt)}${row.lastSentByName ? ` · ${row.lastSentByName}` : ''}` : undefined}
    >
      {row.sentCount > 1 ? `Sent ${row.sentCount} times` : 'Sent'}
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">Not sent</span>
  );
}

export function OfferSendView() {
  const { offerId } = useParams<{ offerId: string }>();
  const params = useSearchParams();
  const { info, can } = useBusinessSession();
  const notify = useNotify();
  const [sending, setSending] = useState(false);
  const allowed = Boolean(info) && can('offers.send');
  const [filter, setFilter] = useState<OfferRecipientFilter>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const list = useApiQuery<OfferRecipientList>(allowed ? `/offers/${offerId}/recipients` : null, { filter, search: search || undefined, page, pageSize: PAGE_SIZE });
  // From Save & send: the guest whose WhatsApp popup opens at once (only the first time).
  const [autoOpen, setAutoOpen] = useState<string | null>(params.get('guest'));
  // The guest chosen with a radio (its last known row too, so it stays chosen on another page or filter). With none
  // chosen, the first guest not sent yet is; after a send the choice is cleared, so the next guest not sent yet follows.
  const [chosen, setChosen] = useState<{ id: string; row: OfferRecipientRow | null } | null>(() => (autoOpen ? { id: autoOpen, row: null } : null));
  const items = list.data?.items;
  const selected: OfferRecipientRow | null = (chosen && (items?.find((row) => row.guestId === chosen.id) ?? chosen.row)) || (items?.find((row) => !row.sent) ?? items?.[0] ?? null);

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to send promotions." />;
  const location = info.locations.find((l) => l.id === info.activeLocationId);
  const hotelName = propertyLabel(info.business.name, location?.name);
  const data = list.data;
  const offer = data?.offer;

  // Sends the offer straight to the chosen guest through WhatsApp Business, then the next guest not sent yet is chosen.
  async function sendDirect(guest: OfferRecipientRow) {
    setSending(true);
    try {
      await apiRequest('POST', `/offers/${offerId}/recipients/${guest.guestId}/whatsapp`);
      notify(`Promotion sent to ${guest.fullName} on WhatsApp.`);
      setChosen(null);
      list.reload();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      setSending(false);
    }
  }

  function show(next: OfferRecipientFilter) {
    setFilter(next);
    setPage(1);
  }

  const tiles: [OfferRecipientFilter, 'blue' | 'green' | 'peach', 'groups' | 'checkCircle' | 'pending', number | undefined, string][] = [
    ['ALL', 'blue', 'groups', offer?.counts.total, 'Total guests'],
    ['SENT', 'green', 'checkCircle', offer?.counts.sent, 'Sent'],
    ['UNSENT', 'peach', 'pending', offer?.counts.unsent, 'Not sent'],
  ];

  return (
    <section className="flex flex-col gap-5">
      <Link href="/offers" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
        <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
        Promotions
      </Link>
      {list.error && !data ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {!data && !list.error ? <LoadingState /> : null}
      {data && offer && (
        <>
          {/* Same split as the composer: the right box wider (owner request 2026-12-08). */}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(360px,1fr)]">
            <div className="ui-card flex flex-col gap-4 p-5" role="group" aria-label="Promotion details">
              <OfferImage offer={offer} className="aspect-video w-full rounded-xl object-cover" />
              <div>
                <h1 className="ui-page-title">{offer.title}</h1>
                {offer.description && <p className="m-0 mt-1 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{offer.description}</p>}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label="Promotion tracking">
                {tiles.map(([value, tone, icon, count, label]) => (
                  <button key={value} type="button" className="group border-0 bg-transparent p-0" aria-label={`${label}: ${count ?? 0}`} aria-pressed={filter === value} onClick={() => show(value)}>
                    <PastelTile tone={tone} icon={icon} value={count ?? '—'} label={label} labelInside selected={filter === value} />
                  </button>
                ))}
              </div>
              {data.whatsappDirect ? (
                <p className="m-0 text-xs text-slate-500" data-testid="offer-direct-note">
                  Choose a guest and press “Send on WhatsApp”: the picture, title, description, and link go straight to the guest’s WhatsApp from your business number.
                </p>
              ) : (
                <p className="m-0 text-xs text-slate-500">
                  Choose a guest and press “Send on WhatsApp”. WhatsApp opens with the message ready; the promotion link brings the picture as a preview card in the chat (wait a moment for it to show), then send. To send the picture as a photo without a link, ask
                  your platform administrator to set up WhatsApp Business.
                </p>
              )}
              {offer.counts.noNumber > 0 && (
                <p className="m-0 text-xs text-slate-500" data-testid="offer-no-number">
                  {offer.counts.noNumber === 1 ? '1 guest agreed to offers but has' : `${offer.counts.noNumber} guests agreed to offers but have`} no valid phone number, so {offer.counts.noNumber === 1 ? 'is' : 'are'} not listed.
                </p>
              )}
            </div>

            <GuestRadioCard
              title="Guests"
              badge={`${offer.counts.sent}/${offer.counts.total} sent`}
              guests={data.items.map((row) => ({ guestId: row.guestId, fullName: row.fullName, phone: row.phone, status: <SentBadge row={row} /> }))}
              selectedId={selected?.guestId ?? null}
              onSelect={(choice) => setChosen({ id: choice.guestId, row: data.items.find((row) => row.guestId === choice.guestId) ?? null })}
              onSearch={(value) => {
                setSearch(value);
                setPage(1);
              }}
              filters={
                <div role="tablist" aria-label="Show guests" className="flex flex-wrap gap-2">
                  {FILTERS.map(([value, label]) => (
                    <button key={value} type="button" role="tab" aria-selected={filter === value} onClick={() => show(value)} className="ui-filter-pill">
                      {label}
                    </button>
                  ))}
                </div>
              }
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPage={setPage}
              loading={list.loading}
              empty={search ? 'No guest matches this search.' : filter === 'UNSENT' ? 'Every guest has been sent this promotion.' : filter === 'SENT' ? 'Not sent to anyone yet.' : 'No guests have agreed to receive offers yet.'}
            />
          </div>

          <OfferActionBar
            note={
              selected ? (
                <span data-testid="offer-selected-guest">
                  <strong className="text-slate-800 dark:text-slate-100">{selected.fullName}</strong> · +{selected.phone} · {selected.sent ? (selected.sentCount > 1 ? `sent ${selected.sentCount} times` : 'sent') : 'not sent yet'}
                </span>
              ) : (
                'Choose a guest in the list.'
              )
            }
          >
            {selected && data.whatsappDirect && (
              <Button variant="whatsapp" busy={sending} onClick={() => void sendDirect(selected)} aria-label={`${selected.sent ? 'Send again to' : 'Send on WhatsApp to'} ${selected.fullName}`} className="min-h-11 px-5!">
                <Icon name="send" className="h-5 w-5" />
                {selected.sent ? 'Send again' : 'Send on WhatsApp'}
              </Button>
            )}
            {selected && !data.whatsappDirect && (
              <SendOnWhatsApp
                key={selected.guestId}
                label={selected.sent ? 'Send again' : 'Send on WhatsApp'}
                buttonLabel={`${selected.sent ? 'Send again to' : 'Send on WhatsApp to'} ${selected.fullName}`}
                guestName={selected.fullName}
                phone={`+${selected.phone}`}
                message={offerMessage({ guestName: selected.fullName, title: offer.title, description: offer.description, url: typeof window === 'undefined' ? offer.link : `${window.location.origin}${offer.link}`, hotelName })}
                idPrefix={`offer-whatsapp-${selected.guestId}`}
                messageTestId="offer-whatsapp-message"
                picture={{ id: offer.id, load: () => apiBlob(`/offers/${offer.id}/image`), alt: offer.title }}
                initiallyOpen={autoOpen === selected.guestId}
                onClose={() => setAutoOpen(null)}
                onOpened={async () => {
                  setAutoOpen(null);
                  // Recorded as sent; a failure here never stops the message. Then the next guest not sent yet is chosen.
                  await apiRequest('POST', `/offers/${offer.id}/recipients/${selected.guestId}/sent`).catch(() => undefined);
                  setChosen(null);
                  list.reload();
                }}
              />
            )}
          </OfferActionBar>
        </>
      )}
    </section>
  );
}
