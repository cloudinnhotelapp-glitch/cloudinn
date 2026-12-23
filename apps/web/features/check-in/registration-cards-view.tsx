// Printable Guest Registration Cards (GRC) of a reservation (/registration-cards/:reservationId, Phase 6.5): one card
// per checked-in room with the hotel's own details (no CloudMyHotel logo, owner request 2026-12-22), the GRC number, guest and contact details, the ID type with a
// masked number (no ID file is ever linked), room, check-in time, expected checkout, occupants, room charges, the payment
// summary, the outstanding balance, and signature lines. Times are shown in the hotel's time zone. "Print" prints only
// the cards (see the print rules in globals.css). "Send on WhatsApp" (owner request 2026-11-20) sends a card's check-in
// details and bill to the guest (one button per room when there are several). "Print with ID proofs" (owner request
// 2026-12-22) opens the "Adjust ID proofs" popup: a print preview of each card where the guest's ID photos are chosen,
// laid out in columns, moved inside their boxes, zoomed and turned, then printed under each card on one sheet.
'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BOOKING_SOURCE_LABELS, GUEST_DOCUMENT_TYPE_LABELS, PAYMENT_METHOD_LABELS, type RegistrationCard } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { SendCardOnWhatsApp } from '@/features/check-in/grc-whatsapp';
import { IdProofs, IdProofsDialog, type GuestProofs, type ProofChoices, type ProofEditing } from '@/features/check-in/id-proofs';
import { formatDateTimeIn, formatGuests, formatMoney } from '@/features/reservations/reservation-format';
import { businessLogoUrl } from '@/features/business/business-logo-form';
import { useApiQuery } from '@/hooks/use-api-query';

