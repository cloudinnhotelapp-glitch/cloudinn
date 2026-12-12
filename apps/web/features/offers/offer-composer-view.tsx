// Add offer page (/offers/new, owner request 2026-12-07: "offer page with this image upload, title, description in one
// box, next box the guest list with radio buttons, button fixed like the image"). Left: the image (drag and drop or
// Browse), title, and description. Right: the guests who agreed to receive offers, one radio each. The bar fixed at the
// bottom saves the offer, or saves it and opens the send page with WhatsApp ready for the chosen guest; with WhatsApp
// Business set up, it is sent straight to the guest, picture included (owner request 2026-12-07 "send image directly to
// whatsapp"). Admins and Managers only; the server checks the file and permissions again.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { OFFER_DESCRIPTION_MAX, OFFER_IMAGE_MAX_BYTES, OFFER_TITLE_MAX, type GuestOfferSummary, type OfferAudienceList } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { ImageDropzone } from './image-dropzone';
import { saveLinkPreview } from './link-preview';
import { GuestRadioCard, OfferActionBar, type GuestChoice } from './offer-layout';

const PAGE_SIZE = 8;

export function OfferComposerView() {
  const { info, can } = useBusinessSession();
  const router = useRouter();
  const notify = useNotify();
  const allowed = Boolean(info) && can('offers.manage');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState('');
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [description, setDescription] = useState('');
  const [guest, setGuest] = useState<GuestChoice | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const audience = useApiQuery<OfferAudienceList>(allowed ? '/offers/audience' : null, { search: search || undefined, page, pageSize: PAGE_SIZE });
  // WhatsApp Business set up: the offer goes straight to the guest, picture included.
  const direct = audience.data?.whatsappDirect ?? false;

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="Only Admins and Managers can add promotions." />;

  function choose(chosen: File | undefined) {
    setFile(null);
    setPreview(null);
    setFileError('');
    if (!chosen) return;
    if (!['image/jpeg', 'image/png'].includes(chosen.type)) return setFileError('Only JPG and PNG images can be uploaded.');
    if (chosen.size > OFFER_IMAGE_MAX_BYTES) return setFileError('The image is larger than 5 MB.');
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
  }

  // Saves the offer, then opens its send page (with WhatsApp ready for the chosen guest when sending now).
  async function save(sendNow: boolean) {
    const missingImage = file ? '' : 'Choose an image.';
    const shortTitle = title.trim().length < 2 ? 'Enter a title of at least 2 characters.' : '';
    setFileError(missingImage);
    setTitleError(shortTitle);
    if (missingImage || shortTitle) return;
    const form = new FormData();
    form.set('title', title.trim());
    if (description.trim()) form.set('description', description.trim());
    form.set('image', file!);
    setErrors([]);
    setProgress(0);
    try {
      const created = await apiUpload<GuestOfferSummary>('/offers', form, setProgress);
      // The small picture WhatsApp shows as the offer link's preview (the full image is used if it cannot be made).
      await saveLinkPreview(created.id, file!);
      if (sendNow && guest && direct) {
        // Straight to the guest's WhatsApp; the offer stays saved even when WhatsApp refuses.
        try {
          await apiRequest('POST', `/offers/${created.id}/recipients/${guest.guestId}/whatsapp`);
          notify(`Promotion saved and sent to ${guest.fullName} on WhatsApp.`);
        } catch (error) {
          notify(`Promotion saved, but WhatsApp did not send it: ${errorMessages(error).join(' ')}`, 'error');
        }
        return router.push(`/offers/${created.id}`);
      }
      notify('Promotion saved.');
      router.push(sendNow && guest ? `/offers/${created.id}?guest=${guest.guestId}` : `/offers/${created.id}`);
    } catch (error) {
      setErrors(errorMessages(error));
      setProgress(null);
    }
  }

  const busy = progress !== null;
  const data = audience.data;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href="/offers" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
          <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
          Promotions
        </Link>
        <h1 className="ui-page-title mt-2">Add promotion</h1>
        <p className="m-0 mt-1 text-sm text-slate-500">Add the picture and the text, choose a guest, and send it on WhatsApp.</p>
      </div>

      {/* Offer details narrower, Send to wider (owner request 2026-12-08 "reduce left side box width and increase right side box"; the right was a fixed 380px). */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(360px,1fr)]">
        <div className="ui-card flex flex-col gap-4 p-5" role="group" aria-label="Promotion details">
          <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">Promotion details</h2>
          <ImageDropzone preview={preview} fileName={file?.name ?? null} error={fileError} onChoose={choose} />
          {progress !== null && (
            <div role="progressbar" aria-label="Uploading image" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div className="h-full bg-brand-500 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}
          <Field id="offer-title" label="Title" required error={titleError || undefined}>
            <input
              id="offer-title"
              className={inputClass}
              maxLength={OFFER_TITLE_MAX}
              value={title}
              placeholder="e.g. Monsoon weekend promotion"
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleError('');
              }}
            />
          </Field>
          <Field id="offer-description" label="Description (optional)" hint="Shown under the title in the WhatsApp message and on the promotion page.">
            <textarea id="offer-description" rows={5} className={inputClass} maxLength={OFFER_DESCRIPTION_MAX} value={description} placeholder="e.g. 20% off weekend stays, breakfast included" onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <FormErrors messages={errors} />
        </div>

        <GuestRadioCard
          title="Send to"
          badge={data ? `${data.total} guest${data.total === 1 ? '' : 's'}` : '…'}
          guests={data?.items}
          selectedId={guest?.guestId ?? null}
          onSelect={setGuest}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
          page={page}
          pageSize={PAGE_SIZE}
          total={data?.total ?? 0}
          onPage={setPage}
          loading={audience.loading}
          empty={search ? 'No guest matches this search.' : 'No guests have agreed to receive offers yet.'}
          note={<p className="m-0 text-xs text-slate-500">Only guests who agreed to receive offers, with a WhatsApp number, are listed. After saving, send to the others one by one.</p>}
        />
      </div>

      <OfferActionBar
        note={
          guest ? (
            <>
              {direct ? 'Saves the promotion and sends it, with the picture, straight to' : 'Saves the promotion and opens WhatsApp for'} <strong className="text-slate-800 dark:text-slate-100">{guest.fullName}</strong>.
            </>
          ) : (
            'Choose a guest to send it right after saving, or just save it.'
          )
        }
      >
        <Button variant="secondary" disabled={busy} onClick={() => void save(false)}>
          Save offer
        </Button>
        <Button busy={busy} disabled={!guest} onClick={() => void save(true)} className="min-h-11 px-5!">
          <Icon name="send" className="h-5 w-5" />
          Save &amp; send on WhatsApp
        </Button>
      </OfferActionBar>
    </section>
  );
}
