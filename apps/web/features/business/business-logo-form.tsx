// Settings → Business Logo (owner request 2026-12-18, "Add business logo on invoice to sett on settings"): Admins upload a
// JPG or PNG logo (up to 2 MB), see it, replace it, or remove it. It is printed above the hotel name on guest invoices.
'use client';

import { useId, useRef, useState } from 'react';
import type { BusinessLogoInfo } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';

// The logo's address; the change time makes the browser load a new logo at once.
export function businessLogoUrl(updatedAt: string): string {
  return `/api/v1/business-logo?v=${encodeURIComponent(updatedAt)}`;
}

const MAX_BYTES = 2 * 1024 * 1024;

export function BusinessLogoForm() {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const notify = useNotify();
  const info = useApiQuery<BusinessLogoInfo>('/business-logo/info');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);
  if (info.error) return <ErrorState error={info.error} onRetry={info.reload} />;
  if (!info.data) return <LoadingState />;
  const updatedAt = info.data.updatedAt;

  async function upload(file: File) {
    setErrors([]);
    if (!['image/jpeg', 'image/png'].includes(file.type)) return setErrors(['Only JPG and PNG images can be uploaded.']);
    if (file.size > MAX_BYTES) return setErrors(['The logo must be 2 MB or smaller.']);
    const form = new FormData();
    form.append('image', file);
    setBusy(true);
    try {
      await apiUpload<BusinessLogoInfo>('/business-logo', form);
      notify('Logo saved.');
      info.reload();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-slate-500">Printed at the top of guest invoices. JPG or PNG, up to 2 MB; a wide logo on a white or clear background prints best.</p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-48 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-2 dark:border-slate-700">
          {updatedAt ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private image served by the API
            <img src={businessLogoUrl(updatedAt)} alt="Business logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-slate-400">No logo yet</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png"
            className="sr-only"
            aria-label="Logo file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="plus" className="h-[18px] w-[18px]" />
            {busy ? 'Uploading…' : updatedAt ? 'Change logo' : 'Upload logo'}
          </Button>
          {updatedAt && (
            <Button variant="softDanger" disabled={busy} onClick={() => setRemoving(true)}>
              Remove logo
            </Button>
          )}
        </div>
      </div>
      <FormErrors messages={errors} />
      <ConfirmDialog
        open={removing}
        title="Remove the logo?"
        description="Invoices will be printed without a logo."
        confirmLabel="Remove logo"
        tone="danger"
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          await apiRequest<BusinessLogoInfo>('DELETE', '/business-logo');
          notify('Logo removed.');
          info.reload();
        }}
      />
    </div>
  );
}
