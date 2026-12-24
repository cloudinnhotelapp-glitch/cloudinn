// Reservation page of the business app (/reservations/:id): status, guest, stay, rooms with agreed rates, estimated
// charges and tax, advance payments, outstanding estimate, who created it, cancellation details, and the change history.
// Actions (edit, change a room, record payment, no-show, cancel) appear only when the server says the user may take them now.
'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { BOOKING_SOURCE_LABELS, GROUP_TYPE_LABELS, GUEST_TYPE_LABELS, PAYMENT_ENTRY_TYPE_LABELS, PAYMENT_METHOD_LABELS, RESERVATION_STATUS_LABELS, type ReservationDetail, type ReservationRoomDetail, formatClock } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { formatDateTime } from '@/lib/format';
import { advanceBadge, formatDateTimeIn, formatDay, formatGuests, formatMoney } from './reservation-format';
import { AddExtraBedsDialog, extraBedsAddedMessage, type ExtraBedTarget } from './add-extra-beds-dialog';
import { ChangeRoomDialog, ReleaseRoomDialog } from './change-room-dialog';
import { CancelReservationDialog, NoShowDialog, PaymentDialog, summaryOf, type ReservationSummary } from './reservation-dialogs';
import { RefundDialog, ReversePaymentDialog, type RefundTarget, type ReverseTarget } from '@/features/billing/refund-dialogs';

