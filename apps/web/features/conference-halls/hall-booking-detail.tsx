// One conference hall booking (/conference-hall/:id, owner request 2026-11-27): the printable hall bill (property, guest,
// hall and time, amount, tax at the location's rate, total, paid, balance) with Edit, Mark completed, Cancel booking
// (Admins and Managers), and Print. The hall bill is separate from room bills. It uses the same invoice layout as the room
// bill at check-in and check-out (owner request 2026-12-24 "conference hall booking invoice same like room checkin and
// checkout"): the hotel centred on top, INVOICE, Bill No and Date, the guest and the booking side by side, a bordered table
// with GST split into CGST and SGST, the totals box with the amount in words, and the signature lines.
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
import { amountInWords } from '@/lib/amount-words';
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
  const tz = b.property.timezone;
  const gst = b.currencyCode === 'INR';
  const num = (amount: string | number) => Number(amount).toLocaleString(gst ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rate = Number(b.taxRatePercent);
  // The tax split in half (CGST and SGST), any odd paisa going to CGST, as on the room bill.
  const taxCents = Math.round(Number(b.taxAmount) * 100);
  const sgst = Math.floor(taxCents / 2) / 100;
  const cgst = (taxCents - Math.floor(taxCents / 2)) / 100;
  // Hourly bookings show the hours and the price per hour; half and full days show one.
  const quantity = b.rateType === 'HOURLY' ? hours : 1;
  const unit = Number(b.amount) / (quantity || 1);
  const hoursText = hours % 1 === 0 ? String(hours) : hours.toFixed(1);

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
          <Button onClick={() => printWithoutBrand(`${b.property.businessName} ${b.bookingNumber}`)}>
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
          <header className="flex flex-col items-center gap-1 text-center">
            {/* The hotel's own details only: no CloudMyHotel logo or name on printed pages (owner request 2026-12-22), with the
                business logo from Settings like every invoice. */}
            {b.property.logoUpdatedAt && (
              // eslint-disable-next-line @next/next/no-img-element -- the logo is served by the API, not optimised by Next.
              <img src={businessLogoUrl(b.property.logoUpdatedAt)} alt={`${b.property.businessName} logo`} className="mb-1 max-h-20 max-w-60 object-contain" data-testid="hall-bill-logo" />
            )}
            <p className="m-0 text-2xl font-black">{b.property.businessName}</p>
            {b.property.locationName !== b.property.businessName && <p className="m-0 font-semibold">{b.property.locationName}</p>}
            {b.property.taxNumber && (
              <p className="m-0">
                {gst ? 'GSTIN' : 'Tax No.'}: <span className="font-semibold">{b.property.taxNumber}</span>
              </p>
            )}
            {b.property.address && <p className="m-0">{b.property.address}</p>}
            {b.property.phone && <p className="m-0">Mob: {b.property.phone}</p>}
            <h1 className="m-0 mt-3 text-base font-black tracking-wide">CONFERENCE HALL INVOICE</h1>
          </header>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-slate-400 pb-2 font-bold">
            <p className="m-0">
              Bill No: <span data-testid="hall-booking-number">{b.bookingNumber}</span>
            </p>
            <div className="print-hide">
              <StatusBadge status={b.status} label={HALL_BOOKING_STATUS_LABELS[b.status]} />
            </div>
            <p className="m-0">Date: {formatDateTimeIn(b.createdAt, tz)}</p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
            <dl className="m-0 flex flex-col gap-2">
              <Pair label="To">{b.guestName}</Pair>
              <Pair label="Mobile No.">{b.phone}</Pair>
              <Pair label="Company">{b.companyName ?? '—'}</Pair>
              <Pair label="Purpose">{b.purpose ?? '—'}</Pair>
              <Pair label="Attendees">{b.attendees}</Pair>
            </dl>
            <dl className="m-0 flex flex-col gap-2">
              <Pair label="Hall">
                {b.hallName} · {b.hallCapacity} seats
              </Pair>
              <Pair label="Date">{formatDay(b.date)}</Pair>
              <Pair label="Time">
                {formatClock(b.startTime)}–{formatClock(b.endTime)} ({hoursText} h)
              </Pair>
              <Pair label="Booked By">{b.createdBy ?? '—'}</Pair>
              {b.notes && <Pair label="Notes">{b.notes}</Pair>}
            </dl>
          </div>

          <div className="mt-5 overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-xs" aria-label="Hall bill lines">
              <thead>
                <tr className="text-left">
                  <Th>Hall</Th>
                  <Th>Particulars</Th>
                  <Th right>{b.rateType === 'HOURLY' ? 'Hours' : 'Qty'}</Th>
                  <Th right>Rate</Th>
                  <Th right>Total Rate</Th>
                  {gst ? (
                    <>
                      <Th right>CGST%</Th>
                      <Th right>CGST Amt</Th>
                      <Th right>SGST%</Th>
                      <Th right>SGST Amt</Th>
                      <Th right>IGST%</Th>
                      <Th right>IGST Amt</Th>
                    </>
                  ) : (
                    <>
                      <Th right>Tax%</Th>
                      <Th right>Tax Amt</Th>
                    </>
                  )}
                  <Th right>Amount</Th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <Td>{b.hallName}</Td>
                  <Td>
                    {HALL_RATE_TYPE_LABELS[b.rateType]} · {formatDay(b.date)} {formatClock(b.startTime)}–{formatClock(b.endTime)}
                  </Td>
                  <Td right>{b.rateType === 'HOURLY' ? hoursText : 1}</Td>
                  <Td right>{num(unit)}</Td>
                  <Td right>{num(b.amount)}</Td>
                  {gst ? (
                    <>
                      <Td right>{pct(rate / 2)}</Td>
                      <Td right>{num(cgst)}</Td>
                      <Td right>{pct(rate / 2)}</Td>
                      <Td right>{num(sgst)}</Td>
                      <Td right />
                      <Td right>0</Td>
                    </>
                  ) : (
                    <>
                      <Td right>{pct(rate)}</Td>
                      <Td right>{num(b.taxAmount)}</Td>
                    </>
                  )}
                  <Td right>{num(b.total)}</Td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="m-0 mt-1 text-xs text-slate-500">
            {rate === 0 ? 'GST: not charged' : gst ? `GST ${rate}% = CGST ${rate / 2}% + SGST ${rate / 2}%` : `Tax (${rate}%)`}
          </p>

          <dl className="m-0 mt-4 border border-slate-400 dark:border-slate-600" aria-label="Invoice totals">
            <Total label="Grand Total">{money(b.total)}</Total>
            {Number(b.paidAmount) > 0 && <Total label="Less Paid">{money(b.paidAmount)}</Total>}
            <Total label="Net Pay" strong>
              <span data-testid="hall-balance">{money(b.balance)}</span>
            </Total>
            <Total label="Total Invoice Value (in figure)" left>
              {money(b.total)}
            </Total>
            <Total label="Total Invoice Value (in words)" left>
              {amountInWords(b.total, b.currencyCode)}
            </Total>
          </dl>

          <footer className="mt-12 flex justify-between gap-8">
            <div>Guest Signature</div>
            <div className="text-right">
              Receptionist Signature
              {b.createdBy && <p className="m-0 mt-1 text-xs text-slate-500">{b.createdBy}</p>}
            </div>
          </footer>
        </article>
      </div>

      <CompleteHallBookingDialog booking={completing ? b : null} onClose={() => setCompleting(false)} onDone={booking.reload} />
      <CancelHallBookingDialog booking={cancelling ? b : null} onClose={() => setCancelling(false)} onDone={booking.reload} />
    </section>
  );
}

