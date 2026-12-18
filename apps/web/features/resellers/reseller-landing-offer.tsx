'use client';
// Interactive parts of the reseller landing page (owner request 2026-12-10): the Reseller Commission / Reseller Packages
// tabs, the main features with their videos, and the Call and WhatsApp bar fixed at the bottom on phones. The phone number
// comes from the Super Admin's reseller pricing (public, read-only); the commission figures are the standard rates new
// coupons start with (20% of the first payment, 10% of each yearly renewal). No prices are shown on this page (owner
// request 2026-12-10 "dont display prices in reseller landing page"): packages ask visitors to contact the team.
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LANDING_FEATURES, RESELLER_BULK_PACKAGE_UNITS, RESELLER_DEFAULT_COMMISSION, type LandingFeatureVideo, type ResellerPricing, type TutorialLanguage, type VideoTutorialSummary } from '@hms/shared';
import { PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon, type IconName } from '@/components/ui/icons';
import { reveal } from './reveal';

const FIRST = Number(RESELLER_DEFAULT_COMMISSION.commissionValue);
const RENEWAL = Number(RESELLER_DEFAULT_COMMISSION.renewalCommissionValue);

// The public reseller pricing, fetched once per page load and shared by the parts below (null until set or on failure).
let pricingRequest: Promise<ResellerPricing | null> | null = null;
function loadPricing(): Promise<ResellerPricing | null> {
  pricingRequest ??= fetch('/api/v1/public/reseller-pricing', { cache: 'no-store' })
    .then((response) => (response.ok ? (response.json() as Promise<{ pricing: ResellerPricing | null }>) : { pricing: null }))
    .then((body) => body.pricing)
    .catch(() => {
      pricingRequest = null;
      return null;
    });
  return pricingRequest;
}

