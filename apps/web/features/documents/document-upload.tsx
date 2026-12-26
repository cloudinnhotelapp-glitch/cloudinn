// The upload box used wherever a document is uploaded (owner request 2026-12-21, from a screenshot: "guest document upload
// like this … whenever documents uploads use this layout"): dashed boxes with a cloud icon and "Click to upload or drag and
// drop", a front and a back side by side for ID documents, and a "Camera upload" switch that takes the picture with the
// camera instead. A chosen file shows in its box with Remove. Where a printer scan is offered, "Use latest scan" fills the
// first empty box. The file input stays in the page, so keyboard users choose a file the usual way. This only collects the
// files; the form that shows it checks and uploads them, and the server checks them again.
'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { GUEST_DOCUMENT_ACCEPT } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { IdScanCapture } from '@/features/guests/id-scan-capture';
import { PrinterScanPick } from '@/features/guests/printer-scan-pick';
import { formatBytes } from '@/lib/format';

// The chosen files by box; an empty box is null, so removing the front never turns the back into the front.
export type DocumentFiles = (File | null)[];

// The files really chosen, in box order.
export const chosenFiles = (files: DocumentFiles): File[] => files.filter((file): file is File => file !== null);

// The chosen files with the side of the box each came from (front and back boxes only; extra files have none).
export const filesWithSides = (files: DocumentFiles, sides: boolean): { file: File; side: 'FRONT' | 'BACK' | null }[] =>
  files.flatMap((file, index) => (file ? [{ file, side: sides && index === 0 ? ('FRONT' as const) : sides && index === 1 ? ('BACK' as const) : null }] : []));

const same = (a: File, b: File | null) => b !== null && a.name === b.name && a.size === b.size;

export interface DocumentUploadProps {
  id: string;
  /** The field's label; a form error that names it is shown below the boxes. */
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  /** What the document is, for the box titles ("Upload Passport front"). */
  name?: string;
  /** Front and back boxes (ID documents) instead of a single box. */
  sides?: boolean;
  /** Further files may be added once both boxes are filled. */
  more?: boolean;
  files: DocumentFiles;
  onChange: (files: DocumentFiles) => void;
  /** Offers "Scan using printer", with its wording. */
  printer?: { subject?: string; owner?: string };
  /** False hides "Upload from computer", "Scan using printer" and "Camera upload", leaving only the boxes (an extra ID's files
   *  below the first ID's, owner request 2026-12-24 "no need … option double"). */
  options?: boolean;
  /** False while the popup holding it is closed: the camera is off and the choices start afresh next time. */
  active?: boolean;
}

