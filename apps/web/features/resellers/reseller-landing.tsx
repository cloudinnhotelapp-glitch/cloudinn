// Public landing page for resellers (/reseller, owner request 2026-12-07): what the CloudMyHotel reseller programme is, how a
// referral turns into commission, what resellers get (wallet, withdrawals, tracking), what they sell (CloudMyHotel's own
// features), and questions and answers, with links to the referral form and the reseller login.
// Owner request 2026-12-10: a two-column banner (text and one button on the left, a phone on the right, on a light tint),
// then tabs for the reseller commission (20% first time, 10% yearly renewals: the standard rates new coupons start with)
// and the bulk packages of 5, 10, 20, and 50 units, the main features with their videos, and Call and WhatsApp buttons fixed at the
// bottom on phones (reseller-landing-offer.tsx).
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon, type IconName } from '@/components/ui/icons';
import { RequestDemoSection } from '@/features/demo/request-demo';
import { ResellerFeatureVideos, ResellerMobileContact, ResellerOfferTabs } from './reseller-landing-offer';
import { reveal } from './reveal';
import { ScrollReveal } from './scroll-reveal';

const REGISTER = '/reseller/register';
const LOGIN = '/reseller/login';

// The two main buttons.
function PrimaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-900 no-underline shadow-lg shadow-amber-500/20 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/50"
    >
      {children}
    </Link>
  );
}

