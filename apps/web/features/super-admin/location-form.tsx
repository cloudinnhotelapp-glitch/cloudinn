// Form for creating or editing a location (name, code, contact details, time zone, currency, tax rate, and the front-desk
// settings of Phase 6.6: standard check-in and check-out times, and whether an uploaded guest ID is required).
// The fields a business Admin edits on Settings > Location Details are here with the same labels, the check-in type with its
// grace minutes and full-day limit included (owner request 2026-12-13 "super admin location setting fields same in business admin").
'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { OVERSTAY_LIMITS, STAY_TIMING_LABELS, STAY_TIMING_POLICIES, type LocationDetail, type StayTimingPolicy } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { errorMessages } from '@/lib/api-client';
import { AttendanceSettingsFields, attendanceSettingsErrors, attendanceSettingsValues, type AttendanceSettingsValues } from '@/features/attendance/attendance-settings-fields';
import { PhoneInput } from '@/components/ui/phone-input';

// Values the form edits.
// The attendance fields come from the shared AttendanceSettingsFields, also used on the business Admin's Location Details.
export interface LocationFormValues extends AttendanceSettingsValues {
  name: string;
  code: string;
  address: string;
  phone: string;
  timezone: string;
  currencyCode: string;
  taxRatePercent: string;
  taxNumber: string;
  standardCheckInTime: string;
  standardCheckOutTime: string;
  stayTimingPolicy: StayTimingPolicy;
  overstayGraceMinutes: string;
  overstayFullDayAfterHours: string;
  requireIdDocumentUpload: boolean;
  googleReviewUrl: string;
}

// Turns an existing location (or nothing) into form values; new locations default to the browser's time zone.
export function locationFormValues(location?: LocationDetail): LocationFormValues {
  return {
    name: location?.name ?? '',
    code: location?.code ?? '',
    address: location?.address ?? '',
    phone: location?.phone ?? '',
    timezone: location?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    currencyCode: location?.currencyCode ?? '',
    taxRatePercent: location?.taxRatePercent ?? '0',
    taxNumber: location?.taxNumber ?? '',
    standardCheckInTime: location?.standardCheckInTime ?? '14:00',
    standardCheckOutTime: location?.standardCheckOutTime ?? '11:00',
    // New locations start with the database defaults.
    stayTimingPolicy: location?.stayTimingPolicy ?? 'FIXED_TIMES',
    overstayGraceMinutes: String(location?.overstayGraceMinutes ?? 60),
    overstayFullDayAfterHours: String(location?.overstayFullDayAfterHours ?? 6),
    requireIdDocumentUpload: location?.requireIdDocumentUpload ?? false,
    googleReviewUrl: location?.googleReviewUrl ?? '',
    ...attendanceSettingsValues(location),
  };
}

// "HH:mm" in 24-hour time, as on the server.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Field-level error messages.
type FieldErrors = Partial<Record<keyof LocationFormValues, string>>;

// Checks the same rules as the server so most mistakes are shown before submitting.
function validate(values: LocationFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (values.name.trim().length < 2) errors.name = 'Enter a name of at least 2 characters.';
  if (!/^[A-Z0-9-]{2,12}$/.test(values.code.trim().toUpperCase())) errors.code = 'Use 2-12 letters, digits, or dashes.';
  if (!values.timezone) errors.timezone = 'Choose a time zone.';
  if (!/^[A-Z]{3}$/.test(values.currencyCode.trim().toUpperCase())) errors.currencyCode = 'Use a 3-letter currency code such as INR.';
  const tax = values.taxRatePercent.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(tax) || Number(tax) > 100) errors.taxRatePercent = 'Enter a percentage from 0 to 100 (up to 2 decimals).';
  const taxNumber = values.taxNumber.trim().toUpperCase();
  if (taxNumber && !/^[A-Z0-9](?:[A-Z0-9 /-]{0,28}[A-Z0-9])?$/.test(taxNumber)) errors.taxNumber = 'Use up to 30 letters, digits, spaces, dashes, or slashes, or leave it empty.';
  if (!TIME.test(values.standardCheckInTime)) errors.standardCheckInTime = 'Enter a time such as 14:00.';
  if (!TIME.test(values.standardCheckOutTime)) errors.standardCheckOutTime = 'Enter a time such as 11:00.';
  const grace = values.overstayGraceMinutes.trim();
  if (!/^\d{1,3}$/.test(grace) || Number(grace) > OVERSTAY_LIMITS.maxGraceMinutes) errors.overstayGraceMinutes = `Enter 0 to ${OVERSTAY_LIMITS.maxGraceMinutes} minutes.`;
  const fullDay = values.overstayFullDayAfterHours.trim();
  if (!/^\d{1,2}$/.test(fullDay) || Number(fullDay) < OVERSTAY_LIMITS.minFullDayAfterHours || Number(fullDay) > OVERSTAY_LIMITS.maxFullDayAfterHours) {
    errors.overstayFullDayAfterHours = `Enter ${OVERSTAY_LIMITS.minFullDayAfterHours} to ${OVERSTAY_LIMITS.maxFullDayAfterHours} hours.`;
  }
  if (values.googleReviewUrl.trim() && !/^https:\/\/\S+$/.test(values.googleReviewUrl.trim())) errors.googleReviewUrl = 'Enter a full https link, or leave it empty.';
  return { ...errors, ...attendanceSettingsErrors(values) };
}