function useResellerPricing(): { pricing: ResellerPricing | null; loaded: boolean } {
  const [state, setState] = useState<{ pricing: ResellerPricing | null; loaded: boolean }>({ pricing: null, loaded: false });
  useEffect(() => {
    let live = true;
    void loadPricing().then((pricing) => live && setState({ pricing, loaded: true }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}

// "+91 98470 12345" → tel:+919847012345 and https://wa.me/919847012345.
function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}
function whatsAppHref(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

// The WhatsApp mark (simple-icons, CC0), as the Material icon set has none.
export function WhatsAppMark({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={className} fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

// ───────────── Tabs: Reseller Commission | Reseller Packages ─────────────

const TABS = [
  { id: 'commission', label: 'Reseller Commission', icon: 'percent' },
  { id: 'packages', label: 'Reseller Packages', icon: 'package' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type TabId = (typeof TABS)[number]['id'];

export function ResellerOfferTabs() {
  const { pricing, loaded } = useResellerPricing();
  const [tab, setTab] = useState<TabId>('commission');
  const base = useId();
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});

  // Arrow keys, Home, and End move between the tabs (WAI-ARIA tabs pattern).
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex((t) => t.id === tab);
    const next =
      event.key === 'ArrowRight' ? (index + 1) % TABS.length : event.key === 'ArrowLeft' ? (index - 1 + TABS.length) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    setTab(TABS[next]!.id);
    buttons.current[TABS[next]!.id]?.focus();
  }

  return (
    <section id="offer" aria-labelledby="offer-title" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div {...reveal()} className="mx-auto mb-8 max-w-2xl text-center">
          <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">What you earn</p>
          <h2 id="offer-title" className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
            Commission on every hotel, or buy in bulk
          </h2>
        </div>
        <div role="tablist" aria-label="Reseller offer" onKeyDown={onKeyDown} {...reveal(80)} className="mx-auto mb-8 flex w-full max-w-md rounded-2xl bg-slate-100 p-1.5">
          {TABS.map((t) => {
            const selected = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(element) => {
                  buttons.current[t.id] = element;
                }}
                type="button"
                role="tab"
                id={`${base}-${t.id}-tab`}
                aria-selected={selected}
                aria-controls={`${base}-${t.id}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(t.id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-0 px-3 py-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2d7d62]/50 sm:text-base ${
                  selected ? 'bg-[#2d7d62] text-white shadow-md' : 'bg-transparent text-slate-600 hover:text-[#2d7d62]'
                }`}
              >
                <Icon name={t.icon} className="h-5 w-5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <div role="tabpanel" id={`${base}-commission-panel`} aria-labelledby={`${base}-commission-tab`} hidden={tab !== 'commission'} tabIndex={0} className="focus-visible:outline-none">
          <CommissionPanel />
        </div>
        <div role="tabpanel" id={`${base}-packages-panel`} aria-labelledby={`${base}-packages-tab`} hidden={tab !== 'packages'} tabIndex={0} className="focus-visible:outline-none">
          <PackagesPanel pricing={pricing} loaded={loaded} />
        </div>
      </div>
    </section>
  );
}

function RateCard({ value, title, body, icon, tone, delay = 0, children }: { value: string; title: string; body: string; icon: IconName; tone: 'green' | 'amber'; delay?: number; children?: ReactNode }) {
  return (
    <div {...reveal(delay)} className={`relative overflow-hidden rounded-3xl p-7 ${tone === 'green' ? 'bg-[#2d7d62] text-white' : 'border border-amber-200 bg-amber-50 text-slate-900'}`}>
      <Icon name={icon} className={`absolute -right-4 -top-4 h-28 w-28 opacity-10 ${tone === 'green' ? 'text-white' : 'text-amber-600'}`} />
      <p className={`m-0 text-sm font-bold uppercase tracking-widest ${tone === 'green' ? 'text-teal-100' : 'text-amber-700'}`}>{title}</p>
      <p className="m-0 mt-2 text-6xl font-black leading-none" data-testid={`rate-${tone === 'green' ? 'first' : 'renewal'}`}>
        {value}
      </p>
      <p className={`m-0 mt-3 text-base leading-relaxed ${tone === 'green' ? 'text-teal-50/90' : 'text-slate-700'}`}>{body}</p>
      {children}
    </div>
  );
}

function CommissionPanel() {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-2">
        <RateCard value={`${FIRST}%`} title="First time" icon="percent" tone="green" body={`Of the first subscription payment of every hotel you bring to ${PRODUCT_NAME}.`} />
        <RateCard value={`${RENEWAL}%`} title="Yearly renewal" icon="renew" tone="amber" delay={120} body="Of every yearly renewal payment, for as long as the hotel stays with CloudMyHotel." />
      </div>
      <p className="m-0 text-center text-sm text-slate-500">Standard rates. The exact rates for your referrals are the ones on your coupon, fixed when the hotel is linked to you.</p>
    </div>
  );
}

function PackagesPanel({ pricing, loaded }: { pricing: ResellerPricing | null; loaded: boolean }) {
  const phone = pricing?.contactPhone ?? null;
  return (
    <div className="flex flex-col gap-5">
      <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4" aria-busy={!loaded}>
        {RESELLER_BULK_PACKAGE_UNITS.map((units, index) => {
          const featured = index === 2;
          return (
            <li
              key={units}
              data-testid={`package-${units}`}
              {...reveal(index * 90)}
              className={`relative flex flex-col rounded-3xl border p-6 hover:-translate-y-1 hover:shadow-lg ${featured ? 'border-[#2d7d62] bg-emerald-50/60 shadow-lg shadow-emerald-900/5' : 'border-slate-200 bg-white'}`}
            >
              <p className="m-0 flex items-baseline gap-2">
                <span className="text-5xl font-black text-slate-900">{units}</span>
                <span className="text-base font-bold text-slate-500">units</span>
              </p>
              <p className="m-0 mt-1 text-sm text-slate-500">{units} hotel locations · 1 year each</p>
              <div className="mt-5 flex-1">
                <p className="m-0 text-lg font-bold text-slate-700" data-testid={`package-${units}-price`}>
                  {loaded ? 'Contact us for price' : '…'}
                </p>
              </div>
              {phone ? (
                <a
                  href={whatsAppHref(phone, `Hello ${PRODUCT_NAME}, I am interested in the ${units}-unit reseller package.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`mt-5 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold no-underline transition-colors ${
                    featured ? 'bg-[#2d7d62] text-white hover:bg-[#236350]' : 'border border-slate-300 text-slate-800 hover:border-[#2d7d62] hover:text-[#2d7d62]'
                  }`}
                >
                  <WhatsAppMark className="h-4 w-4" />
                  Enquire
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="m-0 text-center text-sm text-slate-500">One unit is one hotel location&apos;s {PRODUCT_NAME} subscription for one year. Buy a package and set up your hotels with the {PRODUCT_NAME} team.</p>
    </div>
  );
}

// ───────────── Main features with their videos (owner request 2026-12-10) ─────────────
// "third section like this click on one box display video in this section show main features of this web and their
// video", then "based on these add videos for that": the six main features as numbered boxes in two columns; clicking
// one opens a full-width panel under its row with the feature's video and its points. Each feature plays the Help Center
// tutorial the Super Admin chose for it (by default a matching tutorial); a feature without one shows its points only.

interface FeatureItem {
  id: string;
  title: string;
  /** Seconds, when known. */
  duration: number | null;
  points: readonly string[];
  video: { url: string; subtitleUrl: string | null; language: TutorialLanguage } | null;
  poster: string | null;
}

// A feature with its tutorial's video: English when there is an English version, otherwise its first language.
function toFeature(feature: (typeof LANDING_FEATURES)[number], tutorial: VideoTutorialSummary | undefined): FeatureItem {
  const version = tutorial?.languages.find((v) => v.language === 'en') ?? tutorial?.languages[0] ?? null;
  return {
    id: feature.key,
    title: feature.title,
    duration: version?.videoUrl ? (version.durationSeconds ?? null) : null,
    points: feature.points,
    video: version?.videoUrl ? { url: version.videoUrl, subtitleUrl: version.subtitleUrl, language: version.language } : null,
    poster: tutorial?.thumbnailUrl ?? null,
  };
}

const FEATURES_WITHOUT_VIDEOS = LANDING_FEATURES.map((feature) => toFeature(feature, undefined));

// 278 → "4:38 min".
function minutes(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min`;
}

// Two columns from the md breakpoint (the panel opens under the whole row), one below it.
function useColumns(): number {
  const [columns, setColumns] = useState(2);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const update = () => setColumns(query.matches ? 2 : 1);
    const frame = requestAnimationFrame(update);
    query.addEventListener('change', update);
    return () => {
      cancelAnimationFrame(frame);
      query.removeEventListener('change', update);
    };
  }, []);
  return columns;
}

function NumberBadge({ n, large = false }: { n: number; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2d7d62] to-emerald-400 font-bold text-white shadow-sm ${large ? 'h-11 w-11 text-lg' : 'h-10 w-10 text-base'}`}
    >
      {n}
    </span>
  );
}

export function ResellerFeatureVideos() {
  const [items, setItems] = useState<FeatureItem[] | null>(null);
  // All boxes start closed (owner request 2026-12-10 "default close all box").
  const [open, setOpen] = useState<string | null>(null);
  const columns = useColumns();
  const base = useId();

  useEffect(() => {
    let live = true;
    fetch('/api/v1/public/feature-videos', { cache: 'no-store' })
      .then((response) => (response.ok ? (response.json() as Promise<LandingFeatureVideo[]>) : []))
      .catch(() => [] as LandingFeatureVideo[])
      .then((list) => {
        if (!live) return;
        setItems(LANDING_FEATURES.map((feature) => toFeature(feature, list.find((entry) => entry.feature === feature.key)?.tutorial)));
      });
    return () => {
      live = false;
    };
  }, []);

  const shown = items ?? FEATURES_WITHOUT_VIDEOS;
  const withVideos = shown.some((item) => item.video);
  const openIndex = shown.findIndex((item) => item.id === open);
  // The panel follows the last box of the open box's row.
  const panelAfter = openIndex < 0 ? -1 : Math.min(shown.length - 1, Math.floor(openIndex / columns) * columns + columns - 1);

  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-20 bg-[#f7fbf9] py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div {...reveal()} className="mx-auto mb-10 max-w-2xl text-center">
          <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">What you sell</p>
          <h2 id="features-title" className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
            {withVideos ? `See ${PRODUCT_NAME} in action` : `The main features of ${PRODUCT_NAME}`}
          </h2>
          <p className="m-0 mt-3 text-base text-slate-600">{withVideos ? 'Open a feature to watch its short video and see what it covers.' : 'Open a feature to see what it covers.'}</p>
        </div>
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2" aria-busy={items === null} data-testid="feature-list">
          {shown.map((item, index) => {
            const expanded = item.id === open;
            const panelId = `${base}-panel`;
            return (
              <Fragment key={item.id}>
                <li {...reveal((index % 2) * 90)}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={expanded ? panelId : undefined}
                    onClick={() => setOpen(expanded ? null : item.id)}
                    data-testid="feature-box"
                    className={`flex w-full items-center gap-4 rounded-2xl border bg-white px-5 py-4 text-left transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200 ${
                      expanded ? 'border-[#2d7d62] shadow-[0_10px_30px_-12px_rgba(45,125,98,0.45)]' : 'border-slate-200 hover:border-emerald-300 hover:shadow-sm'
                    }`}
                  >
                    <NumberBadge n={index + 1} />
                    <span className="flex-1 text-base font-bold text-slate-900 sm:text-lg">{item.title}</span>
                    {item.duration !== null && <span className="shrink-0 text-sm text-amber-700 tabular-nums">{minutes(item.duration)}</span>}
                    <Icon name="chevronDown" className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                </li>
                {index === panelAfter && openIndex >= 0 && <FeaturePanel key={`panel-${shown[openIndex]!.id}`} id={panelId} item={shown[openIndex]!} n={openIndex + 1} />}
              </Fragment>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function FeaturePanel({ id, item, n }: { id: string; item: FeatureItem; n: number }) {
  return (
    <li id={id} role="region" aria-label={item.title} data-testid="feature-panel" className="rounded-2xl border border-[#2d7d62] bg-white p-5 sm:p-7 md:col-span-2">
      <div className="flex items-center gap-4">
        <NumberBadge n={n} large />
        <h3 className="m-0 flex-1 text-xl font-bold text-slate-900">{item.title}</h3>
        {item.duration !== null && <span className="shrink-0 text-sm text-amber-700 tabular-nums">{minutes(item.duration)}</span>}
      </div>
      <div className={`mt-5 grid gap-6 ${item.video ? 'lg:grid-cols-[1.5fr_1fr]' : ''}`}>
        {item.video && (
          // Plays only when asked; the subtitles in the video's own language when there are any.
          <video controls preload="metadata" playsInline poster={item.poster ?? undefined} className="aspect-video w-full rounded-xl bg-slate-900" data-testid="feature-video" src={item.video.url}>
            {item.video.subtitleUrl && <track kind="subtitles" src={item.video.subtitleUrl} srcLang={item.video.language} label={item.video.language === 'ml' ? 'മലയാളം' : 'English'} default />}
          </video>
        )}
        {item.points.length > 0 && (
          <ul className="m-0 flex list-disc flex-col gap-2.5 ps-12 text-base text-[#1f5c48] marker:text-[#2d7d62] lg:ps-8">
            {item.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

// ───────────── Call and WhatsApp bar on phones ─────────────

// Fixed to the bottom of the screen below the md breakpoint: Call on the left, WhatsApp on the right. Shown only once the
// Super Admin has set the contact phone; a spacer of the same height keeps the page end readable above it. Used on the
// reseller landing page and on the hotel landing page /home (owner request 2026-12-10 "on mobile view add these two at
// bottom fixed"), each with its own WhatsApp greeting.
export function ResellerMobileContact({ message = `Hello ${PRODUCT_NAME}, I would like to know about the reseller programme.` }: { message?: string }) {
  const { pricing } = useResellerPricing();
  const phone = pricing?.contactPhone;
  if (!phone) return null;
  return (
    <>
      <div aria-hidden="true" className="h-[54px] md:hidden" />
      <nav aria-label="Contact the CloudMyHotel team" data-testid="mobile-contact" className="fixed inset-x-0 bottom-0 z-40 flex shadow-[0_-4px_20px_rgba(0,0,0,0.07)] md:hidden">
        <a href={telHref(phone)} className="flex flex-1 items-center justify-center gap-2 bg-white px-2 py-[15px] text-[15px] font-bold text-slate-900 no-underline">
          <Icon name="phone" filled className="h-5 w-5" />
          Call Now
        </a>
        <a
          href={whatsAppHref(phone, message)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-1 items-center justify-center gap-2 bg-[#25d366] px-2 py-[15px] text-[15px] font-bold text-white no-underline"
        >
          <WhatsAppMark className="h-5 w-5" />
          WhatsApp
        </a>
      </nav>
    </>
  );
}
