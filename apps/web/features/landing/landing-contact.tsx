'use client';
// Pricing and Contact us of the public landing page (/home, owner request 2026-12-08): plan cards with "Price on request"
// and a Contact us button that fills in that plan in the form below, and the form itself, which saves a lead for the
// Super Admin (POST /public/sales-leads). Quarterly, half-yearly, and yearly have fixed prices (owner request 2026-12-09:
// 4,000 for 3 months, 7,000 for 6 months, 12,000 for 12 months). Only these three plans are offered here (owner request
// 2026-12-09 "only this": no Monthly or Custom card, and the form lists the same three plans).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { normalizeReferralCode, REFERRAL_CODE_PATTERN, type PublicReferralInfo, type SalesLeadInput, type SubscriptionPlan } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { PhoneInput } from '@/components/ui/phone-input';
import { apiRequest, errorMessages } from '@/lib/api-client';

// The plan cards, in display order. Plans differ only in how long they run; every plan has every feature.
// price: the plan's price in rupees; perMonth: what that works out to each month.
const PLANS: { plan: SubscriptionPlan; name: string; period: string; note: string; price: string; per: string; perMonth: string; highlight?: boolean }[] = [
  { plan: 'QUARTERLY', name: 'Quarterly', period: 'Billed every 3 months', note: 'A season at a time.', price: '₹4,000', per: '3 months', perMonth: '₹1,333' },
  { plan: 'HALF_YEARLY', name: 'Half-yearly', period: 'Billed every 6 months', note: 'Fewer renewals to think about.', price: '₹7,000', per: '6 months', perMonth: '₹1,167' },
  { plan: 'YEARLY', name: 'Yearly', period: 'Billed once a year', note: 'Renew once and run all year.', price: '₹12,000', per: '12 months', perMonth: '₹1,000', highlight: true },
];


// What every plan includes.
const INCLUDED = ['Every CloudMyHotel feature', 'Works on phone, tablet, and computer', 'Help Center videos and articles', 'Set-up help from the CloudMyHotel team'];

interface FormValues {
  contactName: string;
  businessName: string;
  phone: string;
  email: string;
  city: string;
  rooms: string;
  interestedPlan: SubscriptionPlan | '';
  message: string;
  website: string;
}

// The referral code of a Refer & Earn link (/home?ref=CODE) is kept in this browser for 30 days, so an owner who comes
// back later is still linked to the hotel that invited them (owner request 2026-12-12).
const REFERRAL_KEY = 'cloudinn.referral';
const REFERRAL_DAYS = 30;

function rememberedReferral(): string | null {
  try {
    const fromLink = new URLSearchParams(window.location.search).get('ref');
    if (fromLink) return normalizeReferralCode(fromLink);
    const saved = JSON.parse(window.localStorage.getItem(REFERRAL_KEY) ?? 'null') as { code?: string; at?: number } | null;
    if (saved?.code && saved.at && Date.now() - saved.at < REFERRAL_DAYS * 86_400_000) return normalizeReferralCode(saved.code);
  } catch {
    // No storage (private window): the link in the address bar still works.
  }
  return null;
}

function storeReferral(code: string | null): void {
  try {
    if (code) window.localStorage.setItem(REFERRAL_KEY, JSON.stringify({ code, at: Date.now() }));
    else window.localStorage.removeItem(REFERRAL_KEY);
  } catch {
    // Ignored: storage is only a convenience.
  }
}

const EMPTY: FormValues = { contactName: '', businessName: '', phone: '', email: '', city: '', rooms: '', interestedPlan: '', message: '', website: '' };

