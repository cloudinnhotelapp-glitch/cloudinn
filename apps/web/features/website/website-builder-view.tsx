// Create Website (owner request 2026-11-29): the business Admin fills in the hotel's website section by section, sees a
// live preview beside the form, saves a draft, previews it full screen, and publishes it to <CloudMyHotel address>/<slug>. Everything
// is the Admin's own business (the API takes the business from the session). Design family of the reference builder
// online-shopy.com (see website-builder.css).
/* eslint-disable @next/next/no-img-element -- the business's own uploaded images, served by the API to the signed-in Admin */
'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  WEBSITE_AMENITIES,
  WEBSITE_GALLERY_MAX,
  WEBSITE_SECTION_LABELS,
  WEBSITE_SECTIONS,
  WEBSITE_SOCIAL_KEYS,
  WEBSITE_SOCIAL_LABELS,
  resolveWebsite,
  slugifyHotelName,
  type WebsiteContent,
  type WebsiteFileKind,
  type WebsiteFileView,
  type WebsiteView,
  WEBSITE_BANNER_MAX,
  websiteBanners,
  WEBSITE_COLOR_KEYS,
  WEBSITE_COLOR_LABELS,
  WEBSITE_TABS,
  WEBSITE_TAB_LABELS,
  websiteColors,
  websiteTabOrder,
  type WebsiteTab,
  WEBSITE_ROOM_PHOTOS_MAX,
  websiteRoomDetails,
  type WebsiteRoomDetails,
  type WebsiteRoomOption,
} from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { HotelSite } from './hotel-site';
import { siteFont } from './site-font';
import { PhoneInput } from '@/components/ui/phone-input';
import './website-builder.css';

// Address of an uploaded image for the builder.
const fileUrl = (id: string) => `/api/v1/website/files/${id}`;

// A price as "₹3,000".
function price(amount: string, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(amount));
  } catch {
    return `${currency} ${amount}`;
  }
}

// Loads the website, then shows the builder (Admins only; other roles see why they cannot use it).
export function WebsiteBuilderView() {
  const { can } = useBusinessSession();
  const allowed = can('website.manage');
  const { data, error, loading, reload } = useApiQuery<WebsiteView>(allowed ? '/website' : null);
  if (!allowed) return <p className="ui-card p-5 text-sm text-slate-600">Only a business Admin can create and publish the hotel website.</p>;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <LoadingState />;
  return <Builder initial={data} />;
}

