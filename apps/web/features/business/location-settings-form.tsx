// "Location Details" card of the Settings page (owner request 2026-11-24): a business Admin edits the active location's
// name, address, phone, tax rate, tax number (owner request 2026-11-24), standard check-in and check-out times, and Google
// review link (owner request 2026-11-28). The ID upload rule (2026-11-27) and the guest feedback link (2026-11-28) left this
// form at the owner's request; the form no longer sends them, so each location's saved values are unchanged (the Super
// Admin still sets the feedback link on the location form). The
// 24-hour check-in setting with its grace minutes and full-day limit (owner request 2026-12-10) is here too, and the
// attendance area and rules, the same fields as on the Super Admin's location form (owner request 2026-12-13), only
// while the business has the Attendance feature (owner request 2026-12-21); while it is off nothing about attendance is
// sent, so the saved area and rules come back unchanged when it is switched on again. The code, time zone, and currency
// are shown for reference; they stay with the Super Admin.
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { OVERSTAY_LIMITS, STAY_TIMING_LABELS, STAY_TIMING_POLICIES, type BusinessLocationSettings, type BusinessSessionInfo, type StayTimingPolicy } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiGet, apiRequest, errorMessages } from '@/lib/api-client';
import { useBusinessSession } from './business-session';
import { PhoneInput } from '@/components/ui/phone-input';
import { AttendanceSettingsFields, attendanceSettingsErrors, attendanceSettingsValues, type AttendanceSettingsErrors, type AttendanceSettingsValues } from '@/features/attendance/attendance-settings-fields';

// The form's values (text as typed), the attendance fields included.
interface Values extends AttendanceSettingsValues {
  name: string;
  address: string;
  phone: string;
  taxRatePercent: string;
  taxNumber: string;
  standardCheckInTime: string;
  standardCheckOutTime: string;
  googleReviewUrl: string;
  stayTimingPolicy: StayTimingPolicy;
  overstayGraceMinutes: string;
  overstayFullDayAfterHours: string;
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
    googleReviewUrl: location.googleReviewUrl ?? '',
    stayTimingPolicy: location.stayTimingPolicy,
    overstayGraceMinutes: String(location.overstayGraceMinutes),
    overstayFullDayAfterHours: String(location.overstayFullDayAfterHours),
    ...attendanceSettingsValues(location),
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
  const review = values.googleReviewUrl.trim();
  if (review && !/^https:\/\/\S+$/i.test(review)) problems.push('Google review link: enter a link starting with https://, or leave it empty.');
  const grace = values.overstayGraceMinutes.trim();
  if (!/^\d{1,3}$/.test(grace) || Number(grace) > OVERSTAY_LIMITS.maxGraceMinutes) problems.push(`Grace minutes: enter 0 to ${OVERSTAY_LIMITS.maxGraceMinutes}.`);
  const fullDay = values.overstayFullDayAfterHours.trim();
  if (!/^\d{1,2}$/.test(fullDay) || Number(fullDay) < OVERSTAY_LIMITS.minFullDayAfterHours || Number(fullDay) > OVERSTAY_LIMITS.maxFullDayAfterHours) {
    problems.push(`Full extra day after: enter ${OVERSTAY_LIMITS.minFullDayAfterHours} to ${OVERSTAY_LIMITS.maxFullDayAfterHours} hours.`);
  }
  return problems;
}