// Loads the reservation from the URL and renders the page.
// `from="check-in"`: opened from the Check-in list (/walk-ins/:id), so the back link returns there (owner question 2026-11-29).
export function ReservationDetailView({ from }: { from?: 'check-in' } = {}) {
  const { reservationId } = useParams<{ reservationId: string }>();
  const notify = useNotify();
  const { info, can } = useBusinessSession();
  const allowed = can('reservations.manage');
  const { data: r, error, loading, reload } = useApiQuery<ReservationDetail>(allowed ? `/reservations/${reservationId}` : null);
  const [dialog, setDialog] = useState<{ kind: 'cancel' | 'noShow' | 'payment'; summary: ReservationSummary } | null>(null);
  const [changing, setChanging] = useState<ReservationRoomDetail | null>(null);
  const [releasing, setReleasing] = useState<ReservationRoomDetail | null>(null);
  const [addingBeds, setAddingBeds] = useState<ExtraBedTarget | null>(null);
  const [refunding, setRefunding] = useState<RefundTarget | null>(null);
  const [reversing, setReversing] = useState<ReverseTarget | null>(null);

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to reservations." />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !r) return <LoadingState />;
  if (!r) return null;
  const money = (amount: string) => formatMoney(amount, r.estimate.currencyCode);
  const badge = advanceBadge(r.estimate.advanceStatus);
  // A room can be moved while it is still waiting for check-in (also on a partly checked-in reservation).
  const canChange = (room: ReservationRoomDetail) => room.status === 'RESERVED' && (r.allowed.edit || (r.status === 'CHECKED_IN' && can('reservations.manage')));
  const roomActions = r.rooms.some((room) => canChange(room) || (r.allowed.releaseRooms && room.status === 'RESERVED') || (room.stay?.status === 'IN_HOUSE' && can('stays.checkInOut')));
  // Money still refundable on the reservation's payments (owner request 2026-12-02: make the refund easy to find).
  const refundable = r.payments.filter((p) => p.entryType === 'PAYMENT' && Number(p.refundable) > 0);
  const refundableTotal = refundable.reduce((sum, p) => sum + Number(p.refundable), 0);
  const closed = r.status === 'CANCELLED' || r.status === 'NO_SHOW';
  const showRefund = closed && r.allowed.refundPayments && refundableTotal > 0;
  // One payment to refund: its popup opens at once; several: the Payments section is shown.
  const startRefund = () => {
    const only = refundable.length === 1 ? refundable[0]! : null;
    if (only) {
      setRefunding({ url: `/payments/${only.id}/refund`, title: `Refund from the ${PAYMENT_METHOD_LABELS[only.method]} payment`, max: only.refundable, currencyCode: only.currencyCode });
      return;
    }
    document.getElementById('reservation-payments')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const done = (message: string) => (updated: ReservationDetail) => {
    notify(message.replace('{n}', updated.reservationNumber));
    reload();
  };

  return (
    <section className="flex flex-col gap-5">
      <Link href={from === 'check-in' ? '/walk-ins' : '/reservations'} className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
        <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
        {from === 'check-in' ? 'All checked-in guests' : 'All reservations'}
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950">
          <Icon name="calendarCheck" className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {/* A walk-in check-in is known by its GRC number (owner request 2026-11-29: a check-in is known by its GRC number, e.g. 2026-2027/1; the booking number is kept for reservations only). */}
            <h1 className="ui-page-title">
              {r.source === 'WALK_IN' && r.rooms.some((room) => room.stay?.grcNumber)
                ? `GRC ${r.rooms.flatMap((room) => (room.stay?.grcNumber ? [room.stay.grcNumber] : [])).join(', ')}`
                : r.reservationNumber}
            </h1>
            <StatusBadge status={r.status} label={RESERVATION_STATUS_LABELS[r.status]} />
            {r.group && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300" data-testid="group-badge">
                <Icon name="groups" className="h-3.5 w-3.5" />
                Group reservation
              </span>
            )}
          </div>
          <p className="m-0 text-sm text-slate-500">
            {r.location.name} · Created by {r.createdBy.name} on {formatDateTime(r.createdAt)}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {r.allowed.recordPayment && (
            <Button variant="secondary" onClick={() => setDialog({ kind: 'payment', summary: summaryOf(r) })}>
              <Icon name="plus" className="h-5 w-5" />
              Record payment
            </Button>
          )}
          {r.allowed.noShow && (
            <Button variant="secondary" onClick={() => setDialog({ kind: 'noShow', summary: summaryOf(r) })}>
              Mark no-show
            </Button>
          )}
          {r.allowed.cancel && (
            <Button variant="softDanger" onClick={() => setDialog({ kind: 'cancel', summary: summaryOf(r) })}>
              Cancel reservation
            </Button>
          )}
          {r.allowed.edit && (
            <Link href={`/reservations/${r.id}/edit`} className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-brand-600">
              <Icon name="edit" className="h-5 w-5" />
              Edit reservation
            </Link>
          )}
          {r.rooms.some((room) => room.stay) && can('stays.checkInOut') && (
            <Link href={`/registration-cards/${r.id}`} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold no-underline border border-[#0f172a] bg-[#0f172a] text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600">
              <Icon name="file" className="h-5 w-5" />
              Registration cards
            </Link>
          )}
          {r.allowed.checkIn && (
            <Link href={`/check-in/reservations/${r.id}`} className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-brand-600">
              <Icon name="key" className="h-5 w-5" />
              Check in
            </Link>
          )}
        </div>
      </div>

      {(r.status === 'CANCELLED' || r.status === 'NO_SHOW') && (
        <div role="note" className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">
          <p className="m-0 font-bold">{r.status === 'CANCELLED' ? 'Cancelled' : 'No-show'}</p>
          <p className="m-0 mt-1">
            {r.cancellationReason ?? 'No reason recorded.'}
            {r.cancelledAt ? ` · ${formatDateTime(r.cancelledAt)}${r.cancelledBy ? ` by ${r.cancelledBy.name}` : ''}` : ''}
          </p>
          <p className="m-0 mt-1 text-xs">The rooms were released. Advance payments stay recorded; an Admin or Manager can refund them under Payments.</p>
          {showRefund && (
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-rose-200 pt-3 dark:border-rose-900" data-testid="refund-banner">
              <span className="text-sm font-semibold">
                Advance to refund: <span className="tabular-nums">{formatMoney(refundableTotal.toFixed(2), r.estimate.currencyCode)}</span>
              </span>
              <Button size="toolbar" onClick={startRefund}>
                <Icon name="payments" className="h-[18px] w-[18px]" />
                Refund advance
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Group reservations show the group first (owner request 2026-12-24); the guest is the group leader. */}
        {r.group && (
          <Card title="Group">
            <Item label="Group name">{r.group.name}</Item>
            <Item label="Group type">{GROUP_TYPE_LABELS[r.group.type]}</Item>
            <Item label="Company / organisation">{r.group.company ?? '—'}</Item>
            <Item label="Rooms">{r.rooms.length}</Item>
          </Card>
        )}
        <Card title={r.group ? 'Group leader' : 'Guest'}>
          <Item label="Name">
            <Link href={`/guests/${r.guest.id}`} className="underline-offset-2 hover:underline">
              {r.guest.fullName}
            </Link>
          </Item>
          <Item label="Phone">{r.guest.phone ?? '—'}</Item>
          <Item label="Email address">{r.guest.email ?? '—'}</Item>
          <Item label="Guests">{formatGuests(r.adults, r.children)}</Item>
        </Card>
        <Card title="Stay">
          {r.hourly ? (
            <>
              <Item label="Hourly booking">
                {formatDay(r.checkInDate)}, {formatClock(r.checkInTime)}–{formatClock(r.checkOutTime)}
              </Item>
              <Item label="Hours">
                {r.hourly.hours}
                <div className="text-xs text-slate-500">
                  {r.hourly.baseRate} for the first 3 hours, {r.hourly.extraRate} each further hour. The hours start at the actual arrival.
                </div>
              </Item>
            </>
          ) : (
            <>
              <Item label="Check-in">
                {formatDay(r.checkInDate)}
                {r.checkInTime ? `, from ${formatClock(r.checkInTime)}` : ''}
              </Item>
              <Item label="Check-out">
                {formatDay(r.checkOutDate)}
                {r.checkOutTime ? `, by ${formatClock(r.checkOutTime)}` : ''}
              </Item>
              <Item label="Nights">{r.estimate.nights}</Item>
            </>
          )}
          <Item label="Booking source">{r.source ? BOOKING_SOURCE_LABELS[r.source] : '—'}</Item>
          {r.guestType && (
            <Item label="Guest type">
              {GUEST_TYPE_LABELS[r.guestType]}
              {r.guestTypeName ? `: ${r.guestTypeName}` : ''}
            </Item>
          )}
          <Item label="Special requests" wide>
            <span className="whitespace-pre-wrap">{r.notes ?? '—'}</span>
          </Item>
        </Card>
      </div>

      <section aria-label="Rooms" className="ui-list-panel">
        <div className="ui-list-header">
          <h2 className="ui-section-title m-0">Rooms</h2>
        </div>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Room</th>
                <th>Floor</th>
                <th>Type</th>
                <th>Extra beds</th>
                <th className="text-right">Rate / night</th>
                <th className="text-right">Amount</th>
                {r.rooms.some((room) => room.stay) && <th>Stay</th>}
                {roomActions && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {r.rooms.map((room) => (
                <tr key={room.id}>
                  <td className="font-semibold">{room.roomNumber}</td>
                  <td>{room.floorName ?? '—'}</td>
                  <td>{room.roomTypeName}</td>
                  <td>
                    {room.extraBeds}
                    {room.extraBeds > 0 ? ` × ${money(room.extraBedRate)}` : ''}
                    {/* Beds added after check-in (charged at checkout from the night they were added). */}
                    {room.stay && room.stay.extraBeds > room.extraBeds && (
                      <div className="text-xs text-slate-500">
                        Now {room.stay.extraBeds} in the room ({room.stay.extraBeds - room.extraBeds} added during the stay)
                      </div>
                    )}
                  </td>
                  <td className="text-right tabular-nums">
                    {money(room.nightlyRate)}
                    {room.complimentary ? (
                      <div className="text-xs text-amber-700">{room.rateOverrideReason}</div>
                    ) : (
                      room.rateOverridden && <div className="text-xs text-amber-700">Agreed rate: {room.rateOverrideReason}</div>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{money(room.amount)}</td>
                  {r.rooms.some((other) => other.stay) && (
                    <td className="whitespace-nowrap">
                      {room.stay ? (
                        <>
                          <StatusBadge status={room.stay.status === 'IN_HOUSE' ? 'CHECKED_IN' : 'CHECKED_OUT'} label={room.stay.status === 'IN_HOUSE' ? 'In house' : 'Checked out'} />
                          <div className="text-xs text-slate-500">
                            GRC {room.stay.grcNumber} · {formatDateTimeIn(room.stay.checkedInAt, r.location.timezone)}
                          </div>
                          {room.stay.bill && (
                            <Link href={`/bills/${room.stay.bill.id}`} className="text-xs font-semibold">
                              Bill {room.stay.bill.billNumber}
                              {Number(room.stay.bill.balance) > 0 ? ` · balance ${money(room.stay.bill.balance)}` : ''}
                            </Link>
                          )}
                        </>
                      ) : room.status === 'CANCELLED' && r.status !== 'CANCELLED' ? (
                        'Released'
                      ) : (
                        '—'
                      )}
                    </td>
                  )}
                  {roomActions && (
                    <td className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        {room.stay?.status === 'IN_HOUSE' && can('stays.checkInOut') && (
                          <Link
                            href={`/check-out/stays/${room.stay.id}`}
                            aria-label={`Check out room ${room.roomNumber}`}
                            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold no-underline border border-[#0f172a] bg-[#0f172a] text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600"
                          >
                            <Icon name="departures" className="h-[18px] w-[18px]" />
                            Check out
                          </Link>
                        )}
                        {/* Extra beds after check-in (owner request 2026-11-17), for rooms that take them. */}
                        {room.stay?.status === 'IN_HOUSE' && can('stays.checkInOut') && room.maxExtraBeds > 0 && (
                          <Button size="sm" variant="secondary" onClick={() => setAddingBeds({ stayId: room.stay!.id, roomNumber: room.roomNumber, extraBeds: room.stay!.extraBeds, maxExtraBeds: room.maxExtraBeds, extraBedRate: room.stay!.extraBedRate, currencyCode: r.estimate.currencyCode })} aria-label={`Add extra bed to room ${room.roomNumber}`}>
                            <Icon name="bed" className="h-[18px] w-[18px]" />
                            Add extra bed
                          </Button>
                        )}
                        {canChange(room) && (
                          <Button size="sm" variant="secondary" onClick={() => setChanging(room)} aria-label={`Change room ${room.roomNumber}`}>
                            <Icon name="swap" className="h-[18px] w-[18px]" />
                            Change room
                          </Button>
                        )}
                        {r.allowed.releaseRooms && room.status === 'RESERVED' && (
                          <Button size="sm" variant="softDanger" onClick={() => setReleasing(room)} aria-label={`Release room ${room.roomNumber}`}>
                            Release
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ChangeRoomDialog reservation={r} room={changing} onClose={() => setChanging(null)} onDone={done('Room changed on {n}.')} />
      <ReleaseRoomDialog reservation={r} room={releasing} onClose={() => setReleasing(null)} onDone={done('Room released on {n}.')} />
      <AddExtraBedsDialog
        target={addingBeds}
        onClose={() => setAddingBeds(null)}
        onDone={(result) => {
          notify(extraBedsAddedMessage(result));
          reload();
        }}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section aria-label="Charges" className="ui-card p-5">
          <h2 className="ui-section-title m-0">Estimated charges</h2>
          <dl className="m-0 mt-4 flex flex-col gap-2 text-sm">
            <Line label={r.hourly ? `Room charges (${r.hourly.hours} hours)` : `Room charges (${r.estimate.nights} night${r.estimate.nights === 1 ? '' : 's'})`}>{money(r.estimate.roomCharges)}</Line>
            <Line label="Extra beds">{money(r.estimate.extraBedCharges)}</Line>
            <Line label="Subtotal">{money(r.estimate.subtotal)}</Line>
            <Line label={`Tax (${Number(r.estimate.taxRatePercent)}%)`}>{money(r.estimate.tax)}</Line>
            <Line label="Estimated total" strong>
              {money(r.estimate.total)}
            </Line>
            <Line label="Advance received">{money(r.estimate.paid)}</Line>
            <Line label="Outstanding estimate" strong>
              {money(r.estimate.outstanding)}
            </Line>
          </dl>
          <div className="mt-3 flex items-center gap-2">
            <StatusBadge status={badge.status} label={badge.label} />
            <span className="text-xs text-slate-500">The final bill is made at checkout and may include extra charges.</span>
          </div>
        </section>

        {/* Payments, reversals, and refunds (owner request 2026-12-02): Admins and Managers can refund the unused part of
            an advance or reverse a payment recorded by mistake, with a reason. */}
        <section id="reservation-payments" aria-label="Payments" className={`ui-card scroll-mt-24 p-5 ${showRefund ? 'ring-2 ring-rose-300 dark:ring-rose-800' : ''}`}>
          <h2 className="ui-section-title m-0">Payments</h2>
          {r.payments.length === 0 ? (
            <p className="m-0 mt-4 text-sm text-slate-500">No advance received.</p>
          ) : (
            <ul className="m-0 mt-3 flex list-none flex-col divide-y divide-slate-100 p-0 dark:divide-slate-800">
              {r.payments.map((p) => {
                const out = p.entryType !== 'PAYMENT';
                const refunded = r.payments.some((other) => other.refundsPaymentId === p.id);
                const canRefund = r.allowed.refundPayments && p.entryType === 'PAYMENT' && Number(p.refundable) > 0;
                const canReverse = r.allowed.reversePayments && p.entryType === 'PAYMENT' && !p.reversed && !refunded;
                return (
                  <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5 text-sm" data-testid="reservation-payment">
                    <div className="min-w-0">
                      <p className={`m-0 font-semibold ${p.reversed ? 'text-slate-400 line-through' : ''}`}>
                        {out ? `${PAYMENT_ENTRY_TYPE_LABELS[p.entryType]} · ` : ''}
                        {PAYMENT_METHOD_LABELS[p.method]}
                        {p.reference ? <span className="font-normal text-slate-500"> · {p.reference}</span> : null}
                      </p>
                      {out && p.notes && <p className="m-0 text-xs text-slate-600 dark:text-slate-300">{p.notes}</p>}
                      <p className="m-0 text-xs text-slate-500">
                        {formatDateTime(p.receivedAt)} · recorded by {p.recordedBy.name}
                        {p.reversed ? ' · reversed' : ''}
                        {canRefund && Number(p.refundable) < Number(p.amount) ? ` · ${formatMoney(p.refundable, p.currencyCode)} can be refunded` : ''}
                      </p>
                      {(canRefund || canReverse) && (
                        <div className="mt-1.5 flex gap-2">
                          {canRefund && (
                            <button
                              type="button"
                              className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600"
                              onClick={() => setRefunding({ url: `/payments/${p.id}/refund`, title: `Refund from the ${PAYMENT_METHOD_LABELS[p.method]} payment`, max: p.refundable, currencyCode: p.currencyCode })}
                            >
                              Refund
                            </button>
                          )}
                          {canReverse && (
                            <button
                              type="button"
                              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950"
                              onClick={() => setReversing({ paymentId: p.id, label: `${PAYMENT_METHOD_LABELS[p.method]} payment of ${formatDateTime(p.receivedAt)}`, amount: p.amount, currencyCode: p.currencyCode })}
                            >
                              Reverse
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <span className={`tabular-nums font-semibold ${out ? 'text-red-600' : p.reversed ? 'text-slate-400 line-through' : ''}`}>
                      {out ? '−' : ''}
                      {formatMoney(p.amount, p.currencyCode)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section aria-label="History" className="ui-card p-5">
        <h2 className="ui-section-title m-0">History</h2>
        <ol className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
          {r.history.map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="flex gap-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
              <div>
                <p className="m-0 font-semibold">{entry.details[0] ?? entry.action}</p>
                {entry.details.slice(1).map((line) => (
                  <p key={line} className="m-0 text-slate-600 dark:text-slate-300">
                    {line}
                  </p>
                ))}
                <p className="m-0 text-xs text-slate-500">
                  {formatDateTime(entry.at)}
                  {entry.by ? ` · ${entry.by}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={reload} />
      <ReversePaymentDialog target={reversing} onClose={() => setReversing(null)} onDone={reload} />
      <CancelReservationDialog summary={dialog?.kind === 'cancel' ? dialog.summary : null} onClose={() => setDialog(null)} onDone={done('Reservation {n} cancelled.')} />
      <NoShowDialog summary={dialog?.kind === 'noShow' ? dialog.summary : null} onClose={() => setDialog(null)} onDone={done('Reservation {n} marked as a no-show.')} />
      <PaymentDialog summary={dialog?.kind === 'payment' ? dialog.summary : null} onClose={() => setDialog(null)} onDone={done('Payment recorded for {n}.')} />
    </section>
  );
}

// A titled card of label/value pairs.
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="ui-card p-5">
      <h2 className="ui-section-title m-0">{title}</h2>
      <dl className="m-0 mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">{children}</dl>
    </section>
  );
}

// One label/value pair.
function Item({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="ui-detail-label">{label}</dt>
      <dd className="ui-detail-value m-0 break-words">{children}</dd>
    </div>
  );
}

// One line of the charges summary.
function Line({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t border-slate-100 pt-2 font-bold dark:border-slate-800' : ''}`}>
      <dt className={strong ? '' : 'text-slate-500'}>{label}</dt>
      <dd className="m-0 tabular-nums">{children}</dd>
    </div>
  );
}
