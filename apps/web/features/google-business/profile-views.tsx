// Business Profile, Google Maps, Opening Hours, and Hotel Information pages of Google Business Profile (owner request
// 2026-12-11). Only fields Google's Business Information and Lodging APIs let a merchant edit are editable; everything
// else Google returned is shown read-only. Changes are sent to Google only after the Admin confirms, and "Check with
// Google" asks Google to validate the values without saving them.
'use client';

import { useState } from 'react';
import {
  GOOGLE_DESCRIPTION_MAX,
  GOOGLE_TITLE_MAX,
  GOOGLE_WEEK_DAY_LABELS,
  GOOGLE_WEEK_DAYS,
  googlePeriodProblems,
  type GoogleAddress,
  type GoogleDayHours,
  type GoogleHours,
  type GoogleLodgingView,
  type GoogleMapsView,
  type GoogleProfile,
  type GoogleSpecialDay,
  type UpdateGoogleProfileBody,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Alert, ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { Card, ConnectionLine, formatWhen, GoogleFrame, StaleNotice } from './google-frame';

type Profile = GoogleProfile & { stale: string | null };

function useRefresh(path: string, reload: () => void) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    run: async () => {
      setBusy(true);
      try {
        await apiRequest('POST', path);
        notify('Read again from Google.', 'success');
        reload();
      } catch (error) {
        notify(errorMessages(error).join(' '), 'error');
      } finally {
        setBusy(false);
      }
    },
  };
}

// ───────────── Business Profile ─────────────

export function GoogleProfileView() {
  return (
    <GoogleFrame title="Business Profile" description="Your hotel’s details on Google Search and Maps.">
      {(ctx) => <ProfileEditor canManage={ctx.canManage} footer={<ConnectionLine status={ctx.status} mapping={ctx.mapping} />} />}
    </GoogleFrame>
  );
}

interface ProfileForm {
  title: string;
  description: string;
  primaryPhone: string;
  websiteUri: string;
  address: GoogleAddress;
  openingDate: string;
}

function formFrom(p: Profile): ProfileForm {
  return {
    title: p.title,
    description: p.description ?? '',
    primaryPhone: p.primaryPhone ?? '',
    websiteUri: p.websiteUri ?? '',
    address: p.address ?? { regionCode: 'IN', postalCode: '', administrativeArea: '', locality: '', addressLines: [''] },
    openingDate: p.openingDate ?? '',
  };
}

/** Only the fields that changed (each becomes one updateMask path on the server). */
function changes(before: ProfileForm, after: ProfileForm): UpdateGoogleProfileBody {
  const body: UpdateGoogleProfileBody = {};
  if (after.title.trim() !== before.title) body.title = after.title.trim();
  if (after.description.trim() !== before.description) body.description = after.description.trim() || null;
  if (after.primaryPhone.trim() !== before.primaryPhone) body.primaryPhone = after.primaryPhone.trim() || null;
  if (after.websiteUri.trim() !== before.websiteUri) body.websiteUri = after.websiteUri.trim() || null;
  if (JSON.stringify(after.address) !== JSON.stringify(before.address)) body.address = { ...after.address, addressLines: after.address.addressLines.map((l) => l.trim()).filter(Boolean) };
  if (after.openingDate !== before.openingDate) body.openingDate = after.openingDate || null;
  return body;
}

function ProfileEditor({ canManage, footer }: { canManage: boolean; footer: React.ReactNode }) {
  const profile = useApiQuery<Profile>('/google-business/profile');
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.reload} />;
  if (!profile.data) return <LoadingState />;
  // A new copy from Google starts the form again.
  return <ProfileFormView key={profile.data.syncedAt} data={profile.data} reload={profile.reload} canManage={canManage} footer={footer} />;
}

