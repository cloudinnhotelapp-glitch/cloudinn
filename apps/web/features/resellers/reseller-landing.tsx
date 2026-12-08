// Public landing page for resellers (/reseller, owner request 2026-12-07): what the CloudInn reseller programme is, how a
// referral turns into commission, what resellers get (wallet, withdrawals, tracking), what they sell (CloudInn's own
// features), and questions and answers, with links to the referral form and the reseller login. Static content only: no
// commission rates are stated, because each coupon carries its own rules set by the Super Admin.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon, type IconName } from '@/components/ui/icons';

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
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">{eyebrow}</p>
      <h2 className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">{title}</h2>
      {intro && <p className="m-0 mt-3 text-base leading-relaxed text-slate-600">{intro}</p>}
    </div>
  );
}

const STEPS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'tag', title: 'Get your coupon code', body: 'The CloudInn team gives you a personal coupon code. It identifies every business you refer.' },
  { icon: 'send', title: 'Refer a hotel', body: 'Fill in the short referral form with your coupon code and the business details. No account is needed to refer.' },
  { icon: 'checkCircle', title: 'We review and set it up', body: 'The CloudInn team reviews the referral, contacts the business, and sets it up on CloudInn.' },
  { icon: 'payments', title: 'Earn commission', body: 'When the business pays for its CloudInn subscription, your commission is added to your wallet.' },
];

const BENEFITS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'star', title: 'Commission on subscriptions', body: 'Earn a fixed amount or a percentage, on the first payment or on every renewal, as set on your coupon.' },
  { icon: 'payments', title: 'Your own commission wallet', body: 'See pending, available, and withdrawn amounts, kept separately for each currency (INR, AED, USD).' },
  { icon: 'send', title: 'Withdraw when you want', body: 'Request a withdrawal by bank transfer or UPI from your available balance; you see every step until it is paid.' },
  { icon: 'dashboard', title: 'Track every referral', body: 'Follow each business from Pending Review to Approved, and see which payments earned you commission.' },
  { icon: 'list', title: 'A clear transaction history', body: 'Every credit, withdrawal, and adjustment is recorded in your ledger with its balance, so nothing is hidden.' },
  { icon: 'bell', title: 'Notifications', body: 'Know when a referral is approved, when commission is earned or approved, and when a withdrawal is paid.' },
];