// Loads the cards and renders them with the Print button.
export function RegistrationCardsView() {
  const { reservationId } = useParams<{ reservationId: string }>();
  const { info, can } = useBusinessSession();
  const allowed = can('stays.checkInOut');
  const cards = useApiQuery<RegistrationCard[]>(info && allowed ? '/registration-cards' : null, { reservationId });
  const proofsAllowed = can('guestDocuments.manage');
  // "Print with ID proofs": the button opens the "Adjust ID proofs" popup; its Print puts the chosen photos under each
  // card and prints once they are drawn.
  const [adjusting, setAdjusting] = useState(false);
  const [choices, setChoices] = useState<ProofChoices>({});
  const [withProofs, setWithProofs] = useState(false);
  const [printNow, setPrintNow] = useState(0);
  const previews = useMemo(
    () => (cards.data ?? []).map((card) => ({ key: card.grcNumber, guestId: card.guest.id, heading: `Room ${card.room.roomNumber} · ${card.guest.fullName}` })),
    [cards.data],
  );
  useEffect(() => {
    if (printNow === 0) return;
    let cancelled = false;
    // Waits a frame for the popup to close and the photos to be placed, then until every photo is drawn.
    const frame = requestAnimationFrame(() => {
      const images = [...document.querySelectorAll<HTMLImageElement>('.grc-proof-image')];
      void Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(() => !cancelled && window.print());
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [printNow]);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to registration cards." />;
  if (cards.error) return <ErrorState error={cards.error} onRetry={cards.reload} />;
  if (!cards.data) return <LoadingState />;
  return (
    <section className="flex flex-col gap-5">
      <div className="print-hide flex flex-wrap items-center gap-3">
        <Link href={`/reservations/${reservationId}`} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
          <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
          {cards.data[0]?.reservation.walkIn ? 'Stay' : `Reservation ${cards.data[0]?.reservation.reservationNumber ?? ''}`}
        </Link>
        {/* The buttons on the right of the back link, as on the bill; the heading on its own line below (owner request
            2026-12-22 "buttons not in the same line of heading"). */}
        <div className="ml-auto flex flex-wrap gap-2">
        {cards.data.map((card) => (
          <SendCardOnWhatsApp key={card.grcNumber} card={card} label={cards.data!.length === 1 ? 'Send on WhatsApp' : `WhatsApp room ${card.room.roomNumber}`} />
        ))}
        {proofsAllowed && (
          <Button
            variant="secondary"
            onClick={() => setAdjusting(true)}
          >
            <Icon name="image" className="h-[18px] w-[18px]" />
            Print with ID proofs
          </Button>
        )}
        <Button
          onClick={() => {
            setWithProofs(false);
            // The ID photos leave the page before the plain print.
            window.setTimeout(() => window.print(), 0);
          }}
        >
          <Icon name="file" className="h-[18px] w-[18px]" />
          Print
        </Button>
        </div>
      </div>
      <h1 className="ui-page-title print-hide m-0">Guest Registration Card{cards.data.length === 1 ? '' : 's'}</h1>
      <div className="print-area flex flex-col gap-6">
        {cards.data.map((card) => (
          <Card key={card.grcNumber} card={card} proofs={withProofs ? choices[card.guest.id] : undefined} />
        ))}
      </div>
      {proofsAllowed && (
        <IdProofsDialog
          open={adjusting}
          cards={previews}
          choices={choices}
          onChange={setChoices}
          renderPreview={(key, proofs, editing) => {
            const card = cards.data!.find((c) => c.grcNumber === key);
            return card ? <Card card={card} proofs={proofs} editing={editing} /> : null;
          }}
          onPrint={() => {
            setWithProofs(true);
            setPrintNow((n) => n + 1);
          }}
          onClose={() => setAdjusting(false)}
        />
      )}
    </section>
  );
}

// One printable card, in the same layout as the checkout invoice (owner request 2026-12-22 "checking invoice like checkout
// template format"): the hotel centred on top with its logo, GSTIN, address, phone and email, the title, the GRC number
// and date, the guest on the left and the stay on the right, the room charges as a table, then the totals and payments.
// The hotel's own details only: no CloudMyHotel logo or name (owner request 2026-12-22 "no need cloudmyhotel logos in
// any of prints").
// In the "Adjust ID proofs" popup the card is a print preview whose photos can be moved (editing).
// The same card is printed from the guest page's "Print with ID proofs" (owner request 2026-12-22 "this button print
// details is same on both after checkin and guest view").
export { Card as RegistrationCardSheet };
// guestRows: the guest's details to print instead of the card's own (the guest page prints the details saved on the
// guest, owner request 2026-12-22 "print include guest added details").
function Card({ card, proofs, editing, guestRows }: { card: RegistrationCard; proofs?: GuestProofs; editing?: ProofEditing; guestRows?: [string, ReactNode][] }) {
  const withProofs = Boolean(proofs);
  const tz = card.property.timezone;
  const money = (amount: string) => formatMoney(amount, card.estimate.currencyCode);
  const gst = card.estimate.currencyCode === 'INR';
  const p = card.property;
  return (
    <OnlyFilledRows.Provider value={withProofs}>
    <article aria-label={editing ? `Print preview of card ${card.grcNumber}` : `Registration card ${card.grcNumber}`} data-proofs={withProofs || undefined} className="grc-card ui-card p-6 text-sm text-slate-800 dark:text-slate-100">
      <header className="flex flex-col items-center gap-1 text-center">
        {p.logoUpdatedAt && (
          // eslint-disable-next-line @next/next/no-img-element -- a private image served by the API
          <img src={businessLogoUrl(p.logoUpdatedAt)} alt={`${p.businessName} logo`} className="mb-1 max-h-20 max-w-60 object-contain" data-testid="grc-logo" />
        )}
        <p className="m-0 text-2xl font-black">{p.businessName}</p>
        {p.locationName !== p.businessName && <p className="m-0 font-semibold">{p.locationName}</p>}
        {p.taxNumber && (
          <p className="m-0">
            {gst ? 'GSTIN' : 'Tax No.'}: <span className="font-semibold">{p.taxNumber}</span>
          </p>
        )}
        {p.address && <p className="m-0">{p.address}</p>}
        {p.phone && <p className="m-0">Mob: {p.phone}</p>}
        {p.email && <p className="m-0">Email: {p.email}</p>}
        <h1 className="m-0 mt-3 text-base font-black tracking-wide">GUEST REGISTRATION CARD</h1>
      </header>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-slate-400 pb-2 font-bold">
        <p className="m-0">
          GRC No: <span data-testid="grc-number">{card.grcNumber}</span>
        </p>
        <p className="m-0">Date: {formatDateTimeIn(card.issuedAt, tz)}</p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
        <dl className="m-0 flex flex-col gap-2">
          {guestRows ? (
            guestRows.map(([label, value]) => (
              <Pair key={label} label={label}>
                {value}
              </Pair>
            ))
          ) : (
          <>
          <Pair label="Name">{card.guest.fullName}</Pair>
          <Pair label="Mobile No.">{card.guest.phone ?? '—'}</Pair>
          <Pair label="Email">{card.guest.email ?? '—'}</Pair>
          <Pair label="Address">{card.guest.address ?? '—'}</Pair>
          <Pair label="Nationality">{card.guest.nationality ?? '—'}</Pair>
          <Pair label="ID Proof">{card.guest.idDocumentType ? `${GUEST_DOCUMENT_TYPE_LABELS[card.guest.idDocumentType]} ${card.guest.idDocumentNumberMasked ?? ''}` : '—'}</Pair>
          <Pair label="GST No (guest GSTIN)">{card.travel.guestGstin ?? '—'}</Pair>
          {card.travel.companyName && <Pair label="Company name">{card.travel.companyName}</Pair>}
          {card.travel.companyAddress && <Pair label="Company address">{card.travel.companyAddress}</Pair>}
          </>
          )}
        </dl>
        <dl className="m-0 flex flex-col gap-2">
          <Pair label="Check In">{formatDateTimeIn(card.stay.checkedInAt, tz)}</Pair>
          {/* The real checkout once the guest has left; nothing while they are staying (owner request 2026-12-22). */}
          {card.stay.checkedOutAt && <Pair label="Check Out">{formatDateTimeIn(card.stay.checkedOutAt, tz)}</Pair>}
          <Pair label="Room">
            {card.room.roomNumber} · {card.room.roomTypeName}
            {card.room.floorName ? ` · ${card.room.floorName}` : ''}
          </Pair>
          <Pair label="Occupants">
            {formatGuests(card.stay.adults, card.stay.children)}
            {card.stay.extraBeds > 0 ? ` · ${card.stay.extraBeds} extra bed${card.stay.extraBeds === 1 ? '' : 's'}` : ''}
          </Pair>
          <Pair label="Booked By">
            {/* (owner request 2026-11-29: a check-in is known by its GRC number; the booking number is kept for reservations only) */}
            {card.reservation.walkIn ? 'Walk-in' : `${card.reservation.source ? `${BOOKING_SOURCE_LABELS[card.reservation.source]} · ` : ''}${card.reservation.reservationNumber}`}
          </Pair>
          <Pair label="Arriving from">{card.travel.arrivingFrom ?? '—'}</Pair>
          <Pair label="Going to">{card.travel.goingTo ?? '—'}</Pair>
          <Pair label="Purpose of visit">{card.travel.purposeOfVisit ?? '—'}</Pair>
        </dl>
      </div>

      {/* Printed with ID proofs: the room details only, no prices (owner request 2026-12-22 "only room details price no
          need"); the room is in the stay details above. */}
      {!withProofs && (
      <>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse text-xs" aria-label="Room charges">
          <thead>
            <tr className="text-left">
              <Th>Room No</Th>
              <Th>Room Type</Th>
              <Th right>Days</Th>
              <Th right>Rate</Th>
              <Th right>Amount</Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td>{card.room.roomNumber}</Td>
              <Td>
                {/* The room type only (owner request 2026-12-22 "change to room type"). */}
                {card.room.roomTypeName}
                {card.stay.extraBeds > 0 ? ` + ${card.stay.extraBeds} extra bed${card.stay.extraBeds === 1 ? '' : 's'} at ${money(card.roomCharges.extraBedRate)} / night` : ''}
              </Td>
              <Td right>{card.stay.nights}</Td>
              <Td right>{money(card.roomCharges.nightlyRate)}</Td>
              <Td right>{money(card.roomCharges.amount)}</Td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex justify-end">
        <dl className="m-0 w-full max-w-sm border border-slate-400 dark:border-slate-600">
          <Total label={card.roomsOnReservation > 1 ? `Reservation total (${card.roomsOnReservation} rooms, incl. tax ${Number(card.estimate.taxRatePercent)}%)` : `Estimated total (incl. tax ${Number(card.estimate.taxRatePercent)}%)`}>
            {money(card.estimate.total)}
          </Total>
          <Total label="Paid so far">
            {money(card.estimate.paid)}
            {card.payments.length > 0 && <span className="block text-xs font-normal text-slate-500">{card.payments.map((pay) => `${PAYMENT_METHOD_LABELS[pay.method]} ${money(pay.amount)}`).join(' · ')}</span>}
          </Total>
          <Total label="Outstanding balance" strong>
            {money(card.estimate.outstanding)}
          </Total>
        </dl>
      </div>
      </>
      )}

      {proofs && <IdProofs proofs={proofs} editing={editing} />}

      <footer className="mt-6 grid grid-cols-2 gap-8 pt-8 text-xs text-slate-500">
        <div className="border-t border-slate-300 pt-1 dark:border-slate-600">Guest signature</div>
        <div className="border-t border-slate-300 pt-1 dark:border-slate-600">
          Front desk: {card.issuedBy} · {formatDateTimeIn(card.issuedAt, tz)}
        </div>
      </footer>
    </article>
    </OnlyFilledRows.Provider>
  );
}

// One label/value pair, as on the invoice: the label, then the value in bold.
// On the card printed with ID proofs only the rows that have data are shown (owner request 2026-12-22 "id proof print
// only required fields data only display"); the plain card keeps every row, with "—" for a blank one.
const OnlyFilledRows = createContext(false);
function Pair({ label, children }: { label: string; children: ReactNode }) {
  const onlyFilled = useContext(OnlyFilledRows);
  if (onlyFilled && (children === '—' || children === null || children === undefined || children === '')) return null;
  return (
    <div className="flex gap-2">
      <dt className="w-36 shrink-0">{label}</dt>
      <dd className="m-0 min-w-0 break-words font-bold">{children}</dd>
    </div>
  );
}

// Table cells with the invoice's thin borders.
function Th({ right, children }: { right?: boolean; children?: ReactNode }) {
  return <th className={`border border-slate-400 px-1.5 py-1 font-bold dark:border-slate-600 ${right ? 'text-right' : ''}`}>{children}</th>;
}
function Td({ right, children }: { right?: boolean; children?: ReactNode }) {
  return <td className={`border border-slate-400 px-1.5 py-1 dark:border-slate-600 ${right ? 'text-right tabular-nums' : ''}`}>{children}</td>;
}

// One line of the totals box: "label : amount", right-aligned.
function Total({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-3 border-b border-slate-400 px-2 py-1.5 last:border-b-0 dark:border-slate-600 ${strong ? 'font-bold' : ''}`}>
      <dt>{label}</dt>
      <dd className="m-0 text-right tabular-nums">{children}</dd>
    </div>
  );
}