function ProfileFormView({ data, reload, canManage, footer }: { data: Profile; reload: () => void; canManage: boolean; footer: React.ReactNode }) {
  const notify = useNotify();
  const [form, setForm] = useState<ProfileForm>(() => formFrom(data));
  const [errors, setErrors] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [checking, setChecking] = useState(false);
  const profile = { data, reload };
  const original = formFrom(data);
  const body = changes(original, form);
  const changed = Object.keys(body).length > 0;
  const set = (patch: Partial<ProfileForm>) => setForm({ ...form, ...patch });
  const setAddress = (patch: Partial<GoogleAddress>) => set({ address: { ...form.address, ...patch } });
  const disabled = !canManage;

  return (
    <div className="flex flex-col gap-5">
      <StaleNotice message={profile.data.stale} />
      <Card title="Details">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field id="gbp-title" label="Business name" hint="Use your real-world business name, as Google’s guidelines require." required>
            <input id="gbp-title" className={inputClass} maxLength={GOOGLE_TITLE_MAX} value={form.title} disabled={disabled} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field id="gbp-category" label="Primary category" hint="Change categories on Google’s own Business Profile manager.">
            <input id="gbp-category" className={inputClass} value={profile.data.primaryCategory ?? '—'} readOnly disabled />
          </Field>
          <div className="md:col-span-2">
            <Field id="gbp-description" label={`Description (${form.description.length}/${GOOGLE_DESCRIPTION_MAX})`}>
              <textarea id="gbp-description" rows={5} className={inputClass} maxLength={GOOGLE_DESCRIPTION_MAX} value={form.description} disabled={disabled} onChange={(e) => set({ description: e.target.value })} />
            </Field>
          </div>
          <Field id="gbp-phone" label="Primary phone">
            <input id="gbp-phone" type="tel" className={inputClass} value={form.primaryPhone} disabled={disabled} onChange={(e) => set({ primaryPhone: e.target.value })} />
          </Field>
          <Field id="gbp-website" label="Website">
            <input id="gbp-website" type="url" className={inputClass} placeholder="https://" value={form.websiteUri} disabled={disabled} onChange={(e) => set({ websiteUri: e.target.value })} />
          </Field>
          <Field id="gbp-opening" label="Opening date">
            <input id="gbp-opening" type="date" className={inputClass} value={form.openingDate} disabled={disabled} onChange={(e) => set({ openingDate: e.target.value })} />
          </Field>
        </div>
      </Card>
      <Card title="Address">
        <Alert tone="info">Google may ask you to verify the business again after an address change.</Alert>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Field key={i} id={`gbp-line-${i}`} label={`Address line ${i + 1}`}>
              <input
                id={`gbp-line-${i}`}
                className={inputClass}
                value={form.address.addressLines[i] ?? ''}
                disabled={disabled}
                onChange={(e) => {
                  const lines = [...form.address.addressLines];
                  lines[i] = e.target.value;
                  setAddress({ addressLines: lines });
                }}
              />
            </Field>
          ))}
          <Field id="gbp-city" label="City">
            <input id="gbp-city" className={inputClass} value={form.address.locality} disabled={disabled} onChange={(e) => setAddress({ locality: e.target.value })} />
          </Field>
          <Field id="gbp-state" label="State">
            <input id="gbp-state" className={inputClass} value={form.address.administrativeArea} disabled={disabled} onChange={(e) => setAddress({ administrativeArea: e.target.value })} />
          </Field>
          <Field id="gbp-postal-code" label="PIN code">
            <input id="gbp-postal-code" className={inputClass} value={form.address.postalCode} disabled={disabled} onChange={(e) => setAddress({ postalCode: e.target.value })} />
          </Field>
          <Field id="gbp-region-code" label="Country code">
            <input id="gbp-region-code" className={inputClass} maxLength={2} value={form.address.regionCode} disabled={disabled} onChange={(e) => setAddress({ regionCode: e.target.value.toUpperCase() })} />
          </Field>
        </div>
      </Card>
      {profile.data.attributes.length > 0 || profile.data.services.length > 0 ? (
        <Card title="On Google (read-only)">
          <dl className="m-0 grid grid-cols-1 gap-2 text-sm md:grid-cols-2">
            {profile.data.attributes.map((a) => (
              <div key={a.name}>
                <dt className="text-xs font-semibold uppercase text-slate-500">{a.name}</dt>
                <dd className="m-0">{a.values.join(', ')}</dd>
              </div>
            ))}
            {profile.data.services.length > 0 ? (
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">Services</dt>
                <dd className="m-0">{profile.data.services.join(', ')}</dd>
              </div>
            ) : null}
          </dl>
        </Card>
      ) : null}
      <FormErrors messages={errors} />
      {canManage ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={!changed} onClick={() => setForm(original)}>
            Discard changes
          </Button>
          <Button
            variant="secondary"
            disabled={!changed}
            busy={checking}
            onClick={async () => {
              setChecking(true);
              setErrors([]);
              try {
                await apiRequest('PATCH', '/google-business/profile', { body: { ...body, validateOnly: true } });
                notify('Google accepted these values. Nothing was saved yet.', 'success');
              } catch (error) {
                setErrors(errorMessages(error));
              } finally {
                setChecking(false);
              }
            }}
          >
            Check with Google
          </Button>
          <Button disabled={!changed} onClick={() => setConfirming(true)}>
            Save to Google
          </Button>
        </div>
      ) : null}
      {footer}
      <p className="m-0 text-xs text-slate-500">Read from Google {formatWhen(profile.data.syncedAt)}. Google may review edits before they appear publicly.</p>
      <ConfirmDialog
        open={confirming}
        title="Save to Google"
        description={`These changes are sent to your public Google Business Profile: ${Object.keys(body)
          .map((k) => ({ title: 'business name', description: 'description', primaryPhone: 'phone', websiteUri: 'website', address: 'address', openingDate: 'opening date' })[k] ?? k)
          .join(', ')}.`}
        confirmLabel="Save to Google"
        onConfirm={async () => {
          setErrors([]);
          try {
            await apiRequest('PATCH', '/google-business/profile', { body });
            notify('Saved to Google.', 'success');
            profile.reload();
          } catch (error) {
            setErrors(errorMessages(error));
            throw error;
          }
        }}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}

