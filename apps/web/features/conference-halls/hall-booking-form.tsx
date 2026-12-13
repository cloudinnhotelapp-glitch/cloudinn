// New and Edit conference hall booking (/conference-hall/new, /conference-hall/:id/edit; owner request 2026-11-27).
// Choosing a hall, a rate type, or new times fills in the suggested amount (hours × hourly rate, or the half-day or
// full-day rate) until the amount is typed by hand. The tax and total are shown at the location's rate (an edited
// booking keeps the rate agreed when it was booked). The server checks everything again, including overlaps.
'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  HALL_DEFAULT_TIMES,
  HALL_RATE_TYPE_LABELS,
  HALL_RATE_TYPES,
  suggestedHallAmount,
  type ConferenceHallView,
  type HallBookingDetail,
  type HallPricing,
  type HallRateType,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, inputClass, RequiredFields } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useLocationConfirm } from '@/features/business/location-confirm';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { PhoneInput } from '@/components/ui/phone-input';
import { cleanMoney } from '@/lib/money-input';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// Form values.
interface BookingForm {
  hallId: string;
  date: string;
  rateType: HallRateType;
  startTime: string;
  endTime: string;
  guestName: string;
  companyName: string;
  phone: string;
  attendees: string;
  purpose: string;
  amount: string;
  paidAmount: string;
  notes: string;
}

// Loads what the form needs, then renders it (a new booking, or editing the booking in the address).
export function HallBookingFormView() {
  const bookingId = useParams<{ bookingId?: string }>().bookingId;
  const { info, can } = useBusinessSession();
  const allowed = can('reservations.manage');
  const halls = useApiQuery<ConferenceHallView[]>(allowed ? '/conference-halls' : null);
  const pricing = useApiQuery<HallPricing>(allowed ? '/conference-hall-bookings/pricing' : null);
  const existing = useApiQuery<HallBookingDetail>(allowed && bookingId ? `/conference-hall-bookings/${bookingId}` : null);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to conference hall bookings." />;
  const error = halls.error ?? pricing.error ?? existing.error;
  if (error) return <ErrorState error={error} onRetry={() => (halls.reload(), pricing.reload(), existing.reload())} />;
  if (!halls.data || !pricing.data || (bookingId && !existing.data)) return <LoadingState />;
  if (existing.data && existing.data.status !== 'CONFIRMED') {
    return <EmptyState message={`Booking ${existing.data.bookingNumber} is ${existing.data.status.toLowerCase()} and can no longer be edited.`} />;
  }
  return <BookingFormBody halls={halls.data} pricing={pricing.data} existing={existing.data ?? null} />;
}

