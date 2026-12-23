// The guest's already uploaded ID files, shown in the Edit guest popup above the upload boxes (owner request 2026-12-22,
// from a screenshot: "when edit guest not showing uploaded files here"), each with its Front/Back label and, for users who
// may delete ID files (Admin, Manager), a × button that removes it after a confirmation (owner request 2026-12-22 "edit
// form add close button to remove"). Pictures are read through the private documents API and shown from temporary
// in-memory links, released when the popup closes; PDF files show an icon.
'use client';

import { useEffect, useState } from 'react';
import { GUEST_DOCUMENT_TYPE_LABELS, type GuestDocumentSummary } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, apiRequest } from '@/lib/api-client';
import { SideBadge } from './side-badge';

// Lists the files of one guest as tiles; shows nothing while there are none. onDeleted runs after a file is removed.
export function UploadedIdFiles({ guestId, canDelete, onDeleted }: { guestId: string; canDelete: boolean; onDeleted?: () => void }) {
  const documents = useApiQuery<GuestDocumentSummary[]>(`/guests/${guestId}/documents`);
  const [deleting, setDeleting] = useState<GuestDocumentSummary | null>(null);
  const notify = useNotify();
  if (documents.error) return <p className="m-0 mb-3 text-xs text-red-600">Could not load the uploaded ID files.</p>;
  if (!documents.data || documents.data.length === 0) return null;
  return (
    <section aria-label="Uploaded ID files" className="mb-4">
      <h3 className="m-0 mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">Uploaded ID files ({documents.data.length})</h3>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4">
        {documents.data.map((document) => (
          <UploadedTile key={document.id} guestId={guestId} document={document} onRemove={canDelete ? () => setDeleting(document) : undefined} />
        ))}
      </ul>
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        icon="trash"
        title="Delete this ID document?"
        description={
          deleting ? `${GUEST_DOCUMENT_TYPE_LABELS[deleting.documentType]} · ${deleting.fileName}. The file is removed for good; the record of the upload stays in the audit log.` : ''
        }
        confirmLabel="Delete document"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await apiRequest('DELETE', `/guests/${guestId}/documents/${deleting!.id}`);
          notify('ID document deleted.');
          documents.reload();
          onDeleted?.();
        }}
      />
    </section>
  );
}

// One file: its picture (or a PDF icon), side, type, file name, and the × button when it may be removed.
function UploadedTile({ guestId, document, onRemove }: { guestId: string; document: GuestDocumentSummary; onRemove?: () => void }) {
  const isPdf = document.contentType === 'application/pdf';
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isPdf) return;
    let made: string | null = null;
    let cancelled = false;
    apiBlob(`/guests/${guestId}/documents/${document.id}/content`)
      .then((blob) => {
        if (cancelled) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [guestId, document.id, isPdf]);

  const label = GUEST_DOCUMENT_TYPE_LABELS[document.documentType];
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="relative grid h-28 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private in-memory image, not an optimizable public asset
          <img src={url} alt={`${label}: ${document.fileName}`} className="h-full w-full object-contain" />
        ) : (
          <Icon name={isPdf ? 'file' : 'image'} className="h-10 w-10 text-slate-400" />
        )}
        <SideBadge side={document.side} className="absolute left-1.5 top-1.5 shadow-sm" />
        {onRemove && (
          <button
            type="button"
            aria-label={`Remove ${label} · ${document.fileName}`}
            title="Remove this file"
            onClick={onRemove}
            className="absolute right-1.5 top-1.5 grid h-7 w-7 cursor-pointer place-items-center rounded-full border-0 bg-white/90 text-slate-600 shadow-sm transition-colors hover:bg-red-50 hover:text-red-600 dark:bg-slate-900/90 dark:text-slate-300"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="m-0 truncate text-xs text-slate-600 dark:text-slate-300" title={`${label} · ${document.fileName}`}>
        <span className="font-semibold">{label}</span> · {document.fileName}
      </p>
    </li>
  );
}
