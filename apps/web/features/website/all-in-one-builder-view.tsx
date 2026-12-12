'use client';
// All-in-One QR builder (/all-in-one; owner requests 2026-12-10: "all in one Qr (all.bloomaxresidency.com) like our
// website creation", then "create this page like we did on create website adding links and preview after publishing
// link generate"). Built like Create Website: numbered sections on the left (details and logo, address, contact buttons,
// social pages, extra links, UPI payment, Save contact), the live preview on the right, and Save Draft / Publish. Once
// published, the page's link and its QR code (to download and print) appear at the top.
/* eslint-disable @next/next/no-img-element -- the business's own uploaded logo, served by the API with its own checks */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ALL_IN_ONE_CUSTOM_LINKS_MAX,
  ALL_IN_ONE_SOCIAL_KEYS,
  ALL_IN_ONE_SOCIAL_LABELS,
  UPI_ID_PATTERN,
  resolveAllInOne,
  slugifyHotelName,
  type AllInOneContent,
  type AllInOneView,
} from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { PhoneInput } from '@/components/ui/phone-input';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { AllInOnePage } from './all-in-one';
import { QrCode } from './qr-code';
import { siteFont } from './site-font';
import './website-builder.css';

const fileUrl = (id: string) => `/api/v1/all-in-one/files/${id}`;

// Loads the page, then shows the builder (the website permission: Admins only).
export function AllInOneBuilderView() {
  const { can } = useBusinessSession();
  const allowed = can('website.manage');
  const { data, error, loading, reload } = useApiQuery<AllInOneView>(allowed ? '/all-in-one' : null);
  if (!allowed) return <p className="ui-card p-5 text-sm text-slate-600">Only a business Admin can create and publish the All-in-One QR page.</p>;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <LoadingState />;
  return <Builder initial={data} />;
}

