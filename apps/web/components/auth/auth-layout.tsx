// Sign-in page layout shared by the role selection, the three role logins, and the Super Admin login. It reproduces the
// reference app's login page (values read from its published login component): no app header, footer, or sidebar; a
// slate-100 page; one white card (88vw up to 1024px, 64vh up to 600px, 36px radius, deep soft shadow) split into a teal brand
// panel (left half, wide screens only) and a centred 448px form column. The "theme-auth" scope makes brand-* teal.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon } from '@/components/ui/icons';
import { T } from '@/lib/i18n/language-scope';
import { BrandSlogan } from './brand-slogan';

// Plain text is shown in the language on screen (owner request 2026-12-08); pages without a language stay English.
const shown = (text: ReactNode) => (typeof text === 'string' ? <T>{text}</T> : text);

// The brand panel (reference: p-12, 48px logo tile, 48px black headline with an amber → yellow gradient on the key
// words, teal-200 paragraph, uppercase copyright line) on plain #2d7d62, the login background (owner request
// 2026-11-19 "change login page background to #2d7d62"; it was a teal-900 → slate-900 gradient with texture and glows).
function BrandPanel({ footnote, homeHref }: { footnote: ReactNode; homeHref: string }) {
  return (
    <aside className="relative z-10 hidden w-1/2 shrink-0 flex-col justify-between overflow-hidden bg-(--login-background) p-10 lg:flex">
      <Link href={homeHref} aria-label={`${PRODUCT_NAME} home`} className="z-10 flex w-fit items-center gap-3 no-underline">
        <CloudInnLogo inverted className="h-12 w-12 rounded-2xl! border border-white/20 p-1.5 shadow-xl" />
        <CloudInnWordmark inverted className="text-2xl" />
      </Link>
      <div className="relative z-10">
        <p className="m-0 mb-5 text-4xl font-black leading-tight text-white">
          <BrandSlogan />
        </p>
        <p className="m-0 max-w-md text-base leading-relaxed text-teal-200/80">
          <T>Rooms, locations, and your team in one secure workspace, so every shift starts with the right information.</T>
        </p>
      </div>
      <div className="z-10 space-y-3">
        <p className="m-0 inline-flex items-center gap-2 text-sm font-bold text-teal-100">
          <Icon name="shield" className="h-5 w-5" />
          {shown(footnote)}
        </p>
        <p className="m-0 text-[10px] font-bold uppercase tracking-widest text-white/60">
          © {PRODUCT_NAME} · <T>Hotel operations platform. Authorised staff only.</T>
        </p>
      </div>
    </aside>
  );
}

// Props: the panel footnote (for example "Signing in as Admin"), where the logo links to (the page's own sign-in entry, so
// business and Super Admin sign-in never link to each other), and the form column content.
export interface AuthLayoutProps {
  footnote: ReactNode;
  homeHref?: string;
  /** False: no green brand panel, a narrower single-column card with the logo on top (the subscription page, owner
   *  request 2026-12-07 "expired popup remove leftside green section"). */
  brandPanel?: boolean;
  /** Without the brand panel: the card's maximum width class (default max-w-2xl; the reseller referral form is wider,
   *  owner request 2026-12-07 "box width increase"). */
  cardWidth?: string;
  /** Page background around the card (default slate-100; the reseller pages use the brand green, owner request 2026-12-07
   *  "box outer background changed to modern theme green"). */
  pageBackground?: string;
  children: ReactNode;
}

