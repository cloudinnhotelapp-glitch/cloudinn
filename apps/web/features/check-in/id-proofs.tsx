// The guest's uploaded ID photos on the Guest Registration Card, for "Print with ID proofs" (owner request 2026-12-22:
// "after checkin guest details print button to print that print includes guest details with id proofs in one sheet").
// The button opens the "Adjust ID proofs" popup (owner requests 2026-12-22 "click on this button to adjust id proofs in
// popup before print" and "show popup with guest details and uploaded id in fixed width and columns fit for print then
// can move and adjust ids position inside column"): it shows a print preview of each card at the printed width
// (190 mm, A4 less the margins) with the ID photos in fixed columns below it. The staff member picks which photos are
// printed, the number of columns and the box size, drags a photo (or uses the arrow keys) to move it inside its box,
// zooms it, turns it the right way up, and changes the order; "Print" then prints the cards exactly so. Only users who
// may see ID documents ("guestDocuments.manage") get the button. Each file is read through the authorized API (each read
// is audited there) and shown from a temporary in-memory link that is released when the page closes; PDF files cannot
// be drawn on the card, so they are named with a note instead.
'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { GUEST_DOCUMENT_SIDE_LABELS, GUEST_DOCUMENT_TYPE_LABELS, type GuestDocumentSummary } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon, type IconName } from '@/components/ui/icons';
import { apiBlob, apiGet } from '@/lib/api-client';

// Most photos printed on one card.
export const ID_PROOFS_PRINTED = 6;
// Ticked at first: the newest four.
const FIRST_TICKED = 4;

export type ProofSize = 'small' | 'medium' | 'large';
const SIZE_LABELS: Record<ProofSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
// Box height on paper, in mm.
const SIZE_MM: Record<ProofSize, number> = { small: 40, medium: 60, large: 90 };
const BOX_HEIGHT: Record<ProofSize, string> = { small: 'h-[40mm]', medium: 'h-[60mm]', large: 'h-[90mm]' };
// Photo rows taller than this (mm) may not fit on the same sheet as the card.
const ONE_PAGE_MM = 125;
const COLUMNS = [1, 2, 3] as const;
export type ProofColumns = (typeof COLUMNS)[number];
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

export type ProofPhoto = {
  id: string;
  label: string;
  side: string | null;
  /** The photo as uploaded. */
  original: string;
  /** The photo as printed (turned when rotation is not 0). */
  url: string;
  rotation: number;
  printed: boolean;
  /** Position inside its box, as a share of the box width and height (0 = centred). */
  x: number;
  y: number;
  zoom: number;
};
export type GuestProofs = { photos: ProofPhoto[]; pdfs: string[]; size: ProofSize; columns: ProofColumns };
/** What the popup decided, per guest id. */
export type ProofChoices = Record<string, GuestProofs>;
/** Editing tools for the preview in the popup; the printed card has none. */
export type ProofEditing = { onChange: (proofs: GuestProofs) => void; onRotate: (photo: ProofPhoto) => void; turning: string | null };

// Waits until a picture is drawn, so no photo is missing from the printed sheet.
async function decoded(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => undefined);
  return image;
}

// A copy of the photo turned clockwise by the given degrees, drawn on a canvas so the printed layout stays simple.
async function turned(original: string, rotation: number): Promise<string> {
  if (rotation === 0) return original;
  const image = await decoded(original);
  const sideways = rotation % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = sideways ? image.naturalHeight : image.naturalWidth;
  canvas.height = sideways ? image.naturalWidth : image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) return original;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) return original;
  const url = URL.createObjectURL(blob);
  await decoded(url);
  return url;
}

// Loads all ID photos of a guest, newest first; the newest four are ticked for printing.
async function loadGuestProofs(guestId: string, track: (url: string) => void): Promise<GuestProofs> {
  const documents = await apiGet<GuestDocumentSummary[]>(`/guests/${guestId}/documents`);
  const newest = [...documents].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  const photos = await Promise.all(
    newest
      .filter((d) => d.contentType !== 'application/pdf')
      .map(async (d, index): Promise<ProofPhoto> => {
        const url = URL.createObjectURL(await apiBlob(`/guests/${guestId}/documents/${d.id}/content`));
        track(url);
        await decoded(url);
        return {
          id: d.id,
          label: GUEST_DOCUMENT_TYPE_LABELS[d.documentType],
          side: d.side ? GUEST_DOCUMENT_SIDE_LABELS[d.side] : null,
          original: url,
          url,
          rotation: 0,
          printed: index < FIRST_TICKED,
          x: 0,
          y: 0,
          zoom: 1,
        };
      }),
  );
  const printed = photos.filter((p) => p.printed).length;
  return {
    photos,
    pdfs: newest.filter((d) => d.contentType === 'application/pdf').map((d) => GUEST_DOCUMENT_TYPE_LABELS[d.documentType]),
    size: printed > 2 ? 'medium' : 'large',
    columns: printed === 1 ? 1 : 2,
  };
}