// ───────────── Google Maps ─────────────

export function GoogleMapsPageView() {
  return (
    <GoogleFrame title="Google Maps" description="How your hotel appears on Google Maps.">
      {() => <MapsPanel />}
    </GoogleFrame>
  );
}

function MapsPanel() {
  const maps = useApiQuery<GoogleMapsView>('/google-business/maps');
  const refresh = useRefresh('/google-business/maps/refresh', maps.reload);
  if (maps.error) return <ErrorState error={maps.error} onRetry={maps.reload} />;
  if (!maps.data) return <LoadingState />;
  const m = maps.data;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_2fr]">
      <Card
        title={m.mapping.title}
        action={
          <Button variant="secondary" size="sm" busy={refresh.busy} onClick={refresh.run}>
            <Icon name="sync" className="h-4 w-4" />
            Refresh
          </Button>
        }
      >
        <dl className="m-0 flex flex-col gap-3 text-sm">
          <Detail label="Address" value={m.address} />
          <Detail label="Phone" value={m.primaryPhone} />
          <Detail label="Website" value={m.websiteUri} />
          <Detail label="Coordinates" value={m.latitude != null && m.longitude != null ? `${m.latitude.toFixed(5)}, ${m.longitude.toFixed(5)}` : null} />
          <Detail label="Place ID" value={m.placeId} />
        </dl>
        <div className="flex flex-wrap gap-2">
          {m.mapsUri ? (
            <a href={m.mapsUri} target="_blank" rel="noopener noreferrer" className="ui-btn inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold no-underline">
              <Icon name="mapPin" className="h-4 w-4" />
              Open in Google Maps
            </a>
          ) : null}
          {m.mapping.newReviewUri ? (
            <a href={m.mapping.newReviewUri} target="_blank" rel="noopener noreferrer" className="ui-btn inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold no-underline">
              <Icon name="reviews" className="h-4 w-4" />
              Review link for guests
            </a>
          ) : null}
        </div>
        <p className="m-0 text-xs text-slate-500">Read from Google {formatWhen(m.syncedAt)}. To move the map pin, use Google’s Business Profile manager.</p>
      </Card>
      <div className="ui-card overflow-hidden p-0">
        {m.embedUrl ? (
          <iframe title={`${m.mapping.title} on Google Maps`} src={m.embedUrl} className="block h-[420px] w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
        ) : (
          <div className="flex h-[420px] items-center justify-center p-6 text-center text-sm text-slate-500">
            {m.placeId ? 'The embedded map needs a Google Maps API key on the CloudMyHotel server. Use “Open in Google Maps” meanwhile.' : 'Google has no map place for this location yet.'}
          </div>
        )}
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="m-0 break-words text-slate-900 dark:text-slate-100">{value ?? '—'}</dd>
    </div>
  );
}