export function DocumentUpload({ id, label, required, hint, error, name = 'ID', sides = false, more = false, files, onChange, printer, active = true, options = true }: DocumentUploadProps) {
  const boxes = sides ? ['front', 'back'] : [null];
  const [printing, setPrinting] = useState(false);
  const [camera, setCamera] = useState(false);
  // The box the camera is taking a picture for.
  const [capturing, setCapturing] = useState<number | null>(null);
  // A form error under the boxes goes once a file is chosen, and returns if every file is removed again.
  const field = useRef<HTMLDivElement>(null);
  const errorHidden = useRef(false);
  function change(next: DocumentFiles) {
    const chosen = chosenFiles(next).length > 0;
    if (chosen && field.current?.hasAttribute('data-invalid')) {
      field.current.removeAttribute('data-invalid');
      errorHidden.current = true;
    } else if (!chosen && errorHidden.current) {
      field.current?.setAttribute('data-invalid', 'true');
      errorHidden.current = false;
    }
    onChange(next);
  }
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    setPrinting(false);
    setCamera(false);
    setCapturing(null);
  }
  useEffect(() => {
    errorHidden.current = false;
  }, [active]);
  const extra = files.slice(boxes.length);
  const full = boxes.every((_, index) => files[index]);

  // Puts the first file in the given box (null: the first empty one) and the rest in the empty boxes, then the further
  // files. A new scan with every box full replaces the last one.
  function place(picked: File[], box: number | null) {
    const next: DocumentFiles = [...boxes.map((_, index) => files[index] ?? null), ...extra];
    picked.forEach((file, order) => {
      if (next.some((current, index) => same(file, current) && !(order === 0 && index === box))) return;
      const empty = next.indexOf(null);
      if (order === 0 && box !== null) next[box] = file;
      else if (empty >= 0) next[empty] = file;
      else if (more) next.push(file);
      else if (box === null) next[boxes.length - 1] = file;
    });
    change(next);
  }

  function remove(index: number) {
    change(index < boxes.length ? files.map((file, i) => (i === index ? null : file)) : files.filter((_, i) => i !== index));
  }

  // Turning the camera on starts with the first empty box.
  function switchCamera() {
    const empty = boxes.findIndex((_, index) => !files[index]);
    setCapturing(!camera && empty >= 0 ? empty : null);
    setCamera(!camera);
  }

  const title = (side: string | null | undefined) => (side ? `Upload ${name} ${side}` : `Upload ${name}`);
  // The title of any box, the further pages included ("Page 3").
  const titleAt = (index: number) => (index < boxes.length ? title(boxes[index]) : `Page ${index + 1}`);

  return (
    <div ref={field} data-field="" data-testid="document-upload" className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
        {required && (
          <span aria-hidden="true" className="text-red-500">
            {' *'}
          </span>
        )}
      </label>
      {options && printer && (
        <div role="group" aria-label={`How to add the ${printer.subject ?? 'ID'}`} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              [false, 'upload', 'Upload from computer'],
              [true, 'file', 'Scan using printer'],
            ] as const
          ).map(([value, icon, text]) => (
            <button
              key={text}
              type="button"
              aria-pressed={printing === value}
              onClick={() => {
                setPrinting(value);
                setCamera(false);
                setCapturing(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                printing === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon name={icon} className="h-[18px] w-[18px]" />
              {text}
            </button>
          ))}
        </div>
      )}
      {printing ? (
        active && <PrinterScanPick subject={printer?.subject} owner={printer?.owner} onPicked={(scan) => scan && place([scan], null)} />
      ) : (
        options && (
        <div className="flex items-center justify-end gap-2.5">
          <span id={`${id}-camera`} className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Camera upload
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={camera}
            aria-labelledby={`${id}-camera`}
            onClick={switchCamera}
            className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full border-0 p-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 ${camera ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${camera ? 'translate-x-5' : ''}`} />
          </button>
        </div>
        )
      )}
      <div className={sides ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1'}>
        {boxes.map((side, index) => (
          <DocumentBox
            key={side ?? 'single'}
            id={index === 0 ? id : `${id}-${side}`}
            title={title(side)}
            showTitle={side !== null}
            describedBy={hint ? `${id}-hint` : undefined}
            multiple={sides || more}
            file={files[index] ?? null}
            camera={camera}
            onCamera={() => setCapturing(index)}
            onPick={(picked) => place(picked, index)}
            onRemove={() => remove(index)}
          />
        ))}
      </div>
      {active && camera && capturing !== null && (
        <section aria-label={`Camera: ${titleAt(capturing)}`} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          {sides && <p className="m-0 mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{titleAt(capturing)}</p>}
          <IdScanCapture
            key={capturing}
            subject={sides ? 'ID' : 'document'}
            onCaptured={(picture) => {
              if (!picture) return;
              place([picture], capturing);
              setCapturing(null);
            }}
          />
        </section>
      )}
      {/* Further pages show in the same boxes as the front and back, with a preview (owner request 2026-12-24 "added more
          files also same like above box"). Choosing again in a box replaces its file. */}
      {extra.length > 0 && (
        <ul aria-label="More files" className={`m-0 list-none gap-3 p-0 ${sides ? 'grid grid-cols-2' : 'grid grid-cols-1'}`}>
          {extra.map((file, index) =>
            file ? (
              <li key={`${file.name}-${file.size}`} className="min-w-0">
                <DocumentBox
                  id={`${id}-page-${boxes.length + index + 1}`}
                  title={titleAt(boxes.length + index)}
                  showTitle
                  describedBy={hint ? `${id}-hint` : undefined}
                  multiple={false}
                  file={file}
                  camera={camera}
                  onCamera={() => setCapturing(boxes.length + index)}
                  onPick={(picked) => place(picked.slice(0, 1), boxes.length + index)}
                  onRemove={() => remove(boxes.length + index)}
                />
              </li>
            ) : null,
          )}
        </ul>
      )}
      {more && full && !printing && (
        <label className="relative inline-flex cursor-pointer items-center gap-1 self-start rounded text-sm font-semibold text-brand-700 focus-within:ring-2 focus-within:ring-brand-500/50 hover:underline dark:text-brand-300">
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Add more pages
          <input
            type="file"
            multiple
            accept={GUEST_DOCUMENT_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              place(Array.from(event.target.files ?? []), null);
              event.target.value = '';
            }}
          />
        </label>
      )}
      <div data-field-error-slot="" className="hidden [[data-invalid]>&]:contents" />
      {error ? (
        <p id={`${id}-error`} className="m-0 flex items-center gap-1 text-[12px] font-medium text-red-600">
          <Icon name="error" className="h-3.5 w-3.5" />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="m-0 text-[12px] leading-snug text-slate-400">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

interface DocumentBoxProps {
  id: string;
  title: string;
  showTitle: boolean;
  describedBy?: string;
  multiple: boolean;
  file: File | null;
  camera: boolean;
  onCamera: () => void;
  onPick: (files: File[]) => void;
  onRemove: () => void;
}

// One dashed box: empty (choose, drop, or take a picture) or showing its file. Choosing again replaces the file.
function DocumentBox({ id, title, showTitle, describedBy, multiple, file, camera, onCamera, onPick, onRemove }: DocumentBoxProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  // Shows a picture from a temporary in-memory link, released when the file changes.
  useEffect(() => {
    const url = file && /^image\/(jpeg|png)$/.test(file.type) ? URL.createObjectURL(file) : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the link belongs to the chosen file
    setPreview(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) onPick(multiple ? dropped : dropped.slice(0, 1));
  }

  const boxClass = `ui-document-box flex h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed p-3 text-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 ${
    over ? 'border-emerald-500 bg-emerald-100/70 dark:bg-emerald-900/40' : 'border-emerald-300 bg-emerald-50/50 hover:border-emerald-500 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 dark:hover:border-emerald-600'
  }`;
  const inside = !file ? (
    <>
      <Icon name={camera ? 'camera' : 'cloudUpload'} className="h-11 w-11 text-slate-600 dark:text-slate-300" />
      <span className="text-xs font-medium text-slate-600 sm:text-sm dark:text-slate-300">{camera ? 'Click to take a photo' : 'Click to upload, drag and drop, or paste'}</span>
    </>
  ) : preview ? (
    // eslint-disable-next-line @next/next/no-img-element -- a local preview that exists only in this browser
    <img src={preview} alt={`${title}: preview`} className="h-full w-full object-contain" />
  ) : (
    <Icon name="file" className="h-12 w-12 text-slate-500 dark:text-slate-300" />
  );

  return (
    <div data-testid="document-box" data-upload-zone="" data-upload-filled={file ? '' : undefined} className="relative flex min-w-0 flex-col gap-1">
      {showTitle && (
        <label htmlFor={id} className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200" title={title}>
          {title}
        </label>
      )}
      {camera ? (
        <button type="button" id={id} aria-describedby={describedBy} onClick={onCamera} className={boxClass}>
          {inside}
        </button>
      ) : (
        <>
          <input
            ref={input}
            id={id}
            type="file"
            multiple={multiple}
            accept={GUEST_DOCUMENT_ACCEPT}
            aria-describedby={describedBy}
            className="peer sr-only"
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? []);
              // Closing the file window without a choice keeps the current file.
              if (picked.length > 0) onPick(picked);
              event.target.value = '';
            }}
          />
          <div
            className={boxClass}
            onClick={() => input.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
          >
            {inside}
          </div>
        </>
      )}
      {file && (
        <div className="flex min-w-0 items-center gap-1.5 text-xs">
          <span className="min-w-0 flex-1 truncate font-semibold text-slate-700 dark:text-slate-200" title={file.name}>
            {file.name}
          </span>
          <span className="hidden shrink-0 text-slate-500 sm:inline">{formatBytes(file.size)}</span>
          <button type="button" aria-label={`Remove ${file.name}`} onClick={onRemove} className="shrink-0 rounded border-0 bg-transparent px-1 py-0.5 font-semibold text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950">
            Remove
          </button>
        </div>
      )}
    </div>
  );
}
