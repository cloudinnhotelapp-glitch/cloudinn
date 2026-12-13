// A location's attendance settings (area, on/off, shift start and late grace, punch-in window, punch-out policy, photo
// retention), shared by the Super Admin's location form and the business Admin's Settings > Location Details so both show
// the same fields with the same checks (owner request 2026-12-13 "add super admin location setting same fields in business
// admin location setting").
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/fields';
import { errorMessages } from '@/lib/api-client';
import { readPosition } from './attendance-parts';

// The attendance fields as typed.
export interface AttendanceSettingsValues {
  attendanceLatitude: string;
  attendanceLongitude: string;
  attendanceRadiusMeters: string;
  attendanceEnabled: boolean;
  attendanceShiftStart: string;
  attendanceLateGraceMinutes: string;
  attendanceCheckInFrom: string;
  attendanceCheckInUntil: string;
  attendanceCheckOutPolicy: 'INSIDE_AREA' | 'ANY_LOCATION';
  attendancePhotoRetentionDays: string;
}

// The saved attendance settings of a location, as the API returns them.
export interface SavedAttendanceSettings {
  attendanceLatitude: string | null;
  attendanceLongitude: string | null;
  attendanceRadiusMeters: number | null;
  attendanceEnabled: boolean;
  attendanceShiftStart: string | null;
  attendanceLateGraceMinutes: number;
  attendanceCheckInFrom: string | null;
  attendanceCheckInUntil: string | null;
  attendanceCheckOutPolicy: 'INSIDE_AREA' | 'ANY_LOCATION';
  attendancePhotoRetentionDays: number | null;
}

// Fills the fields from saved settings, or the defaults of a new location.
export function attendanceSettingsValues(location?: SavedAttendanceSettings): AttendanceSettingsValues {
  return {
    attendanceLatitude: location?.attendanceLatitude ?? '',
    attendanceLongitude: location?.attendanceLongitude ?? '',
    attendanceRadiusMeters: location?.attendanceRadiusMeters?.toString() ?? '',
    attendanceEnabled: location?.attendanceEnabled ?? true,
    attendanceShiftStart: location?.attendanceShiftStart ?? '',
    attendanceLateGraceMinutes: String(location?.attendanceLateGraceMinutes ?? 0),
    attendanceCheckInFrom: location?.attendanceCheckInFrom ?? '',
    attendanceCheckInUntil: location?.attendanceCheckInUntil ?? '',
    attendanceCheckOutPolicy: location?.attendanceCheckOutPolicy ?? 'INSIDE_AREA',
    attendancePhotoRetentionDays: location?.attendancePhotoRetentionDays?.toString() ?? '',
  };
}

// One message per field with a problem.
export type AttendanceSettingsErrors = Partial<Record<keyof AttendanceSettingsValues, string>>;

// "HH:mm" in 24-hour time, as on the server.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Checks the same rules as the server so most mistakes are shown before saving.
export function attendanceSettingsErrors(values: AttendanceSettingsValues): AttendanceSettingsErrors {
  const errors: AttendanceSettingsErrors = {};
  if (values.attendanceShiftStart && !TIME.test(values.attendanceShiftStart)) errors.attendanceShiftStart = 'Enter a time such as 09:00.';
  if (!/^\d{1,3}$/.test(values.attendanceLateGraceMinutes) || Number(values.attendanceLateGraceMinutes) > 240) errors.attendanceLateGraceMinutes = 'Enter 0 to 240 minutes.';
  if (Boolean(values.attendanceCheckInFrom) !== Boolean(values.attendanceCheckInUntil)) errors.attendanceCheckInUntil = 'Enter both ends of the window, or neither.';
  else if (values.attendanceCheckInFrom && values.attendanceCheckInFrom >= values.attendanceCheckInUntil) errors.attendanceCheckInUntil = 'The window must start before it ends.';
  const retention = values.attendancePhotoRetentionDays.trim();
  if (retention && (!/^\d{1,4}$/.test(retention) || Number(retention) < 1 || Number(retention) > 3650)) errors.attendancePhotoRetentionDays = 'Enter 1 to 3650 days, or leave it empty.';
  const latitude = values.attendanceLatitude.trim();
  const longitude = values.attendanceLongitude.trim();
  const radius = values.attendanceRadiusMeters.trim();
  if (latitude || longitude || radius) {
    if (!/^-?\d{1,2}(\.\d{1,6})?$/.test(latitude) || Math.abs(Number(latitude)) > 90) errors.attendanceLatitude = 'Enter a latitude from -90 to 90 (up to 6 decimals).';
    if (!/^-?\d{1,3}(\.\d{1,6})?$/.test(longitude) || Math.abs(Number(longitude)) > 180) errors.attendanceLongitude = 'Enter a longitude from -180 to 180 (up to 6 decimals).';
    if (!/^\d{2,4}$/.test(radius) || Number(radius) < 10 || Number(radius) > 5000) errors.attendanceRadiusMeters = 'Enter a radius from 10 to 5000 metres.';
  }
  return errors;
}

