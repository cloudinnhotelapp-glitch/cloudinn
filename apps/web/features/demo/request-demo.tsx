'use client';
// Request demo (owner request 2026-12-11: "add request demo then 1-Day Demo: Generate a unique demo URL, same username, and
// password for customers, with automatic access expiry after 24 hours"), on the home page (/home) and the reseller page
// (/reseller). The visitor leaves their name, hotel, and phone, and at once gets their own sample hotel: a unique link,
// the one shared demo login, and the time the demo ends. The request also reaches the Super Admin as a lead.
import { useState, type FormEvent } from 'react';
import { DEMO_DURATION_HOURS, type DemoRequestInput, type DemoRequestResult, type DemoRequestSource } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { PhoneInput } from '@/components/ui/phone-input';
import { apiRequest, errorMessages } from '@/lib/api-client';

interface FormValues {
  contactName: string;
  businessName: string;
  phone: string;
  email: string;
  city: string;
  website: string;
}

const EMPTY: FormValues = { contactName: '', businessName: '', phone: '', email: '', city: '', website: '' };

const POINTS: [IconName, string][] = [
  ['hotel', 'Your own sample hotel with rooms, guests, bookings, and in-house stays'],
  ['key', 'A unique demo link and one simple login, ready at once'],
  ['schedule', `Try everything for ${DEMO_DURATION_HOURS} hours; access ends by itself`],
];

// The demo's end time in the visitor's own clock, e.g. "12 Dec, 8:15 pm".
export function demoEndText(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
}