// ───────────── Opening Hours ─────────────

export function GoogleHoursView() {
  return (
    <GoogleFrame title="Opening Hours" description="Front-desk hours on Google, special days such as holidays, and temporary closure.">
      {(ctx) => <HoursEditor canManage={ctx.canManage} />}
    </GoogleFrame>
  );
}

const EMPTY_WEEK: GoogleDayHours[] = GOOGLE_WEEK_DAYS.map((day) => ({ day, closed: false, periods: [{ open: '00:00', close: '24:00' }] }));

function HoursEditor({ canManage }: { canManage: boolean }) {
  const hours = useApiQuery<GoogleHours & { syncedAt: string }>('/google-business/hours');
  if (hours.error) return <ErrorState error={hours.error} onRetry={hours.reload} />;
  if (!hours.data) return <LoadingState />;
  return <HoursForm key={hours.data.syncedAt} data={hours.data} reload={hours.reload} canManage={canManage} />;
}

function HoursForm({ data, reload, canManage }: { data: GoogleHours & { syncedAt: string }; reload: () => void; canManage: boolean }) {
  const notify = useNotify();
  const hours = { data, reload };
  const [regular, setRegular] = useState<GoogleDayHours[] | null>(data.regular);
  const [special, setSpecial] = useState<GoogleSpecialDay[]>(data.special);
  const [closedTemporarily, setClosedTemporarily] = useState(data.openStatus === 'CLOSED_TEMPORARILY');
  const [errors, setErrors] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  if (hours.data.openStatus === 'CLOSED_PERMANENTLY') return <Alert tone="warning" title="Marked permanently closed on Google">Reopening is done in Google’s Business Profile manager.</Alert>;
  const disabled = !canManage;

  const problems = (): string[] => {
    const out: string[] = [];
    for (const d of regular ?? []) if (!d.closed) out.push(...googlePeriodProblems(d.periods).map((p) => `${GOOGLE_WEEK_DAY_LABELS[d.day]}: ${p}`));
    for (const s of special) if (!s.closed) out.push(...googlePeriodProblems(s.periods).map((p) => `${s.date}: ${p}`));
    const dates = special.map((s) => s.date);
    if (new Set(dates).size !== dates.length) out.push('Each special day can be listed once.');
    if (special.some((s) => !s.date)) out.push('Choose the date of each special day.');
    return out;
  };

  return (
    <div className="flex flex-col gap-5">
      <Card title="Open status">
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={closedTemporarily} disabled={disabled} onChange={(e) => setClosedTemporarily(e.target.checked)} />
          Temporarily closed (Google shows the hotel as closed until you turn this off)
        </label>
      </Card>
      <Card
        title="Weekly hours"
        action={
          regular === null && canManage ? (
            <Button variant="secondary" size="sm" onClick={() => setRegular(EMPTY_WEEK)}>
              Add weekly hours
            </Button>
          ) : null
        }
      >
        {regular === null ? (
          <p className="m-0 text-sm text-slate-500">No weekly hours on Google.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {regular.map((d, index) => (
              <DayRow
                key={d.day}
                label={GOOGLE_WEEK_DAY_LABELS[d.day]}
                value={d}
                disabled={disabled}
                onChange={(next) => setRegular(regular.map((x, i) => (i === index ? { ...x, ...next } : x)))}
              />
            ))}
          </div>
        )}
      </Card>
      <Card
        title="Special days"
        action={
          canManage ? (
            <Button variant="secondary" size="sm" onClick={() => setSpecial([...special, { date: '', closed: true, periods: [] }])}>
              <Icon name="plus" className="h-4 w-4" />
              Add special day
            </Button>
          ) : null
        }
      >
        {special.length === 0 ? <p className="m-0 text-sm text-slate-500">No special days. Add holidays or days with different hours.</p> : null}
        {special.map((s, index) => (
          <div key={index} className="flex flex-wrap items-start gap-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
            <input type="date" aria-label="Special day date" className={`${inputClass} w-auto`} value={s.date} disabled={disabled} onChange={(e) => setSpecial(special.map((x, i) => (i === index ? { ...x, date: e.target.value } : x)))} />
            <div className="min-w-[260px] flex-1">
              <DayRow label="" value={s} disabled={disabled} onChange={(next) => setSpecial(special.map((x, i) => (i === index ? { ...x, ...next } : x)))} />
            </div>
            {canManage ? (
              <Button variant="ghost" size="sm" aria-label={`Remove special day ${s.date}`} onClick={() => setSpecial(special.filter((_, i) => i !== index))}>
                <Icon name="trash" className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        ))}
      </Card>
      <FormErrors messages={errors} />
      {canManage ? (
        <div className="flex justify-end">
          <Button
            onClick={() => {
              const found = problems();
              setErrors(found);
              if (found.length === 0) setConfirming(true);
            }}
          >
            Save to Google
          </Button>
        </div>
      ) : null}
      <p className="m-0 text-xs text-slate-500">Read from Google {formatWhen(hours.data.syncedAt)}.</p>
      <ConfirmDialog
        open={confirming}
        title="Save hours to Google"
        description={closedTemporarily ? 'Google will show the hotel as temporarily closed, with these hours kept for when you reopen.' : 'These hours and special days replace the ones on your public Google Business Profile.'}
        confirmLabel="Save to Google"
        onConfirm={async () => {
          try {
            await apiRequest('PATCH', '/google-business/hours', { body: { regular, special: [...special].sort((a, b) => a.date.localeCompare(b.date)), openStatus: closedTemporarily ? 'CLOSED_TEMPORARILY' : 'OPEN' } });
            notify('Hours saved to Google.', 'success');
            hours.reload();
          } catch (error) {
            setErrors(errorMessages(error));
            throw error;
          }
        }}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}

function DayRow({ label, value, disabled, onChange }: { label: string; value: { closed: boolean; periods: { open: string; close: string }[] }; disabled: boolean; onChange: (next: { closed: boolean; periods: { open: string; close: string }[] }) => void }) {
  const allDay = !value.closed && value.periods.length === 1 && value.periods[0]!.open === '00:00' && value.periods[0]!.close === '24:00';
  return (
    <div className="flex flex-wrap items-center gap-3">
      {label ? <span className="w-28 text-sm font-semibold">{label}</span> : null}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!value.closed} disabled={disabled} onChange={(e) => onChange({ closed: !e.target.checked, periods: e.target.checked ? [{ open: '09:00', close: '18:00' }] : [] })} />
        Open
      </label>
      {!value.closed ? (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allDay} disabled={disabled} onChange={(e) => onChange({ closed: false, periods: e.target.checked ? [{ open: '00:00', close: '24:00' }] : [{ open: '09:00', close: '18:00' }] })} />
            24 hours
          </label>
          {!allDay &&
            value.periods.map((p, i) => (
              <span key={i} className="flex items-center gap-1">
                <input type="time" aria-label={`${label} opens`} className={`${inputClass} w-auto py-1.5`} value={p.open} disabled={disabled} onChange={(e) => onChange({ closed: false, periods: value.periods.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)) })} />
                <span className="text-slate-400">–</span>
                <input type="time" aria-label={`${label} closes`} className={`${inputClass} w-auto py-1.5`} value={p.close === '24:00' ? '23:59' : p.close} disabled={disabled} onChange={(e) => onChange({ closed: false, periods: value.periods.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)) })} />
                {!disabled && value.periods.length > 1 ? (
                  <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Remove hours" onClick={() => onChange({ closed: false, periods: value.periods.filter((_, j) => j !== i) })}>
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                ) : null}
              </span>
            ))}
          {!allDay && !disabled && value.periods.length < 4 ? (
            <Button variant="ghost" size="sm" onClick={() => onChange({ closed: false, periods: [...value.periods, { open: '18:00', close: '22:00' }] })}>
              + Hours
            </Button>
          ) : null}
        </>
      ) : (
        <span className="text-sm text-slate-500">Closed</span>
      )}
    </div>
  );
}

