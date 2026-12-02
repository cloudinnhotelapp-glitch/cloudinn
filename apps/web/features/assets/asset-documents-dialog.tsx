// "Documents" popup of an asset (owner request 2026-11-30: warranty / guarantee document scans): the asset's private
// scans (warranty or guarantee card, purchase invoice, photos, manual) with view, download, and delete, and adding one
// from the computer, the latest printer scan, or the camera (the same pieces as guest ID files). Files are fetched
// through the authorized API into a temporary in-memory link; there is never a public file URL.
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  ASSET_DOCUMENT_KIND_LABELS,
  ASSET_DOCUMENT_KINDS,
  ASSET_DOCUMENT_MAX_PER_ASSET,
  GUEST_DOCUMENT_ACCEPT,
  type AssetDocumentKind,
  type AssetDocumentView,
  type AssetView,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { checkFile, formatBytes } from '@/features/guests/guest-documents-panel';
import { IdScanCapture } from '@/features/guests/id-scan-capture';
import { PrinterScanPick } from '@/features/guests/printer-scan-pick';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

// Saves a Blob as a file through a temporary in-memory link.
function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The popup for one asset (null: closed). `onChanged` runs after an upload or delete (the list shows the count).
export function AssetDocumentsDialog({ asset, onClose, onChanged }: { asset: AssetView | null; onClose: () => void; onChanged: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const notify = useNotify();
  const base = asset ? `/assets/${asset.id}/documents` : null;
  const documents = useApiQuery<AssetDocumentView[]>(base);
  const [viewing, setViewing] = useState<AssetDocumentView | null>(null);
  const [deleting, setDeleting] = useState<AssetDocumentView | null>(null);
  const count = documents.data?.length ?? 0;

  // Opens or closes the native dialog with the asset.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (asset && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
    if (!asset && dialog.open) dialog.close();
    // A newly opened asset starts without a preview.
    setViewing(null);
  }, [asset]);

  // Downloads one file.
  async function download(document: AssetDocumentView) {
    try {
      saveBlob(await apiBlob(`${base}/${document.id}/download`), document.fileName);
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="ui-dialog m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 p-5 dark:border-slate-800">
          <div className="min-w-0">
            <h2 id={titleId} className="m-0 text-lg font-bold">
              Documents · {asset?.name}
            </h2>
            <p className="m-0 mt-0.5 text-xs text-slate-500">Private. Warranty or guarantee card, invoice, photos. JPG, PNG, or PDF up to 5 MB; up to {ASSET_DOCUMENT_MAX_PER_ASSET} files.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close documents" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="ui-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
          {/* Adding a document comes first (owner request 2026-12-01 "move to top"), then the saved documents. */}
          {asset && base && (
            <AddDocument
              key={asset.id}
              base={base}
              full={count >= ASSET_DOCUMENT_MAX_PER_ASSET}
              onUploaded={(document) => {
                notify(`${ASSET_DOCUMENT_KIND_LABELS[document.kind]} added.`);
                documents.reload();
                onChanged();
              }}
            />
          )}
          {documents.error ? <ErrorState error={documents.error} onRetry={documents.reload} /> : null}
          {documents.loading && !documents.data ? <LoadingState /> : null}
          {documents.data && documents.data.length === 0 && (
            <p className="m-0 rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500 dark:border-slate-700">No documents yet. Add the warranty card and the purchase invoice above.</p>
          )}
          {documents.data && documents.data.length > 0 && (
            <ul aria-label="Asset documents" className="m-0 flex list-none flex-col divide-y divide-slate-100 p-0 dark:divide-slate-800">
              {documents.data.map((document) => (
                <li key={document.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-500 dark:bg-slate-800">
                    <Icon name={document.contentType === 'application/pdf' ? 'file' : 'image'} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-sm font-semibold">
                      {ASSET_DOCUMENT_KIND_LABELS[document.kind]}
                      <span className="font-normal text-slate-500"> · {document.fileName}</span>
                    </p>
                    <p className="m-0 mt-0.5 text-xs text-slate-500">
                      {formatBytes(document.sizeBytes)} · {document.uploadedBy}, {formatDateTime(document.uploadedAt)}
                    </p>
                  </div>
                  <RowActions
                    label={`Actions for ${document.fileName}`}
                    actions={[
                      { label: 'View', icon: 'eye', tone: 'blue', onSelect: () => setViewing(document) },
                      { label: 'Download', icon: 'download', tone: 'emerald', onSelect: () => void download(document) },
                      { label: 'Delete document', icon: 'trash', tone: 'red', onSelect: () => setDeleting(document) },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
          {viewing && base && <DocumentPreview key={viewing.id} document={viewing} base={base} onClose={() => setViewing(null)} />}
        </div>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        icon="trash"
        title="Delete this document?"
        description={deleting ? `${ASSET_DOCUMENT_KIND_LABELS[deleting.kind]} · ${deleting.fileName}. The file is removed for good; the record of the upload stays in the audit log.` : ''}
        confirmLabel="Delete document"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await apiRequest('DELETE', `${base}/${deleting!.id}`);
          if (viewing?.id === deleting!.id) setViewing(null);
          notify('Document deleted.');
          documents.reload();
          onChanged();
        }}
      />
    </dialog>
  );
}

// The "Add document" part of the Documents popup: uploads straight away.
function AddDocument({ base, full, onUploaded }: { base: string; full: boolean; onUploaded: (document: AssetDocumentView) => void }) {
  return (
    <DocumentPicker
      title="Add document"
      actionLabel="Upload document"
      full={full}
      onSubmit={async (kind, file, onProgress) => {
        const form = new FormData();
        form.append('kind', kind);
        form.append('file', file);
        onUploaded(await apiUpload<AssetDocumentView>(base, form, onProgress));
      }}
    />
  );
}

// Picks one document: what it is, and how to add it (upload from the computer, the latest printer scan, or the camera;
// owner request 2026-11-30 "along with warranty/guarantee document scans and upload"). `onSubmit` uploads it (the
// Documents popup) or keeps it to upload when the asset is saved (the Add / Edit asset form).
export function DocumentPicker({
  title,
  actionLabel,
  full,
  onSubmit,
}: {
  title: string;
  actionLabel: string;
  full: boolean;
  onSubmit: (kind: AssetDocumentKind, file: File, onProgress: (percent: number) => void) => Promise<void>;
}) {
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<AssetDocumentKind>('WARRANTY_CARD');
  const [mode, setMode] = useState<'file' | 'printer' | 'scan'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // Remounts the camera / printer pick after an upload so the next document starts fresh.
  const [round, setRound] = useState(0);

  // Checks the file, then uploads it with progress.
  async function upload() {
    const problems = checkFile(file);
    setErrors(problems);
    if (problems.length > 0) return;
    setProgress(0);
    try {
      await onSubmit(kind, file!, setProgress);
      setFile(null);
      setRound((value) => value + 1);
      if (inputRef.current) inputRef.current.value = '';
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setProgress(null);
    }
  }

  if (full) return <p className="m-0 text-sm text-slate-500">This item has {ASSET_DOCUMENT_MAX_PER_ASSET} documents. Delete one to add another.</p>;
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <h3 className="m-0 text-sm font-bold">{title}</h3>
      <Field id={`${uid}-kind`} label="Document" required>
        <select id={`${uid}-kind`} className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as AssetDocumentKind)}>
          {ASSET_DOCUMENT_KINDS.map((value) => (
            <option key={value} value={value}>
              {ASSET_DOCUMENT_KIND_LABELS[value]}
            </option>
          ))}
        </select>
      </Field>
      <div role="group" aria-label="How to add the document" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {(
          [
            ['file', 'upload', 'Upload from computer'],
            ['printer', 'file', 'Scan using printer'],
            ['scan', 'camera', 'Scan with camera'],
          ] as const
        ).map(([value, icon, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value);
              setFile(null);
              setErrors([]);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
              mode === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Icon name={icon} className="h-[18px] w-[18px]" />
            {label}
          </button>
        ))}
      </div>
      {mode === 'file' ? (
        <Field id={`${uid}-file`} label="File" hint="JPG, PNG, or PDF, up to 5 MB." required>
          <input
            ref={inputRef}
            id={`${uid}-file`}
            type="file"
            accept={GUEST_DOCUMENT_ACCEPT}
            className={`${inputClass} file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-emerald-700`}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setErrors([]);
            }}
          />
        </Field>
      ) : mode === 'printer' ? (
        <PrinterScanPick key={round} subject="document" owner="this item’s document" onPicked={setFile} />
      ) : (
        <IdScanCapture key={round} subject="document" onCaptured={setFile} />
      )}
      {file && (
        <p className="m-0 text-xs text-slate-500">
          Selected: <span className="font-semibold text-slate-700 dark:text-slate-200">{file.name}</span> ({formatBytes(file.size)})
        </p>
      )}
      {progress !== null && (
        <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-200" style={{ width: `${progress}%` }} />
        </div>
      )}
      <FormErrors messages={errors} />
      <div>
        <Button type="button" onClick={() => void upload()} disabled={progress !== null}>
          <Icon name="upload" className="h-[18px] w-[18px]" />
          {progress !== null ? 'Uploading…' : actionLabel}
        </Button>
      </div>
    </section>
  );
}

// An inline view of one document: images directly, PDFs in the browser's PDF viewer; the in-memory link is released
// when it closes.
function DocumentPreview({ document, base, onClose }: { document: AssetDocumentView; base: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  // Loads the file and releases the in-memory link afterwards.
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    apiBlob(`${base}/${document.id}/content`)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document, base]);

  return (
    <section aria-label={`View ${document.fileName}`} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 truncate text-sm font-semibold">
          {ASSET_DOCUMENT_KIND_LABELS[document.kind]} · <span className="font-normal">{document.fileName}</span>
        </p>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close view
        </Button>
      </div>
      <div className="flex min-h-48 items-center justify-center rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
        {error ? <ErrorState error={error} /> : null}
        {!error && !url ? <LoadingState label="Loading the document…" /> : null}
        {url && document.contentType === 'application/pdf' && <iframe title={`Preview of ${document.fileName}`} src={url} className="h-[55vh] w-full rounded-lg border-0 bg-white" />}
        {url && document.contentType !== 'application/pdf' && (
          // eslint-disable-next-line @next/next/no-img-element -- a private in-memory image, not an optimizable public asset
          <img src={url} alt={`${ASSET_DOCUMENT_KIND_LABELS[document.kind]} of the item`} className="max-h-[55vh] max-w-full rounded-lg object-contain" />
        )}
      </div>
    </section>
  );
}
