// Guest page of the business app (/guests/:guestId), laid out like a customer profile (owner request 2026-12-22 "guest
// view page like this layout style"): a summary card on top (name, phone, address, joined date, and the totals: bookings,
// total spent, nights stayed; no average per booking, owner request 2026-12-22), then two tabs. "Overview" has the personal information (contact,
// address, identification with the full ID number) with an Edit button, the booking summary, the guest's private ID
// documents (upload, preview, download, and delete for Admins and Managers), the bills, and restricted notes for Admins
// and Managers. "Booking History" shows each booking as a card (number, status, dates, rooms, occupancy, advance paid,
// total). Bookings and totals are for the active location. Guests of another business answer "not found".
'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { GUEST_DOCUMENT_TYPE_LABELS, RESERVATION_STATUS_LABELS, type GuestDetail, type Paginated, type ReservationListItem, propertyLabel } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { formatGuests, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime } from '@/lib/format';
import { GuestBillsPanel } from '@/features/billing/guest-bills-panel';
import { GuestDocumentsPanel } from './guest-documents-panel';
import { GuestFormDialog } from './guest-form-dialog';
import { GuestIdProofsPrint } from './guest-id-proofs-print';

// Shows a calendar date ("YYYY-MM-DD") as "21 Apr 1990" without shifting it by time zone.
function formatDay(day: string | null): string {
  if (!day) return '—';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, date!)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// Bookings that count as stays: spent money and nights come only from these (not cancelled or no-show).
const STAYED = new Set(['CHECKED_IN', 'CHECKED_OUT']);

type Totals = { bookings: number; spent: number; nights: number; currency: string; first: string | null; last: string | null };

// The totals of the guest's bookings at this location.
function totalsOf(bookings: ReservationListItem[], count: number): Totals {
  const stayed = bookings.filter((b) => STAYED.has(b.status));
  const spent = stayed.reduce((sum, b) => sum + Number(b.estimate.total), 0);
  const days = bookings.map((b) => b.checkInDate).sort();
  return {
    bookings: count,
    spent,
    nights: stayed.reduce((sum, b) => sum + b.estimate.nights, 0),
    currency: bookings[0]?.estimate.currencyCode ?? 'INR',
    first: days[0] ?? null,
    last: days[days.length - 1] ?? null,
  };
}

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'bookings', label: 'Booking History' },
] as const;

