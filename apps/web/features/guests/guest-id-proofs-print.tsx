// "Print with ID proofs" on the guest page (owner requests 2026-12-22 "same print button with popup on guest view page"
// and "this button print details is same on both after checkin and guest view"): the same "Adjust ID proofs" popup as
// on the Guest Registration Card. When the guest has stayed, it prints the same registration card as after check-in
// (their latest stay) with the ID photos; a guest with no stay yet gets a guest details sheet (only the fields that have
// data) instead. Photos are chosen, ordered, moved, zoomed and turned in the popup; "Print" prints exactly so. Only users
// who may see ID documents ("guestDocuments.manage") get it.
'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GUEST_DOCUMENT_TYPE_LABELS, type GuestDetail, type RegistrationCard } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { IdProofs, IdProofsDialog, type GuestProofs, type ProofChoices, type ProofEditing } from '@/features/check-in/id-proofs';
import { RegistrationCardSheet } from '@/features/check-in/registration-cards-view';
import { formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime } from '@/lib/format';

/** stayReservationId: the guest's latest checked-in or checked-out booking, whose registration card is printed. */
export function GuestIdProofsPrint({ guest, hotelName, stayReservationId }: { guest: GuestDetail; hotelName: string; stayReservationId: string | null }) {
  const [adjusting, setAdjusting] = useState(false);
  const [choices, setChoices] = useState<ProofChoices>({});
  const [printing, setPrinting] = useState(0);
  const loaded = useApiQuery<RegistrationCard[]>(stayReservationId ? '/registration-cards' : null, { reservationId: stayReservationId ?? '' });
  // The guest's own cards of that stay (a group booking has a card per room).
  const grcs = useMemo(() => (loaded.data ?? []).filter((card) => card.guest.id === guest.id), [loaded.data, guest.id]);
  const cards = useMemo(
    () =>
      grcs.length > 0
        ? grcs.map((card) => ({ key: card.grcNumber, guestId: guest.id, heading: `Room ${card.room.roomNumber} · ${card.guest.fullName}` }))
        : [{ key: guest.id, guestId: guest.id, heading: guest.fullName }],
    [grcs, guest.id, guest.fullName],
  );
  function sheet(key: string, proofs: GuestProofs, editing?: ProofEditing) {
    const card = grcs.find((c) => c.grcNumber === key);
    return card ? <RegistrationCardSheet card={card} proofs={proofs} editing={editing} guestRows={guestRows(guest)} /> : <GuestSheet guest={guest} hotelName={hotelName} proofs={proofs} editing={editing} />;
  }

  // Waits a frame for the popup to close and the sheet to be placed, then until every photo is drawn.
  useEffect(() => {
    if (printing === 0) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      const images = [...document.querySelectorAll<HTMLImageElement>('.print-area .grc-proof-image')];
      void Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(() => !cancelled && window.print());
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [printing]);

  const proofs = choices[guest.id];
  return (
    <>
      <Button variant="secondary" busy={Boolean(stayReservationId) && !loaded.data && !loaded.error} onClick={() => setAdjusting(true)}>
        <Icon name="image" className="h-[18px] w-[18px]" />
        Print with ID proofs
      </Button>
      <IdProofsDialog
        open={adjusting}
        cards={cards}
        choices={choices}
        onChange={setChoices}
        renderPreview={(key, preview, editing) => sheet(key, preview, editing)}
        onPrint={() => setPrinting((n) => n + 1)}
        onClose={() => setAdjusting(false)}
      />
      {/* The sheet exists only on paper, placed straight in the page body so the rest of the guest page is left off the
          paper entirely (see "print-alone" in globals.css); on screen the guest page stays as it is. */}
      {printing > 0 &&
        proofs &&
        createPortal(
          <div className="print-area print-alone hidden print:block">
            {cards.map((c) => (
              <div key={c.key}>{sheet(c.key, proofs)}</div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

// The details saved on the guest, with only the fields that have data (also printed on the registration card from the
// guest page, owner request 2026-12-22 "print include guest added details").
function guestRows(guest: GuestDetail): [string, ReactNode][] {
  const address = [guest.addressLine, guest.city, guest.state, guest.postalCode, guest.country].filter(Boolean).join(', ');
  const rows: [string, ReactNode][] = [
    ['Name', guest.fullName],
    ['Mobile No.', guest.phone],
    ['Email', guest.email],
    ['Address', address || null],
    ['Date of birth', guest.dateOfBirth ? formatDay(guest.dateOfBirth) : null],
    ['Nationality', guest.nationality],
    ['ID Proof', guest.idDocumentType ? `${GUEST_DOCUMENT_TYPE_LABELS[guest.idDocumentType]}${guest.idDocumentNumber ? ` ${guest.idDocumentNumber}` : ''}` : null],
    ...guest.otherIds.map((id, index): [string, ReactNode] => [`ID ${index + 2}`, `${GUEST_DOCUMENT_TYPE_LABELS[id.type]} ${id.number}`]),
    ['GST No (GSTIN)', guest.gstin],
    ['Company name', guest.companyName],
    ['Company address', guest.companyAddress],
  ];
  return rows.filter(([, value]) => value !== null && value !== undefined && value !== '');
}

// The printed guest details: the hotel and title on top, then only the fields that have data, then the ID photos.
function GuestSheet({ guest, hotelName, proofs, editing }: { guest: GuestDetail; hotelName: string; proofs: GuestProofs; editing?: ProofEditing }) {
  const rows = guestRows(guest);
  return (
    <article aria-label={editing ? `Print preview of ${guest.fullName}` : `Guest details of ${guest.fullName}`} data-proofs className="grc-card ui-card p-6 text-sm text-slate-800 dark:text-slate-100">
      <header className="flex flex-col items-center gap-1 text-center">
        <p className="m-0 text-base font-bold">{hotelName}</p>
        <h1 className="m-0 mt-1 text-lg font-bold tracking-wide">GUEST DETAILS</h1>
      </header>
      <dl className="m-0 mt-4 grid grid-cols-2 gap-x-8 gap-y-2 border-t border-dashed border-slate-400 pt-3">
        {rows.map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <dt className="w-32 shrink-0">{label}</dt>
              <dd className="m-0 min-w-0 break-words font-bold">{value}</dd>
            </div>
          ))}
      </dl>
      <IdProofs proofs={proofs} editing={editing} />
      <footer className="mt-6 grid grid-cols-2 gap-8 pt-8 text-xs text-slate-500">
        <div className="border-t border-slate-300 pt-1">Guest signature</div>
        <div className="border-t border-slate-300 pt-1">Printed {formatDateTime(new Date().toISOString())}</div>
      </footer>
    </article>
  );
}