// Renders the card's form for the active location.
export function LocationSettingsForm() {
  const notify = useNotify();
  const { setInfo, hasFeature } = useBusinessSession();
  const showAttendance = hasFeature('attendance');
  const { data, error, loading, reload } = useApiQuery<BusinessLocationSettings>('/location');
  const [values, setValues] = useState<Values | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // The attendance fields' problems, shown beside each field.
  const [attendanceErrors, setAttendanceErrors] = useState<AttendanceSettingsErrors>({});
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
    const attendanceProblems = showAttendance ? attendanceSettingsErrors(values) : {};
    setErrors(problems);
    setAttendanceErrors(attendanceProblems);
    if (problems.length > 0 || Object.keys(attendanceProblems).length > 0) return;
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
          googleReviewUrl: values.googleReviewUrl.trim(),
          stayTimingPolicy: values.stayTimingPolicy,
          overstayGraceMinutes: Number(values.overstayGraceMinutes.trim()),
          overstayFullDayAfterHours: Number(values.overstayFullDayAfterHours.trim()),
          // Sent as typed, like the Super Admin's form: the server trims them and turns empty fields into "not set".
          ...(showAttendance
            ? {
                attendanceLatitude: values.attendanceLatitude,
                attendanceLongitude: values.attendanceLongitude,
                attendanceRadiusMeters: values.attendanceRadiusMeters,
                attendanceEnabled: values.attendanceEnabled,
                attendanceShiftStart: values.attendanceShiftStart,
                attendanceLateGraceMinutes: values.attendanceLateGraceMinutes,
                attendanceCheckInFrom: values.attendanceCheckInFrom,
                attendanceCheckInUntil: values.attendanceCheckInUntil,
                attendanceCheckOutPolicy: values.attendanceCheckOutPolicy,
                attendancePhotoRetentionDays: values.attendancePhotoRetentionDays,
              }
            : {}),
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
        <p className="m-0 text-xs text-slate-500 sm:col-span-3">The code, time zone, and currency are set by CloudMyHotel support. Ask them if these need to change.</p>
      </dl>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="location-name" label="Location Name" required>
          <input id="location-name" className={inputClass} value={values.name} maxLength={160} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field id="location-phone" label="Phone">
          <PhoneInput id="location-phone" autoComplete="tel" value={values.phone} maxLength={40} onChange={(value) => set('phone', value)} />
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
          <Field id="location-google-review" label="Google Review Link" hint="Added to the bill's WhatsApp message after checkout. Must start with https://. Leave empty for none.">
            <input id="location-google-review" type="url" inputMode="url" className={inputClass} value={values.googleReviewUrl} maxLength={500} placeholder="https://g.page/r/…/review" onChange={(e) => set('googleReviewUrl', e.target.value)} />
          </Field>
        </div>
        <Field id="location-check-in" label="Standard Check-in Time" hint="When guests usually arrive. Used for advance bookings." required>
          <input id="location-check-in" type="time" className={inputClass} value={values.standardCheckInTime} onChange={(e) => set('standardCheckInTime', e.target.value)} />
        </Field>
        <Field id="location-check-out" label="Standard Check-out Time" hint="When guests leave on a common check-out. Staff can change it at check-in." required>
          <input id="location-check-out" type="time" className={inputClass} value={values.standardCheckOutTime} onChange={(e) => set('standardCheckOutTime', e.target.value)} />
        </Field>
        <div className="md:col-span-2">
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
            <select id="location-stay-timing" className={inputClass} value={values.stayTimingPolicy} onChange={(e) => set('stayTimingPolicy', e.target.value as StayTimingPolicy)}>
              {STAY_TIMING_POLICIES.map((policy) => (
                <option key={policy} value={policy}>
                  {STAY_TIMING_LABELS[policy]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id="location-grace" label="Grace Minutes" hint="Free late time before extra hours are charged, for 24-hour and hourly stays. For example, 60 = up to 1 hour late is free." required>
          <input id="location-grace" inputMode="numeric" className={inputClass} value={values.overstayGraceMinutes} maxLength={3} onChange={(e) => set('overstayGraceMinutes', e.target.value)} />
        </Field>
        <Field id="location-full-day" label="Full Extra Day After (hours)" hint="24-hour stays: a guest who stays more than this many hours late pays one more full day instead of extra hours." required>
          <input id="location-full-day" inputMode="numeric" className={inputClass} value={values.overstayFullDayAfterHours} maxLength={2} onChange={(e) => set('overstayFullDayAfterHours', e.target.value)} />
        </Field>
      </div>

      {showAttendance && (
        <fieldset className="m-0 flex flex-col gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Staff Attendance</legend>
          <AttendanceSettingsFields
            values={values}
            onChange={(changes) => {
              setValues((current) => (current ? { ...current, ...changes } : current));
              setAttendanceErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(changes).map((key) => [key, undefined])) }));
            }}
            errors={attendanceErrors}
          />
        </fieldset>
      )}

      <FormErrors messages={errors} />
      <div>
        <Button type="submit" busy={busy}>
          Save Location Details
        </Button>
      </div>
    </form>
  );
}
