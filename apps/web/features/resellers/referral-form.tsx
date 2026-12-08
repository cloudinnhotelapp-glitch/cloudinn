// Business referral form (owner request 2026-12-07), used by the public page (/reseller/register) and by a signed-in
// reseller (Register New Business). The coupon is checked as soon as it is entered; the server checks it again, with
// duplicates, when the form is sent. City, country, and remarks are not asked (owner request 2026-12-07). The business's
// locations are listed with their room counts (+ adds a location); the total amount, from the Super Admin's package price
// per location, and the reseller's commission are shown, and only then can the business be sent (owner request
// 2026-12-07). Sending creates no CloudInn account: the referral waits for the Super Admin's review.
'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  RESELLER_MAX_LOCATION_ROOMS,
  RESELLER_MAX_LOCATIONS,
  resellerQuote,
  type ResellerCouponCheck,
  type ResellerPricing,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { PhoneInput } from '@/components/ui/phone-input';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiGet, apiRequest, errorMessages } from '@/lib/api-client';
import { QuoteSummary } from './reseller-quote';

const EMPTY = { couponCode: '', businessName: '', contactName: '', email: '', phone: '', address: '' };
type FormValues = typeof EMPTY;
type LocationRow = { name: string; rooms: string };
const EMPTY_LOCATION: LocationRow = { name: '', rooms: '' };
const LABELS: Record<keyof FormValues, string> = {
  couponCode: 'Coupon code',
  businessName: 'Business / hotel name',
  contactName: 'Owner / contact person',
  email: 'Business email',
  phone: 'Business phone',
  address: 'Business address',
};

// Rooms as a whole number from 1 to the limit, or null.
function roomCount(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const rooms = Number(value.trim());
  return rooms >= 1 && rooms <= RESELLER_MAX_LOCATION_ROOMS ? rooms : null;
}

function locationError(location: LocationRow): string | null {
  if (location.name.trim().length < 2) return 'Enter the location name.';
  if (roomCount(location.rooms) === null) return `Enter the rooms (1–${RESELLER_MAX_LOCATION_ROOMS}).`;
  return null;
}

