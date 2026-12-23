// Login Page settings in the Super Admin console (/super-admin/login-page, owner request 2026-12-23: "add super admin to
// control styles change background color or background image to this page"). The Super Admin chooses the background of
// the /login role-selection page: the default look (the left sidebar's colour), one colour, or an uploaded picture (JPG
// or PNG, up to 5 MB), and whether the title is dark or white. A preview shows the result before saving; the page uses it
// at its next load.
'use client';

import { LOGIN_BACKGROUND_MAX_BYTES, LOGIN_COLOR_PATTERN, loginBackgroundImageUrl, type LoginAppearance, type LoginBackgroundMode, type LoginTitleTone } from '@hms/shared';
import { useRef, useState } from 'react';
import { CloudInnLogo } from '@/components/brand/cloudinn-brand';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormErrors, inputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Panel } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';

const URL = '/super-admin/login-appearance';
const MODES: { value: LoginBackgroundMode; label: string; hint: string; icon: IconName }[] = [
  { value: 'DEFAULT', label: 'Default', hint: 'The light green of the left sidebar', icon: 'refresh' },
  { value: 'COLOR', label: 'Colour', hint: 'One colour of your choice', icon: 'palette' },
  { value: 'IMAGE', label: 'Picture', hint: 'An uploaded picture covering the page', icon: 'image' },
];
const TONES: { value: LoginTitleTone; label: string }[] = [
  { value: 'DARK', label: 'Dark title' },
  { value: 'LIGHT', label: 'White title' },
];

export function LoginAppearanceView() {
  const look = useApiQuery<LoginAppearance>(URL);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="ui-page-title">Login Page</h1>
      {look.error ? <ErrorState error={look.error} onRetry={look.reload} /> : !look.data ? <LoadingState /> : <LookForm key={`${look.data.mode}${look.data.color}${look.data.titleTone}${look.data.imageUpdatedAt}`} look={look.data} onSaved={look.reload} />}
    </section>
  );
}

