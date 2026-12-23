// One conference hall booking (/conference-hall/:id, owner request 2026-11-27): the printable hall bill (property, guest,
// hall and time, amount, tax at the location's rate, total, paid, balance) with Edit, Mark completed, Cancel booking
// (Admins and Managers), and Print. The hall bill is separate from room bills.
'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { HALL_BOOKING_STATUS_LABELS, HALL_RATE_TYPE_LABELS, hallHours, type HallBookingDetail, formatClock } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { businessLogoUrl } from '@/features/business/business-logo-form';
import { formatDateTimeIn, formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { CancelHallBookingDialog, CompleteHallBookingDialog } from './hall-booking-dialogs';

// Loads the booking and renders the bill with its actions.
export function HallBookingDetailView() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const { info, can } = useBusinessSession();
  const allowed = can('reservations.manage');
  const booking = useApiQuery<HallBookingDetail>(info && allowed ? `/conference-hall-bookings/${bookingId}` : null);
  const [completing, setCompleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to conference hall bookings." />;
  if (booking.error) return <ErrorState error={booking.error} onRetry={booking.reload} />;
  if (!booking.data) return <LoadingState />;
  const b = booking.data;
  const money = (amount: string) => formatMoney(amount, b.currencyCode);
  const confirmed = b.status === 'CONFIRMED';
  const hours = hallHours(b.startTime, b.endTime);

  return (
    <section className="flex flex-col gap-5">
      <div className="print-hide flex flex-wrap items-center gap-3">
        <Link href="/conference-hall" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
          <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
          Conference Hall
        </Link>
        <div className="ml-auto flex flex-wrap gap-2">
          {confirmed && (
            <>
              <Link href={`/conference-hall/${b.id}/edit`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                <Icon name="edit" className="h-[18px] w-[18px]" />
                Edit booking
              </Link>
              <Button variant="secondary" onClick={() => setCompleting(true)}>
                <Icon name="checkCircle" className="h-[18px] w-[18px]" />
                Mark completed
              </Button>
              {can('reservations.cancel') && (
                <Button variant="softDanger" onClick={() => setCancelling(true)}>
                  <Icon name="close" className="h-[18px] w-[18px]" />
                  Cancel booking
                </Button>
              )}
            </>
          )}
          <Button onClick={() => window.print()}>
            <Icon name="file" className="h-[18px] w-[18px]" />
            Print
          </Button>
        </div>
      </div>

      {b.status === 'CANCELLED' && (
        <div role="note" className="print-hide rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">
          Cancelled{b.cancelledAt ? ` on ${formatDateTimeIn(b.cancelledAt, b.property.timezone)}` : ''}
          {b.cancelledBy ? ` by ${b.cancelledBy}` : ''}. Reason: {b.cancelReason}
        </div>
      )}

      <div className="print-area">
        <article aria-label={`Hall bill ${b.bookingNumber}`} data-invoice="" className="grc-card ui-card p-6 text-sm text-slate-800 dark:text-slate-100">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-700">
            <div>
              {/* The hotel's own details only: no CloudMyHotel logo or name on printed pages (owner request 2026-12-22 "no need cloudmyhotel logos in any of prints"),
                  with the business logo from Settings like every invoice (owner request 2026-12-22 "add business logo to all invoices"). */}
              {b.property.logoUpdatedAt && (
                // eslint-disable-next-line @next/next/no-img-element -- the logo is served by the API, not optimised by Next.
                <img src={businessLogoUrl(b.property.logoUpdatedAt)} alt={`${b.property.businessName} logo`} className="mb-1 max-h-20 max-w-60 object-contain" data-testid="hall-bill-logo" />
              )}
              <p className="m-0 text-base font-bold">{b.property.businessName}</p>
              <p className="m-0">{b.property.locationName}</p>
              {b.property.address && <p className="m-0 text-slate-500">{b.property.address}</p>}
              {b.property.phone && <p className="m-0 text-slate-500">{b.property.phone}</p>}
              {b.property.taxNumber && (
                <p className="m-0 text-slate-500">
                  {b.currencyCode === 'INR' ? 'GSTIN' : 'Tax No.'}: <span className="font-semibold text-slate-700">{b.property.taxNumber}</span>
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-500">Conference hall bill</p>
              <p className="m-0 text-xl font-black" data-testid="hall-booking-number">
                {b.bookingNumber}
              </p>
              <p className="m-0 text-slate-500">Booked {formatDateTimeIn(b.createdAt, b.property.timezone)}</p>
              <div className="mt-1">
                <StatusBadge status={b.status} label={HALL_BOOKING_STATUS_LABELS[b.status]} />
              </div>
            </div>
          </header>

          <dl className="m-0 mt-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            <Pair label="Guest">{b.guestName}</Pair>
            <Pair label="Company">{b.companyName ?? '—'}</Pair>
            <Pair label="Phone">{b.phone}</Pair>
            <Pair label="Purpose">{b.purpose ?? '—'}</Pair>
            <Pair label="Hall">
              {b.hallName} · {b.hallCapacity} seats
            </Pair>
            <Pair label="Attendees">{b.attendees}</Pair>
            <Pair label="Date">{formatDay(b.date)}</Pair>
            <Pair label="Time">
              {formatClock(b.startTime)}–{formatClock(b.endTime)} ({hours % 1 === 0 ? hours : hours.toFixed(1)} h)
            </Pair>
            {b.notes && <Pair label="Notes">{b.notes}</Pair>}
            {b.createdBy && <Pair label="Booked by">{b.createdBy}</Pair>}
          </dl>

          <table className="mt-5 w-full border-collapse text-sm" aria-label="Hall bill lines">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700">
                <th className="py-2 font-semibold">Description</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-100 dark:border-slate-800">
                <td className="py-2">
                  {b.hallName} · {HALL_RATE_TYPE_LABELS[b.rateType]} · {formatDay(b.date)} {formatClock(b.startTime)}–{formatClock(b.endTime)}
                </td>
                <td className="py-2 text-right tabular-nums">{money(b.amount)}</td>
              </tr>
            </tbody>
            <tfoot>
              <Total label="Subtotal" value={money(b.amount)} />
              <Total label={`Tax (${Number(b.taxRatePercent)}%)`} value={money(b.taxAmount)} />
              <Total label="Total" value={money(b.total)} strong />
              <Total label="Paid" value={money(b.paidAmount)} />
              <Total label="Balance due" value={money(b.balance)} strong testId="hall-balance" />
            </tfoot>
          </table>
        </article>
      </div>

      <CompleteHallBookingDialog booking={completing ? b : null} onClose={() => setCompleting(false)} onDone={booking.reload} />
      <CancelHallBookingDialog booking={cancelling ? b : null} onClose={() => setCancelling(false)} onDone={booking.reload} />
    </section>
  );
}

// One label and value of the bill.
function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-24 shrink-0 text-slate-500">{label}</dt>
      <dd className="m-0 min-w-0 font-medium">{children}</dd>
    </div>
  );
}

// One total line under the bill lines.
function Total({ label, value, strong = false, testId }: { label: string; value: string; strong?: boolean; testId?: string }) {
  return (
    <tr>
      <td className={`py-1 text-right ${strong ? 'font-bold' : 'text-slate-500'}`}>{label}</td>
      <td className={`py-1 text-right tabular-nums ${strong ? 'font-bold' : ''}`} data-testid={testId}>
        {value}
      </td>
    </tr>
  );
}
