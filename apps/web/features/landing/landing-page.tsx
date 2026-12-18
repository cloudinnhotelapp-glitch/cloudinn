// Public landing page for hotel and resort owners (/home, owner request 2026-12-08: "create landing page for customers for
// contact super admin regarding or buy web app for their business"): what CloudMyHotel does, who it is for, how getting
// started works, pricing (on request), questions and answers, and a Contact us form that reaches the Super Admin. A
// simple, single-call-to-action page in the style of the reseller landing page; static apart from the pricing and form.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon, type IconName } from '@/components/ui/icons';
import { LandingPricingAndContact } from './landing-contact';
import { RequestDemoSection } from '@/features/demo/request-demo';
import { ResellerMobileContact } from '@/features/resellers/reseller-landing-offer';

const CONTACT = '#contact';
// The 1-Day Demo form (owner request 2026-12-11).
const DEMO = '#demo';
const LOGIN = '/login';
// The online business registration (owner request 2026-12-18).
const REGISTER = '/register-business';

function SectionTitle({ eyebrow, title, intro, id }: { eyebrow: string; title: string; intro?: string; id: string }) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">{eyebrow}</p>
      <h2 id={id} className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
        {title}
      </h2>
      {intro && <p className="m-0 mt-3 text-base leading-relaxed text-slate-600">{intro}</p>}
    </div>
  );
}

function PrimaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-900 no-underline shadow-lg shadow-amber-500/20 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/50"
    >
      {children}
    </a>
  );
}

// What CloudMyHotel does, feature by feature (all of it exists in the app today).
const FEATURES: { icon: IconName; title: string; body: string }[] = [
  { icon: 'calendarCheck', title: 'Reservations', body: 'Book rooms from a day-by-day grid, take group bookings and advances, and see availability at a glance.' },
  { icon: 'idCard', title: 'Check-in in minutes', body: 'Walk-ins and arrivals with ID upload or scan, the guest registration card, extra beds, and room moves.' },
  { icon: 'payments', title: 'Bills and payments', body: 'GST bills, cash, UPI and card payments, part payments, credit notes, and refunds.' },
  { icon: 'roomStatus', title: 'Live room status', body: 'Occupied, reserved, needs cleaning, or under maintenance: every room on one dashboard.' },
  { icon: 'sparkles', title: 'Housekeeping and maintenance', body: 'Cleaning tasks after every check-out, room complaints, and rooms kept under maintenance until fixed.' },
  { icon: 'users', title: 'Staff and attendance', body: 'Staff records, attendance with photo punch-in at the hotel, shifts, salaries, and permissions.' },
  { icon: 'enquiry', title: 'Enquiries and follow-ups', body: 'Record every enquiry, get follow-up reminders, and turn it into a booking.' },
  { icon: 'globe', title: 'Your hotel website', body: 'Build and publish your own hotel website with rooms, photos, and contact details, no designer needed.' },
  { icon: 'reports', title: 'Reports', body: 'Arrivals, payments, occupancy, room types, and staff performance, with downloads.' },
];

// Who it is for.
const FOR_WHOM: { icon: IconName; title: string; body: string }[] = [
  { icon: 'hotel', title: 'Hotels', body: 'Floors, room types, and a busy front desk.' },
  { icon: 'concierge', title: 'Resorts', body: 'Cottages and villas, with or without floors.' },
  { icon: 'building', title: 'Groups', body: 'Several locations under one business.' },
  { icon: 'bed', title: 'Homestays and lodges', body: 'Simple enough for a small team.' },
];

const STEPS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'send', title: 'Contact us', body: 'Fill in the short form below. Tell us your property and how many rooms it has.' },
  { icon: 'payments', title: 'Pick your plan', body: 'The CloudMyHotel team calls you, answers your questions, and sets up the plan you choose: 3, 6, or 12 months.' },
  { icon: 'settings', title: 'We set you up', body: 'Your locations, floors, room types, rooms, and rates are added for you.' },
  { icon: 'play', title: 'Start working', body: 'Your team signs in and learns with short step-by-step videos in the Help Center.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'How much does CloudMyHotel cost?', a: 'Quarterly is ₹4,000 for 3 months, half-yearly is ₹7,000 for 6 months, and yearly is ₹12,000 for 12 months. Every plan has every feature.' },
  { q: 'Does it work for resorts with cottages or villas?', a: 'Yes. Rooms do not need a floor, so cottages, villas, and tents fit just as well as hotel rooms.' },
  { q: 'Can I use it on my phone?', a: 'Yes. CloudMyHotel works in the browser on a phone, a tablet, or a computer. There is nothing to install.' },
  { q: 'Can I manage more than one property?', a: 'Yes. One business can have several locations, and each person sees the locations they work at.' },
  { q: 'Who sets up my rooms?', a: 'The CloudMyHotel team adds your locations, room types, rooms, and rates, so you can start working straight away.' },
  { q: 'How will my staff learn it?', a: 'The Help Center inside CloudMyHotel has short videos and articles for every task, from check-in to reports.' },
];

