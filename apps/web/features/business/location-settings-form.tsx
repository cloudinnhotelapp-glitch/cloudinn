// "Location Details" card of the Settings page (owner request 2026-11-24): a business Admin edits the active location's
// name, address, phone, tax rate, tax number (owner request 2026-11-24), standard check-in and check-out times, ID upload rule, and guest feedback link. The
// code, time zone, and currency are shown for reference; they stay with the Super Admin, like the attendance area.
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { BusinessLocationSettings, BusinessSessionInfo } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiGet, apiRequest, errorMessages } from '@/lib/api-client';
import { useBusinessSession } from './business-session';

// The form's values (text as typed).
interface Values {
  name: string;
  address: string;
  phone: string;
  taxRatePercent: string;
  taxNumber: string;
  standardCheckInTime: string;
  standardCheckOutTime: string;
  requireIdDocumentUpload: boolean;
  guestFeedbackUrl: string;
}

// Fills the form from the saved details.
function valuesOf(location: BusinessLocationSettings): Values {
  return {
    name: location.name,
    address: location.address ?? '',
    phone: location.phone ?? '',
    taxRatePercent: location.taxRatePercent,
    taxNumber: location.taxNumber ?? '',
    standardCheckInTime: location.standardCheckInTime,
    standardCheckOutTime: location.standardCheckOutTime,
    requireIdDocumentUpload: location.requireIdDocumentUpload,
    guestFeedbackUrl: location.guestFeedbackUrl ?? '',
  };
}

// Same rules as the server, checked first so mistakes are explained without a round trip.
function problemsOf(values: Values): string[] {
  const problems: string[] = [];
  const name = values.name.trim();
  if (name.length < 2 || name.length > 160) problems.push('Location name: enter 2 to 160 characters.');
  if (!/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/.test(values.taxRatePercent.trim())) problems.push('Tax rate: enter a percentage from 0 to 100, with up to 2 decimals (for example 5 or 12.00).');
  const taxNumber = values.taxNumber.trim().toUpperCase();
  if (taxNumber && !/^[A-Z0-9](?:[A-Z0-9 /-]{0,28}[A-Z0-9])?$/.test(taxNumber)) problems.push('Tax number: use up to 30 letters, digits, spaces, dashes, or slashes, or leave it empty.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.standardCheckInTime)) problems.push('Enter the standard check-in time.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.standardCheckOutTime)) problems.push('Enter the standard check-out time.');
  const link = values.guestFeedbackUrl.trim();
  if (link && !/^https:\/\/\S+$/i.test(link)) problems.push('Guest feedback link: enter a link starting with https://, or leave it empty.');
  return problems;
}

// Renders the card's form for the active location.
export function LocationSettingsForm() {
  const notify = useNotify();
  const { setInfo } = useBusinessSession();
  const { data, error, loading, reload } = useApiQuery<BusinessLocationSettings>('/location');
  const [values, setValues] = useState<Values | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the saved details arrive
    if (data) setValues(valuesOf(data));
  }, [data]);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data || !values) return <LoadingState label="Loading location details…" />;

  // Changes one field.
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((current) => (current ? { ...current, [key]: value } : current));

  // Saves the details; the header's location name is refreshed from the session afterwards.
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!values) return;
    const problems = problemsOf(values);
    setErrors(problems);
    if (problems.length > 0) return;
    setBusy(true);
    try {
      const saved = await apiRequest<BusinessLocationSettings>('PATCH', '/location', {
        body: {
          name: values.name.trim(),
          address: values.address.trim(),
          phone: values.phone.trim(),
          taxRatePercent: values.taxRatePercent.trim(),
          taxNumber: values.taxNumber.trim().toUpperCase(),
          standardCheckInTime: values.standardCheckInTime,
          standardCheckOutTime: values.standardCheckOutTime,
          requireIdDocumentUpload: values.requireIdDocumentUpload,
          guestFeedbackUrl: values.guestFeedbackUrl.trim(),
        },
      });
      setValues(valuesOf(saved));
      notify(`${saved.name} saved.`);
      setInfo(await apiGet<BusinessSessionInfo>('/auth/me'));
    } catch (failure) {
      const messages = errorMessages(failure);
      setErrors(messages);
      notify(messages.join(' '), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate aria-label="Location details">
      <dl className="m-0 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-3 dark:border-slate-700 dark:bg-slate-800">
        {[
          ['Location code', data.code],
          ['Time zone', data.timezone],
          ['Currency', data.currencyCode],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="ui-detail-label text-xs font-semibold text-slate-500">{label}</dt>
            <dd className="ui-detail-value m-0 font-semibold text-slate-800 dark:text-slate-100">{value}</dd>
          </div>
        ))}
        <p className="m-0 text-xs text-slate-500 sm:col-span-3">The code, time zone, and currency are set by CloudInn support. Ask them if these need to change.</p>
      </dl>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="location-name" label="Location Name" required>
          <input id="location-name" className={inputClass} value={values.name} maxLength={160} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field id="location-phone" label="Phone">
          <input id="location-phone" type="tel" autoComplete="tel" className={inputClass} value={values.phone} maxLength={40} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <div className="md:col-span-2">
          <Field id="location-address" label="Address">
            <textarea id="location-address" rows={2} className={inputClass} value={values.address} maxLength={500} onChange={(e) => set('address', e.target.value)} />
          </Field>
        </div>
        <Field id="location-tax" label="Tax Rate (%)" hint="Added to taxable charges on bills and booking estimates worked out from now on. Finalized bills keep their tax." required>
          <input id="location-tax" inputMode="decimal" className={inputClass} value={values.taxRatePercent} onChange={(e) => set('taxRatePercent', e.target.value)} />
        </Field>
        <Field id="location-tax-number" label={data.currencyCode === 'INR' ? 'Tax Number (GSTIN)' : 'Tax Number'} hint="Printed on bills. Leave empty for none.">
          <input id="location-tax-number" className={`${inputClass} uppercase`} value={values.taxNumber} maxLength={30} autoComplete="off" onChange={(e) => set('taxNumber', e.target.value)} />
        </Field>
        <div className="md:col-span-2">
          <Field id="location-feedback" label="Guest Feedback Link" hint="Sent in WhatsApp feedback messages. Must start with https://.">
            <input id="location-feedback" type="url" inputMode="url" className={inputClass} value={values.guestFeedbackUrl} maxLength={500} placeholder="https://" onChange={(e) => set('guestFeedbackUrl', e.target.value)} />
          </Field>
        </div>
        <Field id="location-check-in" label="Standard Check-in Time" required>
          <input id="location-check-in" type="time" className={inputClass} value={values.standardCheckInTime} onChange={(e) => set('standardCheckInTime', e.target.value)} />
        </Field>
        <Field id="location-check-out" label="Standard Check-out Time" required>
          <input id="location-check-out" type="time" className={inputClass} value={values.standardCheckOutTime} onChange={(e) => set('standardCheckOutTime', e.target.value)} />
        </Field>
      </div>

      <label htmlFor="location-require-id" className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
        <input id="location-require-id" type="checkbox" className="mt-0.5 h-4 w-4" checked={values.requireIdDocumentUpload} onChange={(e) => set('requireIdDocumentUpload', e.target.checked)} />
        <span>
          <span className="font-semibold">Require an ID upload before check-in</span>
          <span className="block text-xs text-slate-500">Admins and Managers can still check a guest in without it, with a reason.</span>
        </span>
      </label>

      <FormErrors messages={errors} />
      <div>
        <Button type="submit" busy={busy}>
          Save Location Details
        </Button>
      </div>
    </form>
  );
}