function Builder({ initial }: { initial: AllInOneView }) {
  const notify = useNotify();
  const [view, setView] = useState(initial);
  const [content, setContent] = useState<AllInOneContent>(initial.content);
  const [slugInput, setSlugInput] = useState(initial.slug);
  const [slugEdited, setSlugEdited] = useState(false);
  const [dirty, setDirty] = useState(!initial.exists);
  const [busy, setBusy] = useState<'save' | 'publish' | 'unpublish' | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fileNames, setFileNames] = useState<Record<string, string | null>>(() => Object.fromEntries(initial.files.map((file) => [file.id, file.name])));
  const topRef = useRef<HTMLDivElement>(null);
  // "https://…/" before the address, and "/go" after it.
  const base = view.url.slice(0, view.url.length - view.slug.length - '/go'.length);
  const slug = view.exists || slugEdited ? slugInput : view.slug || slugifyHotelName(content.hotelName);
  const url = `${base}${slug}/go`;

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function update(patch: Partial<AllInOneContent>) {
    setContent((current) => ({ ...current, ...patch }));
    setDirty(true);
  }

  // The page as visitors will see it with the current (unsaved) details.
  const page = useMemo(() => resolveAllInOne(content, { slug, url, fileUrl, contactCardUrl: '#save-contact' }), [content, slug, url]);

  async function save(quiet = false): Promise<boolean> {
    setBusy('save');
    setErrors([]);
    try {
      const saved = await apiRequest<AllInOneView>('PUT', '/all-in-one', { body: { content, ...(slugEdited && slug !== view.slug ? { slug } : {}) } });
      setView(saved);
      setContent(saved.content);
      setSlugInput(saved.slug);
      setSlugEdited(false);
      setDirty(false);
      if (!quiet) notify('Draft saved. Publish the page to show the changes to guests.');
      return true;
    } catch (error) {
      setErrors(errorMessages(error));
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if ((dirty || !view.exists) && !(await save(true))) return;
    setBusy('publish');
    setErrors([]);
    try {
      setView(await apiRequest<AllInOneView>('POST', '/all-in-one/publish'));
      notify('All-in-One page published. Your link and QR code are ready.');
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(null);
    }
  }

  async function uploadLogo(file: File): Promise<string | null> {
    if (!view.exists && !(await save(true))) return null;
    const form = new FormData();
    form.append('image', file);
    try {
      const uploaded = await apiUpload<AllInOneView['files'][number]>('/all-in-one/files', form);
      setFileNames((names) => ({ ...names, [uploaded.id]: uploaded.name ?? file.name }));
      return uploaded.id;
    } catch (error) {
      setErrors(errorMessages(error));
      return null;
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(view.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The link stays on screen to copy by hand.
    }
  }

  const published = view.status === 'PUBLISHED';
  const upiInvalid = content.upiId !== '' && !UPI_ID_PATTERN.test(content.upiId);
  const links = content.customLinks;
  const setLink = (index: number, patch: Partial<AllInOneContent['customLinks'][number]>) => update({ customLinks: links.map((link, i) => (i === index ? { ...link, ...patch } : link)) });

  return (
    <div className={`wb ${siteFont.className}`} ref={topRef} data-testid="all-in-one-builder">
      <header className="wb-head">
        <div>
          <span className="wb-eyebrow">Hotel Marketing</span>
          <h1 className="wb-title">
            All-in-One QR
            <span className={`wb-status ${published ? 'wb-status-published' : 'wb-status-draft'}`} data-testid="all-in-one-status">
              {published ? 'Published' : 'Draft'}
            </span>
          </h1>
          <p className="wb-subtitle">One page with every way to reach your hotel. Add your links, check the preview, then publish to get the link and its QR code to print for reception, rooms, and tables.</p>
        </div>
        <div className="wb-actions">
          <button type="button" className="wb-btn" onClick={() => void save()} disabled={busy !== null}>
            {busy === 'save' ? 'Saving…' : 'Save Draft'}
          </button>
          <button type="button" className="wb-btn wb-btn-primary" onClick={() => void publish()} disabled={busy !== null}>
            {busy === 'publish' ? 'Publishing…' : published ? 'Publish Changes' : 'Publish Page'}
          </button>
        </div>
      </header>

      {published && (
        <section className="wb-published" aria-labelledby="aio-published-title" data-testid="all-in-one-published">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
            <QrCode text={view.url} label={`QR code of ${view.url}`} size={132} downloadName={`${view.slug}-all-in-one-qr.png`} downloadLabel="Download QR code" testId="all-in-one-qr" />
            <div style={{ minWidth: 0 }}>
              <h2 id="aio-published-title">✓ All-in-One Page Published</h2>
              <a className="wb-url" href={`/${view.slug}/go`} target="_blank" rel="noopener noreferrer" data-testid="all-in-one-url" style={{ wordBreak: 'break-all' }}>
                {view.url}
              </a>
              <p className="wb-note">Print the QR code and place it where guests can scan it with their phone camera.</p>
              {(dirty || view.hasUnpublishedChanges) && <p className="wb-note">You have changes that guests do not see yet. Publish again to show them.</p>}
            </div>
          </div>
          <div className="wb-actions">
            <a className="wb-btn wb-btn-small wb-btn-primary" href={`/${view.slug}/go`} target="_blank" rel="noopener noreferrer">
              View Page
            </a>
            <button type="button" className="wb-btn wb-btn-small" onClick={() => void copyLink()}>
              {copied ? 'Link copied' : 'Copy Link'}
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
          <Section number={1} title="Hotel Details" hint="The name, line, and logo at the top of the page.">
            <div className="wb-grid">
              <TextField id="aio-name" label="Hotel name" value={content.hotelName} max={160} onChange={(hotelName) => update({ hotelName })} />
              <TextField id="aio-tagline" label="Tagline" value={content.tagline} max={160} placeholder="Luxury stay in the heart of the city" onChange={(tagline) => update({ tagline })} />
              <div className="wb-grid wb-grid-2">
                <TextField id="aio-address" label="Address" value={content.address} max={500} onChange={(address) => update({ address })} />
                <TextField id="aio-city" label="City" value={content.city} max={80} onChange={(city) => update({ city })} />
              </div>
              <LogoField fileId={content.logoFileId} name={content.logoFileId ? (fileNames[content.logoFileId] ?? 'Logo') : ''} upload={uploadLogo} onChange={(logoFileId) => update({ logoFileId })} />
              <div className="wb-field">
                <label className="wb-label" htmlFor="aio-color">
                  Page colour
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input id="aio-color" type="color" value={content.themeColor} onChange={(e) => update({ themeColor: e.target.value })} style={{ width: 48, height: 36, border: 0, background: 'none', padding: 0 }} />
                  <span className="wb-counter">{content.themeColor}</span>
                </div>
              </div>
            </div>
          </Section>

          <Section number={2} title="Page Address" hint="Your page's link. It ends with /go, like your website address.">
            <div className="wb-field">
              <label className="wb-label" htmlFor="aio-slug">
                Address
              </label>
              <div className="wb-slug">
                <span>{base.replace(/^https?:\/\//, '')}</span>
                <input
                  id="aio-slug"
                  className="wb-input"
                  value={slug}
                  maxLength={50}
                  onChange={(e) => {
                    setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                    setSlugEdited(true);
                    setDirty(true);
                  }}
                />
                <span>/go</span>
              </div>
              <span className="wb-counter">The link starts working when you publish.</span>
            </div>
          </Section>

          <Section number={3} title="Contact Buttons" hint="Each filled-in field becomes a button: Call, WhatsApp, Directions, Google Review, Website, and Email. Leave any empty to hide it.">
            <div className="wb-grid wb-grid-2">
              <PhoneField id="aio-phone" label="Phone (Call)" value={content.phone} onChange={(phone) => update({ phone })} />
              <PhoneField id="aio-whatsapp" label="WhatsApp" value={content.whatsapp} onChange={(whatsapp) => update({ whatsapp })} />
              <TextField id="aio-maps" label="Google Maps link (Directions)" value={content.mapsUrl} max={500} placeholder="https://maps.app.goo.gl/…" onChange={(mapsUrl) => update({ mapsUrl })} />
              <TextField id="aio-review" label="Google review link" value={content.googleReview} max={500} placeholder="https://g.page/r/your-hotel/review" onChange={(googleReview) => update({ googleReview })} />
              <TextField id="aio-website" label="Website link" value={content.websiteUrl} max={500} placeholder="https://" onChange={(websiteUrl) => update({ websiteUrl })} />
              <TextField id="aio-email" label="Email" value={content.email} max={254} placeholder="stay@yourhotel.com" onChange={(email) => update({ email })} />
            </div>
          </Section>

          <Section number={4} title="Social Media" hint="Full links starting with https://. Leave any empty.">
            <div className="wb-grid wb-grid-2">
              {ALL_IN_ONE_SOCIAL_KEYS.map((key) => (
                <TextField key={key} id={`aio-social-${key}`} label={ALL_IN_ONE_SOCIAL_LABELS[key]} value={content.social[key]} max={500} placeholder="https://" onChange={(value) => update({ social: { ...content.social, [key]: value } })} />
              ))}
            </div>
          </Section>

          <Section number={5} title="More Links" hint={`Your own links as buttons: a food menu, an offer, a booking site, a brochure… (up to ${ALL_IN_ONE_CUSTOM_LINKS_MAX}).`}>
            <div className="wb-grid" data-testid="aio-custom-links">
              {links.map((link, index) => (
                <div key={index} className="wb-grid wb-grid-2" style={{ alignItems: 'end' }}>
                  <TextField id={`aio-link-label-${index}`} label={`Link ${index + 1} name`} value={link.label} max={40} placeholder="Food Menu" onChange={(label) => setLink(index, { label })} />
                  <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
                    <div style={{ flex: 1 }}>
                      <TextField id={`aio-link-url-${index}`} label={`Link ${index + 1} address`} value={link.url} max={500} placeholder="https://" onChange={(url) => setLink(index, { url })} />
                    </div>
                    <button type="button" className="wb-file-tool wb-file-delete" aria-label={`Remove link ${index + 1}`} onClick={() => update({ customLinks: links.filter((_, i) => i !== index) })}>
                      <Icon name="trash" className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              ))}
              <div>
                <button type="button" className="wb-btn wb-btn-small" disabled={links.length >= ALL_IN_ONE_CUSTOM_LINKS_MAX} onClick={() => update({ customLinks: [...links, { label: '', url: '' }] })}>
                  + Add Link
                </button>
              </div>
            </div>
          </Section>

          <Section number={6} title="UPI Payment" hint="Guests pay from the page with any UPI app, or scan its payment QR code. Leave empty to hide payment.">
            <div className="wb-field">
              <label className="wb-label" htmlFor="aio-upi">
                UPI ID
              </label>
              <input id="aio-upi" className="wb-input" value={content.upiId} maxLength={255} placeholder="yourhotel@okaxis" aria-invalid={upiInvalid} aria-describedby="aio-upi-hint" onChange={(e) => update({ upiId: e.target.value.trim() })} />
              <span id="aio-upi-hint" className="wb-counter">
                {upiInvalid ? 'Enter the UPI ID as name@bank, for example yourhotel@okaxis.' : 'For example yourhotel@okaxis, as shown in your UPI app.'}
              </span>
            </div>
          </Section>

          <Section number={7} title="Save Contact" hint="A button that saves your hotel to the guest's phone contacts (name, phone, WhatsApp, email, address).">
            <label className="wb-switch-row">
              <span>Show &ldquo;Save contact&rdquo;</span>
              <input type="checkbox" className="wb-switch" checked={content.saveContact} onChange={(e) => update({ saveContact: e.target.checked })} />
            </label>
          </Section>
        </div>

        <aside className="wb-aside" aria-label="Live preview">
          <div className="wb-preview">
            <div className="wb-preview-bar">
              <span>Live preview</span>
            </div>
            <div className="wb-preview-scroll" data-testid="all-in-one-preview">
              <AllInOnePage page={page} embedded />
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmUnpublish}
        title="Unpublish the All-in-One page?"
        description="Guests who scan your QR code will no longer see the page. Your details stay here, and you can publish again at any time; the link and QR code stay the same."
        confirmLabel="Unpublish"
        tone="danger"
        onClose={() => setConfirmUnpublish(false)}
        onConfirm={async () => {
          setBusy('unpublish');
          try {
            setView(await apiRequest<AllInOneView>('POST', '/all-in-one/unpublish'));
            notify('All-in-One page unpublished.');
          } finally {
            setBusy(null);
          }
        }}
      />
    </div>
  );
}

function Section({ number, title, hint, children }: { number: number; title: string; hint: string; children: ReactNode }) {
  const id = `aio-section-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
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

function TextField({ id, label, value, max, placeholder, onChange }: { id: string; label: string; value: string; max: number; placeholder?: string; onChange: (value: string) => void }) {
  return (
    <div className="wb-field">
      <label className="wb-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="wb-input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function PhoneField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="wb-field">
      <label className="wb-label" htmlFor={id}>
        {label}
      </label>
      <PhoneInput id={id} className="wb-input" maxLength={24} value={value} onChange={onChange} />
    </div>
  );
}

// The logo: a dashed upload box (choosing again replaces it), then its row with the thumbnail, file name, and remove.
function LogoField({ fileId, name, upload, onChange }: { fileId: string | null; name: string; upload: (file: File) => Promise<string | null>; onChange: (id: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  return (
    <div className="wb-field">
      <label className="wb-label" htmlFor="aio-logo">
        Logo <span className="wb-label-hint">(square, 400px X 400px)</span>
      </label>
      <button type="button" className="wb-drop" onClick={() => input.current?.click()} disabled={uploading}>
        <Icon name="addPhoto" className="h-5 w-5" />
        {uploading ? 'Uploading…' : `${fileId ? 'Change' : 'Upload'} Logo`}
      </button>
      <input
        ref={input}
        id="aio-logo"
        type="file"
        accept="image/jpeg,image/png"
        className="sr-only"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setUploading(true);
          const id = await upload(file);
          setUploading(false);
          if (id) onChange(id);
        }}
      />
      {fileId && (
        <ul className="wb-files">
          <li className="wb-file">
            <img src={fileUrl(fileId)} alt="Logo" />
            <div className="wb-file-info">
              <span className="wb-file-name">{name}</span>
            </div>
            <div className="wb-file-tools">
              <button type="button" className="wb-file-tool wb-file-delete" aria-label="Remove logo" onClick={() => onChange(null)}>
                <Icon name="trash" className="h-5 w-5" />
              </button>
            </div>
          </li>
        </ul>
      )}
    </div>
  );
}