// Loads the guest from the URL and renders the profile.
export function GuestDetailView() {
  const { guestId } = useParams<{ guestId: string }>();
  const notify = useNotify();
  const { info, can, hasFeature } = useBusinessSession();
  const allowed = can('guests.manage');
  const { data: guest, error, loading, reload } = useApiQuery<GuestDetail>(allowed ? `/guests/${guestId}` : null);
  const canBookings = can('reservations.manage');
  // Only Admins and Managers edit a saved guest (owner request 2026-12-22).
  const canEdit = can('guests.edit');
  const bookings = useApiQuery<Paginated<ReservationListItem>>(allowed && canBookings ? '/reservations' : null, { guestId, pageSize: 100, sort: 'newest' });
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('overview');

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to guests." />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !guest) return <LoadingState />;
  if (!guest) return null;

  const totals = bookings.data ? totalsOf(bookings.data.items, bookings.data.total) : null;
  const money = (amount: number) => (totals ? formatMoney(amount.toFixed(2), totals.currency) : '—');
  const inHouse = bookings.data?.items.some((b) => b.status === 'CHECKED_IN') ?? false;
  const place = [guest.addressLine, guest.city, guest.state, guest.postalCode, guest.country].filter(Boolean).join(', ');

  return (
    <section className="flex flex-col gap-5">
      <Link href="/guests" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 transition-colors hover:text-brand-700">
        <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
        All guests
      </Link>

      {/* Summary: who the guest is on the left, the totals on the right. */}
      <section aria-label="Guest summary" className="ui-card flex flex-col gap-5 p-5 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-col gap-2 lg:w-[38%] lg:border-r lg:border-slate-100 lg:pr-6 dark:lg:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="ui-page-title m-0">{guest.fullName}</h1>
            {inHouse && <StatusBadge status="CHECKED_IN" label="In house" />}
          </div>
          <Line icon="phone">{guest.phone ?? 'No phone'}</Line>
          <Line icon="mapPin">{place || 'No address'}</Line>
          <Line icon="calendar">Joined on {formatDay(guest.createdAt.slice(0, 10))}</Line>
          <p className="m-0 text-xs text-slate-400">Last updated {formatDateTime(guest.updatedAt)}</p>
        </div>
        <dl className="m-0 grid flex-1 grid-cols-3 gap-4">
          <Stat label="Total bookings" value={totals ? String(totals.bookings) : String(guest.reservationCount)} />
          <Stat label="Total spent" value={money(totals?.spent ?? 0)} />
          <Stat label="Nights stayed" value={totals ? String(totals.nights) : '—'} />
        </dl>
        <div className="flex flex-wrap gap-2 lg:flex-col">
          {can('guestDocuments.manage') && <GuestIdProofsPrint guest={guest} stayReservationId={bookings.data?.items.find((b) => STAYED.has(b.status))?.id ?? null} hotelName={propertyLabel(info.business.name, info.locations.find((l) => l.id === info.activeLocationId)?.name)} />}
          {canEdit && (
            <Button onClick={() => setEditing(true)}>
              <Icon name="edit" className="h-5 w-5" />
              Edit guest
            </Button>
          )}
        </div>
      </section>

      <div role="tablist" aria-label="Guest" className="flex gap-2 border-b border-slate-200 dark:border-slate-700">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${tab === t.key ? 'border-brand-500 text-brand-700 dark:text-brand-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
          >
            {t.label}
            {t.key === 'bookings' && totals ? ` (${totals.bookings})` : ''}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section aria-label="Personal information" className="ui-card flex flex-col gap-5 p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="ui-section-title m-0 flex items-center gap-2">
                <Icon name="user" className="h-5 w-5 text-slate-500" />
                Personal information
              </h2>
              {canEdit && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Icon name="edit" className="h-4 w-4" />
                Edit
              </button>
              )}
            </div>
            <Group title="Contact">
              <Item label="Full name">{guest.fullName}</Item>
              <Item label="Phone">{guest.phone ?? '—'}</Item>
              <Item label="Email address">{guest.email ?? '—'}</Item>
              <Item label="Date of birth">{formatDay(guest.dateOfBirth)}</Item>
              <Item label="Nationality">{guest.nationality ?? '—'}</Item>
              <Item label="Company name">{guest.companyName ?? '—'}</Item>
              <Item label="Company address">{guest.companyAddress ?? '—'}</Item>
              {(hasFeature('offers') || hasFeature('ads')) && <Item label="Offers on WhatsApp">{guest.whatsappOffersConsentAt ? `Agreed ${formatDay(guest.whatsappOffersConsentAt.slice(0, 10))}` : 'Not agreed'}</Item>}
            </Group>
            <Group title="Address">
              <Item label="Street / Flat / House No." wide>
                {guest.addressLine ?? '—'}
              </Item>
              <Item label="City">{guest.city ?? '—'}</Item>
              <Item label="State / region">{guest.state ?? '—'}</Item>
              <Item label="Postal code">{guest.postalCode ?? '—'}</Item>
              <Item label="Country">{guest.country ?? '—'}</Item>
            </Group>
            <Group title="Identification">
              <Item label="ID type">{guest.idDocumentType ? GUEST_DOCUMENT_TYPE_LABELS[guest.idDocumentType] : '—'}</Item>
              <Item label="ID number">{guest.idDocumentNumber ? <span className="font-mono">{guest.idDocumentNumber}</span> : '—'}</Item>
              <Item label="GST No (GSTIN)">{guest.gstin ? <span className="font-mono">{guest.gstin}</span> : '—'}</Item>
              {/* More IDs added with + on the guest form (owner request 2026-12-18). */}
              {guest.otherIds.map((id, index) => (
                <Item key={index} label={`ID ${index + 2}`}>
                  {GUEST_DOCUMENT_TYPE_LABELS[id.type]} <span className="font-mono">{id.number}</span>
                </Item>
              ))}
              <Item label="Uploaded ID files">{guest.documentCount}</Item>
            </Group>
          </section>

          <div className="flex flex-col gap-5">
            <section aria-label="Booking summary" className="ui-card p-5">
              <h2 className="ui-section-title m-0 flex items-center gap-2">
                <Icon name="menuBook" className="h-5 w-5 text-slate-500" />
                Booking summary
              </h2>
              {bookings.error ? (
                <ErrorState error={bookings.error} onRetry={bookings.reload} />
              ) : (
                <dl className="m-0 mt-3 flex flex-col divide-y divide-slate-100 text-sm dark:divide-slate-800">
                  <Row label="Total bookings">{totals ? totals.bookings : guest.reservationCount}</Row>
                  {canBookings && (
                    <>
                      <Row label="Total spent">{money(totals?.spent ?? 0)}</Row>
                      <Row label="Total nights stayed">{totals ? totals.nights : '—'}</Row>
                      <Row label="First booking">{totals?.first ? formatDay(totals.first) : '—'}</Row>
                      <Row label="Last booking">{totals?.last ? formatDay(totals.last) : '—'}</Row>
                    </>
                  )}
                  <Row label="Guest since">{formatDateTime(guest.createdAt)}</Row>
                </dl>
              )}
            </section>
            {guest.notesVisible && (
              <section aria-label="Restricted notes" className="ui-card p-5">
                <h2 className="ui-section-title m-0">Restricted notes</h2>
                <p className="m-0 mt-1 text-xs text-slate-500">Visible to Admins and Managers only.</p>
                <p className="m-0 mt-3 whitespace-pre-wrap text-sm">{guest.notes ?? '—'}</p>
              </section>
            )}
          </div>

          {can('guestDocuments.manage') && (
            // Loads its list again whenever the guest's file count changes, so files added or removed in the Edit guest popup
            // show here too (owner report 2026-12-22 "here i uploaded 4 but here shows only 2").
            <GuestDocumentsPanel key={guest.documentCount} guestId={guest.id} defaultType={guest.idDocumentType} canDelete={can('guestDocuments.delete')} onChanged={reload} />
          )}
          {can('billing.manage') && <GuestBillsPanel guestId={guest.id} />}
        </div>
      ) : (
        <BookingHistory bookings={bookings.data?.items ?? null} allowed={canBookings} error={bookings.error} onRetry={bookings.reload} guest={guest} />
      )}

      <GuestFormDialog
        open={editing}
        guest={guest}
        canEditNotes={can('guests.notes.view')}
        canUpload={can('guestDocuments.manage')}
        // Upload from the computer or a printer scan, when adding and when editing (owner request 2026-12-01).
        printerScan
        canDeleteFiles={can('guestDocuments.delete')}
        onFilesChanged={reload}
        onClose={() => setEditing(false)}
        onSaved={(saved, failedUploads) => {
          setEditing(false);
          notify(`Guest ${saved.fullName} saved.`);
          if (failedUploads.length > 0) notify(failedUploads.join(' '), 'warning');
          reload();
          bookings.reload();
        }}
      />
    </section>
  );
}