function LookForm({ look, onSaved }: { look: LoginAppearance; onSaved: () => void }) {
  const notify = useNotify();
  const file = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<LoginBackgroundMode>(look.mode);
  const [color, setColor] = useState(look.color ?? '#059669');
  const [titleTone, setTitleTone] = useState<LoginTitleTone>(look.titleTone);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const validColor = LOGIN_COLOR_PATTERN.test(color);
  const hasImage = Boolean(look.imageUpdatedAt);

  async function save() {
    setErrors([]);
    if (mode === 'COLOR' && !validColor) return setErrors(['Choose a colour like #059669.']);
    if (mode === 'IMAGE' && !hasImage) return setErrors(['Upload a picture first.']);
    setSaving(true);
    try {
      await apiRequest(`PUT`, URL, { body: { mode, color: validColor ? color : null, titleTone } });
      notify('Login page saved.', 'success');
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setSaving(false);
    }
  }

  async function upload(picked: File) {
    setErrors([]);
    if (!['image/jpeg', 'image/png'].includes(picked.type)) return setErrors(['Only JPG and PNG pictures can be uploaded.']);
    if (picked.size > LOGIN_BACKGROUND_MAX_BYTES) return setErrors(['The picture must be 5 MB or smaller.']);
    const form = new FormData();
    form.append('image', picked);
    setUploading(true);
    try {
      await apiUpload<LoginAppearance>(`${URL}/image`, form);
      notify('Picture uploaded and shown on the login page.', 'success');
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setUploading(false);
    }
  }

  // What the preview shows (the same rules as the login page).
  const previewBackground =
    mode === 'COLOR' && validColor ? color : mode === 'IMAGE' && look.imageUpdatedAt ? `${validColor ? color : '#334155'} url("${loginBackgroundImageUrl(look.imageUpdatedAt)}") center / cover no-repeat` : 'var(--color-shell)';
  const lightTitle = mode !== 'DEFAULT' && titleTone === 'LIGHT';

  return (
    <form
      className="flex flex-col gap-4"
      aria-label="Login page settings"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <FormErrors messages={errors} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel title="Background" icon="palette">
          <p className="m-0 text-sm text-slate-500 dark:text-slate-400">The background of the role page that opens at /login (Admin, Manager, Receptionist, Staff).</p>
          <div role="radiogroup" aria-label="Background" className="grid gap-2 sm:grid-cols-3">
            {MODES.map((option) => (
              <label
                key={option.value}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 p-3 text-center transition-colors ${mode === option.value ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}
              >
                <input type="radio" name="login-background" value={option.value} checked={mode === option.value} onChange={() => setMode(option.value)} className="sr-only" />
                <Icon name={option.icon} className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
                <span className="text-sm font-semibold text-slate-800 dark:text-white">{option.label}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{option.hint}</span>
              </label>
            ))}
          </div>

          {mode !== 'DEFAULT' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-color" className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {mode === 'IMAGE' ? 'Colour shown while the picture loads' : 'Colour'}
              </label>
              <div className="flex items-center gap-2">
                <input type="color" aria-label="Pick a colour" value={validColor ? color : '#059669'} onChange={(event) => setColor(event.target.value)} className="h-10 w-12 cursor-pointer rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700" />
                <input id="login-color" className={`${inputClass} max-w-40 font-mono`} value={color} onChange={(event) => setColor(event.target.value.trim())} maxLength={7} spellCheck={false} placeholder="#059669" />
              </div>
            </div>
          )}

          {mode === 'IMAGE' && (
            <div className="flex flex-col gap-2">
              <span className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Picture</span>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  {look.imageUpdatedAt ? (
                    // eslint-disable-next-line @next/next/no-img-element -- served by the API
                    <img src={loginBackgroundImageUrl(look.imageUpdatedAt)} alt="Login page picture" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xs text-slate-400">No picture yet</span>
                  )}
                </div>
                <input
                  ref={file}
                  type="file"
                  accept="image/jpeg,image/png"
                  className="sr-only"
                  aria-label="Picture file"
                  onChange={(event) => {
                    const picked = event.target.files?.[0];
                    event.target.value = '';
                    if (picked) void upload(picked);
                  }}
                />
                <Button variant="secondary" busy={uploading} disabled={uploading} onClick={() => file.current?.click()}>
                  <Icon name="upload" className="h-[18px] w-[18px]" />
                  {hasImage ? 'Change picture' : 'Upload picture'}
                </Button>
                {hasImage && (
                  <Button variant="softDanger" disabled={uploading} onClick={() => setRemoving(true)}>
                    Remove picture
                  </Button>
                )}
              </div>
              <p className="m-0 text-xs text-slate-500 dark:text-slate-400">JPG or PNG, up to 5 MB. A wide picture (about 1920 × 1080) looks best; it is shown at once after upload.</p>
            </div>
          )}

          {mode !== 'DEFAULT' && (
            <div role="radiogroup" aria-label="Title colour" className="flex flex-wrap gap-2">
              {TONES.map((tone) => (
                <label key={tone.value} className={`flex cursor-pointer items-center gap-2 rounded-full border-2 px-3 py-1.5 text-sm font-medium ${titleTone === tone.value ? 'border-emerald-600 text-emerald-800 dark:text-emerald-300' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
                  <input type="radio" name="login-title-tone" value={tone.value} checked={titleTone === tone.value} onChange={() => setTitleTone(tone.value)} className="sr-only" />
                  <span aria-hidden="true" className={`h-3.5 w-3.5 rounded-full border border-slate-300 ${tone.value === 'DARK' ? 'bg-slate-800' : 'bg-white'}`} />
                  {tone.label}
                </label>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" busy={saving} disabled={saving || uploading}>
              Save
            </Button>
          </div>
        </Panel>

        <Panel title="Preview" icon="eye">
          <div data-testid="login-preview" className="flex aspect-video flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border border-slate-200 p-4 dark:border-slate-700" style={{ background: previewBackground }}>
            <CloudInnLogo className="h-9 w-9 rounded-xl!" />
            <span className={`text-base font-extrabold ${lightTitle ? 'text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.35)]' : 'text-slate-800'}`}>Welcome to CloudMyHotel</span>
            <span className="grid w-full max-w-sm grid-cols-4 gap-1.5">
              {['Admin', 'Manager', 'Receptionist', 'Staff'].map((role) => (
                <span key={role} className="truncate rounded-lg border border-emerald-600 bg-white px-1 py-2 text-center text-[10px] font-semibold text-slate-700">
                  {role}
                </span>
              ))}
            </span>
          </div>
          <p className="m-0 text-xs text-slate-500 dark:text-slate-400">Saved changes show the next time the login page opens.</p>
        </Panel>
      </div>

      <ConfirmDialog
        open={removing}
        title="Remove the picture?"
        description={look.color ? 'The login page will use the chosen colour.' : 'The login page will go back to the default look.'}
        confirmLabel="Remove picture"
        tone="danger"
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          await apiRequest('DELETE', `${URL}/image`);
          notify('Picture removed.');
          onSaved();
        }}
      />
    </form>
  );
}