export function ReferralForm({ mode, onSubmitted }: { mode: 'public' | 'reseller'; onSubmitted?: () => void }) {
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [locations, setLocations] = useState<LocationRow[]>([EMPTY_LOCATION]);
  const [coupon, setCoupon] = useState<{ code: string; check: ResellerCouponCheck } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [locationErrors, setLocationErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const pricingState = useApiQuery<{ pricing: ResellerPricing | null }>(mode === 'public' ? '/public/reseller-pricing' : '/reseller/pricing');
  const pricing = pricingState.data?.pricing ?? null;
  const checkPath = (code: string) => (mode === 'public' ? `/public/reseller-coupons/${encodeURIComponent(code)}` : `/reseller/coupons/${encodeURIComponent(code)}`);

  // The quote, once every location has a name and a valid room count; the commission once the coupon is known valid.
  const validCoupon = coupon?.check.valid && coupon.code === values.couponCode.trim().toUpperCase() ? coupon.check : null;
  const quote = useMemo(() => {
    if (!pricing || locations.some((location) => locationError(location) !== null)) return null;
    // Priced per location (owner request 2026-12-07).
    return resellerQuote(pricing, locations.map((location) => ({ name: location.name.trim(), rooms: roomCount(location.rooms)! })), validCoupon?.commission ?? null);
  }, [pricing, locations, validCoupon]);
  const canSubmit = quote !== null && quote.commission !== null;

  const set = (key: keyof FormValues) => (event: { target: { value: string } }) => {
    setValues((current) => ({ ...current, [key]: event.target.value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  function setLocation(index: number, patch: Partial<LocationRow>) {
    setLocations((current) => current.map((location, i) => (i === index ? { ...location, ...patch } : location)));
    setLocationErrors((current) => {
      const next = { ...current };
      delete next[index];
      return next;
    });
  }

  function removeLocation(index: number) {
    setLocations((current) => current.filter((_, i) => i !== index));
    setLocationErrors({});
  }

  // Checks the coupon (Apply, Enter, or leaving the field) and shows why when it is not valid.
  async function applyCoupon() {
    const check = await checkCoupon();
    if (check && !check.valid) setFieldErrors((current) => ({ ...current, couponCode: check.reason ?? 'This coupon code is not valid.' }));
  }

  // Checks the coupon when the field is left.
  async function checkCoupon(): Promise<ResellerCouponCheck | null> {
    const code = values.couponCode.trim().toUpperCase();
    if (code.length < 3) return null;
    if (coupon?.code === code) return coupon.check;
    try {
      const check = await apiGet<ResellerCouponCheck>(checkPath(code));
      setCoupon({ code, check });
      return check;
    } catch {
      return null;
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const missing: Partial<Record<keyof FormValues, string>> = {};
    for (const key of Object.keys(EMPTY) as (keyof FormValues)[]) {
      if (!values[key].trim()) missing[key] = `Enter the ${LABELS[key].toLowerCase()}.`;
    }
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) missing.email = 'Enter a valid business email.';
    const badLocations: Record<number, string> = {};
    locations.forEach((location, index) => {
      const message = locationError(location);
      if (message) badLocations[index] = message;
    });
    if (Object.keys(missing).length > 0 || Object.keys(badLocations).length > 0) {
      setFieldErrors(missing);
      setLocationErrors(badLocations);
      setErrors([]);
      return;
    }
    const check = await checkCoupon();
    if (check && !check.valid) {
      setFieldErrors({ couponCode: check.reason ?? 'This coupon code is not valid.' });
      return;
    }
    if (!quote || !quote.commission) return;
    setBusy(true);
    setErrors([]);
    try {
      const body = {
        ...values,
        couponCode: values.couponCode.trim().toUpperCase(),
        locations: locations.map((location) => ({ name: location.name.trim(), rooms: roomCount(location.rooms)! })),
        quotedAmount: quote.amount,
      };
      await apiRequest('POST', mode === 'public' ? '/public/reseller-applications' : '/reseller/referrals', { body });
      setDone(true);
      setValues(EMPTY);
      setLocations([EMPTY_LOCATION]);
      setCoupon(null);
      onSubmitted?.();
    } catch (error) {
      setErrors(errorMessages(error));
      // The price may have changed since it was loaded; show the current one.
      pricingState.reload();
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
        <p className="m-0 flex items-center gap-2 text-base font-bold">
          <Icon name="checkCircle" className="h-5 w-5" />
          Referral submitted
        </p>
        <p className="m-0 text-sm">The business was saved as Pending Review. The CloudInn team will review it; no account is created until then.</p>
        <Button variant="secondary" onClick={() => setDone(false)}>
          Register another business
        </Button>
      </div>
    );
  }

  const text = (key: keyof FormValues, props: { type?: string; autoComplete?: string; placeholder?: string } = {}) => (
    <Field id={`referral-${key}`} label={LABELS[key]} required error={fieldErrors[key]}>
      <input
        id={`referral-${key}`}
        className={inputClass}
        value={values[key]}
        onChange={set(key)}
        aria-invalid={fieldErrors[key] ? true : undefined}
        aria-describedby={fieldErrors[key] ? `referral-${key}-error` : undefined}
        {...props}
      />
    </Field>
  );

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate aria-label="Register a business">
      {/* Two columns on wider screens (owner request 2026-12-07 "make two columns fields"). */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* The coupon on its own full line, styled as a coupon ticket (owner request 2026-12-07 "change coupon code to full
            one line and change style as coupon codes"): a tag stub, a dashed tear line, the code in large spaced letters,
            and Apply; it turns green once the code is valid. */}
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="referral-couponCode" className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {LABELS.couponCode} <span className="text-rose-600">*</span>
          </label>
          <div
            data-testid="coupon-ticket"
            className={`relative flex items-stretch overflow-hidden rounded-2xl border-2 border-dashed transition-colors ${
              fieldErrors.couponCode
                ? 'border-rose-300 bg-rose-50/60 dark:border-rose-700 dark:bg-rose-950/30'
                : validCoupon
                  ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/30'
                  : 'border-amber-300 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/20'
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex w-16 shrink-0 items-center justify-center border-r-2 border-dashed text-white ${fieldErrors.couponCode ? 'border-rose-300 bg-rose-500' : validCoupon ? 'border-emerald-400 bg-[#2d7d62]' : 'border-amber-300 bg-amber-500'}`}
            >
              <Icon name={validCoupon ? 'checkCircle' : 'tag'} className="h-7 w-7" />
            </span>
            {/* The ticket's punched notches on the tear line. */}
            <span aria-hidden="true" className="pointer-events-none absolute -top-2.5 left-[3.35rem] h-5 w-5 rounded-full border-2 border-dashed border-inherit bg-white dark:bg-slate-900" />
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-2.5 left-[3.35rem] h-5 w-5 rounded-full border-2 border-dashed border-inherit bg-white dark:bg-slate-900" />
            <input
              id="referral-couponCode"
              className="min-w-0 flex-1 border-0 bg-transparent px-4 py-4 font-mono text-xl font-bold uppercase tracking-[0.3em] text-slate-900 outline-none placeholder:text-base placeholder:font-semibold placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 dark:text-white"
              placeholder="Enter your coupon code"
              value={values.couponCode}
              onChange={(event) => {
                set('couponCode')(event);
                setCoupon(null);
              }}
              onBlur={() => void applyCoupon()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void applyCoupon();
                }
              }}
              aria-invalid={fieldErrors.couponCode ? true : undefined}
              aria-describedby={fieldErrors.couponCode ? 'referral-couponCode-error' : undefined}
              aria-required="true"
              autoComplete="off"
              spellCheck={false}
            />
            <span className="flex items-center pr-3">
              <button
                type="button"
                onClick={() => void applyCoupon()}
                disabled={!values.couponCode.trim() || Boolean(validCoupon)}
                className="rounded-xl bg-[#2d7d62] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#236350] disabled:cursor-default disabled:opacity-60"
              >
                {validCoupon ? 'Applied' : 'Apply'}
              </button>
            </span>
          </div>
          {fieldErrors.couponCode && (
            <p id="referral-couponCode-error" role="alert" className="m-0 text-xs font-medium text-rose-600">
              {fieldErrors.couponCode}
            </p>
          )}
          {coupon?.check.valid && !fieldErrors.couponCode && (
            <p className="m-0 flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300" data-testid="coupon-valid">
              <Icon name="checkCircle" className="h-4 w-4" />
              Valid coupon{coupon.check.name ? `: ${coupon.check.name}` : ''}
            </p>
          )}
        </div>
        {text('businessName')}
        {text('contactName', { autoComplete: 'name' })}
        {text('email', { type: 'email', autoComplete: 'email' })}
        {/* Country code picker in the box, like every phone field in the app (owner request 2026-12-07). */}
        <Field id="referral-phone" label={LABELS.phone} required error={fieldErrors.phone}>
          <PhoneInput
            id="referral-phone"
            autoComplete="tel"
            value={values.phone}
            onChange={(phone) => set('phone')({ target: { value: phone } })}
            aria-invalid={fieldErrors.phone ? true : undefined}
            aria-describedby={fieldErrors.phone ? 'referral-phone-error' : undefined}
          />
        </Field>
        {/* Full width, below the pairs, now that the coupon has its own line. */}
        <div className="sm:col-span-2">{text('address', { autoComplete: 'street-address' })}</div>
      </div>

      <fieldset className="m-0 flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700" aria-label="Locations and rooms">
        <legend className="px-1 text-sm font-bold text-slate-800 dark:text-slate-100">
          Locations and rooms <span className="text-rose-600">*</span>
        </legend>
        {locations.map((location, index) => (
          <div key={index} className="flex flex-col gap-1">
            <div className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
              <div className="flex flex-col gap-1">
                <label htmlFor={`referral-location-${index}-name`} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Location {index + 1}
                </label>
                <input
                  id={`referral-location-${index}-name`}
                  className={inputClass}
                  value={location.name}
                  placeholder="e.g. Kochi"
                  onChange={(event) => setLocation(index, { name: event.target.value })}
                  aria-invalid={locationErrors[index] ? true : undefined}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`referral-location-${index}-rooms`} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Rooms
                </label>
                <input
                  id={`referral-location-${index}-rooms`}
                  className={`${inputClass} tabular-nums`}
                  inputMode="numeric"
                  value={location.rooms}
                  onChange={(event) => setLocation(index, { rooms: event.target.value.replace(/[^0-9]/g, '') })}
                  aria-invalid={locationErrors[index] ? true : undefined}
                />
              </div>
              <Button variant="ghost" size="toolbar" aria-label={`Remove location ${index + 1}`} disabled={locations.length === 1} onClick={() => removeLocation(index)}>
                <Icon name="trash" className="h-4 w-4" />
              </Button>
            </div>
            {locationErrors[index] && (
              <p className="m-0 text-xs font-medium text-rose-600" role="alert">
                {locationErrors[index]}
              </p>
            )}
          </div>
        ))}
        <div>
          <Button variant="secondary" size="sm" disabled={locations.length >= RESELLER_MAX_LOCATIONS} onClick={() => setLocations((current) => [...current, EMPTY_LOCATION])}>
            <Icon name="plus" className="h-4 w-4" />
            Add location
          </Button>
        </div>
      </fieldset>

      {pricingState.loading && !pricingState.data ? null : !pricing ? (
        <p className="m-0 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" role="status">
          Pricing has not been set up yet, so a business cannot be registered. Please contact CloudInn.
        </p>
      ) : quote ? (
        <QuoteSummary quote={quote} missingCommission="Enter a valid coupon code to see the commission." />
      ) : (
        <p className="m-0 text-sm text-slate-500">Enter every location with its rooms to see the total amount and the commission.</p>
      )}

      <FormErrors messages={errors} />
      <div className="flex flex-col gap-2">
        {/* The brand green of the login and landing pages (#2d7d62), full width (owner request 2026-12-07 "matches modern theme green"). */}
        <button
          type="submit"
          disabled={!canSubmit || busy}
          aria-busy={busy || undefined}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-0 bg-[#2d7d62] px-6 text-base font-bold text-white shadow-lg shadow-[#2d7d62]/25 transition-all hover:bg-[#236350] hover:shadow-xl hover:shadow-[#2d7d62]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2d7d62] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100"
        >
          {busy ? <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="send" className="h-5 w-5" />}
          Submit referral
        </button>
        {!canSubmit && pricing && <span className="text-center text-xs text-slate-500">The total amount and the commission must be shown before the business can be sent.</span>}
      </div>
    </form>
  );
}