// The builder itself, working on a local copy of the content until it is saved.
function Builder({ initial }: { initial: WebsiteView }) {
  const notify = useNotify();
  const [view, setView] = useState(initial);
  const [content, setContent] = useState<WebsiteContent>(() => ({ ...initial.content, bannerFileIds: websiteBanners(initial.content), hiddenBannerFileIds: initial.content.hiddenBannerFileIds ?? [] }));
  const [slugInput, setSlugInput] = useState(initial.slug);
  // Until the first save the address follows the hotel name, unless the Admin types their own (the API adds -2, -3, … when
  // the name's address is taken); afterwards it changes only when the Admin edits it.
  const [slugEdited, setSlugEdited] = useState(false);
  const [dirty, setDirty] = useState(!initial.exists);
  const [busy, setBusy] = useState<'save' | 'publish' | 'unpublish' | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  // The uploaded files' own names, shown beside each photo (owner request 2026-12-01).
  const [fileNames, setFileNames] = useState<Record<string, string | null>>(() => Object.fromEntries(initial.files.map((file) => [file.id, file.name])));
  const nameOf = (id: string) => fileNames[id] ?? 'Image';
  const topRef = useRef<HTMLDivElement>(null);
  // The address every website starts with, e.g. "https://cloudinn-frontend.vercel.app/" (owner request 2026-11-29).
  const base = view.url.slice(0, view.url.length - view.slug.length);
  const slug = view.exists || slugEdited ? slugInput : slugifyHotelName(content.hotelName);

  // Warns before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Changes some fields of the content.
  function update(patch: Partial<WebsiteContent>) {
    setContent((current) => ({ ...current, ...patch }));
    setDirty(true);
  }

  // The website as visitors will see it with the current (unsaved) content.
  const site = useMemo(() => resolveWebsite(content, { slug, url: `${base}${slug}`, rooms: view.roomTypes, fileUrl, bookingAllowed: view.bookingAllowed }), [content, slug, base, view.roomTypes, view.bookingAllowed]);

  // Saves the draft; returns false when it was refused.
  async function save(quiet = false): Promise<boolean> {
    setBusy('save');
    setErrors([]);
    try {
      const saved = await apiRequest<WebsiteView>('PUT', '/website', { body: { content, ...(slugEdited && slug !== view.slug ? { slug } : {}) } });
      setView(saved);
      setContent(saved.content);
      setSlugInput(saved.slug);
      setSlugEdited(false);
      setDirty(false);
      if (!quiet) notify('Draft saved. Publish the website to show the changes to visitors.');
      return true;
    } catch (error) {
      setErrors(errorMessages(error));
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return false;
    } finally {
      setBusy(null);
    }
  }

  // Saves (when needed) and publishes.
  async function publish() {
    if ((dirty || !view.exists) && !(await save(true))) return;
    setBusy('publish');
    setErrors([]);
    try {
      const published = await apiRequest<WebsiteView>('POST', '/website/publish');
      setView(published);
      notify('Website published.');
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(null);
    }
  }

  // Uploads one image and returns it, or null when it was refused (the reason is shown).
  async function uploadImage(kind: WebsiteFileKind, file: File): Promise<WebsiteFileView | null> {
    // Images belong to a saved website, so the first upload saves it first.
    if (!view.exists && !(await save(true))) return null;
    const form = new FormData();
    form.append('kind', kind);
    form.append('image', file);
    try {
      const uploaded = await apiUpload<WebsiteFileView>('/website/files', form);
      setFileNames((names) => ({ ...names, [uploaded.id]: uploaded.name ?? file.name }));
      return uploaded;
    } catch (error) {
      setErrors(errorMessages(error));
      return null;
    }
  }

  const published = view.status === 'PUBLISHED';
  return (
    <div className={`wb ${siteFont.className}`} ref={topRef} data-testid="website-builder">
      <header className="wb-head">
        <div>
          <span className="wb-eyebrow">Hotel Website Builder</span>
          <h1 className="wb-title">
            Create Website
            <span className={`wb-status ${published ? 'wb-status-published' : 'wb-status-draft'}`} data-testid="website-status">
              {published ? 'Published' : 'Draft'}
            </span>
          </h1>
          <p className="wb-subtitle">Fill in your hotel&apos;s details, choose your rooms and photos, then publish. Your details from CloudMyHotel are filled in for you.</p>
        </div>
        <div className="wb-actions">
          <button type="button" className="wb-btn" onClick={() => setPreviewOpen(true)}>
            Preview
          </button>
          <button type="button" className="wb-btn" onClick={() => void save()} disabled={busy !== null}>
            {busy === 'save' ? 'Saving…' : 'Save Draft'}
          </button>
          <button type="button" className="wb-btn wb-btn-primary" onClick={() => void publish()} disabled={busy !== null}>
            {busy === 'publish' ? 'Publishing…' : 'Publish Website'}
          </button>
        </div>
      </header>

      {published && (
        <section className="wb-published" aria-labelledby="wb-published-title" data-testid="website-published">
          <div>
            <h2 id="wb-published-title">✓ Website Published</h2>
            <a className="wb-url" href={`/${view.slug}`} target="_blank" rel="noopener noreferrer">
              {view.url}
            </a>
            {(dirty || view.hasUnpublishedChanges) && <p className="wb-note">You have changes that visitors do not see yet. Publish again to show them.</p>}
          </div>
          <div className="wb-actions">
            <a className="wb-btn wb-btn-small wb-btn-primary" href={`/${view.slug}`} target="_blank" rel="noopener noreferrer">
              View Website
            </a>
            <button type="button" className="wb-btn wb-btn-small" onClick={() => document.getElementById('wb-hotel-name')?.focus()}>
              Edit Website
            </button>
            <button type="button" className="wb-btn wb-btn-small wb-btn-red" onClick={() => setConfirmUnpublish(true)} disabled={busy !== null}>
              Unpublish
            </button>
          </div>
        </section>
      )}

      {errors.length > 0 && (
        <div className="mt-5">
          <FormErrors messages={errors} />
        </div>
      )}

      <div className="wb-workspace">
        <div className="wb-main">
          <Section number={1} title="Hotel Information" hint="The name and introduction visitors see first.">
            <div className="wb-grid">
              <TextField id="wb-hotel-name" label="Hotel name" value={content.hotelName} max={160} onChange={(hotelName) => update({ hotelName })} />
              <TextField id="wb-tagline" label="Hotel tagline" value={content.tagline} max={160} placeholder="Luxury stay in the heart of the city" onChange={(tagline) => update({ tagline })} />
              <TextField id="wb-description" label="Hotel description" value={content.description} max={2000} multiline onChange={(description) => update({ description })} />
            </div>
          </Section>

          <Section number={2} title="Branding" hint="Your logo, the homepage banners (shown in turn; your first gallery photo is used when there is none), and your website address.">
            <div className="wb-grid">
              <ImageField label="Upload logo" size="square, 400px X 400px" noun="Logo" alt="Hotel logo" nameOf={nameOf} fileId={content.logoFileId} kind="LOGO" upload={uploadImage} onChange={(logoFileId) => update({ logoFileId })} />
              {/* The homepage banners sit with the logo (owner request 2026-12-01 "move to logo upload section"). */}
              <PhotoListField
                kind="HERO"
                label="Upload banners"
                size="800px X 400px"
                button="Upload Banner"
                noun="banner"
                inputId="wb-banner-input"
                testId="wb-banners"
                max={WEBSITE_BANNER_MAX}
                ids={content.bannerFileIds ?? []}
                hidden={content.hiddenBannerFileIds ?? []}
                nameOf={nameOf}
                upload={uploadImage}
                onChange={(bannerFileIds, hiddenBannerFileIds) => update({ bannerFileIds, hiddenBannerFileIds, heroFileId: bannerFileIds.find((id) => !hiddenBannerFileIds.includes(id)) ?? null })}
              />
              {/* The colour presets were removed (owner request 2026-12-01): colours are picked in Theme & Section Order. */}
              <div className="wb-field">
                <label className="wb-label" htmlFor="wb-slug">
                  Website address
                </label>
                <div className="wb-slug">
                  <span>{base.replace(/^https?:\/\//, '')}</span>
                  <input
                    id="wb-slug"
                    className="wb-input"
                    value={slug}
                    maxLength={50}
                    onChange={(e) => {
                      setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                      setSlugEdited(true);
                      setDirty(true);
                    }}
                  />
                </div>
                <span className="wb-counter">Made from your hotel name; you can change it.</span>
              </div>
            </div>
          </Section>

          <Section number={3} title="Theme & Section Order" hint="Your website’s colours, and the order of its sections.">
            <ThemeAndOrder content={content} update={update} />
          </Section>
          <Section number={4} title="Homepage" hint="The booking buttons on your rooms, and which sections your website shows.">
            <div className="wb-grid">
              <TextField id="wb-cta" label="WhatsApp button text" value={content.ctaLabel === 'Book Now' ? '' : content.ctaLabel} max={40} placeholder="Book on WhatsApp" onChange={(ctaLabel) => update({ ctaLabel })} />
              {/* Only when the Super Admin allowed the "Book from Website" feature (owner request 2026-12-21). */}
              {view.bookingAllowed && (
                <div className="wb-field">
                  <span className="wb-label">Book from Website</span>
                  <div className="wb-switches">
                    <label className="wb-switch-row">
                      <span>Guests can book rooms on the website</span>
                      <input type="checkbox" className="wb-switch" checked={content.onlineBooking !== false} onChange={(e) => update({ onlineBooking: e.target.checked })} />
                    </label>
                  </div>
                  <span className="wb-counter">Visitors choose dates and see only the rooms free on them. Bookings are confirmed at once and listed in Reservations. Guests pay at the hotel.</span>
                </div>
              )}
              <div className="wb-field">
                <span className="wb-label">Sections on the website</span>
                <div className="wb-switches">
                  {WEBSITE_SECTIONS.map((section) => (
                    <label key={section} className="wb-switch-row">
                      <span>{WEBSITE_SECTION_LABELS[section]}</span>
                      <input type="checkbox" className="wb-switch" checked={content.sections[section]} onChange={(e) => update({ sections: { ...content.sections, [section]: e.target.checked } })} />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </Section>

          <Section number={5} title="About" hint="Tell guests what makes your hotel special.">
            <div className="wb-grid">
              <TextField id="wb-about-title" label="About title" value={content.aboutTitle} max={120} placeholder="About Our Hotel" onChange={(aboutTitle) => update({ aboutTitle })} />
              <TextField id="wb-about-text" label="Description" value={content.aboutText} max={4000} multiline onChange={(aboutText) => update({ aboutText })} />
              <ImageField label="Upload About Us photo" size="1200px X 800px" noun="About Us Photo" alt="About photo" nameOf={nameOf} fileId={content.aboutFileId} kind="ABOUT" upload={uploadImage} onChange={(aboutFileId) => update({ aboutFileId })} />
            </div>
          </Section>

          <Section number={6} title="Rooms" hint="Your room types from CloudMyHotel, with their capacity and standard rate. Tick the ones to show.">
            {view.roomTypes.length === 0 ? (
              <p className="wb-hint">No room types yet. Add them in Property Setup and they appear here.</p>
            ) : (
              <>
                <div className="wb-switches" style={{ marginBottom: 12 }}>
                  <label className="wb-switch-row">
                    <span>Show room numbers</span>
                    <input type="checkbox" className="wb-switch" checked={content.showRoomNumbers !== false} onChange={(e) => update({ showRoomNumbers: e.target.checked })} />
                  </label>
                </div>
              <div className="wb-rooms">
                {view.roomTypes.map((room) => {
                  const checked = content.roomTypeIds.includes(room.id);
                  const label = `${room.name}${view.roomTypes.some((r) => r.id !== room.id && r.name === room.name) ? ` (${room.locationName})` : ''}`;
                  const details = websiteRoomDetails(content, room.id);
                  const edited = Boolean(details.name || details.description || details.rate || details.capacity || details.oldRate);
                  return (
                    <div key={room.id} className="wb-room">
                      <label className="wb-room-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Show ${label}`}
                          onChange={(e) => update({ roomTypeIds: e.target.checked ? [...content.roomTypeIds, room.id] : content.roomTypeIds.filter((id) => id !== room.id) })}
                        />
                        <span>
                          <span className="wb-room-name">
                            {details.name || room.name}
                            {edited && <span className="wb-room-edited">Edited for website</span>}
                          </span>
                          <span className="wb-room-meta" style={{ display: 'block' }}>
                            {room.locationName} · up to {details.capacity ?? room.capacity} guests · {price(details.rate || room.rate, room.currencyCode)}
                          </span>
                        </span>
                      </label>
                      {/* Several photos, and the room's details changed for the website only (owner request 2026-12-01). */}
                      <RoomEditor
                        label={label}
                        room={room}
                        details={details}
                        nameOf={nameOf}
                        upload={uploadImage}
                        onChange={(next) =>
                          update({
                            roomDetails: [...(content.roomDetails ?? []).filter((other) => other.roomTypeId !== room.id), next],
                            // The first photo stays the room's main photo for older readers.
                            roomPhotos: [...content.roomPhotos.filter((photo) => photo.roomTypeId !== room.id), ...(next.fileIds[0] ? [{ roomTypeId: room.id, fileId: next.fileIds[0] }] : [])],
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
              </>
            )}
          </Section>

          <Section number={7} title="Amenities" hint="Tick what your hotel offers, or add your own.">
            <div className="wb-chips">
              {WEBSITE_AMENITIES.map((amenity) => {
                const on = content.amenities.includes(amenity.key);
                return (
                  <button key={amenity.key} type="button" className="wb-chip" aria-pressed={on} onClick={() => update({ amenities: on ? content.amenities.filter((key) => key !== amenity.key) : [...content.amenities, amenity.key] })}>
                    <span aria-hidden="true">{amenity.icon}</span>
                    {amenity.label}
                  </button>
                );
              })}
            </div>
            <CustomAmenities values={content.customAmenities} onChange={(customAmenities) => update({ customAmenities })} />
          </Section>

          <Section number={8} title="Gallery" hint={`Photos of your rooms, rooftop, restaurant, and more (up to ${WEBSITE_GALLERY_MAX}, JPG or PNG, 5 MB each).`}>
            <PhotoListField
              kind="GALLERY"
              label="Upload gallery images"
              size="1200px X 800px"
              button="Upload Images"
              noun="photo"
              inputId="wb-gallery-input"
              testId="wb-gallery"
              max={WEBSITE_GALLERY_MAX}
              ids={content.galleryFileIds}
              hidden={content.hiddenGalleryFileIds ?? []}
              nameOf={nameOf}
              upload={uploadImage}
              onChange={(galleryFileIds, hiddenGalleryFileIds) => update({ galleryFileIds, hiddenGalleryFileIds })}
            />
          </Section>

          <Section number={9} title="Contact" hint="How guests reach you. The main button opens WhatsApp when a WhatsApp number is set, otherwise a phone call.">
            <div className="wb-grid wb-grid-2">
              <PhoneField id="wb-phone" label="Phone" value={content.phone} onChange={(phone) => update({ phone })} />
              <PhoneField id="wb-whatsapp" label="WhatsApp" value={content.whatsapp} onChange={(whatsapp) => update({ whatsapp })} />
              <TextField id="wb-email" label="Email" value={content.email} max={254} placeholder="stay@yourhotel.com" onChange={(email) => update({ email })} />
              {/* Owner request 2026-12-01 "add write google review link field": the link behind the website's "Write a review"
                  button (stored with the social links, so websites saved before keep theirs). */}
              <TextField
                id="wb-social-googleReview"
                label="Write a Google review link"
                value={content.social.googleReview}
                max={500}
                placeholder="https://g.page/r/your-hotel/review"
                onChange={(googleReview) => update({ social: { ...content.social, googleReview } })}
              />
            </div>
          </Section>

          <Section number={10} title="Location" hint="Where your hotel is.">
            <div className="wb-grid wb-grid-2">
              <TextField id="wb-address" label="Address" value={content.address} max={500} multiline wide onChange={(address) => update({ address })} />
              <TextField id="wb-city" label="City" value={content.city} max={80} onChange={(city) => update({ city })} />
              <TextField id="wb-country" label="Country" value={content.country} max={80} onChange={(country) => update({ country })} />
              <TextField id="wb-maps" label="Google Maps link" value={content.mapsUrl} max={500} placeholder="https://maps.app.goo.gl/…" wide onChange={(mapsUrl) => update({ mapsUrl })} />
            </div>
          </Section>

          <Section number={11} title="Social Media" hint="Full links starting with https://. Leave any empty.">
            <div className="wb-grid wb-grid-2">
              {WEBSITE_SOCIAL_KEYS.filter((key) => key !== 'googleReview').map((key) => (
                <TextField key={key} id={`wb-social-${key}`} label={WEBSITE_SOCIAL_LABELS[key]} value={content.social[key]} max={500} placeholder="https://" onChange={(value) => update({ social: { ...content.social, [key]: value } })} />
              ))}
            </div>
          </Section>

          <Section number={12} title="SEO" hint="How your website appears in Google search results.">
            <div className="wb-grid">
              <TextField id="wb-seo-title" label="Page title" value={content.seoTitle} max={70} placeholder={content.hotelName} counter onChange={(seoTitle) => update({ seoTitle })} />
              <TextField id="wb-seo-description" label="Description" value={content.seoDescription} max={160} placeholder={content.tagline} counter multiline onChange={(seoDescription) => update({ seoDescription })} />
            </div>
            <div className="wb-snippet" aria-label="Search result preview">
              <div className="wb-snippet-url">{view.url.replace('https://', '')}</div>
              <div className="wb-snippet-title">{site.seo.title}</div>
              <div className="wb-snippet-text">{site.seo.description || 'Add a description to show here.'}</div>
            </div>
          </Section>
        </div>

        <aside className="wb-aside" aria-label="Live preview">
          <div className="wb-preview">
            <div className="wb-preview-bar">
              <span>Live preview</span>
              <button type="button" className="wb-btn wb-btn-small" onClick={() => setPreviewOpen(true)}>
                Full screen
              </button>
            </div>
            <div className="wb-preview-scroll">
              <HotelSite site={site} embedded />
            </div>
          </div>
        </aside>
      </div>

      {previewOpen && (
        <div className="wb-overlay" role="dialog" aria-modal="true" aria-label="Website preview">
          <div className="wb-overlay-bar">
            <span>Preview · {view.url.replace('https://', '')}</span>
            <button type="button" className="wb-btn wb-btn-small" onClick={() => setPreviewOpen(false)} autoFocus>
              Close preview
            </button>
          </div>
          <div className="wb-overlay-scroll">
            <HotelSite site={site} embedded />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmUnpublish}
        title="Unpublish the website?"
        description="Visitors will no longer see your website. Your content stays here, and you can publish it again at any time."
        confirmLabel="Unpublish"
        tone="danger"
        onClose={() => setConfirmUnpublish(false)}
        onConfirm={async () => {
          setBusy('unpublish');
          try {
            setView(await apiRequest<WebsiteView>('POST', '/website/unpublish'));
            notify('Website unpublished.');
          } finally {
            setBusy(null);
          }
        }}
      />
    </div>
  );
}

// A titled builder section card.
// Numbered like the reference builder (owner request 2026-12-01, "use this styles for website creation fields").
function Section({ number, title, hint, children }: { number: number; title: string; hint: string; children: ReactNode }) {
  const id = `wb-section-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section className="wb-section" aria-labelledby={id}>
      <h2 id={id}>
        <span className="wb-step" aria-hidden="true">
          {number}
        </span>
        {title}
      </h2>
      <p className="wb-hint">{hint}</p>
      {children}
    </section>
  );
}

// "Theme & Section Order" (owner request 2026-12-01, styled like the reference builder): the website colours, each a
// swatch that opens the colour picker, and the order of the website's sections with move up / down; each part has a
// reset button.
function ThemeAndOrder({ content, update }: { content: WebsiteContent; update: (patch: Partial<WebsiteContent>) => void }) {
  const colors = websiteColors(content);
  const order = websiteTabOrder(content);
  const move = (index: number, by: -1 | 1) => {
    const next = [...order];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    update({ tabOrder: next });
  };
  return (
    <div className="wb-theme">
      <div className="wb-subhead">
        <h3>Website colours</h3>
        <button type="button" className="wb-file-tool" aria-label="Reset website colours" title="Reset colours" onClick={() => update({ colors: {} })}>
          <Icon name="reset" className="h-5 w-5" />
        </button>
      </div>
      <div className="wb-colors">
        {WEBSITE_COLOR_KEYS.map((key) => (
          <label key={key} className="wb-color-row">
            <span>{WEBSITE_COLOR_LABELS[key]}</span>
            <span className="wb-color-swatch">
              <input
                type="color"
                aria-label={WEBSITE_COLOR_LABELS[key]}
                value={colors[key]}
                onChange={(e) => update({ colors: { ...(content.colors ?? {}), [key]: e.target.value } })}
              />
            </span>
          </label>
        ))}
      </div>
      <div className="wb-subhead">
        <h3>Section order</h3>
        <button type="button" className="wb-file-tool" aria-label="Reset section order" title="Reset order" onClick={() => update({ tabOrder: [...WEBSITE_TABS] })}>
          <Icon name="reset" className="h-5 w-5" />
        </button>
      </div>
      <ol className="wb-order" aria-label="Section order">
        {order.map((tab: WebsiteTab, index) => (
          <li key={tab} className="wb-order-row">
            <span className="wb-order-number">{index + 1}</span>
            <span className="wb-order-name">{WEBSITE_TAB_LABELS[tab]}</span>
            <button type="button" className="wb-file-tool" aria-label={`Move ${WEBSITE_TAB_LABELS[tab]} up`} disabled={index === 0} onClick={() => move(index, -1)}>
              <Icon name="arrowUp" className="h-5 w-5" />
            </button>
            <button type="button" className="wb-file-tool" aria-label={`Move ${WEBSITE_TAB_LABELS[tab]} down`} disabled={index === order.length - 1} onClick={() => move(index, 1)}>
              <Icon name="arrowDown" className="h-5 w-5" />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

// A phone number with its country code (owner request 2026-12-01), in the builder's box style.
function PhoneField(props: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="wb-field">
      <label className="wb-label" htmlFor={props.id}>
        {props.label}
      </label>
      <PhoneInput id={props.id} className="wb-input" maxLength={40} value={props.value} onChange={props.onChange} />
    </div>
  );
}

// A labelled text box or text area.
function TextField(props: { id: string; label: string; value: string; max: number; placeholder?: string; multiline?: boolean; wide?: boolean; counter?: boolean; onChange: (value: string) => void }) {
  const { id, label, value, max, placeholder, multiline, wide, counter, onChange } = props;
  return (
    <div className={`wb-field ${wide ? 'wb-field-wide' : ''}`}>
      <label className="wb-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea id={id} className="wb-input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="wb-input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {counter && (
        <span className="wb-counter">
          {value.length} / {max}
        </span>
      )}
    </div>
  );
}

// One image (logo, cover, about photo), laid out like the reference builder (owner request 2026-12-01): a dashed upload box
// (choosing again replaces the photo), then the photo's row with its thumbnail, file name, and delete.
function ImageField(props: {
  label: string;
  size: string;
  /** What the photo is called on its button: "Upload Logo", then "Change Logo". */
  noun: string;
  alt: string;
  fileId: string | null;
  kind: WebsiteFileKind;
  nameOf: (id: string) => string;
  upload: (kind: WebsiteFileKind, file: File) => Promise<WebsiteFileView | null>;
  onChange: (id: string | null) => void;
}) {
  const { label, size, noun, alt, fileId, kind, nameOf, upload, onChange } = props;
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const inputId = `wb-image-${kind.toLowerCase()}`;
  return (
    <div className="wb-field">
      <label className="wb-label" htmlFor={inputId}>
        {label} <span className="wb-label-hint">({size})</span>
      </label>
      <button type="button" className="wb-drop" onClick={() => input.current?.click()} disabled={uploading}>
        <Icon name="addPhoto" className="h-5 w-5" />
        {uploading ? 'Uploading…' : `${fileId ? 'Change' : 'Upload'} ${noun}`}
      </button>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png"
        className="sr-only"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setUploading(true);
          const uploaded = await upload(kind, file);
          setUploading(false);
          if (uploaded) onChange(uploaded.id);
        }}
      />
      {fileId && (
        <ul className="wb-files">
          <li className="wb-file">
            <img src={fileUrl(fileId)} alt={alt} />
            <div className="wb-file-info">
              <span className="wb-file-name">{nameOf(fileId)}</span>
            </div>
            <div className="wb-file-tools">
              <button type="button" className="wb-file-tool wb-file-delete" aria-label={`Remove ${alt.toLowerCase()}`} onClick={() => onChange(null)}>
                <Icon name="trash" className="h-5 w-5" />
              </button>
            </div>
          </li>
        </ul>
      )}
    </div>
  );
}

// A room's photos and website-only details (owner request 2026-12-01 "add multi image upload for rooms and room details
// edit option for only website"): thumbnails with an Add photos button (several at once), and Edit details opening the
// room's photos (move, remove) and its name, description, rate and guests as the website shows them. Empty fields keep
// the CloudMyHotel values; CloudMyHotel's own room types are not changed.
function RoomEditor(props: {
  label: string;
  room: WebsiteRoomOption;
  details: WebsiteRoomDetails;
  nameOf: (id: string) => string;
  upload: (kind: WebsiteFileKind, file: File) => Promise<WebsiteFileView | null>;
  onChange: (details: WebsiteRoomDetails) => void;
}) {
  const { label, room, details, nameOf, upload, onChange } = props;
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [open, setOpen] = useState(false);
  // The boxes as typed, filled in from the website's own values or else CloudMyHotel's when Edit details opens (owner request
  // 2026-12-01 "fetch room details here"). A value equal to CloudMyHotel's is stored as "use CloudMyHotel's", so the website keeps
  // following CloudMyHotel until the Admin changes it.
  const cloudRate = Number(room.rate).toFixed(2);
  const filled = () => ({
    name: details.name || room.name,
    rate: details.rate || cloudRate,
    capacity: String(details.capacity ?? room.capacity),
    oldRate: details.oldRate ?? '',
    description: details.description || (room.description ?? ''),
  });
  const [form, setForm] = useState(filled);
  const edit = (patch: Partial<ReturnType<typeof filled>>) => {
    const next = { ...form, ...patch };
    setForm(next);
    const rate = next.rate.trim();
    const guests = next.capacity.trim() ? Math.max(1, Math.min(50, Math.round(Number(next.capacity)))) : null;
    set({
      name: next.name.trim() === room.name ? '' : next.name,
      rate: !rate || (Number(rate) === Number(room.rate) && Number.isFinite(Number(rate))) ? '' : rate,
      oldRate: next.oldRate.trim() || undefined,
      capacity: guests === null || guests === room.capacity || !Number.isFinite(guests) ? null : guests,
      description: next.description.trim() === (room.description ?? '').trim() ? '' : next.description,
    });
  };
  const photosLeft = WEBSITE_ROOM_PHOTOS_MAX - details.fileIds.length;
  const set = (patch: Partial<WebsiteRoomDetails>) => onChange({ ...details, ...patch });
  const move = (index: number, by: -1 | 1) => {
    const next = [...details.fileIds];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    set({ fileIds: next });
  };
  const key = label.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return (
    <div className="wb-room-editor">
      <div className="wb-room-photo">
        {details.fileIds.slice(0, 3).map((id, index) => (
          <img key={id} src={fileUrl(id)} alt={`${label} photo ${index + 1}`} />
        ))}
        {details.fileIds.length > 3 && <span className="wb-room-more">+{details.fileIds.length - 3}</span>}
        <button type="button" className="wb-btn wb-btn-small" onClick={() => input.current?.click()} disabled={uploading || photosLeft <= 0} aria-label={`Add photos of ${label}`}>
          <Icon name="addPhoto" className="h-4 w-4" />
          {uploading ? 'Uploading…' : 'Photos'}
        </button>
        <button type="button" className="wb-btn wb-btn-small" aria-expanded={open} aria-controls={`wb-room-${key}`} onClick={() => {
            if (!open) setForm(filled());
            setOpen(!open);
          }} aria-label={`Edit details of ${label}`}>
          <Icon name="edit" className="h-4 w-4" />
          Edit details
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          className="sr-only"
          aria-label={`Photos of ${label}`}
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])].slice(0, photosLeft);
            e.target.value = '';
            if (files.length === 0) return;
            setUploading(true);
            const added: string[] = [];
            for (const file of files) {
              const uploaded = await upload('GALLERY', file);
              if (uploaded) added.push(uploaded.id);
            }
            setUploading(false);
            if (added.length > 0) set({ fileIds: [...details.fileIds, ...added] });
          }}
        />
      </div>
      {open && (
        <div id={`wb-room-${key}`} className="wb-room-panel" role="group" aria-label={`${label} on the website`}>
          {details.fileIds.length > 0 ? (
            <ul className="wb-files" aria-label={`Photos of ${label}`}>
              {details.fileIds.map((id, index) => (
                <li key={id} className="wb-file">
                  <img src={fileUrl(id)} alt={`${label} photo ${index + 1}`} />
                  <div className="wb-file-info">
                    <span className="wb-file-name" title={nameOf(id)}>
                      {nameOf(id)}
                    </span>
                    {index === 0 && <span className="wb-label-hint">Main photo</span>}
                  </div>
                  <div className="wb-file-tools">
                    <button type="button" className="wb-file-tool" aria-label={`Move ${label} photo ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                      <Icon name="arrowUp" className="h-5 w-5" />
                    </button>
                    <button type="button" className="wb-file-tool" aria-label={`Move ${label} photo ${index + 1} down`} disabled={index === details.fileIds.length - 1} onClick={() => move(index, 1)}>
                      <Icon name="arrowDown" className="h-5 w-5" />
                    </button>
                    <button type="button" className="wb-file-tool wb-file-delete" aria-label={`Remove ${label} photo ${index + 1}`} onClick={() => set({ fileIds: details.fileIds.filter((other) => other !== id) })}>
                      <Icon name="trash" className="h-5 w-5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="wb-hint">No photos yet. Use Photos to add several at once (up to {WEBSITE_ROOM_PHOTOS_MAX}).</p>
          )}
          <p className="wb-hint">Filled in from the room type in CloudMyHotel. Changes here show on your website only; the room type in CloudMyHotel stays as it is. Empty a box to use the CloudMyHotel value again.</p>
          <div className="wb-grid">
            <TextField id={`wb-room-${key}-name`} label="Name on website" value={form.name} max={80} placeholder={room.name} onChange={(name) => edit({ name })} />
            <div className="wb-field">
              <label className="wb-label" htmlFor={`wb-room-${key}-rate`}>
                Rate per night
              </label>
              <input id={`wb-room-${key}-rate`} className="wb-input" inputMode="decimal" maxLength={13} placeholder={cloudRate} value={form.rate} onChange={(e) => edit({ rate: e.target.value.replace(/[^\d.]/g, '') })} />
            </div>
            <div className="wb-field">
              <label className="wb-label" htmlFor={`wb-room-${key}-old-rate`}>
                Old price (optional)
              </label>
              <input id={`wb-room-${key}-old-rate`} className="wb-input" inputMode="decimal" maxLength={13} aria-describedby={`wb-room-${key}-old-rate-hint`} value={form.oldRate} onChange={(e) => edit({ oldRate: e.target.value.replace(/[^\d.]/g, '') })} />
              <span id={`wb-room-${key}-old-rate-hint`} className="wb-counter">
                {form.oldRate && !(Number(form.oldRate) > Number(form.rate || cloudRate)) ? 'Not shown: it must be higher than the rate per night.' : 'Shown crossed out beside the rate.'}
              </span>
            </div>
            <div className="wb-field">
              <label className="wb-label" htmlFor={`wb-room-${key}-guests`}>
                Guests allowed
              </label>
              <input
                id={`wb-room-${key}-guests`}
                className="wb-input"
                type="number"
                min={1}
                max={50}
                placeholder={String(room.capacity)}
                value={form.capacity}
                onChange={(e) => edit({ capacity: e.target.value })}
              />
            </div>
            <TextField id={`wb-room-${key}-description`} label="Description" value={form.description} max={500} multiline wide placeholder={room.description ?? 'Sea view, king bed, balcony'} onChange={(description) => edit({ description })} />
          </div>
        </div>
      )}
    </div>
  );
}

// A list of photos (homepage banners, gallery), laid out like the reference builder (owner requests 2026-12-01): a dashed
// upload box with a + button (several photos at once), then one row per photo with its thumbnail, file name, Active
// (unticked: kept but not shown on the website), move up and down, and delete.
function PhotoListField(props: {
  kind: WebsiteFileKind;
  label: string;
  size: string;
  button: string;
  /** What one photo is called in button names ("banner", "photo"). */
  noun: string;
  inputId: string;
  testId: string;
  max: number;
  ids: string[];
  hidden: string[];
  nameOf: (id: string) => string;
  upload: (kind: WebsiteFileKind, file: File) => Promise<WebsiteFileView | null>;
  onChange: (ids: string[], hidden: string[]) => void;
}) {
  const { kind, label, size, button, noun, inputId, testId, max, ids, hidden, nameOf, upload, onChange } = props;
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const room = max - ids.length;
  const full = uploading || room <= 0;
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const alt = (index: number) => (kind === 'GALLERY' ? `Gallery photo ${index + 1}` : `${Noun} ${index + 1}`);
  const active = (index: number) => (kind === 'GALLERY' ? `gallery photo ${index + 1}` : `${noun} ${index + 1}`);
  // Swaps a photo with its neighbour (-1 earlier, +1 later).
  const move = (index: number, by: -1 | 1) => {
    const next = [...ids];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    onChange(next, hidden);
  };
  return (
    <div className="wb-field">
      <label className="wb-label" htmlFor={inputId}>
        {label} <span className="wb-label-hint">({size})</span>
      </label>
      <div className="wb-drop-row">
        <button type="button" className="wb-drop" onClick={() => input.current?.click()} disabled={full}>
          <Icon name="addPhoto" className="h-5 w-5" />
          {uploading ? 'Uploading…' : room <= 0 ? `At most ${max}` : button}
        </button>
        <button type="button" className="wb-drop-plus" aria-label={`Add ${noun}s`} onClick={() => input.current?.click()} disabled={full}>
          <Icon name="plus" className="h-6 w-6" />
        </button>
      </div>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png"
        multiple
        className="sr-only"
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])].slice(0, room);
          e.target.value = '';
          if (files.length === 0) return;
          setUploading(true);
          const added: string[] = [];
          for (const file of files) {
            const uploaded = await upload(kind, file);
            if (uploaded) added.push(uploaded.id);
          }
          setUploading(false);
          if (added.length > 0) onChange([...ids, ...added], hidden);
        }}
      />
      {ids.length > 0 && (
        <ul className="wb-files" data-testid={testId}>
          {ids.map((id, index) => {
            const on = !hidden.includes(id);
            return (
              <li key={id} className="wb-file">
                <img src={fileUrl(id)} alt={alt(index)} />
                <div className="wb-file-info">
                  <span className="wb-file-name" title={nameOf(id)}>
                    {nameOf(id)}
                  </span>
                  <label className="wb-file-active">
                    <input type="checkbox" checked={on} aria-label={`Active, ${active(index)}`} onChange={(e) => onChange(ids, e.target.checked ? hidden.filter((other) => other !== id) : [...hidden, id])} />
                    Active
                  </label>
                </div>
                <div className="wb-file-tools">
                  <button type="button" className="wb-file-tool" aria-label={`Move ${noun} ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                    <Icon name="arrowUp" className="h-5 w-5" />
                  </button>
                  <button type="button" className="wb-file-tool" aria-label={`Move ${noun} ${index + 1} down`} disabled={index === ids.length - 1} onClick={() => move(index, 1)}>
                    <Icon name="arrowDown" className="h-5 w-5" />
                  </button>
                  <button type="button" className="wb-file-tool wb-file-delete" aria-label={`Remove ${noun} ${index + 1}`} onClick={() => onChange(ids.filter((other) => other !== id), hidden.filter((other) => other !== id))}>
                    <Icon name="trash" className="h-5 w-5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Extra amenities typed by the Admin, shown as removable chips.
function CustomAmenities({ values, onChange }: { values: string[]; onChange: (values: string[]) => void }) {
  const [text, setText] = useState('');
  function add() {
    const value = text.trim();
    if (value && !values.includes(value) && values.length < 20) onChange([...values, value]);
    setText('');
  }
  return (
    <div className="wb-field" style={{ marginTop: 18 }}>
      <label className="wb-label" htmlFor="wb-custom-amenity">
        Add your own
      </label>
      <div style={{ display: 'flex', gap: 10 }}>
        <input
          id="wb-custom-amenity"
          className="wb-input"
          value={text}
          maxLength={60}
          placeholder="Rooftop café"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="wb-btn wb-btn-small wb-btn-dark" onClick={add}>
          <Icon name="plus" className="h-4 w-4" />
          Add
        </button>
      </div>
      {values.length > 0 && (
        <div className="wb-chips" style={{ marginTop: 8 }}>
          {values.map((value) => (
            <button key={value} type="button" className="wb-chip" aria-pressed="true" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((other) => other !== value))}>
              ✓ {value} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