// The form itself.
function BookingFormBody({ halls, pricing, existing }: { halls: ConferenceHallView[]; pricing: HallPricing; existing: HallBookingDetail | null }) {
  const router = useRouter();
  const notify = useNotify();
  const params = useSearchParams();
  // Active halls, plus the booking's own hall when it has since been deactivated.
  const choices = halls.filter((hall) => hall.isActive || hall.id === existing?.hallId);
  const [form, setForm] = useState<BookingForm>(() => {
    if (existing) {
      return {
        hallId: existing.hallId,
        date: existing.date,
        rateType: existing.rateType,
        startTime: existing.startTime,
        endTime: existing.endTime,
        guestName: existing.guestName,
        companyName: existing.companyName ?? '',
        phone: existing.phone,
        attendees: String(existing.attendees),
        purpose: existing.purpose ?? '',
        amount: existing.amount,
        paidAmount: existing.paidAmount,
        notes: existing.notes ?? '',
      };
    }
    const requestedHall = choices.find((hall) => hall.id === params.get('hallId'));
    const hall = requestedHall ?? choices[0];
    const requestedDate = params.get('date');
    const times = HALL_DEFAULT_TIMES.HALF_DAY;
    return {
      hallId: hall?.id ?? '',
      date: requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && requestedDate >= pricing.today ? requestedDate : pricing.today,
      rateType: 'HALF_DAY',
      startTime: times.start,
      endTime: times.end,
      guestName: '',
      companyName: '',
      phone: '',
      attendees: '',
      purpose: '',
      amount: hall ? suggestedHallAmount(hall, 'HALF_DAY', times.start, times.end) : '',
      paidAmount: '0',
      notes: '',
    };
  });
  // The amount follows the hall's rates until it is typed by hand (an edited booking keeps its agreed amount).
  const [amountTyped, setAmountTyped] = useState(existing !== null);
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // A new booking first confirms the location it is saved at (owner request 2026-12-08); editing keeps its own location.
  const location = useLocationConfirm({ action: 'hall booking', confirmLabel: 'Yes, book the hall' });
  const hall = choices.find((h) => h.id === form.hallId);
  const taxRate = existing?.taxRatePercent ?? pricing.taxRatePercent;
  const currency = existing?.currencyCode ?? pricing.currencyCode;

  // Changes fields and, unless the amount was typed, the suggested amount with them.
  function update(changes: Partial<BookingForm>) {
    setForm((current) => {
      const next = { ...current, ...changes };
      const nextHall = choices.find((h) => h.id === next.hallId);
      if (!amountTyped && nextHall) next.amount = suggestedHallAmount(nextHall, next.rateType, next.startTime, next.endTime);
      return next;
    });
  }

  // A new rate type also sets its usual times.
  function chooseRateType(rateType: HallRateType) {
    const times = rateType === 'HOURLY' ? { start: form.startTime, end: form.endTime } : HALL_DEFAULT_TIMES[rateType];
    update({ rateType, startTime: times.start, endTime: times.end });
  }

  // Fills the amount from the hall's rates again.
  function useHallRate() {
    if (!hall) return;
    setAmountTyped(false);
    setForm((current) => ({ ...current, amount: suggestedHallAmount(hall, current.rateType, current.startTime, current.endTime) }));
  }

  const amountValid = MONEY.test(form.amount.trim());
  const amount = amountValid ? Number(form.amount) : 0;
  const tax = Math.round(amount * Number(taxRate)) / 100;
  const total = Math.round((amount + tax) * 100) / 100;
  const paid = MONEY.test(form.paidAmount.trim()) ? Number(form.paidAmount) : 0;

  // Checks the form and saves the booking.
  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: string[] = [];
    if (!hall) found.push('Choose a hall.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) found.push('Choose the date.');
    else if (form.date < pricing.today && form.date !== existing?.date) found.push('The date cannot be in the past.');
    if (!form.startTime || !form.endTime) found.push('Enter the start and end times.');
    else if (form.endTime <= form.startTime) found.push('The end time must be later than the start time on the same day.');
    if (form.guestName.trim().length < 2) found.push('Enter the guest name.');
    if (!/^\+?[0-9][0-9 ()-]{5,24}$/.test(form.phone.trim())) found.push('Enter a valid phone number.');
    const attendees = Number(form.attendees);
    if (!Number.isInteger(attendees) || attendees < 1) found.push('Enter the number of attendees.');
    else if (hall && attendees > hall.capacity) found.push(`${hall.name} seats ${hall.capacity}. Enter at most ${hall.capacity} attendees or choose a larger hall.`);
    if (!amountValid) found.push('Enter the amount, for example 3500.');
    if (!MONEY.test(form.paidAmount.trim())) found.push('Enter the advance paid, or 0.');
    else if (amountValid && paid > total) found.push(`The advance paid cannot be more than the total of ${total.toFixed(2)}.`);
    setProblems(found);
    if (found.length > 0) return;
    if (!existing && !(await location.confirm())) return;
    const body = {
      hallId: form.hallId,
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      rateType: form.rateType,
      guestName: form.guestName.trim(),
      companyName: form.companyName.trim(),
      phone: form.phone.trim(),
      attendees,
      purpose: form.purpose.trim(),
      amount: form.amount.trim(),
      paidAmount: form.paidAmount.trim(),
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      const saved = existing
        ? await apiRequest<HallBookingDetail>('PATCH', `/conference-hall-bookings/${existing.id}`, { body })
        : await apiRequest<HallBookingDetail>('POST', '/conference-hall-bookings', { body });
      notify(existing ? `Booking ${saved.bookingNumber} saved.` : `${saved.hallName} booked: ${saved.bookingNumber}.`);
      router.push(`/conference-hall/${saved.id}`);
    } catch (error) {
      setProblems(errorMessages(error));
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-5">
      <Link href={existing ? `/conference-hall/${existing.id}` : '/conference-hall'} className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-brand-600 no-underline hover:underline dark:text-brand-300">
        <Icon name="chevronLeft" className="h-[18px] w-[18px]" />
        {existing ? `Back to ${existing.bookingNumber}` : 'Back to Conference Hall'}
      </Link>
      <h1 className="ui-page-title">{existing ? `Edit booking ${existing.bookingNumber}` : 'New hall booking'}</h1>
      <form onSubmit={submit} noValidate className="ui-card flex flex-col gap-4 p-5">
        {problems.length > 0 && (
          <div role="alert" data-testid="hall-booking-problems" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
            <ul className="m-0 list-disc pl-5">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        )}
        {/* Every required field first, in one box (owner request 2026-12-13 "required fields at top of the form and make it
            one box"): hall, date, booking type, times, attendees, guest name, phone, and the amount. */}
        <RequiredFields title="Hall, time, guest, and amount" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="booking-hall" label="Hall" required hint={hall ? `${hall.capacity} seats · ${hall.hourlyRate} an hour · ${hall.halfDayRate} half day · ${hall.fullDayRate} full day` : undefined}>
            <select id="booking-hall" className={inputClass} value={form.hallId} onChange={(e) => update({ hallId: e.target.value })}>
              {choices.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                  {h.isActive ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </Field>
          <Field id="booking-date" label="Date" required>
            <input id="booking-date" type="date" min={pricing.today} className={inputClass} value={form.date} onChange={(e) => update({ date: e.target.value })} />
          </Field>
          <Field id="booking-rate-type" label="Booking type" required>
            <select id="booking-rate-type" className={inputClass} value={form.rateType} onChange={(e) => chooseRateType(e.target.value as HallRateType)}>
              {HALL_RATE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {HALL_RATE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="booking-start" label="Start time" required>
            <input id="booking-start" type="time" className={inputClass} value={form.startTime} onChange={(e) => update({ startTime: e.target.value })} />
          </Field>
          <Field id="booking-end" label="End time" required>
            <input id="booking-end" type="time" className={inputClass} value={form.endTime} onChange={(e) => update({ endTime: e.target.value })} />
          </Field>
          <Field id="booking-attendees" label="Attendees" required>
            <input id="booking-attendees" inputMode="numeric" className={inputClass} value={form.attendees} onChange={(e) => update({ attendees: e.target.value })} />
          </Field>
          <Field id="booking-guest" label="Guest name" required>
            <input id="booking-guest" className={inputClass} maxLength={120} value={form.guestName} onChange={(e) => update({ guestName: e.target.value })} />
          </Field>
          <Field id="booking-phone" label="Phone" required>
            <PhoneInput id="booking-phone" required maxLength={30} value={form.phone} onChange={(phone) => update({ phone })} />
          </Field>
          <Field id="booking-amount" label="Amount (before tax)" required hint={amountTyped ? 'Typed by hand.' : 'From the hall’s rates; you can change it.'}>
            <input
              id="booking-amount"
              inputMode="decimal"
              className={inputClass}
              value={form.amount}
              onChange={(e) => {
                setAmountTyped(true);
                setForm((current) => ({ ...current, amount: cleanMoney(e.target.value) }));
              }}
            />
          </Field>
          <div className="flex items-end">
            {amountTyped && hall && (
              <Button type="button" variant="secondary" onClick={useHallRate}>
                Use hall rate
              </Button>
            )}
          </div>
        </RequiredFields>

        <h2 className="ui-section-title m-0">Other details (optional)</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="booking-company" label="Company">
            <input id="booking-company" className={inputClass} maxLength={160} value={form.companyName} onChange={(e) => update({ companyName: e.target.value })} />
          </Field>
          <Field id="booking-purpose" label="Purpose" hint="For example: meeting, training, wedding reception.">
            <input id="booking-purpose" className={inputClass} maxLength={200} value={form.purpose} onChange={(e) => update({ purpose: e.target.value })} />
          </Field>
          <Field id="booking-paid" label="Advance paid">
            <input id="booking-paid" inputMode="decimal" className={inputClass} value={form.paidAmount} onChange={(e) => update({ paidAmount: cleanMoney(e.target.value) })} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="booking-notes" label="Notes">
              <input id="booking-notes" className={inputClass} maxLength={500} value={form.notes} onChange={(e) => update({ notes: e.target.value })} />
            </Field>
          </div>
        </div>

        <dl className="m-0 grid max-w-md grid-cols-2 gap-x-6 gap-y-1 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800" data-testid="hall-booking-totals">
          <dt className="text-slate-500">Amount</dt>
          <dd className="m-0 text-right tabular-nums">{formatMoney(amount.toFixed(2), currency)}</dd>
          <dt className="text-slate-500">Tax ({Number(taxRate)}%)</dt>
          <dd className="m-0 text-right tabular-nums">{formatMoney(tax.toFixed(2), currency)}</dd>
          <dt className="font-bold">Total</dt>
          <dd className="m-0 text-right font-bold tabular-nums">{formatMoney(total.toFixed(2), currency)}</dd>
          <dt className="text-slate-500">Balance</dt>
          <dd className="m-0 text-right tabular-nums">{formatMoney(Math.max(0, total - paid).toFixed(2), currency)}</dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={saving}>
            {existing ? 'Save booking' : 'Book hall'}
          </Button>
          <Link href={existing ? `/conference-hall/${existing.id}` : '/conference-hall'} className="inline-flex items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 no-underline hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Cancel
          </Link>
        </div>
      </form>
      {location.dialog}
    </section>
  );
}