// A value with a Copy button (the button says "Copied" for two seconds).
function CopyRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
        <p className={`m-0 truncate text-sm font-semibold text-slate-900 ${mono ? 'font-mono' : ''}`} title={value}>
          {value}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy ${label.toLowerCase()}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-[#2d7d62] hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
      >
        <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

// What the visitor gets once the demo is ready.
function DemoReady({ result, onAnother }: { result: DemoRequestResult; onAnother: () => void }) {
  const url = typeof window === 'undefined' ? result.path : `${window.location.origin}${result.path}`;
  return (
    <div role="status" aria-label="Your demo is ready" className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
      <p className="m-0 flex items-center gap-2 text-base font-bold">
        <Icon name="checkCircle" className="h-5 w-5 text-emerald-700" />
        Your demo is ready
      </p>
      <p className="m-0 text-sm">
        <strong>{result.businessName}</strong> is yours to try until <strong>{demoEndText(result.expiresAt)}</strong>. Keep this link: it is the only way into your demo.
      </p>
      <CopyRow label="Demo link" value={url} mono />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <CopyRow label="Username" value={result.username} mono />
        <CopyRow label="Password" value={result.password} mono />
      </div>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <a
          href={result.path}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2d7d62] px-5 py-2.5 text-sm font-bold text-white no-underline hover:bg-[#236350] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200"
        >
          Open demo
          <Icon name="arrowRight" className="h-4 w-4" />
        </a>
        <button type="button" onClick={onAnother} className="text-sm font-semibold text-emerald-800 underline-offset-2 hover:underline">
          Request for someone else
        </button>
      </div>
    </div>
  );
}

// The words above the form: for hotel owners on the home page, for resellers (who show the demo to hotels) on theirs.
const COPY: Record<DemoRequestSource, { title: string; intro: string }> = {
  HOME: {
    title: 'Try CloudMyHotel free for a day',
    intro: 'Get your own demo hotel in seconds. Make bookings, check guests in, take payments, and see the reports, exactly as your front desk would.',
  },
  RESELLER_PAGE: {
    title: 'See the hotel app before you sell it',
    intro: 'Open a demo hotel in seconds and try what your hotels get: bookings, check-in, bills, housekeeping, and reports. Share the link with a hotel owner to show them too.',
  },
};

export function RequestDemoSection({ source, id = 'demo', className = '' }: { source: DemoRequestSource; id?: string; className?: string }) {
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DemoRequestResult | null>(null);

  const set = (key: keyof FormValues) => (value: string) => setValues((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: Partial<Record<keyof FormValues, string>> = {};
    if (!values.contactName.trim()) problems.contactName = 'Enter your name.';
    if (!values.businessName.trim()) problems.businessName = 'Enter your hotel or resort name.';
    if (!/^\+?[0-9][0-9\s().-]{5,38}$/.test(values.phone.trim())) problems.phone = 'Enter a valid phone number.';
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) problems.email = 'Enter a valid email address.';
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) {
      setErrors(['Please check the highlighted fields.']);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      const body: DemoRequestInput = {
        contactName: values.contactName.trim(),
        businessName: values.businessName.trim(),
        phone: values.phone.trim(),
        email: values.email.trim() || null,
        city: values.city.trim() || null,
        source,
        website: values.website || null,
      };
      setResult(await apiRequest<DemoRequestResult>('POST', '/public/demo-requests', { body }));
      setValues(EMPTY);
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  const text = (key: 'contactName' | 'businessName' | 'email' | 'city', label: string, props: { type?: string; autoComplete?: string; required?: boolean; maxLength: number }) => (
    <Field id={`demo-${key}`} label={label} required={props.required} error={fieldErrors[key]}>
      <input
        id={`demo-${key}`}
        className={inputClass}
        type={props.type ?? 'text'}
        autoComplete={props.autoComplete}
        maxLength={props.maxLength}
        value={values[key]}
        onChange={(e) => set(key)(e.target.value)}
        aria-invalid={fieldErrors[key] ? true : undefined}
        aria-describedby={fieldErrors[key] ? `demo-${key}-error` : undefined}
      />
    </Field>
  );

  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`scroll-mt-20 bg-emerald-50/50 py-16 sm:py-20 ${className}`}>
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr] [&>*]:min-w-0">
        <div>
          <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">1-Day Demo</p>
          <h2 id={`${id}-title`} className="m-0 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
            {COPY[source].title}
          </h2>
          <p className="m-0 mt-3 text-base leading-relaxed text-slate-600">{COPY[source].intro}</p>
          <ul className="m-0 mt-6 flex list-none flex-col gap-3 p-0 text-sm text-slate-700">
            {POINTS.map(([icon, line]) => (
              <li key={line} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#2d7d62] shadow-sm">
                  <Icon name={icon} className="h-5 w-5" />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          {result ? (
            <DemoReady result={result} onAnother={() => setResult(null)} />
          ) : (
            <form aria-label="Request demo" noValidate onSubmit={submit} className="flex flex-col gap-4">
              <FormErrors messages={errors} />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                {text('contactName', 'Your name', { autoComplete: 'name', required: true, maxLength: 120 })}
                {text('businessName', 'Hotel or resort name', { autoComplete: 'organization', required: true, maxLength: 140 })}
                <Field id="demo-phone" label="Phone / WhatsApp" required error={fieldErrors.phone}>
                  <PhoneInput
                    id="demo-phone"
                    autoComplete="tel"
                    value={values.phone}
                    onChange={(phone) => set('phone')(phone)}
                    aria-invalid={fieldErrors.phone ? true : undefined}
                    aria-describedby={fieldErrors.phone ? 'demo-phone-error' : undefined}
                  />
                </Field>
                {text('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 254 })}
                {text('city', 'City', { autoComplete: 'address-level2', maxLength: 80 })}
              </div>
              {/* Bot trap: hidden from people and screen readers; a value means the form was filled in by a bot. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="demo-website">Website</label>
                <input id="demo-website" tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => set('website')(e.target.value)} />
              </div>
              <Button type="submit" disabled={busy} className="w-full sm:w-auto sm:self-start">
                {busy ? 'Preparing your demo…' : 'Request demo'}
                <Icon name="rocket" className="h-4 w-4" />
              </Button>
              <p className="m-0 text-xs text-slate-500">Free, no payment details. We may call you once to help you try it out.</p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