// Renders the full sign-in page around the form column content.
export function AuthLayout({ footnote, homeHref = '/login', brandPanel = true, cardWidth = 'max-w-2xl', pageBackground = 'bg-slate-100', children }: AuthLayoutProps) {
  return (
    // light-surface: the sign-in pages stay light on a phone set to dark (dark styles made the logo white on white).
    // Without the brand panel (reseller pages), a phone shows the card full width and full height, with no margin or
    // rounded corners around it (owner request 2026-12-09 "on mobile view box full width").
    <div className={`theme-auth light-surface flex min-h-screen w-full items-center justify-center font-sans lg:px-4 lg:py-8 ${brandPanel ? 'p-4' : 'p-0 sm:p-4'} ${pageBackground}`}>
      {/* Smaller card (owner request 2026-11-24 "reduce width and height of outer box"): up to 1024px wide (was 1280px).
          The card grows with the form (at least 520px tall on large screens), so the form never gets its own scrollbar
          (owner request 2026-11-27 "remove scroll", after Remember me and error messages made it taller). */}
      <div
        className={`relative flex w-full flex-col overflow-hidden bg-white shadow-[0_50px_100px_-20px_rgba(0,0,0,0.15)] lg:rounded-[36px] ${brandPanel ? 'max-w-5xl rounded-3xl lg:min-h-[520px] lg:w-[88vw] lg:flex-row' : `min-h-screen rounded-none sm:min-h-0 sm:rounded-3xl ${cardWidth}`}`}
      >
        {brandPanel && <BrandPanel footnote={footnote} homeHref={homeHref} />}
        {/* Without the panel (subscription page): a smaller card with less padding (owner request 2026-12-07 "reduce box
            size and spacing"), then wider (owner request 2026-12-07 "box width increase", later max-w-3xl after "reduce box width"). */}
        <div className={`flex flex-1 flex-col items-center ${brandPanel ? 'px-6 py-10 sm:px-10' : 'px-5 py-6 sm:px-7'}`}>
          <div className={`my-auto flex w-full flex-col ${brandPanel ? 'max-w-md' : ''}`}>
            {/* Small screens: the brand panel is hidden, so the logo sits above the form (reference: centred logo). */}
            <Link href={homeHref} aria-label={`${PRODUCT_NAME} home`} className={`flex flex-col items-center no-underline ${brandPanel ? 'mb-8 gap-3 lg:hidden' : 'mb-4 gap-2'}`}>
              <CloudInnLogo inverted className={`rounded-2xl! border border-slate-100 p-1.5 ${brandPanel ? 'h-14 w-14 shadow-2xl shadow-teal-600/30' : 'h-10 w-10 shadow-lg shadow-teal-600/20'}`} />
              <CloudInnWordmark className={brandPanel ? 'text-2xl' : 'text-xl'} />
            </Link>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

// Top-of-column link (reference: centred, 14px bold teal-700 with icons).
export function AuthTopLink({ href, icon, children }: { href: string; icon: 'arrowLeft' | 'arrowRight' | 'shield'; children: ReactNode }) {
  return (
    <div className="mb-3 w-full text-center">
      <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-bold text-teal-700 no-underline hover:text-teal-900 hover:underline">
        <Icon name={icon} className={`h-[18px] w-[18px] ${icon === 'shield' ? '' : 'rtl:rotate-180'}`} />
        {shown(children)}
      </Link>
    </div>
  );
}

// Heading block (reference: 24/30px black slate-900 title and a short slate-500 line).
export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-4">
      <h1 className="m-0 mb-1 text-2xl font-black text-slate-900 sm:text-3xl">{shown(title)}</h1>
      {subtitle && <p className="m-0 text-sm text-slate-500">{shown(subtitle)}</p>}
    </div>
  );
}

// Bottom line under the form (reference: centred 14px medium slate-400 text with a bold teal link).
export function AuthFootnote({ text, linkLabel, href }: { text: string; linkLabel?: string; href?: string }) {
  return (
    <p className="m-0 mt-4 text-center text-sm font-medium text-slate-400">
      {shown(text)}
      {linkLabel && href && (
        <Link href={href} className="ms-1 font-bold text-teal-700 no-underline hover:underline">
          {shown(linkLabel)}
        </Link>
      )}
    </p>
  );
}

// "OR" divider (reference: hairlines with a 10px bold uppercase widely-tracked label).
export function AuthDivider({ label = 'or' }: { label?: string }) {
  return (
    <div className="my-5 flex items-center gap-3">
      <span className="h-px flex-1 bg-slate-200" />
      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{shown(label)}</span>
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  );
}
