// Checkout page of one room (/check-out/stays/:stayId, Phase 6.6). Shows the guest, reservation, room, check-in time,
// expected and actual checkout, the reservation's other rooms (they are not checked out), the itemised bill worked out by
// the server (room nights, extra beds, tax) plus any additional charges entered here, the reservation payments that are
// applied to this bill (oldest first, never counted twice), payments received now or "No payment received", and the
// balance. An unpaid balance can be left only by an Admin or Manager, with a reason. A final review confirms the checkout;
// the server works out every amount again, creates the bill, frees the room for cleaning, and the bill opens for printing.
'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { MAX_EXTRA_HOURS, PAYMENT_METHOD_LABELS, rewardDiscountCents, toCents, type CheckOutPreview, type CheckOutResult, type RewardCheck, formatClock } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { StayConsumptionPanel } from '@/features/inventory/stay-consumption-panel';
import { StayServicesPanel } from '@/features/stay-services/stay-services-panel';
import { FeedbackInviteButton } from '@/features/guest-engagement/feedback-invite-button';
import { feedbackUrl } from '@/features/billing/bill-whatsapp';
import { KeptWithoutGstNote, Item, MONEY, NO_CHOICE, paymentBody, paymentProblems, paymentTotal, PaymentsEditor, Step, type PaymentChoice } from '@/features/check-in/check-in-parts';
import { formatDateTimeIn, formatDay, formatGuests, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { cleanMoney } from '@/lib/money-input';

// Most additional charges one checkout may add (as on the server).
const MAX_CHARGES = 10;

// Loads the checkout preview and renders the page.
export function CheckOutView() {
  const { stayId } = useParams<{ stayId: string }>();
  const { info, can } = useBusinessSession();
  const allowed = can('stays.checkInOut');
  const preview = useApiQuery<CheckOutPreview>(info && allowed ? `/check-out/stays/${stayId}` : null);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to check-out." />;
  if (preview.error) return <ErrorState error={preview.error} onRetry={preview.reload} />;
  if (!preview.data) return <LoadingState />;
  return <CheckOutForm preview={preview.data} reload={preview.reload} />;
}

// The checkout form for one stay.
// A spin wheel discount typed in at checkout (owner request 2026-12-14).
interface EnteredDiscount {
  kind: 'PERCENT_DISCOUNT' | 'AMOUNT_DISCOUNT';
  value: string;
}

function CheckOutForm({ preview, reload }: { preview: CheckOutPreview; reload: () => void }) {
  const uid = useId();
  const { can } = useBusinessSession();
  const router = useRouter();
  const notify = useNotify();
  const p = preview;
  const stay = p.stay;
  const currency = p.currencyCode;
  const money = (n: number) => formatMoney(n.toFixed(2), currency);
  const [charges, setCharges] = useState<{ description: string; amount: string }[]>([]);
  // Extra hours past the check-out time, with an optional discount on them (owner request 2026-11-30); off until added.
  const [extra, setExtra] = useState<ExtraHours | null>(null);
  const [payment, setPayment] = useState<PaymentChoice>(NO_CHOICE);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [reviewing, setReviewing] = useState(false);
  // Without GST was removed (owner request 2026-12-10); a room checked in without GST before that keeps it (the server
  // keeps the stored choice, as nothing about GST is sent).
  const gst = { without: preview.withoutGst };
  // The review and spin wheel tick left the checkout confirmation (owner request 2026-12-06 "remove from checkout"): the
  // link is sent with "Send review & spin wheel link" in the Totals panel, and the bill's popup still offers the Google link.
  // The spin wheel discount the guest won (owner request 2026-12-14 "remove coupon code concept ... add discount amount or
  // percentage ... directly"): the server lists the guest's unused discounts that fit this bill, and the first (the one
  // won from this stay, else the one expiring soonest) is applied without typing a code. Staff can remove it or pick
  // another. `undefined` means the default (the first); null means removed.
  const guestRewards = useApiQuery<RewardCheck[]>(`/check-out/stays/${stay.stayId}/rewards`);
  const [rewardChoice, setRewardChoice] = useState<string | null | undefined>(undefined);
  const rewardOptions = guestRewards.data ?? [];
  const reward = rewardChoice === null ? null : ((rewardChoice === undefined ? rewardOptions[0] : rewardOptions.find((r) => r.code === rewardChoice)) ?? null);
  // What the guest won, entered by staff when no won discount is applied (owner request 2026-12-14 "just enter what win
  // offer on checkout page"): a percentage or an amount off the room charges, before tax. Needs billing.manage.
  const canEnterDiscount = can('billing.manage');
  const [entered, setEntered] = useState<EnteredDiscount>({ kind: 'PERCENT_DISCOUNT', value: '' });
  const enteredValid = MONEY.test(entered.value) && Number(entered.value) > 0 && (entered.kind === 'AMOUNT_DISCOUNT' || Number(entered.value) <= 100);
  const useEntered = !reward && canEnterDiscount && enteredValid;
  const enteredOff = useEntered ? rewardDiscountCents({ kind: entered.kind, value: entered.value, maxDiscountAmount: null }, toCents(p.roomChargesNet)) / 100 : 0;
  const enteredDescription = entered.kind === 'PERCENT_DISCOUNT' ? `${Number(entered.value)}% off room charges` : `${money(Number(entered.value) || 0)} off room charges`;
  // The spin wheel link the guest was sent: the one the applied discount was won on, else this stay's link.
  const sentLink = reward?.linkPath ?? p.feedbackInvite?.link ?? null;
  // Whether the guest agrees to receive offers on WhatsApp (owner request 2026-12-07 "while checkout add check box for
  // receiving offers"): starts as recorded on the guest; shown to users who can edit guests.
  const canConsent = can('guests.manage');
  const [offersConsent, setOffersConsent] = useState(preview.offersConsent);

  // Clears earlier messages once the charges, payments, or reason change, so only current problems are shown.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- old messages no longer describe the edited form
    setErrors([]);
  }, [charges, extra, payment, reason]);

  // Totals with the additional charges entered here (a preview; the server works them out again).
  const roomLines = p.lines.filter((l) => l.type !== 'TAX');
  const extraLines = extraHourAmounts(extra);
  const additional = charges.reduce((sum, c) => sum + (MONEY.test(c.amount) ? Number(c.amount) : 0), 0) + extraLines.charge - extraLines.discount;
  // The hotel tax applies to every line except external restaurant bills, which carry their own tax (owner request
  // 2026-11-20), exactly as the server works it out.
  const taxableBefore = roomLines.filter((l) => l.type !== 'RESTAURANT').reduce((sum, l) => sum + Number(l.amount), 0) + additional;
  // The reward discount: on room charges as the server worked it out, or on the whole bill (taxable lines) with the
  // charges added here. It is a discount before tax; the server works it out again at checkout.
  const rewardOff = !reward ? enteredOff : reward.appliesTo === 'ROOM_CHARGES' ? Number(reward.discount) : rewardDiscountCents(reward, toCents(Math.max(taxableBefore, 0).toFixed(2))) / 100;
  const subtotal = Number(p.subtotal) + additional - rewardOff;
  const taxable = taxableBefore - rewardOff;
  const tax = gst.without ? 0 : Math.round(taxable * Number(p.taxRatePercent)) / 100;
  const total = subtotal + tax;
  const creditTotal = p.reservationPayments.reduce((sum, rp) => sum + Number(rp.unallocated), 0);
  const credit = Math.min(creditTotal, total);
  const afterCredit = Math.max(total - credit, 0);
  const paying = paymentTotal(payment);
  const balance = Math.max(afterCredit - paying, 0);

  // Checks the form in the browser and opens the review.
  function review() {
    const problems: string[] = [];
    for (const c of charges) {
      if (c.description.trim().length < 2) problems.push('Describe each additional charge.');
      if (!MONEY.test(c.amount) || Number(c.amount) <= 0) problems.push('Each additional charge must be more than 0.');
    }
    if (extra) {
      if (!/^\d{1,2}$/.test(extra.hours) || Number(extra.hours) < 1 || Number(extra.hours) > MAX_EXTRA_HOURS) problems.push(`Enter the extra hours (a whole number from 1 to ${MAX_EXTRA_HOURS}).`);
      if (!MONEY.test(extra.rate) || Number(extra.rate) <= 0) problems.push('Enter the rate per extra hour (more than 0).');
      if (extra.discount && !MONEY.test(extra.discount)) problems.push('Enter the extra-hour discount as an amount, for example 100.00.');
      else if (extraLines.discount > extraLines.charge + 0.0001) problems.push(`The extra-hour discount cannot be more than the extra-hour charge (${money(extraLines.charge)}).`);
    }
    if (!reward && canEnterDiscount && entered.value.trim() && !enteredValid) problems.push(entered.kind === 'PERCENT_DISCOUNT' ? 'Enter the spin wheel discount as a percentage from 0.01 to 100.' : 'Enter the spin wheel discount as an amount more than 0.');
    if (afterCredit > 0 && p.allowed.recordPayments) problems.push(...paymentProblems(payment, afterCredit));
    if (balance > 0.0001) {
      if (!p.allowed.leaveBalance) problems.push(`Collect the balance of ${money(balance)} before checkout, or ask an Admin or Manager to check the guest out.`);
      else if (reason.trim().length < 5) problems.push('Enter a reason (at least 5 characters) for leaving a balance unpaid.');
    }
    setErrors([...new Set(problems)]);
    if (problems.length === 0) setReviewing(true);
  }

  const body = {
    ...(extra ? { extraHours: { hours: Number(extra.hours), ratePerHour: extra.rate, ...(extra.discount && Number(extra.discount) > 0 ? { discount: extra.discount } : {}) } } : {}),
    ...(charges.length > 0 ? { additionalCharges: charges.map((c) => ({ description: c.description.trim(), amount: c.amount })) } : {}),
    ...(payment.mode === 'received' ? { payments: paymentBody(payment).payments } : {}),
    ...(balance > 0.0001 && reason.trim() ? { outstandingReason: reason.trim() } : {}),
    ...(reward ? { rewardCode: reward.code } : useEntered ? { spinDiscount: { kind: entered.kind, value: entered.value } } : {}),
    ...(canConsent ? { offersConsent } : {}),
  };

  return (
    <section className="flex flex-col gap-5">
      <Link href="/walk-ins" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
        <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
        Check-in
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="ui-page-title">Check out room {stay.roomNumber}</h1>
        <StatusBadge status={stay.overdue ? 'UNPAID' : stay.dueToday ? 'PENDING' : 'CHECKED_IN'} label={stay.overdue ? 'Overdue' : stay.dueToday ? 'Due today' : 'In house'} />
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Step number={1} title="Stay">
            <dl className="m-0 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
              <Item label="Guest">
                {stay.guest.fullName}
                <div className="text-xs text-slate-500">{stay.guest.phone ?? 'No phone'}</div>
              </Item>
              <Item label={stay.walkIn ? 'GRC no.' : 'Reservation'}>
                {/* (owner request 2026-11-29: a check-in is known by its GRC number, e.g. 2026-2027/1; the booking number is kept for reservations only) */}
                <Link href={`/walk-ins/${stay.reservationId}`}>{stay.walkIn && stay.grcNumber ? stay.grcNumber : stay.reservationNumber}</Link>
                <div className="text-xs text-slate-500">
                  {!stay.walkIn && stay.grcNumber ? `GRC ${stay.grcNumber}` : ''}
                  {stay.walkIn ? 'Walk-in' : ''}
                </div>
              </Item>
              <Item label="Room">
                {stay.roomNumber} · {stay.roomTypeName}
                <div className="text-xs text-slate-500">{p.location.name}</div>
              </Item>
              <Item label="Checked in">{formatDateTimeIn(stay.checkedInAt, p.location.timezone)}</Item>
              <Item label="Expected checkout">
                {formatDay(stay.expectedCheckOutDate)}, {formatClock(stay.expectedCheckOutTime)}
                {stay.twentyFourHour && <div className="text-xs text-slate-500">24-hour check-in: days counted from the arrival</div>}
              </Item>
              {p.hourly && (
                <Item label="Hourly stay">
                  {p.hourly.bookedHours} hours booked · {p.hourly.chargedHours} charged
                  <div className="text-xs text-slate-500">
                    {p.hourly.overstayHours > 0 ? `${p.hourly.overstayHours} hour${p.hourly.overstayHours === 1 ? '' : 's'} past the booked time, at ${formatMoney(p.hourly.extraRate, currency)} each` : 'Within the booked hours (and grace minutes)'}
                  </div>
                </Item>
              )}
              <Item label="Actual checkout">
                Now ({formatDay(p.today)}, {p.timeNow})<div className="text-xs text-slate-500">Recorded by the server when you confirm</div>
              </Item>
              <Item label="Occupants">
                {formatGuests(stay.adults, stay.children)}
                {stay.extraBeds > 0 ? ` · ${stay.extraBeds} extra bed${stay.extraBeds === 1 ? '' : 's'}` : ''}
              </Item>
              {p.otherRooms.length > 0 && (
                <Item label="Other rooms on this reservation">
                  {p.otherRooms.map((o) => `${o.roomNumber} (${o.status === 'CHECKED_IN' ? 'in house' : o.status === 'RESERVED' ? 'reserved' : o.status === 'CHECKED_OUT' ? `checked out${o.billNumber ? `, bill ${o.billNumber}` : ''}` : 'released'})`).join(' · ')}
                  <div className="text-xs text-slate-500">Only room {stay.roomNumber} is checked out now.</div>
                </Item>
              )}
            </dl>
          </Step>

          {/* Consumable items the guest used (owner request 2026-11-20); recorded here, taken out of stock at once. */}
          <StayConsumptionPanel stayId={stay.stayId} />

          {/* Restaurant bills, food orders, and services on the room (owner request 2026-11-20); they appear on the bill below. */}
          {can('billing.manage') && <StayServicesPanel stayId={stay.stayId} timezone={p.location.timezone} onChanged={reload} />}

          <Step number={2} title="Bill">
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label="Bill lines">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th className="text-right">Quantity</th>
                    <th className="text-right">Unit</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {roomLines.map((line, index) => (
                    <tr key={`${line.type}-${index}`}>
                      <td>{line.description}</td>
                      <td className="text-right tabular-nums">{Number(line.quantity)}</td>
                      <td className="text-right tabular-nums">{formatMoney(line.unitAmount, currency)}</td>
                      <td className="text-right tabular-nums">{formatMoney(line.amount, currency)}</td>
                    </tr>
                  ))}
                  {extra && (
                    <tr>
                      <td>
                        Extra hours × {extra.hours || '—'} (after {formatClock(stay.expectedCheckOutTime)} check-out)
                      </td>
                      <td className="text-right tabular-nums">{extra.hours || '—'}</td>
                      <td className="text-right tabular-nums">{MONEY.test(extra.rate) ? money(Number(extra.rate)) : '—'}</td>
                      <td className="text-right tabular-nums">{money(extraLines.charge)}</td>
                    </tr>
                  )}
                  {extra && extraLines.discount > 0 && (
                    <tr>
                      <td>Extra hours discount</td>
                      <td className="text-right tabular-nums">1</td>
                      <td className="text-right tabular-nums">{money(-extraLines.discount)}</td>
                      <td className="text-right tabular-nums">{money(-extraLines.discount)}</td>
                    </tr>
                  )}
                  {charges.map((c, index) => (
                    <tr key={index}>
                      <td>{c.description || 'Additional charge'}</td>
                      <td className="text-right tabular-nums">1</td>
                      <td className="text-right tabular-nums">{MONEY.test(c.amount) ? money(Number(c.amount)) : '—'}</td>
                      <td className="text-right tabular-nums">{MONEY.test(c.amount) ? money(Number(c.amount)) : '—'}</td>
                    </tr>
                  ))}
                  <tr>
                    <td>{gst.without ? 'Without GST' : `Tax ${Number(p.taxRatePercent)}%`}</td>
                    <td className="text-right tabular-nums">1</td>
                    <td />
                    <td className="text-right tabular-nums">{money(tax)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {preview.withoutGst && (
              <div className="mt-4">
                <KeptWithoutGstNote reason={preview.withoutGstReason} />
              </div>
            )}
            {p.allowed.additionalCharges && !p.hourly && (
              <ExtraHoursEditor uid={uid} suggestedRate={p.suggestedExtraHourRate ?? ''} value={extra} onChange={setExtra} lateHours={p.lateHours} checkOutTime={stay.expectedCheckOutTime} dueDate={stay.expectedCheckOutDate} today={p.today} currency={currency} net={extraLines.charge - extraLines.discount} />
            )}
            {p.allowed.additionalCharges && (
              <div className="mt-4 flex flex-col gap-3">
                {charges.map((c, index) => (
                  <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[2fr_1fr_auto]" data-testid="additional-charge">
                    <Field id={`${uid}-charge-${index}`} label="Additional charge">
                      <input
                        id={`${uid}-charge-${index}`}
                        maxLength={200}
                        placeholder="For example laundry or minibar"
                        className={inputClass}
                        value={c.description}
                        onChange={(e) => setCharges(charges.map((x, i) => (i === index ? { ...x, description: e.target.value } : x)))}
                      />
                    </Field>
                    <Field id={`${uid}-charge-amount-${index}`} label={`Amount (${currency})`}>
                      <input
                        id={`${uid}-charge-amount-${index}`}
                        inputMode="decimal"
                        placeholder="0.00"
                        className={inputClass}
                        value={c.amount}
                        onChange={(e) => setCharges(charges.map((x, i) => (i === index ? { ...x, amount: cleanMoney(e.target.value) } : x)))}
                      />
                    </Field>
                    <Button variant="ghost" size="sm" aria-label={`Remove charge ${index + 1}`} onClick={() => setCharges(charges.filter((_, i) => i !== index))}>
                      <Icon name="trash" className="h-[18px] w-[18px]" />
                    </Button>
                  </div>
                ))}
                <div>
                  <Button variant="secondary" size="sm" disabled={charges.length >= MAX_CHARGES} onClick={() => setCharges([...charges, { description: '', amount: '' }])}>
                    <Icon name="plus" className="h-[18px] w-[18px]" />
                    Add a charge
                  </Button>
                </div>
              </div>
            )}
            {p.reservationPayments.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700" aria-label="Reservation payments" role="region">
                <p className="m-0 font-semibold">Reservation payments not yet applied to a room bill</p>
                <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
                  {p.reservationPayments.map((rp) => (
                    <li key={rp.paymentId} className="flex justify-between gap-3">
                      <span>
                        {PAYMENT_METHOD_LABELS[rp.method]} {formatMoney(rp.amount, currency)}
                        {rp.reference ? ` · ${rp.reference}` : ''}
                      </span>
                      <span className="tabular-nums text-slate-500">unapplied {formatMoney(rp.unallocated, currency)}</span>
                    </li>
                  ))}
                </ul>
                <p className="m-0 mt-2 text-xs text-slate-500">
                  {money(credit)} will be applied to this bill (oldest first); {money(creditTotal - credit)} stays on the reservation for its other rooms.
                </p>
              </div>
            )}
          </Step>

          <Step number={3} title="Payment">
            {/* The spin wheel discount (owner requests 2026-12-14): the discount the guest won is applied by itself; otherwise
                staff enter what the guest won (a percentage or an amount off the room charges). No code is typed. The link the
                guest was sent is shown with it. */}
            {(rewardOptions.length > 0 || canEnterDiscount || sentLink) && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30" role="region" aria-label="Spin wheel discount">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-start gap-2.5">
                    <Icon name="gift" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Spin wheel discount</span>
                      {reward ? (
                        <>
                          <span className="font-semibold" data-testid="spin-discount">
                            {reward.description} · -{money(rewardOff)}
                          </span>
                          <span className="block text-xs text-slate-500">
                            Applied before tax · won {formatDateTimeIn(reward.wonAt, p.location.timezone)} · valid until {formatDay(reward.expiresOn)}
                            {reward.terms ? ` · ${reward.terms}` : ''}
                          </span>
                        </>
                      ) : rewardOptions.length > 0 ? (
                        <span className="block text-slate-600 dark:text-slate-300">Not applied. The guest won {rewardOptions[0]!.description}.</span>
                      ) : enteredOff > 0 ? (
                        <span className="font-semibold" data-testid="spin-discount">
                          {enteredDescription} · -{money(enteredOff)}
                        </span>
                      ) : (
                        <span className="block text-slate-600 dark:text-slate-300">Enter what the guest won on the spin wheel, if anything.</span>
                      )}
                      {sentLink && (
                        <span className="mt-1 block text-xs text-slate-500">
                          Sent link:{' '}
                          <a href={sentLink} target="_blank" rel="noreferrer" className="break-all font-medium text-brand-700 underline-offset-2 hover:underline dark:text-brand-300" data-testid="spin-discount-link">
                            {feedbackUrl(sentLink)}
                          </a>
                        </span>
                      )}
                    </span>
                  </span>
                  {reward ? (
                    <Button variant="secondary" size="sm" onClick={() => setRewardChoice(null)}>
                      Remove discount
                    </Button>
                  ) : rewardOptions.length > 0 ? (
                    <Button variant="secondary" size="sm" onClick={() => setRewardChoice(undefined)}>
                      Apply won discount
                    </Button>
                  ) : null}
                </div>
                {reward && rewardOptions.length > 1 && (
                  <div className="mt-3">
                    <Field id={`${uid}-reward-choice`} label="The guest won more than one discount; use">
                      <select id={`${uid}-reward-choice`} className={inputClass} value={reward.code} onChange={(e) => setRewardChoice(e.target.value)}>
                        {rewardOptions.map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.description} · won {formatDateTimeIn(r.wonAt, p.location.timezone)} (valid until {formatDay(r.expiresOn)})
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                )}
                {/* Entered by staff when no won discount is applied. */}
                {!reward && canEnterDiscount && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,12rem)]">
                    <Field id={`${uid}-spin-kind`} label="Discount type">
                      <select id={`${uid}-spin-kind`} className={inputClass} value={entered.kind} onChange={(e) => setEntered({ ...entered, kind: e.target.value as EnteredDiscount['kind'] })}>
                        <option value="PERCENT_DISCOUNT">Percentage (%)</option>
                        <option value="AMOUNT_DISCOUNT">Amount ({currency})</option>
                      </select>
                    </Field>
                    <Field id={`${uid}-spin-value`} label={entered.kind === 'PERCENT_DISCOUNT' ? 'Discount (%)' : `Discount (${currency})`}>
                      <input id={`${uid}-spin-value`} inputMode="decimal" placeholder={entered.kind === 'PERCENT_DISCOUNT' ? '10' : '0.00'} className={inputClass} value={entered.value} onChange={(e) => setEntered({ ...entered, value: cleanMoney(e.target.value) })} />
                    </Field>
                  </div>
                )}
              </div>
            )}
            {afterCredit > 0 ? (
              p.allowed.recordPayments ? (
                <PaymentsEditor value={payment} onChange={setPayment} currency={currency} outstanding={afterCredit} />
              ) : (
                <p className="m-0 text-sm text-slate-500">You cannot record payments.</p>
              )
            ) : (
              <p className="m-0 text-sm text-slate-600 dark:text-slate-300">Nothing to collect: the reservation payments cover this bill.</p>
            )}
            {balance > 0.0001 && (payment.mode !== '' || !p.allowed.recordPayments) && (
              <div className="mt-4 flex flex-col gap-3">
                {p.allowed.leaveBalance ? (
                  <>
                    <Alert tone="warning" title={`Balance of ${money(balance)} left unpaid`}>
                      The guest leaves with this balance on the bill. It can be paid later from the bill page. The reason is recorded in the audit log.
                    </Alert>
                    <Field id={`${uid}-reason`} label="Reason for leaving the balance unpaid">
                      <input id={`${uid}-reason`} maxLength={500} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
                    </Field>
                  </>
                ) : (
                  <Alert tone="error" title={`Balance of ${money(balance)}`}>
                    Collect the full balance before checkout, or ask an Admin or Manager to check the guest out.
                  </Alert>
                )}
              </div>
            )}
          </Step>
        </div>

        <aside aria-label="Totals" className="ui-card flex flex-col gap-3 p-5 xl:sticky xl:top-4">
          <h2 className="ui-section-title m-0">Totals</h2>
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {rewardOff > 0 && <Line label="Spin wheel discount">-{money(rewardOff)}</Line>}
            <Line label={`Subtotal (${stayLength(p)})`}>{money(subtotal)}</Line>
            <Line label={gst.without ? 'Without GST' : `Tax (${Number(p.taxRatePercent)}%)`}>{money(tax)}</Line>
            <Line label="Total" strong>
              {money(total)}
            </Line>
            <Line label="Reservation payments applied">{money(credit)}</Line>
            <Line label="Paying now">{money(paying)}</Line>
            <Line label="Balance due" strong>
              {money(balance)}
            </Line>
          </dl>
          <p className="m-0 text-xs text-slate-500">Preview. The server works out every amount again when you confirm.</p>
          <FormErrors messages={errors} />
          <Button onClick={review} disabled={!p.allowed.checkOut} className="w-full">
            Review checkout
          </Button>
          {/* The review and spin wheel link on WhatsApp, before checkout too (owner request 2026-12-06). */}
          {can('billing.manage') && p.allowed.checkOut && (
            <FeedbackInviteButton stayId={stay.stayId} guestName={stay.guest.fullName} phone={stay.guest.phone} hotelName={p.location.name} googleReviewUrl={p.location.googleReviewUrl} invite={p.feedbackInvite} />
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={reviewing}
        size="lg"
        title={`Confirm checkout of room ${stay.roomNumber}`}
        description="The stay is closed, the bill is created, and the room goes to housekeeping. This cannot be undone."
        confirmLabel="Confirm checkout"
        onClose={() => setReviewing(false)}
        onConfirm={async () => {
          try {
            const result = await apiRequest<CheckOutResult>('POST', `/check-out/stays/${stay.stayId}`, { body });
            notify(`Room ${stay.roomNumber} checked out. Bill ${result.billNumber}.`);
            // The bill opens with "Send on WhatsApp" ready (owner request 2026-11-24).
            router.push(`/bills/${result.billId}?checkedOut=1`);
          } catch (error) {
            reload();
            throw error;
          }
        }}
      >
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950">
          <dt className="text-slate-500">Guest</dt>
          <dd className="m-0 font-semibold">{stay.guest.fullName}</dd>
          <dt className="text-slate-500">Room</dt>
          <dd className="m-0">
            {stay.roomNumber} · {stayLength(p)}
          </dd>
          {extra && (
            <>
              <dt className="text-slate-500">Extra hours</dt>
              <dd className="m-0">
                {extra.hours} × {money(Number(extra.rate) || 0)}
                {extraLines.discount > 0 ? ` less ${money(extraLines.discount)} discount` : ''}
              </dd>
            </>
          )}
          {rewardOff > 0 && (
            <>
              <dt className="text-slate-500">Spin wheel discount</dt>
              <dd className="m-0">
                {reward ? reward.description : enteredDescription} · -{money(rewardOff)}
              </dd>
            </>
          )}
          <dt className="text-slate-500">Total</dt>
          <dd className="m-0">{money(total)}</dd>
          <dt className="text-slate-500">Reservation payments applied</dt>
          <dd className="m-0">{money(credit)}</dd>
          <dt className="text-slate-500">Paying now</dt>
          <dd className="m-0">{payment.mode === 'received' ? payment.entries.map((e) => `${PAYMENT_METHOD_LABELS[e.method]} ${money(Number(e.amount) || 0)}`).join(' · ') : 'No payment'}</dd>
          <dt className="text-slate-500">Balance due</dt>
          <dd className="m-0 font-semibold">{money(balance)}</dd>
        </dl>
        {canConsent && (
          <div className="mt-3 flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
            <input
              id={`${uid}-offers-consent`}
              type="checkbox"
              aria-describedby={`${uid}-offers-consent-hint`}
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
              checked={offersConsent}
              onChange={(e) => setOffersConsent(e.target.checked)}
            />
            <div>
              <label htmlFor={`${uid}-offers-consent`} className="block font-semibold text-slate-800 dark:text-white">
                Agrees to receive offers on WhatsApp
              </label>
              <p id={`${uid}-offers-consent-hint`} className="m-0 text-xs text-slate-500">
                Tick only when the guest has said yes. The guest then appears in Offers for sending{stay.guest.phone ? ` to ${stay.guest.phone}` : ''}.
              </p>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </section>
  );
}

// Extra hours as typed: hours, rate per hour, and an optional discount (all text until checked).
interface ExtraHours {
  hours: string;
  rate: string;
  discount: string;
}

// The extra-hour charge and discount of the typed values (0 for values not yet valid).
function extraHourAmounts(extra: ExtraHours | null): { charge: number; discount: number } {
  if (!extra) return { charge: 0, discount: 0 };
  const hours = /^\d{1,2}$/.test(extra.hours) ? Number(extra.hours) : 0;
  const rate = MONEY.test(extra.rate) ? Number(extra.rate) : 0;
  return { charge: Math.round(hours * rate * 100) / 100, discount: MONEY.test(extra.discount) ? Number(extra.discount) : 0 };
}

// Extra hours past the check-out time (owner request 2026-11-30: for example a guest who stays 1 or 2 hours after an
// 11:00 check-out): the hours (suggested from how late the guest is), the rate per hour, and an optional discount.
function ExtraHoursEditor({
  uid,
  value,
  onChange,
  lateHours,
  suggestedRate,
  checkOutTime,
  dueDate,
  today,
  currency,
  net,
}: {
  uid: string;
  value: ExtraHours | null;
  onChange: (value: ExtraHours | null) => void;
  lateHours: number;
  /** The extra-hour price of the room (its hourly prices), offered as the rate per hour. */
  suggestedRate: string;
  checkOutTime: string;
  dueDate: string;
  today: string;
  currency: string;
  net: number;
}) {
  const late = lateHours > 0 ? `The guest is ${lateHours} hour${lateHours === 1 ? '' : 's'} past the ${formatClock(checkOutTime)} check-out time.` : null;
  if (!value) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700" role="region" aria-label="Extra hours">
        <span className="min-w-0 flex-1 text-slate-600 dark:text-slate-300">
          {late ?? (dueDate <= today ? `Check-out time ${formatClock(checkOutTime)}.` : `Due out ${formatDay(dueDate)}, ${formatClock(checkOutTime)}.`)} Charge extra hours if the guest stayed past the check-out time.
        </span>
        <Button variant="secondary" size="sm" onClick={() => onChange({ hours: String(lateHours > 0 ? lateHours : 1), rate: suggestedRate, discount: '' })}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Add extra hours
        </Button>
      </div>
    );
  }
  const set = (field: keyof ExtraHours, text: string) => onChange({ ...value, [field]: text.trim() });
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700" role="region" aria-label="Extra hours">
      <div className="flex items-center justify-between gap-3">
        <p className="m-0 text-sm font-semibold">Extra hours after {formatClock(checkOutTime)} check-out</p>
        <Button variant="ghost" size="sm" aria-label="Remove extra hours" onClick={() => onChange(null)}>
          <Icon name="trash" className="h-[18px] w-[18px]" />
        </Button>
      </div>
      {late && <p className="m-0 text-xs text-slate-500">{late}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id={`${uid}-extra-hours`} label="Extra hours">
          <input id={`${uid}-extra-hours`} type="number" min={1} max={MAX_EXTRA_HOURS} step={1} inputMode="numeric" className={inputClass} value={value.hours} onChange={(e) => set('hours', e.target.value)} />
        </Field>
        <Field id={`${uid}-extra-rate`} label={`Rate per hour (${currency})`}>
          <input id={`${uid}-extra-rate`} inputMode="decimal" placeholder="0.00" className={inputClass} value={value.rate} onChange={(e) => set('rate', cleanMoney(e.target.value))} />
        </Field>
        <Field id={`${uid}-extra-discount`} label={`Discount (${currency})`} hint="Optional">
          <input id={`${uid}-extra-discount`} inputMode="decimal" placeholder="0.00" className={inputClass} value={value.discount} onChange={(e) => set('discount', cleanMoney(e.target.value))} />
        </Field>
      </div>
      <p className="m-0 text-xs text-slate-500">Extra hours on the bill: {formatMoney(net.toFixed(2), currency)} before tax.</p>
    </div>
  );
}

// The length charged: hours of an hourly stay, days of a 24-hour check-in, or nights.
function stayLength(p: CheckOutPreview): string {
  if (p.hourly) return `${p.hourly.chargedHours} hours`;
  const unit = p.stay.twentyFourHour ? 'day' : 'night';
  return `${p.nights} ${unit}${p.nights === 1 ? '' : 's'}`;
}

// One line of the totals panel.
function Line({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t border-slate-100 pt-2 font-bold dark:border-slate-800' : ''}`}>
      <dt className={strong ? '' : 'text-slate-500'}>{label}</dt>
      <dd className="m-0 tabular-nums">{children}</dd>
    </div>
  );
}