export function LandingPage() {
  return (
    // light-surface: this page is always light, also on a phone set to dark.
    // overflow-x-clip: nothing can make the page wider than a phone screen (owner request 2026-12-10).
    <div className="light-surface min-h-screen overflow-x-clip bg-white font-sans text-slate-800">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
          <Link href="/home" aria-label={`${PRODUCT_NAME} home`} className="flex shrink-0 items-center gap-2 no-underline sm:gap-2.5">
            <CloudInnLogo inverted className="h-8 w-8 rounded-xl! border border-slate-100 p-1 sm:h-9 sm:w-9" />
            <CloudInnWordmark className="text-lg sm:text-xl" />
          </Link>
          <nav aria-label="Page" className="flex shrink-0 items-center gap-0.5 whitespace-nowrap sm:gap-2">
            {[
              ['#features', 'Features'],
              ['#how-it-works', 'How it works'],
              ['#pricing', 'Pricing'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a key={href} href={href} className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 no-underline hover:text-[#2d7d62] md:inline">
                {label}
              </a>
            ))}
            <Link href={LOGIN} className="rounded-lg px-2 py-2 text-sm font-semibold text-slate-700 no-underline hover:text-[#2d7d62] sm:px-3">
              Log in
            </Link>
            <a href={DEMO} className="hidden rounded-lg border border-[#2d7d62] px-3 py-2 text-sm font-bold text-[#2d7d62] no-underline hover:bg-emerald-50 sm:inline sm:px-3.5">
              Request demo
            </a>
            {/* "Contact" below 640px, so the header fits the smallest phones beside the CloudMyHotel name. */}
            <a href={CONTACT} aria-label="Contact us" className="rounded-lg bg-[#2d7d62] px-3 py-2 text-sm font-bold text-white no-underline hover:bg-[#236350] sm:px-3.5">
              Contact<span className="hidden sm:inline"> us</span>
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden bg-[#2d7d62]">
          <div aria-hidden="true" className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/5" />
          <div aria-hidden="true" className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-amber-300/10" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:py-24">
            <div>
              <p className="m-0 mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-teal-100">
                <Icon name="hotel" className="h-4 w-4" />
                For hotels and resorts
              </p>
              <h1 id="hero-title" className="m-0 text-4xl font-black leading-tight text-white sm:text-5xl">
                Run your whole property from <span className="bg-gradient-to-r from-amber-400 to-yellow-300 bg-clip-text text-transparent">one simple app</span>.
              </h1>
              <p className="m-0 mt-5 max-w-xl text-lg leading-relaxed text-teal-50/85">
                Reservations, check-in, bills, housekeeping, staff, and reports in one place, for your front desk, your managers, and you.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <PrimaryLink href={CONTACT}>
                  Contact us
                  <Icon name="arrowRight" className="h-5 w-5" />
                </PrimaryLink>
                <a
                  href={DEMO}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-6 py-3 text-base font-bold text-white no-underline transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
                >
                  <Icon name="rocket" className="h-5 w-5" />
                  Request demo
                </a>
                {/* The online business registration (owner request 2026-12-18). */}
                <Link
                  href={REGISTER}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-6 py-3 text-base font-bold text-white no-underline transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
                >
                  <Icon name="clipboard" className="h-5 w-5" />
                  Register your property
                </Link>
              </div>
              <ul className="m-0 mt-6 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-sm font-semibold text-teal-50/90">
                {['Set-up help included', 'Phone, tablet, and computer', 'Nothing to install'].map((line) => (
                  <li key={line} className="flex items-center gap-1.5">
                    <Icon name="checkCircle" className="h-4 w-4 text-amber-300" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            {/* A sample of the room status board, to show the idea (illustrative, not live data). */}
            <figure aria-label="Example of the room status board" className="m-0 rounded-3xl bg-white p-5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.35)]">
              <figcaption className="mb-4 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Today’s rooms</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Example</span>
              </figcaption>
              <ul className="m-0 grid list-none grid-cols-3 gap-2.5 p-0">
                {(
                  [
                    ['101', 'Occupied', 'border-violet-200 bg-violet-50 text-violet-700'],
                    ['102', 'Available', 'border-emerald-200 bg-emerald-50 text-emerald-700'],
                    ['103', 'Arriving', 'border-sky-200 bg-sky-50 text-sky-700'],
                    ['104', 'Cleaning', 'border-amber-200 bg-amber-50 text-amber-700'],
                    ['Villa 1', 'Occupied', 'border-violet-200 bg-violet-50 text-violet-700'],
                    ['Villa 2', 'Available', 'border-emerald-200 bg-emerald-50 text-emerald-700'],
                  ] as const
                ).map(([room, state, tone]) => (
                  <li key={room} className={`rounded-xl border p-3 ${tone}`}>
                    <span className="block text-base font-black">{room}</span>
                    <span className="block text-[11px] font-bold uppercase tracking-wide">{state}</span>
                  </li>
                ))}
              </ul>
              <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-sm">
                {(
                  [
                    ['Checked in Room 103', 'checkCircle', 'text-emerald-600'],
                    ['Bill paid by UPI', 'payments', 'text-sky-600'],
                    ['Room 104 cleaned', 'sparkles', 'text-amber-600'],
                  ] as const
                ).map(([text, icon, color]) => (
                  <li key={text} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                    <Icon name={icon} className={`h-4 w-4 ${color}`} />
                    {text}
                  </li>
                ))}
              </ul>
            </figure>
          </div>
        </section>

        {/* Who it is for */}
        <section aria-label="Who CloudMyHotel is for" className="border-b border-slate-100 py-10">
          <ul className="mx-auto m-0 grid max-w-6xl list-none grid-cols-2 gap-4 px-4 sm:px-6 lg:grid-cols-4">
            {FOR_WHOM.map((item) => (
              <li key={item.title} className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#2d7d62]">
                  <Icon name={item.icon} className="h-6 w-6" />
                </span>
                <span>
                  <span className="block text-base font-bold text-slate-900">{item.title}</span>
                  <span className="block text-sm text-slate-500">{item.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Features */}
        <section id="features" aria-labelledby="features-title" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle id="features-title" eyebrow="Features" title="Everything your hotel does, in one place" intro="From the first enquiry to the last bill, your whole team works in the same app." />
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((item) => (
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

        {/* How it works */}
        <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 bg-slate-900 py-16 text-white sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto mb-10 max-w-2xl text-center">
              <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-amber-400">How it works</p>
              <h2 id="how-title" className="m-0 text-3xl font-black leading-tight sm:text-4xl">
                From first call to first check-in
              </h2>
            </div>
            <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative rounded-2xl border border-white/10 bg-white/5 p-6">
                  <span className="absolute right-5 top-5 text-4xl font-black text-white/10" aria-hidden="true">
                    {index + 1}
                  </span>
                  <Icon name={step.icon} className="h-6 w-6 text-amber-400" />
                  <h3 className="m-0 mt-3 text-base font-bold">
                    <span className="sr-only">Step {index + 1}: </span>
                    {step.title}
                  </h3>
                  <p className="m-0 mt-1 text-sm leading-relaxed text-slate-300">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 1-Day Demo (interactive, owner request 2026-12-11) */}
        <RequestDemoSection source="HOME" />

        {/* Pricing and Contact us (interactive) */}
        <LandingPricingAndContact />

        {/* FAQ */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 bg-slate-50 py-16 sm:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <SectionTitle id="faq-title" eyebrow="Questions" title="Frequently asked questions" />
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
        <section aria-labelledby="cta-title" className="px-4 py-16 sm:px-6 sm:py-20">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 rounded-3xl bg-[#2d7d62] px-6 py-12 text-center sm:px-12">
            <h2 id="cta-title" className="m-0 max-w-2xl text-3xl font-black leading-tight text-white">
              Ready to run your property with {PRODUCT_NAME}?
            </h2>
            <p className="m-0 max-w-xl text-base text-teal-50/85">Tell us about your hotel or resort. The CloudMyHotel team will get back to you with a walk-through.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <PrimaryLink href={REGISTER}>
                Register your property
                <Icon name="arrowRight" className="h-5 w-5" />
              </PrimaryLink>
              <a href={CONTACT} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-6 py-3 text-base font-bold text-white no-underline hover:bg-white/10">
                Contact us
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-sm text-slate-500 sm:px-6">
          <span>© {PRODUCT_NAME} · Hotel and resort management</span>
          <span className="flex flex-wrap gap-4">
            <a href={CONTACT} className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Contact us
            </a>
            <a href={DEMO} className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Request demo
            </a>
            <Link href={REGISTER} className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Register your property
            </Link>
            <Link href={LOGIN} className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Log in
            </Link>
            <Link href="/reseller" className="text-slate-600 no-underline hover:text-[#2d7d62]">
              Become a reseller
            </Link>
          </span>
        </div>
      </footer>
      {/* Call Now and WhatsApp fixed at the bottom on phones (owner request 2026-12-10), with the Super Admin's contact phone. */}
      <ResellerMobileContact message={`Hello ${PRODUCT_NAME}, I would like to know more about ${PRODUCT_NAME} for my hotel.`} />
    </div>
  );
}