export function LandingPricingAndContact() {
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const [referral, setReferral] = useState<PublicReferralInfo | null>(null);

  // A referral link: checks the code and shows who invited the owner and the joining offer.
  useEffect(() => {
    const code = rememberedReferral();
    if (!code || !REFERRAL_CODE_PATTERN.test(code)) return;
    let cancelled = false;
    apiRequest<PublicReferralInfo>('GET', `/public/referrals/${encodeURIComponent(code)}`)
      .then((info) => {
        if (cancelled) return;
        setReferral(info.valid ? info : null);
        storeReferral(info.valid ? info.code : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (key: keyof FormValues) => (value: string) => setValues((current) => ({ ...current, [key]: value }));

  // A pricing card's Contact us: picks the plan and moves to the form.
  function choosePlan(plan: SubscriptionPlan) {
    setDone(false);
    setValues((current) => ({ ...current, interestedPlan: plan }));
    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => nameRef.current?.focus({ preventScroll: true }), 450);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: Partial<Record<keyof FormValues, string>> = {};
    if (!values.contactName.trim()) problems.contactName = 'Enter your name.';
    if (!values.businessName.trim()) problems.businessName = 'Enter your hotel or resort name.';
    if (!/^\+?[0-9][0-9\s().-]{5,38}$/.test(values.phone.trim())) problems.phone = 'Enter a valid phone number.';
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) problems.email = 'Enter a valid email address.';
    if (values.rooms.trim() && !(Number.isInteger(Number(values.rooms)) && Number(values.rooms) >= 1 && Number(values.rooms) <= 10000)) problems.rooms = 'Enter the number of rooms, for example 24.';
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) {
      setErrors(['Please check the highlighted fields.']);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      const body: SalesLeadInput = {
        contactName: values.contactName.trim(),
        businessName: values.businessName.trim(),
        phone: values.phone.trim(),
        email: values.email.trim() || null,
        city: values.city.trim() || null,
        rooms: values.rooms.trim() ? Number(values.rooms) : null,
        interestedPlan: values.interestedPlan || null,
        message: values.message.trim() || null,
        website: values.website || null,
        referralCode: referral?.code ?? null,
      };
      await apiRequest('POST', '/public/sales-leads', { body });
      setDone(true);
      setValues(EMPTY);
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  const text = (key: 'contactName' | 'businessName' | 'email' | 'city', label: string, props: { type?: string; autoComplete?: string; placeholder?: string; required?: boolean } = {}) => (
    <Field id={`lead-${key}`} label={label} required={props.required} error={fieldErrors[key]}>
      <input
        id={`lead-${key}`}
        ref={key === 'contactName' ? nameRef : undefined}
        className={inputClass}
        type={props.type ?? 'text'}
        autoComplete={props.autoComplete}
        placeholder={props.placeholder}
        maxLength={key === 'email' ? 254 : key === 'businessName' ? 160 : key === 'city' ? 80 : 120}
        value={values[key]}
        onChange={(e) => set(key)(e.target.value)}
        aria-invalid={fieldErrors[key] ? true : undefined}
        aria-describedby={fieldErrors[key] ? `lead-${key}-error` : undefined}
      />
    </Field>
  );

  return (
    <>
      {referral && <ReferralBanner referral={referral} />}
      {/* Pricing */}
      <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">Pricing</p>
            <h2 id="pricing-title" className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
              Pick how often you pay. Every plan has every feature.
            </h2>
            <p className="m-0 mt-3 text-base leading-relaxed text-slate-600">Choose 3, 6, or 12 months. The longer the plan, the less you pay each month.</p>
          </div>
          <ul className="m-0 mx-auto grid max-w-4xl list-none gap-4 p-0 sm:grid-cols-3">
            {PLANS.map((item) => (
              <li
                key={item.plan}
                className={`relative flex flex-col rounded-2xl bg-white p-5 ${item.highlight ? 'border-2 border-[#2d7d62] shadow-lg shadow-emerald-900/10' : 'border border-slate-200 shadow-sm'}`}
              >
                {item.highlight && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#2d7d62] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                    Fewest renewals
                  </span>
                )}
                <h3 className="m-0 text-lg font-black text-slate-900">{item.name}</h3>
                <p className="m-0 mt-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{item.period}</p>
                <div className="mt-4" data-testid={`price-${item.plan}`}>
                  <p className="m-0 whitespace-nowrap text-3xl font-black leading-tight text-slate-900">{item.price}</p>
                  <p className="m-0 text-xs font-semibold text-slate-500">for {item.per}</p>
                  <p className="m-0 mt-0.5 text-xs font-semibold text-[#2d7d62]">About {item.perMonth} a month</p>
                </div>
                <p className="m-0 mt-1 text-sm text-slate-600">{item.note}</p>
                <ul className="m-0 mt-4 flex flex-1 list-none flex-col gap-2 p-0 text-sm text-slate-700">
                  {INCLUDED.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-[#2d7d62]" />
                      {line}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => choosePlan(item.plan)}
                  aria-label={`Contact us about the ${item.name} plan`}
                  className={`mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200 ${
                    item.highlight ? 'bg-[#2d7d62] text-white hover:bg-[#236350]' : 'border border-[#2d7d62] text-[#2d7d62] hover:bg-emerald-50'
                  }`}
                >
                  Contact us
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Contact us */}
      <section id="contact" aria-labelledby="contact-title" className="scroll-mt-20 py-16 sm:py-20">
        {/* min-w-0 on both columns: the form never pushes the page wider than a 320px phone (owner request 2026-12-10). */}
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr] [&>*]:min-w-0">
          <div>
            <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">Contact us</p>
            <h2 id="contact-title" className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
              Get CloudMyHotel for your hotel or resort
            </h2>
            <p className="m-0 mt-3 text-base leading-relaxed text-slate-600">
              Leave your details and the CloudMyHotel team will call you back, answer your questions, help you pick a plan, and show you around.
            </p>
            <ul className="m-0 mt-6 flex list-none flex-col gap-3 p-0 text-sm text-slate-700">
              {[
                ['payments', 'Help choosing the plan that suits you: 3, 6, or 12 months'],
                ['concierge', 'A walk-through of CloudMyHotel for your team'],
                ['settings', 'Your rooms and rates set up for you'],
              ].map(([icon, line]) => (
                <li key={line} className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#2d7d62]">
                    <Icon name={icon as 'payments'} className="h-5 w-5" />
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            {done ? (
              <div role="status" className="flex flex-col items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
                <p className="m-0 flex items-center gap-2 text-base font-bold">
                  <Icon name="checkCircle" className="h-5 w-5" />
                  Thank you, we have your details
                </p>
                <p className="m-0 text-sm">The CloudMyHotel team will contact you soon.</p>
                <Button variant="secondary" onClick={() => setDone(false)}>
                  Send another message
                </Button>
              </div>
            ) : (
              <form aria-label="Contact us" noValidate onSubmit={submit} className="flex flex-col gap-4">
                <FormErrors messages={errors} />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                  {text('contactName', 'Your name', { autoComplete: 'name', required: true })}
                  {text('businessName', 'Hotel or resort name', { autoComplete: 'organization', required: true })}
                  <Field id="lead-phone" label="Phone / WhatsApp" required error={fieldErrors.phone}>
                    <PhoneInput
                      id="lead-phone"
                      autoComplete="tel"
                      value={values.phone}
                      onChange={(phone) => set('phone')(phone)}
                      aria-invalid={fieldErrors.phone ? true : undefined}
                      aria-describedby={fieldErrors.phone ? 'lead-phone-error' : undefined}
                    />
                  </Field>
                  {text('email', 'Email', { type: 'email', autoComplete: 'email' })}
                  {text('city', 'City', { autoComplete: 'address-level2' })}
                  <Field id="lead-rooms" label="Number of rooms" error={fieldErrors.rooms}>
                    <input
                      id="lead-rooms"
                      className={`${inputClass} tabular-nums`}
                      inputMode="numeric"
                      placeholder="For example 24"
                      value={values.rooms}
                      onChange={(e) => set('rooms')(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
                      aria-invalid={fieldErrors.rooms ? true : undefined}
                      aria-describedby={fieldErrors.rooms ? 'lead-rooms-error' : undefined}
                    />
                  </Field>
                </div>
                <Field id="lead-plan" label="Plan you are interested in">
                  <select id="lead-plan" className={inputClass} value={values.interestedPlan} onChange={(e) => set('interestedPlan')(e.target.value)}>
                    <option value="">Not sure yet</option>
                    {PLANS.map(({ plan, name }) => (
                      <option key={plan} value={plan}>
                        {name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="lead-message" label="Message">
                  <textarea
                    id="lead-message"
                    className={`${inputClass} min-h-24`}
                    maxLength={1000}
                    placeholder="Tell us about your property, or a good time to call"
                    value={values.message}
                    onChange={(e) => set('message')(e.target.value)}
                  />
                </Field>
                {/* Bot trap: hidden from people and screen readers; a value means the form was filled in by a bot. */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label htmlFor="lead-website">Website</label>
                  <input id="lead-website" tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => set('website')(e.target.value)} />
                </div>
                <Button type="submit" disabled={busy} className="w-full sm:w-auto sm:self-start">
                  {busy ? 'Sending…' : 'Send'}
                  <Icon name="send" className="h-4 w-4" />
                </Button>
                <p className="m-0 text-xs text-slate-500">We use your details only to contact you about CloudMyHotel.</p>
              </form>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

// The banner of a referral link: who invited the owner and the joining offer.
function ReferralBanner({ referral }: { referral: PublicReferralInfo }) {
  return (
    <div role="status" data-testid="referral-banner" className="border-y border-emerald-200 bg-emerald-50">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 text-sm text-emerald-900 sm:px-6">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#2d7d62]">
          <Icon name="gift" className="h-5 w-5" />
        </span>
        <p className="m-0 min-w-0 flex-1">
          <strong>{referral.referrerName ?? 'A CloudMyHotel hotel'}</strong> invited you to CloudMyHotel
          {referral.offerText ? (
            <>
              {' '}
              · you get <strong>{referral.offerText}</strong> when you subscribe
            </>
          ) : null}
          . Your referral code <span className="font-mono font-bold">{referral.code}</span> is sent with the form below.
        </p>
        <a href="#contact" className="shrink-0 rounded-lg bg-[#2d7d62] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#256a53]">
          Contact us
        </a>
      </div>
    </div>
  );
}
