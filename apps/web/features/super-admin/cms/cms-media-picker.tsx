// Pictures of the CMS page builder (owner request 2026-12-24): choose an uploaded picture for a block, upload a new one (JPG
// or PNG up to 5 MB, stored as WebP), or delete one. Pictures are shown publicly once a page that uses them is published.
'use client';

import { useRef, useState } from 'react';
import type { CmsMediaItem } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';

const URL = '/super-admin/cms/media';
const MAX_BYTES = 5 * 1024 * 1024;

export function CmsMediaPicker({ open, onClose, onChoose }: { open: boolean; onClose: () => void; onChoose: (url: string) => void }) {
  return open ? <Picker onClose={onClose} onChoose={onChoose} /> : null;
}

function Picker({ onClose, onChoose }: { onClose: () => void; onChoose: (url: string) => void }) {
  const media = useApiQuery<CmsMediaItem[]>(URL);
  const file = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  async function upload(picked: File) {
    setErrors([]);
    if (!['image/jpeg', 'image/png'].includes(picked.type)) return setErrors(['Only JPG and PNG pictures can be uploaded.']);
    if (picked.size > MAX_BYTES) return setErrors(['The picture must be 5 MB or smaller.']);
    const form = new FormData();
    form.append('image', picked);
    setUploading(true);
    try {
      const item = await apiUpload<CmsMediaItem>(URL, form);
      setChosen(item.url);
      media.reload();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setUploading(false);
    }
  }

  async function remove(item: CmsMediaItem) {
    setErrors([]);
    try {
      await apiRequest('DELETE', `${URL}/${item.id}`);
      if (chosen === item.url) setChosen(null);
      media.reload();
    } catch (error) {
      setErrors(errorMessages(error));
    }
  }

  return (
    <ConfirmDialog
      open
      size="xl"
      icon="image"
      title="Pictures"
      confirmLabel="Use picture"
      confirmDisabled={!chosen}
      onClose={onClose}
      onConfirm={async () => {
        if (chosen) onChoose(chosen);
      }}
    >
      <div className="flex flex-col gap-4">
        <FormErrors messages={errors} />
        <div>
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
          <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-60">
            <Icon name={uploading ? 'spinner' : 'upload'} className={`h-5 w-5 ${uploading ? 'animate-spin' : ''}`} />
            {uploading ? 'Uploading…' : 'Upload picture'}
          </button>
          <p className="m-0 mt-1.5 text-xs text-slate-400">JPG or PNG, up to 5 MB.</p>
        </div>
        {media.error ? (
          <ErrorState error={media.error} onRetry={media.reload} />
        ) : !media.data ? (
          <LoadingState />
        ) : media.data.length === 0 ? (
          <p className="m-0 text-sm text-slate-500">No pictures yet. Upload the first one.</p>
        ) : (
          <ul aria-label="Uploaded pictures" className="m-0 grid list-none grid-cols-3 gap-3 p-0">
            {media.data.map((item) => (
              <li key={item.id} className="relative">
                <button
                  type="button"
                  aria-pressed={chosen === item.url}
                  aria-label={`Choose ${item.fileName}`}
                  onClick={() => setChosen(item.url)}
                  onDoubleClick={() => onChoose(item.url)}
                  className={`block w-full overflow-hidden rounded-xl border-2 bg-slate-50 ${chosen === item.url ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-transparent hover:border-slate-300'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture of the CMS */}
                  <img src={item.url} alt="" className="aspect-square w-full object-cover" />
                  <span className="block truncate px-2 py-1 text-left text-[11px] text-slate-500">{item.fileName}</span>
                </button>
                <button type="button" aria-label={`Delete ${item.fileName}`} onClick={() => void remove(item)} className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-slate-500 shadow hover:text-red-600">
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ConfirmDialog>
  );
}