// Prints the bill under the hotel's own title (no CloudMyHotel name; it is also the suggested PDF file name), then puts
// the tab title back, as the room bill does.
function printWithoutBrand(title: string) {
  const before = document.title;
  document.title = title;
  window.print();
  document.title = before;
}

// A GST rate such as "9%" (0 when none).
function pct(rate: number): string {
  return rate ? `${rate}%` : '0';
}

// One label/value pair of the guest and booking details.
function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-28 shrink-0">{label}</dt>
      <dd className="m-0 min-w-0 break-words font-bold">{children}</dd>
    </div>
  );
}

// A header cell and a cell of the invoice table (bordered, as on the room bill).
function Th({ right, children }: { right?: boolean; children?: ReactNode }) {
  return <th className={`border border-slate-400 px-1.5 py-1 font-bold dark:border-slate-600 ${right ? 'text-right' : ''}`}>{children}</th>;
}
function Td({ right, children }: { right?: boolean; children?: ReactNode }) {
  return <td className={`border border-slate-400 px-1.5 py-1 dark:border-slate-600 ${right ? 'text-right tabular-nums' : ''}`}>{children}</td>;
}

// One line of the totals box: right-aligned "label : amount", or (left) the invoice value rows.
function Total({ label, strong, left, children }: { label: string; strong?: boolean; left?: boolean; children: ReactNode }) {
  return (
    <div className={`flex gap-2 border-b border-slate-400 px-2 py-1.5 last:border-b-0 dark:border-slate-600 ${left ? '' : 'justify-end text-right'} ${strong ? 'font-bold' : ''}`}>
      <dt className={left ? 'w-60 shrink-0' : ''}>{label}</dt>
      <dd className="m-0 tabular-nums">: {children}</dd>
    </div>
  );
}