// Props: the current values, a change callback (given only the fields that changed), and the field messages.
export interface AttendanceSettingsFieldsProps {
  values: AttendanceSettingsValues;
  onChange: (changes: Partial<AttendanceSettingsValues>) => void;
  errors: AttendanceSettingsErrors;
}

// Renders the attendance fields, with "Use my current location" to fill the area's centre from this device.
export function AttendanceSettingsFields({ values, onChange, errors }: AttendanceSettingsFieldsProps) {
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const text = (key: Exclude<keyof AttendanceSettingsValues, 'attendanceEnabled' | 'attendanceCheckOutPolicy'>) => (value: string) => onChange({ [key]: value });

  // Fills the latitude and longitude from this device's current position (6 decimals), noting how accurate it was.
  async function useCurrentLocation() {
    setLocating(true);
    setLocateNote(null);
    try {
      const position = await readPosition();
      const accuracy = Math.round(position.accuracy);
      onChange({ attendanceLatitude: position.latitude.toFixed(6), attendanceLongitude: position.longitude.toFixed(6), attendanceRadiusMeters: values.attendanceRadiusMeters.trim() || '100' });
      setLocateNote(
        accuracy > 50
          ? { tone: 'warn', text: `Location filled, but this device is only accurate to about ${accuracy} m. For a precise point, do this on a phone at the property.` }
          : { tone: 'ok', text: `Location filled (accurate to about ${accuracy} m). Save to keep it.` },
      );
    } catch (error) {
      setLocateNote({ tone: 'error', text: errorMessages(error).join(' ') });
    } finally {
      setLocating(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id="location-attendance-latitude" label="Attendance latitude" hint="Staff can mark attendance only inside this area. Leave all three empty to turn it off." error={errors.attendanceLatitude}>
          <input id="location-attendance-latitude" inputMode="decimal" className={inputClass} value={values.attendanceLatitude} onChange={(e) => text('attendanceLatitude')(e.target.value)} />
        </Field>
        <Field id="location-attendance-longitude" label="Attendance longitude" error={errors.attendanceLongitude}>
          <input id="location-attendance-longitude" inputMode="decimal" className={inputClass} value={values.attendanceLongitude} onChange={(e) => text('attendanceLongitude')(e.target.value)} />
        </Field>
        <Field id="location-attendance-radius" label="Allowed radius (metres)" error={errors.attendanceRadiusMeters}>
          <input id="location-attendance-radius" inputMode="numeric" className={inputClass} value={values.attendanceRadiusMeters} onChange={(e) => text('attendanceRadiusMeters')(e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="soft" size="sm" busy={locating} onClick={useCurrentLocation}>
          Use my current location
        </Button>
        {locateNote ? (
          <p role="status" data-testid="locate-note" className={`text-xs ${locateNote.tone === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : locateNote.tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-red-600 dark:text-red-400'}`}>
            {locateNote.text}
          </p>
        ) : null}
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={values.attendanceEnabled} onChange={(e) => onChange({ attendanceEnabled: e.target.checked })} />
        Attendance enabled at this location
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="location-attendance-shift" label="Shift start" hint="Used to mark late arrivals. Leave empty to turn late tracking off." error={errors.attendanceShiftStart}>
          <input id="location-attendance-shift" type="time" className={inputClass} value={values.attendanceShiftStart} onChange={(e) => text('attendanceShiftStart')(e.target.value)} />
        </Field>
        <Field id="location-attendance-grace" label="Late grace (minutes)" error={errors.attendanceLateGraceMinutes}>
          <input id="location-attendance-grace" inputMode="numeric" className={inputClass} value={values.attendanceLateGraceMinutes} onChange={(e) => text('attendanceLateGraceMinutes')(e.target.value)} />
        </Field>
        <Field id="location-attendance-from" label="Punch-in allowed from" hint="Leave both empty to allow any time." error={errors.attendanceCheckInFrom}>
          <input id="location-attendance-from" type="time" className={inputClass} value={values.attendanceCheckInFrom} onChange={(e) => text('attendanceCheckInFrom')(e.target.value)} />
        </Field>
        <Field id="location-attendance-until" label="Punch-in allowed until" error={errors.attendanceCheckInUntil}>
          <input id="location-attendance-until" type="time" className={inputClass} value={values.attendanceCheckInUntil} onChange={(e) => text('attendanceCheckInUntil')(e.target.value)} />
        </Field>
        <Field id="location-attendance-policy" label="Punch-out policy">
          <select id="location-attendance-policy" className={inputClass} value={values.attendanceCheckOutPolicy} onChange={(e) => onChange({ attendanceCheckOutPolicy: e.target.value as AttendanceSettingsValues['attendanceCheckOutPolicy'] })}>
            <option value="INSIDE_AREA">Must be inside the attendance area</option>
            <option value="ANY_LOCATION">Allowed anywhere (position recorded)</option>
          </select>
        </Field>
        <Field id="location-attendance-retention" label="Keep photos for (days)" hint="Leave empty to keep them." error={errors.attendancePhotoRetentionDays}>
          <input id="location-attendance-retention" inputMode="numeric" className={inputClass} value={values.attendancePhotoRetentionDays} onChange={(e) => text('attendancePhotoRetentionDays')(e.target.value)} />
        </Field>
      </div>
    </>
  );
}
