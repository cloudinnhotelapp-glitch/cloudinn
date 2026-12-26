// Drag-and-drop image box for an offer (owner request 2026-12-07: "image upload" like the reference: a dashed box with a
// cloud icon, "Drag & drop … or Browse", and the supported formats). The file input stays in the page (labelled
// "Image"), so keyboard users and tests choose a file the usual way; once chosen, the box shows the preview with Change
// and Remove.
'use client';

import { useRef, useState, type DragEvent } from 'react';
import { Icon } from '@/components/ui/icons';

export function ImageDropzone({ preview, fileName, error, onChoose }: { preview: string | null; fileName: string | null; error: string; onChoose: (file: File | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    onChoose(event.dataTransfer.files?.[0]);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
        Image <span className="text-rose-600">*</span>
      </span>
      <input
        ref={input}
        id="offer-image"
        type="file"
        accept="image/jpeg,image/png"
        aria-label="Image"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'offer-image-error' : undefined}
        className="sr-only"
        onChange={(event) => {
          onChoose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {preview ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-2 dark:border-slate-700">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview that exists only in this browser */}
          <img src={preview} alt="Preview" className="aspect-video w-full rounded-xl object-cover" />
          <div className="flex flex-wrap items-center gap-2 px-1 pb-1">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{fileName}</span>
            <button type="button" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" onClick={() => input.current?.click()}>
              Change
            </button>
            <button type="button" className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100" onClick={() => onChoose(undefined)}>
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="offer-dropzone"
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          onClick={() => input.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${over ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40' : 'border-slate-300 bg-slate-50/70 hover:border-brand-400 hover:bg-brand-50/40 dark:border-slate-600 dark:bg-slate-800/40'}`}
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-brand-600 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
            <Icon name="upload" className="h-7 w-7" />
          </span>
          <p className="m-0 text-base font-bold text-slate-800 dark:text-slate-100">
            Drag &amp; drop an image or{' '}
            <button
              type="button"
              className="border-0 bg-transparent p-0 font-bold text-brand-600 underline underline-offset-2 hover:text-brand-700"
              onClick={(event) => {
                event.stopPropagation();
                input.current?.click();
              }}
            >
              Browse
            </button>
          </p>
          <p className="m-0 text-xs text-slate-500">Supported formats: JPG, PNG · up to 5 MB · or paste with Ctrl+V</p>
        </div>
      )}
      {error && (
        <p id="offer-image-error" role="alert" className="m-0 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