// The "Booking History" tab: one card per booking, newest first.
function BookingHistory({ bookings, allowed, error, onRetry, guest }: { bookings: ReservationListItem[] | null; allowed: boolean; error: unknown; onRetry: () => void; guest: GuestDetail }) {
  if (!allowed) return <EmptyState message="You do not have access to bookings." />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (!bookings) return <LoadingState />;
  if (bookings.length === 0) return <EmptyState message="No bookings for this guest at this location yet." />;
  return (
    <ul aria-label="Booking history" className="m-0 grid list-none grid-cols-1 gap-4 p-0 lg:grid-cols-2">
      {bookings.map((b) => {
        const nights = b.estimate.nights;
        return (
          <li key={b.id} className="ui-card flex flex-col gap-3 p-5 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/reservations/${b.id}`} className="font-bold text-slate-900 no-underline hover:text-brand-700 dark:text-white">
                  Booking #{b.reservationNumber}
                </Link>
                <p className="m-0 mt-0.5 text-xs text-slate-500">
                  {formatDay(b.checkInDate)} – {formatDay(b.checkOutDate)}
                  {b.hourly ? ' (hourly)' : ` (${nights} night${nights === 1 ? '' : 's'})`}
                </p>
              </div>
              <StatusBadge status={b.status} label={RESERVATION_STATUS_LABELS[b.status]} />
            </div>
            <dl className="m-0 flex flex-col gap-1.5">
              <Row label="Guest info" plain>
                {guest.fullName}
                {guest.phone ? ` (${guest.phone})` : ''}
              </Row>
              <Row label="Rooms & type" plain>
                {b.rooms.map((r) => `${r.roomTypeName} - Room ${r.roomNumber}`).join(', ') || '—'}
              </Row>
              <Row label="Occupancy" plain>
                {formatGuests(b.adults, b.children)}
              </Row>
            </dl>
            <div className="flex items-end justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div>
                <p className="m-0 text-xs text-slate-500">Advance paid</p>
                <p className="m-0 font-semibold">{formatMoney(b.estimate.paid, b.estimate.currencyCode)}</p>
              </div>
              <div className="text-right">
                <p className="m-0 text-xs text-slate-500">Total amount</p>
                <p className="m-0 text-base font-bold">{formatMoney(b.estimate.total, b.estimate.currencyCode)}</p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Line({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <p className="m-0 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
      <Icon name={icon} className="h-4 w-4 shrink-0 text-slate-400" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="m-0 text-xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</dd>
    </div>
  );
}

// A label on the left, the value on the right.
function Row({ label, plain, children }: { label: string; plain?: boolean; children: ReactNode }) {
  return (
    <div className={`flex items-start justify-between gap-4 ${plain ? '' : 'py-2.5'}`}>
      <dt className="text-slate-500">{label}</dt>
      <dd className="m-0 text-right font-semibold break-words">{children}</dd>
    </div>
  );
}

// A titled group of label/value pairs inside the personal information card.
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="m-0 mb-3 text-xs font-bold uppercase tracking-wide text-slate-400">{title}</h3>
      <dl className="m-0 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">{children}</dl>
    </section>
  );
}

// One label/value pair (optionally spanning both columns).
function Item({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="ui-detail-label">{label}</dt>
      <dd className="ui-detail-value m-0 break-words">{children}</dd>
    </div>
  );
}