// ───────────── Hotel Information ─────────────

export function GoogleHotelInformationView() {
  return (
    <GoogleFrame title="Hotel Information" description="Hotel details Google shows for lodging businesses.">
      {(ctx) => <LodgingEditor canManage={ctx.canManage} />}
    </GoogleFrame>
  );
}

function LodgingEditor({ canManage }: { canManage: boolean }) {
  const lodging = useApiQuery<GoogleLodgingView>('/google-business/lodging');
  if (lodging.error) return <ErrorState error={lodging.error} onRetry={lodging.reload} />;
  if (!lodging.data) return <LoadingState />;
  return <LodgingForm key={`${lodging.data.checkinTime}|${lodging.data.checkoutTime}|${lodging.data.updateTime}`} data={lodging.data} reload={lodging.reload} canManage={canManage} />;
}

function LodgingForm({ data, reload, canManage }: { data: GoogleLodgingView; reload: () => void; canManage: boolean }) {
  const notify = useNotify();
  const lodging = { data, reload };
  const [times, setTimes] = useState({ checkinTime: data.checkinTime ?? '', checkoutTime: data.checkoutTime ?? '' });
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const changed = times.checkinTime !== (lodging.data.checkinTime ?? '') || times.checkoutTime !== (lodging.data.checkoutTime ?? '');
  return (
    <div className="flex flex-col gap-5">
      <Card title="Check-in and check-out">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="gbp-checkin" label="Check-in time">
            <input id="gbp-checkin" type="time" className={inputClass} value={times.checkinTime} disabled={!canManage} onChange={(e) => setTimes({ ...times, checkinTime: e.target.value })} />
          </Field>
          <Field id="gbp-checkout" label="Check-out time">
            <input id="gbp-checkout" type="time" className={inputClass} value={times.checkoutTime} disabled={!canManage} onChange={(e) => setTimes({ ...times, checkoutTime: e.target.value })} />
          </Field>
        </div>
        <FormErrors messages={errors} />
        {canManage ? (
          <div className="flex justify-end">
            <Button disabled={!changed} onClick={() => setConfirming(true)}>
              Save to Google
            </Button>
          </div>
        ) : null}
      </Card>
      {lodging.data.groups.length === 0 ? (
        <p className="m-0 text-sm text-slate-500">Google returned no other hotel details for this location.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {lodging.data.groups.map((g) => (
            <Card key={g.key} title={g.label}>
              <dl className="m-0 grid grid-cols-1 gap-1 text-sm">
                {g.values.map((v) => (
                  <div key={v.field} className="flex justify-between gap-3 border-b border-slate-50 py-1 dark:border-slate-800">
                    <dt className="text-slate-500">{v.field}</dt>
                    <dd className="m-0 text-right font-medium">{v.value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ))}
        </div>
      )}
      <p className="m-0 text-xs text-slate-500">Other hotel details are shown as Google returned them{lodging.data.updateTime ? ` (updated on Google ${formatWhen(lodging.data.updateTime)})` : ''}; change them in Google’s Business Profile manager.</p>
      <ConfirmDialog
        open={confirming}
        title="Save to Google"
        description="The check-in and check-out times on your public Google Business Profile change to these."
        confirmLabel="Save to Google"
        onConfirm={async () => {
          try {
            await apiRequest('PATCH', '/google-business/lodging', { body: { checkinTime: times.checkinTime || null, checkoutTime: times.checkoutTime || null } });
            notify('Saved to Google.', 'success');
            lodging.reload();
          } catch (error) {
            setErrors(errorMessages(error));
            throw error;
          }
        }}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}