function SecondaryLink({ href, children, dark = false }: { href: string; children: ReactNode; dark?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border px-6 py-3 text-base font-bold no-underline transition-colors focus-visible:outline-none focus-visible:ring-4 ${
        dark ? 'border-white/30 text-white hover:bg-white/10 focus-visible:ring-white/30' : 'border-slate-300 text-slate-800 hover:border-[#2d7d62] hover:text-[#2d7d62] focus-visible:ring-emerald-200'
      }`}
    >
      {children}
    </Link>
  );
}

function SectionTitle({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div {...reveal()} className="mx-auto mb-10 max-w-2xl text-center">
      <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">{eyebrow}</p>
      <h2 className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">{title}</h2>
      {intro && <p className="m-0 mt-3 text-base leading-relaxed text-slate-600">{intro}</p>}
    </div>
  );
}

const STEPS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'tag', title: 'Get your coupon code', body: 'The CloudMyHotel team gives you a personal coupon code. It identifies every business you refer.' },
  { icon: 'send', title: 'Refer a hotel', body: 'Fill in the short referral form with your coupon code and the business details. No account is needed to refer.' },
  { icon: 'checkCircle', title: 'We review and set it up', body: 'The CloudMyHotel team reviews the referral, contacts the business, and sets it up on CloudMyHotel.' },
  { icon: 'payments', title: 'Earn commission', body: 'When the business pays for its CloudMyHotel subscription, your commission is added to your wallet.' },
];

// The "Why partner with us" and FAQ sections were removed (owner request 2026-12-10).
export function ResellerLanding() {
  return (
    // light-surface: this page is always light, also on a phone set to dark.
    // overflow-x-clip: nothing can make the page wider than a phone screen (owner request 2026-12-10 "fix mobile
    // responsiveness"); clip, unlike hidden, keeps the sticky header working.
    // data-reveal-root: the soft entrance animation of the marked blocks (owner request 2026-12-10, see reveal.ts).
    <div data-reveal-root className="light-surface min-h-screen overflow-x-clip bg-white font-sans text-slate-800">
      <ScrollReveal />
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/90 backdrop-blur">
        {/* One line on every phone: smaller logo and buttons, "Refer" instead of "Refer a business" below 640px. */}
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
          <Link href="/reseller" aria-label={`${PRODUCT_NAME} reseller programme`} className="flex shrink-0 items-center gap-2 no-underline sm:gap-2.5">
            <CloudInnLogo inverted className="h-8 w-8 rounded-xl! border border-slate-100 p-1 sm:h-9 sm:w-9" />
            <CloudInnWordmark className="text-lg sm:text-xl" />
            <span className="hidden rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-[#2d7d62] sm:inline">Resellers</span>
          </Link>
          <nav aria-label="Reseller programme" className="flex shrink-0 items-center gap-0.5 whitespace-nowrap sm:gap-2">
            <a href="#offer" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
              Commission
            </a>
            <a href="#how-it-works" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
              How it works
            </a>
            <a href="#demo" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
              Request demo
            </a>
            <Link href={LOGIN} className="rounded-lg px-2 py-2 text-sm font-semibold text-slate-700 no-underline hover:text-[#2d7d62] sm:px-3">
              Log in
            </Link>
            <Link href={REGISTER} aria-label="Refer a business" className="rounded-lg bg-[#2d7d62] px-3 py-2 text-sm font-bold text-white no-underline hover:bg-[#236350] sm:px-3.5">
              <span className="sm:hidden">Refer</span>
              <span className="hidden sm:inline">Refer a business</span>
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Banner (owner request 2026-12-10, "banner like this"): a light tint filling the first screen; on the left a light
            tagline, the bold title, a line and a paragraph, one rounded button, and a small tagline; on the right a phone
            showing the reseller wallet (an illustration, not live data). */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden bg-[#f3faf7]">
          <div aria-hidden="true" className="absolute -right-40 top-10 h-[28rem] w-[28rem] rounded-full bg-[#2d7d62]/[0.06]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 md:min-h-[calc(100svh-61px)] md:grid-cols-2 md:py-10">
            <div {...reveal()}>
              <p className="m-0 text-xl font-light tracking-wide text-slate-900 sm:text-[34px]">Refer . Earn . Grow</p>
              <h1 id="hero-title" className="m-0 mt-3 text-[2rem] font-bold leading-[1.15] text-slate-900 sm:text-5xl sm:leading-tight">
                Sell {PRODUCT_NAME}. <span className="text-[#2d7d62]">Earn commission</span> every year.
              </h1>
              <p className="m-0 mt-4 text-lg text-slate-600">A better way to grow your income with hotels you already know.</p>
              <p className="m-0 mt-3 max-w-xl text-base font-light leading-7 text-slate-600 sm:text-lg">
                Bring hotels, resorts, and guest houses to {PRODUCT_NAME}, the hotel operations platform their teams use every day. Earn on the first payment and on every yearly renewal, and track it all in your own reseller wallet.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                <Link
                  href={REGISTER}
                  className="inline-flex items-center justify-center gap-2 rounded-[14px] bg-[#2d7d62] px-[30px] py-[15px] text-base font-medium text-white no-underline shadow-lg shadow-emerald-900/15 transition-colors hover:bg-[#236350] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200"
                >
                  Refer a business
                  <Icon name="arrowRight" className="h-5 w-5" />
                </Link>
                <a
                  href="#demo"
                  className="inline-flex items-center justify-center gap-2 rounded-[14px] border border-[#2d7d62] px-[22px] py-[14px] text-base font-medium text-[#2d7d62] no-underline transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200"
                >
                  <Icon name="rocket" className="h-5 w-5" />
                  Request demo
                </a>
                <Link href={LOGIN} className="text-base font-semibold text-slate-700 no-underline hover:text-[#2d7d62]">
                  Reseller login
                </Link>
              </div>
              <p className="m-0 mt-6 text-base text-slate-500">The reseller programme of {PRODUCT_NAME}, the hotel operations platform.</p>
            </div>
            {/* A phone with a sample of the reseller wallet. */}
            <figure {...reveal(150)} aria-label="Example of the reseller wallet" className="m-0 flex justify-center">
              <div className="w-[260px] rounded-[2.6rem] border-[10px] border-slate-900 bg-white p-4 shadow-[0_40px_80px_-20px_rgba(15,60,45,0.35)] sm:w-[290px]">
                <div aria-hidden="true" className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-slate-200" />
                <figcaption className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">Commission wallet</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Example</span>
                </figcaption>
                <div className="rounded-2xl bg-[#2d7d62] p-4 text-white">
                  <p className="m-0 text-[10px] font-bold uppercase tracking-widest text-teal-100">Available</p>
                  <div aria-hidden="true" className="mt-2 h-4 w-28 rounded-full bg-white/30" />
                  <div className="mt-3 flex gap-2 text-[10px] font-bold">
                    <span className="rounded-full bg-white/15 px-2 py-0.5">20% first time</span>
                    <span className="rounded-full bg-amber-300/90 px-2 py-0.5 text-slate-900">10% renewal</span>
                  </div>
                </div>
                <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0 text-[13px]">
                  {[
                    ['Commission credited', 'checkCircle', 'text-emerald-600'],
                    ['Referral approved', 'building', 'text-sky-600'],
                    ['Renewal commission', 'renew', 'text-amber-600'],
                    ['Withdrawal paid', 'payments', 'text-slate-600'],
                  ].map(([text, icon, color]) => (
                    <li key={text} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                      <Icon name={icon as IconName} className={`h-4 w-4 ${color}`} />
                      {text}
                    </li>
                  ))}
                </ul>
              </div>
            </figure>
          </div>
        </section>

        {/* Reseller Commission | Reseller Packages tabs, then the main features with their videos (owner request 2026-12-10). */}
        <ResellerOfferTabs />
        <ResellerFeatureVideos />

        {/* 1-Day Demo of the hotel app (owner request 2026-12-11). */}
        <RequestDemoSection source="RESELLER_PAGE" />

        {/* How it works */}
        <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 bg-slate-50 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div id="how-title">
              <SectionTitle eyebrow="How it works" title="From referral to commission in four steps" />
            </div>
            <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li key={step.title} {...reveal(index * 90)} className="relative rounded-2xl border border-slate-100 bg-white p-6 shadow-sm hover:-translate-y-1 hover:shadow-md">
                  <span className="absolute right-5 top-5 text-4xl font-black text-slate-100" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#2d7d62]">
                    <Icon name={step.icon} className="h-6 w-6" />
                  </span>
                  <h3 className="m-0 text-base font-bold text-slate-900">
                    <span className="sr-only">Step {index + 1}: </span>
                    {step.title}
                  </h3>
                  <p className="m-0 mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className="px-4 py-16 sm:px-6 sm:py-20">
          <div {...reveal()} className="mx-auto flex max-w-6xl flex-col items-center gap-6 rounded-3xl bg-[#2d7d62] px-6 py-12 text-center sm:px-12">
            <h2 id="cta-title" className="m-0 max-w-2xl text-3xl font-black leading-tight text-white">
              Know a hotel that needs {PRODUCT_NAME}?
            </h2>
            <p className="m-0 max-w-xl text-base text-teal-50/85">Send the referral with your coupon code. The CloudMyHotel team takes it from there.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <PrimaryLink href={REGISTER}>
                Refer a business
                <Icon name="arrowRight" className="h-5 w-5" />
              </PrimaryLink>
              <SecondaryLink href={LOGIN} dark>
                Reseller login
              </SecondaryLink>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-sm text-slate-500 sm:px-6">
          <span>
            © {PRODUCT_NAME} · Reseller programme
          </span>
          <span className="flex gap-4">
            <Link href={REGISTER} className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Refer a business
            </Link>
            <Link href={LOGIN} className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Reseller login
            </Link>
          </span>
        </div>
      </footer>
      <ResellerMobileContact />
    </div>
  );
}