// Props: starting values, the submit text, and the save callback (which throws on server errors).
export interface LocationFormProps {
  initial: LocationFormValues;
  submitLabel: string;
  onSubmit: (values: LocationFormValues) => Promise<void>;
  onCancel?: () => void;
  /** Uses the full width: the fields sit in two or three columns instead of one narrow column. */
  wide?: boolean;
}

// Renders the location fields with validation and server error display.
export function LocationForm({ initial, submitLabel, onSubmit, onCancel, wide = false }: LocationFormProps) {
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // This device's current time zone (the default for new locations).
  const deviceZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  // Time zones offered in the list (always including the current value and this device's zone, which may be aliases such as Asia/Kolkata).
  const timeZones = useMemo(() => {
    const zones = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', deviceZone]);
    if (initial.timezone) zones.add(initial.timezone);
    return [...zones].sort();
  }, [initial.timezone, deviceZone]);

  // Updates one field.
  const set = (key: Exclude<keyof LocationFormValues, 'requireIdDocumentUpload' | 'attendanceEnabled' | 'stayTimingPolicy'>) => (value: string) => setValues((current) => ({ ...current, [key]: value }));

  // Validates and submits the form.
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems = validate(values);
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    setErrors([]);
    try {
      await onSubmit({ ...values, code: values.code.trim().toUpperCase(), currencyCode: values.currencyCode.trim().toUpperCase(), googleReviewUrl: values.googleReviewUrl.trim(), taxNumber: values.taxNumber.trim().toUpperCase(), overstayGraceMinutes: values.overstayGraceMinutes.trim(), overstayFullDayAfterHours: values.overstayFullDayAfterHours.trim() });
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className={`flex flex-col gap-4 ${wide ? '' : 'max-w-xl'}`} noValidate>
      {/* Wide: the main fields flow into two or three columns; otherwise they stay in one column. */}
      <div className={wide ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'contents'}>
      <Field id="location-name" label="Location Name" error={fieldErrors.name} required>
        <input id="location-name" className={inputClass} aria-invalid={!!fieldErrors.name} maxLength={160} value={values.name} onChange={(e) => set('name')(e.target.value)} />
      </Field>
      <Field id="location-code" label="Code" hint="Short code used on printed GRC and bill numbers, for example ERN (2–12 letters, digits, or dashes)." error={fieldErrors.code} required>
        <input id="location-code" className={`${inputClass} uppercase`} aria-invalid={!!fieldErrors.code} maxLength={12} value={values.code} onChange={(e) => set('code')(e.target.value)} />
      </Field>
      <Field id="location-address" label="Address">
        <textarea id="location-address" className={inputClass} rows={2} maxLength={500} value={values.address} onChange={(e) => set('address')(e.target.value)} />
      </Field>
      <Field id="location-phone" label="Phone">
        <PhoneInput id="location-phone" maxLength={40} value={values.phone} onChange={(value) => set('phone')(value)} />
      </Field>
      <div className="flex flex-col gap-1">
        <Field id="location-timezone" label="Time zone" hint={`This device's time zone is ${deviceZone}; new locations start with it.`} error={fieldErrors.timezone} required>
          <select id="location-timezone" className={inputClass} value={values.timezone} onChange={(e) => set('timezone')(e.target.value)}>
            {timeZones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </Field>
        {/* One click back to this device's current time zone (owner request 2026-11-26: "time zone based on current zone"). */}
        {values.timezone !== deviceZone && (
          <button type="button" className="w-fit cursor-pointer border-none bg-transparent p-0 text-xs font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300" onClick={() => set('timezone')(deviceZone)}>
            Use {deviceZone}
          </button>
        )}
      </div>
      <div className={wide ? 'contents' : 'grid grid-cols-2 gap-4'}>
        <Field id="location-currency" label="Currency" error={fieldErrors.currencyCode} required>
          <input
            id="location-currency"
            className={`${inputClass} uppercase`}
            aria-invalid={!!fieldErrors.currencyCode}
            maxLength={3}
            placeholder="INR"
            value={values.currencyCode}
            onChange={(e) => set('currencyCode')(e.target.value)}
          />
        </Field>
        <Field id="location-tax" label="Tax Rate (%)" error={fieldErrors.taxRatePercent} required>
          <input
            id="location-tax"
            inputMode="decimal"
            className={inputClass}
            aria-invalid={!!fieldErrors.taxRatePercent}
            value={values.taxRatePercent}
            onChange={(e) => set('taxRatePercent')(e.target.value)}
          />
        </Field>
        <Field id="location-tax-number" label={values.currencyCode.trim().toUpperCase() === 'INR' || !values.currencyCode.trim() ? 'Tax Number (GSTIN)' : 'Tax Number'} hint="Printed on bills. Leave empty for none." error={fieldErrors.taxNumber}>
          <input
            id="location-tax-number"
            className={`${inputClass} uppercase`}
            maxLength={30}
            autoComplete="off"
            aria-invalid={!!fieldErrors.taxNumber}
            value={values.taxNumber}
            onChange={(e) => set('taxNumber')(e.target.value)}
          />
        </Field>
      </div>
      </div>
      <fieldset className="m-0 flex flex-col gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Front desk settings</legend>
        <div className={`grid grid-cols-2 gap-4 ${wide ? 'lg:grid-cols-3' : ''}`}>
          <Field id="location-check-in-time" label="Standard Check-in Time" hint="When guests usually arrive. Used for advance bookings." error={fieldErrors.standardCheckInTime} required>
            <input id="location-check-in-time" type="time" className={inputClass} value={values.standardCheckInTime} onChange={(e) => set('standardCheckInTime')(e.target.value)} />
          </Field>
          <Field id="location-check-out-time" label="Standard Check-out Time" hint="When guests leave on a common check-out. Staff can change it at check-in." error={fieldErrors.standardCheckOutTime} required>
            <input id="location-check-out-time" type="time" className={inputClass} value={values.standardCheckOutTime} onChange={(e) => set('standardCheckOutTime')(e.target.value)} />
          </Field>
          <Field
            id="location-stay-timing"
            label="Default Check-out Type"
            hint={
              values.stayTimingPolicy === 'TWENTY_FOUR_HOURS'
                ? 'Each day lasts 24 hours from the time the guest arrives (arrive 3:00 pm, leave 3:00 pm the next day). This is the starting choice at check-in; staff can change it for each guest.'
                : 'Guests leave by the standard check-out time above, and each night is charged by date. This is the starting choice at check-in; staff can change it for each guest.'
            }
            required
          >
            <select id="location-stay-timing" className={inputClass} value={values.stayTimingPolicy} onChange={(e) => setValues((current) => ({ ...current, stayTimingPolicy: e.target.value as StayTimingPolicy }))}>
              {STAY_TIMING_POLICIES.map((policy) => (
                <option key={policy} value={policy}>
                  {STAY_TIMING_LABELS[policy]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="location-grace" label="Grace Minutes" hint="Free late time before extra hours are charged, for 24-hour and hourly stays. For example, 60 = up to 1 hour late is free." error={fieldErrors.overstayGraceMinutes} required>
            <input id="location-grace" inputMode="numeric" className={inputClass} aria-invalid={!!fieldErrors.overstayGraceMinutes} maxLength={3} value={values.overstayGraceMinutes} onChange={(e) => set('overstayGraceMinutes')(e.target.value)} />
          </Field>
          <Field id="location-full-day" label="Full Extra Day After (hours)" hint="24-hour stays: a guest who stays more than this many hours late pays one more full day instead of extra hours." error={fieldErrors.overstayFullDayAfterHours} required>
            <input id="location-full-day" inputMode="numeric" className={inputClass} aria-invalid={!!fieldErrors.overstayFullDayAfterHours} maxLength={2} value={values.overstayFullDayAfterHours} onChange={(e) => set('overstayFullDayAfterHours')(e.target.value)} />
          </Field>
        </div>
        {/* The "Require an uploaded ID document" option is no longer shown here (owner request 2026-11-26); the saved value is kept as it is. */}
        {/* The guest feedback link was removed everywhere (owner request 2026-11-28). */}
        <Field id="location-google-review-url" label="Google Review Link" hint="Added to the bill's WhatsApp message after checkout. Must start with https://. Leave empty for none." error={fieldErrors.googleReviewUrl}>
          <input
            id="location-google-review-url"
            type="url"
            inputMode="url"
            maxLength={500}
            placeholder="https://"
            className={inputClass}
            value={values.googleReviewUrl}
            onChange={(e) => set('googleReviewUrl')(e.target.value)}
          />
        </Field>
        <AttendanceSettingsFields
          values={values}
          onChange={(changes) => {
            setValues((current) => ({ ...current, ...changes }));
            setFieldErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(changes).map((key) => [key, undefined])) }));
          }}
          errors={fieldErrors}
        />
      </fieldset>
      <FormErrors messages={errors} />
      <div className="flex gap-2">
        <Button type="submit" busy={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