function photoName(photo: ProofPhoto) {
  return photo.side ? `${photo.label} · ${photo.side}` : photo.label;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// The popup: for each card, the photo choices and layout on top, then the print preview where photos are moved.
export function IdProofsDialog({
  open,
  cards,
  choices,
  onChange,
  renderPreview,
  onPrint,
  onClose,
}: {
  open: boolean;
  /** One entry per card: its key, its guest, and the heading shown above it. */
  cards: { key: string; guestId: string; heading: string }[];
  choices: ProofChoices;
  /** Receives an update of the choices (as React's state setter does). */
  onChange: (update: (choices: ProofChoices) => ProofChoices) => void;
  /** The card as printed, with the editable photos. */
  renderPreview: (key: string, proofs: GuestProofs, editing: ProofEditing) => ReactNode;
  onPrint: () => void;
  onClose: () => void;
}) {
  const urls = useRef<string[]>([]);
  // Guests whose photos were loaded or are loading, so each is loaded once.
  const requested = useRef(new Set<string>());
  const [failed, setFailed] = useState<string[]>([]);
  const [turning, setTurning] = useState<string | null>(null);
  const guestIds = [...new Set(cards.map((c) => c.guestId))];
  const guestKey = guestIds.join(',');

  // Loads each guest's photos the first time the popup opens; the choices stay when it is opened again.
  useEffect(() => {
    if (!open) return;
    for (const guestId of guestKey.split(',').filter(Boolean)) {
      if (requested.current.has(guestId)) continue;
      requested.current.add(guestId);
      loadGuestProofs(guestId, (url) => urls.current.push(url))
        .then((proofs) => onChange((all) => ({ ...all, [guestId]: proofs })))
        .catch(() => setFailed((list) => [...list, guestId]));
    }
    // onChange is the parent's, a fresh function on every render; loading depends only on opening and the guests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, guestKey]);

  // Releases the in-memory photos when the page closes.
  useEffect(() => {
    const list = urls.current;
    return () => list.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function update(guestId: string, proofs: GuestProofs) {
    onChange((all) => ({ ...all, [guestId]: proofs }));
  }

  async function rotate(guestId: string, photo: ProofPhoto) {
    setTurning(photo.id);
    try {
      const rotation = (photo.rotation + 90) % 360;
      const url = await turned(photo.original, rotation);
      if (url !== photo.original) urls.current.push(url);
      onChange((all) => {
        const proofs = all[guestId];
        return proofs ? { ...all, [guestId]: { ...proofs, photos: proofs.photos.map((p) => (p.id === photo.id ? { ...p, rotation, url, x: 0, y: 0 } : p)) } } : all;
      });
    } finally {
      setTurning(null);
    }
  }

  const loading = guestIds.some((id) => !choices[id] && !failed.includes(id));
  return (
    <ConfirmDialog open={open} title="Adjust ID proofs" size="full" confirmLabel="Print" confirmDisabled={loading} onConfirm={async () => onPrint()} onClose={onClose}>
      {cards.map((card) => {
        const proofs = choices[card.guestId];
        return (
          <section key={card.key} aria-label={`ID proofs of ${card.heading}`} className="flex flex-col gap-3">
            {cards.length > 1 && <h3 className="m-0 text-sm font-bold text-slate-700 dark:text-slate-200">{card.heading}</h3>}
            {failed.includes(card.guestId) ? (
              <p className="m-0 text-red-600">Could not load the ID proofs. Reload the page and try again.</p>
            ) : !proofs ? (
              <p className="m-0 text-slate-500">Loading ID proofs…</p>
            ) : (
              <>
                <ProofLayout proofs={proofs} onChange={(next) => update(card.guestId, next)} />
                <div className="ui-scroll overflow-x-auto rounded-xl bg-slate-100 p-4 dark:bg-slate-800">
                  <div className="grc-preview mx-auto w-[190mm]">
                    {renderPreview(card.key, proofs, { onChange: (next) => update(card.guestId, next), onRotate: (photo) => void rotate(card.guestId, photo), turning })}
                  </div>
                </div>
              </>
            )}
          </section>
        );
      })}
    </ConfirmDialog>
  );
}

// Which photos are printed, and the columns and box size of the photo area.
function ProofLayout({ proofs, onChange }: { proofs: GuestProofs; onChange: (proofs: GuestProofs) => void }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  if (proofs.photos.length === 0) return <p className="m-0 text-slate-500">No ID photos uploaded for this guest. The card prints without them.</p>;
  const printed = proofs.photos.filter((p) => p.printed).length;
  const rows = Math.ceil(printed / proofs.columns);
  // Moves a photo to another photo's place in the order (drag a tile onto another, owner request 2026-12-22 "drag to
  // adjust order"); the printed photos follow this order.
  function moveTo(id: string, targetId: string) {
    if (id === targetId) return;
    const photos = [...proofs.photos];
    const from = photos.findIndex((p) => p.id === id);
    const to = photos.findIndex((p) => p.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = photos.splice(from, 1);
    photos.splice(to, 0, moved!);
    onChange({ ...proofs, photos });
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-slate-500">
        {printed} of {proofs.photos.length} photo{proofs.photos.length === 1 ? '' : 's'} chosen. Drag these tiles to change the order; drag a photo in the preview to move it inside its box.
      </p>
      <ul aria-label="Uploaded ID photos" className="m-0 flex list-none flex-wrap gap-2 p-0">
        {proofs.photos.map((photo) => {
          const name = photoName(photo);
          const full = !photo.printed && printed >= ID_PROOFS_PRINTED;
          return (
            <li
              key={photo.id}
              draggable
              data-testid="proof-tile"
              className={`cursor-move rounded-xl ${dragging === photo.id ? 'opacity-40' : ''} ${over === photo.id && dragging !== photo.id ? 'ring-2 ring-brand-500 ring-offset-2' : ''}`}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', photo.id);
                setDragging(photo.id);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setOver(photo.id);
              }}
              onDragLeave={() => setOver((current) => (current === photo.id ? null : current))}
              onDrop={(event) => {
                event.preventDefault();
                moveTo(event.dataTransfer.getData('text/plain') || dragging || '', photo.id);
                setDragging(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
            >
              <label
                className={`flex w-28 flex-col gap-1 rounded-xl border p-1.5 text-xs ${photo.printed ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/30' : 'border-slate-200 opacity-70 dark:border-slate-700'} ${full ? 'cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <span className="flex h-16 items-center justify-center overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private in-memory image, not an optimizable public asset */}
                  <img src={photo.url} alt={name} className="max-h-full max-w-full object-contain" />
                </span>
                <span className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={photo.printed}
                    disabled={full}
                    aria-label={`Print ${name}`}
                    onChange={(event) => onChange({ ...proofs, photos: proofs.photos.map((p) => (p.id === photo.id ? { ...p, printed: event.target.checked } : p)) })}
                  />
                  <span className="truncate font-semibold">{name}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-6">
        <Choice legend="Columns" options={COLUMNS.map((c) => ({ value: c, label: String(c) }))} value={proofs.columns} onChange={(columns) => onChange({ ...proofs, columns })} />
        <Choice
          legend="Photo size"
          options={(Object.keys(SIZE_LABELS) as ProofSize[]).map((s) => ({ value: s, label: SIZE_LABELS[s] }))}
          value={proofs.size}
          onChange={(size) => onChange({ ...proofs, size })}
        />
      </div>
      {rows * SIZE_MM[proofs.size] > ONE_PAGE_MM && (
        <p className="m-0 text-sm text-amber-700 dark:text-amber-400">This many rows of photos may print on two pages. Choose more columns, a smaller size, or fewer photos.</p>
      )}
    </div>
  );
}

function Choice<T extends string | number>({ legend, options, value, onChange }: { legend: string; options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  const group = useId();
  return (
    <fieldset className="m-0 flex items-center gap-3 border-0 p-0">
      <legend className="float-left mr-3 p-0 text-sm font-semibold text-slate-700 dark:text-slate-200">{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="flex items-center gap-1.5 text-sm">
          <input type="radio" name={group} checked={value === option.value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

// The chosen photos under the card, in fixed columns and boxes; in the popup each photo can be dragged inside its box.
export function IdProofs({ proofs, editing }: { proofs: GuestProofs; editing?: ProofEditing }) {
  const photos = proofs.photos.filter((p) => p.printed);
  return (
    <section aria-label="ID proofs" className="grc-proofs mt-4">
      <h2 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">ID proofs</h2>
      {photos.length === 0 ? (
        <p className="m-0 text-slate-500">No ID photos chosen for printing.</p>
      ) : (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${proofs.columns}, minmax(0, 1fr))` }}>
          {photos.map((photo, index) => (
            <ProofBox key={photo.id} photo={photo} proofs={proofs} first={index === 0} last={index === photos.length - 1} editing={editing} />
          ))}
        </div>
      )}
      {proofs.pdfs.length > 0 && <p className="m-0 mt-2 text-xs text-slate-500">PDF files are not printed here ({proofs.pdfs.join(', ')}). Print them from the guest page.</p>}
    </section>
  );
}

type Drag = { pointer: number; startX: number; startY: number; x: number; y: number; width: number; height: number };

function ProofBox({ photo, proofs, first, last, editing }: { photo: ProofPhoto; proofs: GuestProofs; first: boolean; last: boolean; editing?: ProofEditing }) {
  const drag = useRef<Drag | null>(null);
  const name = photoName(photo);

  function change(next: Partial<ProofPhoto>) {
    editing?.onChange({ ...proofs, photos: proofs.photos.map((p) => (p.id === photo.id ? { ...p, ...next } : p)) });
  }
  // Moves the photo by a share of its box; it may move at most one box width or height from the centre.
  function place(x: number, y: number) {
    change({ x: clamp(x, -1, 1), y: clamp(y, -1, 1) });
  }
  function zoom(by: number) {
    change({ zoom: clamp(Math.round((photo.zoom + by) * 100) / 100, MIN_ZOOM, MAX_ZOOM) });
  }
  // Swaps places with the printed photo before or after it.
  function swap(by: -1 | 1) {
    const printed = proofs.photos.filter((p) => p.printed);
    const target = printed[printed.indexOf(photo) + by];
    if (!target) return;
    const photos = [...proofs.photos];
    const mine = photos.indexOf(photo);
    const other = photos.indexOf(target);
    [photos[mine], photos[other]] = [photos[other]!, photos[mine]!];
    editing?.onChange({ ...proofs, photos });
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, x: photo.x, y: photo.y, width: box.width, height: box.height };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    place(d.x + (event.clientX - d.startX) / d.width, d.y + (event.clientY - d.startY) / d.height);
  }
  function onPointerUp() {
    drag.current = null;
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 0.1 : 0.02;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    place(photo.x + move[0], photo.y + move[1]);
  }

  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- a private in-memory image, not an optimizable public asset
    <img
      src={photo.url}
      alt={`${photo.label} of the guest`}
      draggable={false}
      className="grc-proof-image pointer-events-none absolute inset-0 h-full w-full select-none object-contain"
      style={{ transform: `translate(${photo.x * 100}%, ${photo.y * 100}%) scale(${photo.zoom})` }}
    />
  );
  return (
    <figure className="m-0 flex min-w-0 flex-col items-stretch gap-1 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
      {editing ? (
        <div
          role="group"
          tabIndex={0}
          aria-label={`Position of ${name}. Drag, or use the arrow keys, to move it inside its box.`}
          data-testid="proof-box"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className={`grc-proof-box relative cursor-grab touch-none overflow-hidden rounded bg-slate-50 outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-500 active:cursor-grabbing ${BOX_HEIGHT[proofs.size]}`}
        >
          {image}
        </div>
      ) : (
        <div className={`grc-proof-box relative overflow-hidden rounded ${BOX_HEIGHT[proofs.size]}`}>{image}</div>
      )}
      <figcaption className="text-center text-xs text-slate-500">{name}</figcaption>
      {editing && (
        <div className="flex flex-wrap items-center justify-center gap-1">
          <Tool label={`Zoom out ${name}`} icon="minus" disabled={photo.zoom <= MIN_ZOOM} onClick={() => zoom(-0.25)} />
          <Tool label={`Zoom in ${name}`} icon="plus" disabled={photo.zoom >= MAX_ZOOM} onClick={() => zoom(0.25)} />
          <Tool label={`Rotate ${name}`} icon="refresh" busy={editing.turning === photo.id} onClick={() => editing.onRotate(photo)} />
          <Tool label={`Move ${name} earlier`} icon="arrowLeft" disabled={first} onClick={() => swap(-1)} />
          <Tool label={`Move ${name} later`} icon="arrowRight" disabled={last} onClick={() => swap(1)} />
          <Tool label={`Reset ${name}`} icon="reset" disabled={photo.x === 0 && photo.y === 0 && photo.zoom === 1} onClick={() => change({ x: 0, y: 0, zoom: 1 })} />
        </div>
      )}
    </figure>
  );
}

function Tool({ label, icon, busy, disabled, onClick }: { label: string; icon: IconName; busy?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled || busy}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      <Icon name={icon} className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
    </button>
  );
}