const PRODUCT: { icon: IconName; title: string; body: string }[] = [
  { icon: 'calendarCheck', title: 'Front desk', body: 'Reservations, walk-ins, check-in and check-out, and a live room status board.' },
  { icon: 'payments', title: 'Billing', body: 'Bills with or without GST, payments, refunds, and credit notes.' },
  { icon: 'sparkles', title: 'Housekeeping & maintenance', body: 'Cleaning tasks, room issues, inventory, and hotel assets.' },
  { icon: 'users', title: 'Staff', body: 'Attendance with photo punch-in, shifts, salaries, and permissions.' },
  { icon: 'campaign', title: 'Guests & marketing', body: 'Guest records, offers on WhatsApp, reviews, and a hotel website.' },
  { icon: 'reports', title: 'Reports', body: 'Occupancy, revenue, and operations reports across every location.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'How do I get a coupon code?', a: 'Coupon codes are issued by the CloudInn team. Contact the CloudInn team to join the reseller programme and receive yours.' },
  { q: 'Do I need an account to refer a business?', a: 'No. Anyone with a valid coupon code can use the referral form. Your reseller account, with your wallet and referral history, is created by the CloudInn team.' },
  { q: 'How much commission do I earn?', a: 'It depends on your coupon: a fixed amount or a percentage of the subscription payment, either on the first payment only or on every payment. The rules that apply are fixed when your referred business is linked, so later coupon changes do not affect it.' },
  { q: 'When can I withdraw my commission?', a: 'Commission is first shown as pending. Once the CloudInn team approves it, it moves to your available balance and you can request a withdrawal at any time.' },
  { q: 'What happens if a business is refunded?', a: 'If a subscription payment is refunded, the commission on it is cancelled (if still pending) or reversed from your wallet (if already credited). You see this in your transaction history.' },
  { q: 'Can the same business be referred twice?', a: 'No. Each business can be referred only once; a duplicate referral is refused when the form is sent.' },
];

export function ResellerLanding() {
  return (
    // light-surface: this page is always light, also on a phone set to dark.
    <div className="light-surface min-h-screen bg-white font-sans text-slate-800">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/reseller" aria-label={`${PRODUCT_NAME} reseller programme`} className="flex items-center gap-2.5 no-underline">
            <CloudInnLogo inverted className="h-9 w-9 rounded-xl! border border-slate-100 p-1" />
            <CloudInnWordmark className="text-xl" />
            <span className="hidden rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-[#2d7d62] sm:inline">Resellers</span>
          </Link>
          <nav aria-label="Reseller programme" className="flex items-center gap-1 sm:gap-2">
            <a href="#how-it-works" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
              How it works
            </a>
            <a href="#benefits" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
              Benefits
            </a>
            <a href="#faq" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
              FAQ
            </a>
            <Link href={LOGIN} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 no-underline hover:text-[#2d7d62]">
              Log in
            </Link>
            <Link href={REGISTER} className="rounded-lg bg-[#2d7d62] px-3.5 py-2 text-sm font-bold text-white no-underline hover:bg-[#236350]">
              Refer a business
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden bg-[#2d7d62]">
          <div aria-hidden="true" className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/5" />
          <div aria-hidden="true" className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-amber-300/10" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:py-24">
            <div>
              <p className="m-0 mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-teal-100">
                <Icon name="groups" className="h-4 w-4" />
                {PRODUCT_NAME} reseller programme
              </p>
              <h1 id="hero-title" className="m-0 text-4xl font-black leading-tight text-white sm:text-5xl">
                Refer hotels to {PRODUCT_NAME}. <span className="bg-gradient-to-r from-amber-400 to-yellow-300 bg-clip-text text-transparent">Earn commission</span> on their subscriptions.
              </h1>
              <p className="m-0 mt-5 max-w-xl text-lg leading-relaxed text-teal-50/85">
                Introduce hotels, resorts, and guest houses to the hotel operations platform their teams use every day. Track every referral and withdraw your earnings from your own reseller wallet.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <PrimaryLink href={REGISTER}>
                  Refer a business
                  <Icon name="arrowRight" className="h-5 w-5" />
                </PrimaryLink>
                <SecondaryLink href={LOGIN} dark>
                  Reseller login
                </SecondaryLink>
              </div>
            </div>
            {/* A sample of the reseller wallet, to show what resellers get (illustrative, not live data). */}
            <figure aria-label="Example of the reseller wallet" className="m-0 rounded-3xl bg-white p-5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.35)]">
              <figcaption className="mb-4 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Commission wallet</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Example</span>
              </figcaption>
              <dl className="m-0 grid grid-cols-2 gap-3">
                {[
                  ['Available', 'emerald'],
                  ['Pending', 'amber'],
                  ['In withdrawal', 'sky'],
                  ['Withdrawn', 'slate'],
                ].map(([label, tone]) => (
                  <div key={label} className="rounded-xl border border-slate-100 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</dt>
                    <dd className="m-0 mt-2 flex items-center gap-2">
                      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${tone === 'emerald' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : tone === 'sky' ? 'bg-sky-500' : 'bg-slate-400'}`} />
                      <span className="h-3 flex-1 rounded-full bg-slate-100" />
                    </dd>
                  </div>
                ))}
              </dl>
              <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-sm">
                {[
                  ['Commission credited', 'checkCircle', 'text-emerald-600'],
                  ['Referral approved', 'building', 'text-sky-600'],
                  ['Withdrawal paid', 'payments', 'text-slate-600'],
                ].map(([text, icon, color]) => (
                  <li key={text} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                    <Icon name={icon as IconName} className={`h-4 w-4 ${color}`} />
                    {text}
                  </li>
                ))}
              </ul>
            </figure>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 bg-slate-50 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div id="how-title">
              <SectionTitle eyebrow="How it works" title="From referral to commission in four steps" />
            </div>
            <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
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

        {/* Benefits */}
        <section id="benefits" aria-labelledby="benefits-title" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div id="benefits-title">
              <SectionTitle eyebrow="Why partner with us" title="Everything you need to earn and track your commission" />
            </div>
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {BENEFITS.map((item) => (
                <li key={item.title} className="flex gap-4 rounded-2xl border border-slate-100 p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Icon name={item.icon} className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="m-0 text-base font-bold text-slate-900">{item.title}</h3>
                    <p className="m-0 mt-1 text-sm leading-relaxed text-slate-600">{item.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* What you sell */}
        <section aria-labelledby="product-title" className="bg-slate-900 py-16 text-white sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto mb-10 max-w-2xl text-center">
              <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-amber-400">What you offer hotels</p>
              <h2 id="product-title" className="m-0 text-3xl font-black leading-tight sm:text-4xl">
                One platform to run the whole hotel
              </h2>
              <p className="m-0 mt-3 text-base leading-relaxed text-slate-300">{PRODUCT_NAME} brings rooms, guests, billing, staff, and every location into one secure workspace.</p>
            </div>
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {PRODUCT.map((item) => (
                <li key={item.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <Icon name={item.icon} className="h-6 w-6 text-amber-400" />
                  <h3 className="m-0 mt-3 text-base font-bold">{item.title}</h3>
                  <p className="m-0 mt-1 text-sm leading-relaxed text-slate-300">{item.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <div id="faq-title">
              <SectionTitle eyebrow="Questions" title="Frequently asked questions" />
            </div>
            <div className="flex flex-col gap-3">
              {FAQ.map((item) => (
                <details key={item.q} className="group rounded-2xl border border-slate-200 bg-white p-5 open:shadow-sm">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-slate-900">
                    {item.q}
                    <Icon name="chevronDown" className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="m-0 mt-3 text-sm leading-relaxed text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className="px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 rounded-3xl bg-[#2d7d62] px-6 py-12 text-center sm:px-12">
            <h2 id="cta-title" className="m-0 max-w-2xl text-3xl font-black leading-tight text-white">
              Know a hotel that needs {PRODUCT_NAME}?
            </h2>
            <p className="m-0 max-w-xl text-base text-teal-50/85">Send the referral with your coupon code. The CloudInn team takes it from there.</p>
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
    </div>
  );
}
