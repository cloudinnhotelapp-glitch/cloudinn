// "New enquiry" / "Edit enquiry" popup (owner request 2026-11-30): the customer, how they enquired, the stay they asked
// about, what they want, and the amount quoted. The follow-up reminder is not asked for: the server sets it 3 days after
// the enquiry (owner request 2026-11-30 "remove this field from form and calculate 3 days reminder after 3 days of
// enquiry"), and editing an enquiry leaves its reminder as it is. Several room types can be asked for, each with its rooms
// and nightly rate; each line shows its amount and the form the calculated total, which fills "Amount quoted" until staff
// type their own (owner request 2026-12-01). The server checks everything again.
'use client';

import { useEffect, useId, useState } from 'react';
import {
  ENQUIRY_ROOM_LINES_MAX,
  ENQUIRY_SOURCE_LABELS,
  ENQUIRY_SOURCES,
  enquiryCalculatedAmount,
  enquiryLineCents,
  enquiryNights,
  type EnquiryRoomTypeOption,
  type EnquirySource,
  type EnquiryView,
} from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass, RequiredFields } from '@/components/ui/fields';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { PhoneInput } from '@/components/ui/phone-input';
import { Icon } from '@/components/ui/icons';
import { formatMoney } from '@/features/reservations/reservation-format';
import { cleanMoney } from '@/lib/money-input';

// One room type line of the form (the values as typed).
interface RoomLineValues {
  key: number;
  roomTypeId: string;
  rooms: string;
  rate: string;
}

let nextLineKey = 1;
// A new line: no type chosen yet, one room.
function blankLine(): RoomLineValues {
  return { key: nextLineKey++, roomTypeId: '', rooms: '1', rate: '' };
}

// The lines of a saved enquiry (an older enquiry's single room type becomes one line at today's rate).
function linesOf(e: EnquiryView | null, roomTypes: EnquiryRoomTypeOption[]): RoomLineValues[] {
  if (e && e.roomLines.length > 0) return e.roomLines.map((line) => ({ key: nextLineKey++, roomTypeId: line.roomTypeId, rooms: String(line.rooms), rate: line.rate }));
  if (e?.roomType) return [{ key: nextLineKey++, roomTypeId: e.roomType.id, rooms: String(e.rooms ?? 1), rate: roomTypes.find((type) => type.id === e.roomType!.id)?.standardRate ?? '' }];
  return [blankLine()];
}

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
// The lines with a room type chosen (the others are left out).
function chosenLines(lines: RoomLineValues[]) {
  return lines.filter((line) => line.roomTypeId).map((line) => ({ roomTypeId: line.roomTypeId, rooms: Number(line.rooms), rate: line.rate.trim().replace(/,/g, '') }));
}

interface FormValues {
  customerName: string;
  phone: string;
  email: string;
  source: EnquirySource;
  checkInDate: string;
  checkOutDate: string;
  adults: string;
  children: string;
  requirement: string;
  quotedAmount: string;
}

// Empty form for a new enquiry.
function empty(): FormValues {
  return {
    customerName: '',
    phone: '',
    email: '',
    source: 'PHONE',
    checkInDate: '',
    checkOutDate: '',
    adults: '',
    children: '',
    requirement: '',
    quotedAmount: '',
  };
}

// The form values of a saved enquiry.
function fromEnquiry(e: EnquiryView): FormValues {
  return {
    customerName: e.customerName,
    phone: e.phone,
    email: e.email ?? '',
    source: e.source,
    checkInDate: e.checkInDate ?? '',
    checkOutDate: e.checkOutDate ?? '',
    adults: e.adults === null ? '' : String(e.adults),
    children: e.children === null ? '' : String(e.children),
    requirement: e.requirement ?? '',
    quotedAmount: e.quotedAmount ?? '',
  };
}

// Problems the browser can see before sending.
function problems(v: FormValues, lines: RoomLineValues[]): string[] {
  const list: string[] = [];
  for (const line of chosenLines(lines)) {
    if (!Number.isInteger(line.rooms) || line.rooms < 1 || line.rooms > 500) list.push('Rooms: enter a whole number from 1 to 500 for each room type.');
    if (!MONEY.test(line.rate)) list.push('Rate: enter each room type’s nightly rate, for example 3000.00.');
  }
  const ids = chosenLines(lines).map((line) => line.roomTypeId);
  if (new Set(ids).size !== ids.length) list.push('List each room type once (change its rooms instead).');
  if (v.customerName.trim().length < 2) list.push('Enter the customer’s name (2 to 120 characters).');
  if (!/^\+?[0-9][0-9 -]{5,19}$/.test(v.phone.trim())) list.push('Enter the customer’s mobile number (digits, spaces, dashes, optional +).');
  // Both dates are required (owner request 2026-12-13 "checkin and checkout date mandatory").
  if (!v.checkInDate) list.push('Choose the check-in date.');
  if (!v.checkOutDate) list.push('Choose the check-out date.');
  if (v.checkInDate && v.checkOutDate && v.checkOutDate <= v.checkInDate) list.push('The check-out date must be after the check-in date.');
  return list;
}

// The popup; `enquiry` is null for a new one.
export function EnquiryFormDialog({
  open,
  enquiry,
  roomTypes,
  currencyCode,
  onClose,
  onSaved,
}: {
  open: boolean;
  enquiry: EnquiryView | null;
  roomTypes: EnquiryRoomTypeOption[];
  currencyCode: string;
  onClose: () => void;
  onSaved: (enquiry: EnquiryView, created: boolean) => void;
}) {
  const uid = useId();
  const [v, setV] = useState<FormValues>(() => empty());
  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setV((old) => ({ ...old, [key]: value }));
  const [lines, setLines] = useState<RoomLineValues[]>(() => [blankLine()]);
  // Until staff type their own amount, "Amount quoted" follows the calculated amount.
  const [quoteTyped, setQuoteTyped] = useState(false);
  const setLine = (key: number, change: Partial<RoomLineValues>) => setLines((old) => old.map((line) => (line.key === key ? { ...line, ...change } : line)));

  const nights = enquiryNights(v.checkInDate, v.checkOutDate);
  const valid = chosenLines(lines).filter((line) => Number.isInteger(line.rooms) && line.rooms >= 1 && MONEY.test(line.rate));
  const calculated = enquiryCalculatedAmount(valid, nights);
  const hasCalculated = Number(calculated) > 0;
  const quoted = quoteTyped ? v.quotedAmount : hasCalculated ? calculated : '';
  const totalRooms = valid.reduce((sum, line) => sum + line.rooms, 0);

  // Fills the form each time the popup opens.
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the popup is opened
    setV(enquiry ? fromEnquiry(enquiry) : empty());
    setLines(linesOf(enquiry, roomTypes));
    setQuoteTyped(Boolean(enquiry?.quotedAmount));
    // Room types load once; the form is filled when the popup opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, enquiry]);

  async function save() {
    const found = problems(v, lines);
    if (found.length > 0) throw new FormValidationError(found);
    const body = {
      ...v,
      roomLines: chosenLines(lines),
      adults: v.adults || null,
      children: v.children || null,
      quotedAmount: quoted.trim().replace(/,/g, '') || null,
      checkInDate: v.checkInDate || null,
      checkOutDate: v.checkOutDate || null,
    };
    const saved = enquiry ? await apiRequest<EnquiryView>('PUT', `/enquiries/${enquiry.id}`, { body }) : await apiRequest<EnquiryView>('POST', '/enquiries', { body });
    onSaved(saved, enquiry === null);
  }

  const id = (name: string) => `${uid}-${name}`;
  const text = (name: keyof FormValues, label: string, o: { max: number; type?: string; placeholder?: string; required?: boolean; hint?: string; min?: string }) => (
    <Field id={id(name)} label={label} required={o.required} hint={o.hint}>
{o.type === 'tel' ? (
        <PhoneInput id={id(name)} required={o.required} maxLength={o.max} value={v[name] as string} onChange={(value) => set(name, value as never)} />
      ) : (
        <input id={id(name)} type={o.type ?? 'text'} min={o.min} aria-required={o.required || undefined} className={inputClass} maxLength={o.max} placeholder={o.placeholder} value={v[name] as string} onChange={(e) => set(name, e.target.value as never)} />
      )}
    </Field>
  );

  return (
    <ConfirmDialog open={open} size="xl" title={enquiry ? `Edit enquiry · ${enquiry.customerName}` : 'New enquiry'} confirmLabel={enquiry ? 'Save changes' : 'Save enquiry'} onClose={onClose} onConfirm={save}>
      {/* Required fields first, in one box (owner request 2026-12-13). */}
      <RequiredFields>
        {text('customerName', 'Customer name', { max: 120, required: true, placeholder: 'Anil Menon' })}
        {text('phone', 'Mobile / WhatsApp number', { max: 20, type: 'tel', required: true, placeholder: '+91 98450 11223', hint: 'Pick the country code, for the WhatsApp follow-up.' })}
        {text('checkInDate', 'Check-in date', { max: 10, type: 'date', required: true })}
        {text('checkOutDate', 'Check-out date', { max: 10, type: 'date', required: true })}
      </RequiredFields>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('email', 'Email', { max: 254, type: 'email' })}
        <Field id={id('source')} label="Enquired by">
          <select id={id('source')} className={inputClass} value={v.source} onChange={(e) => set('source', e.target.value as EnquirySource)}>
            {ENQUIRY_SOURCES.map((value) => (
              <option key={value} value={value}>
                {ENQUIRY_SOURCE_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset className="m-0 mt-4 min-w-0 border-0 p-0" aria-describedby={id('nights')}>
        <legend className="ui-label mb-2 flex w-full items-center justify-between gap-2 p-0 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Room types
          <span id={id('nights')} className="font-medium normal-case tracking-normal text-slate-500">
            {v.checkInDate && v.checkOutDate && v.checkOutDate > v.checkInDate ? `${nights} night${nights === 1 ? '' : 's'}` : 'Add the dates to count the nights'}
          </span>
        </legend>
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Room types asked for">
          {lines.map((line, index) => {
            const n = index + 1;
            const cents = line.roomTypeId && MONEY.test(line.rate.trim()) && Number.isInteger(Number(line.rooms)) ? enquiryLineCents({ rooms: Number(line.rooms), rate: line.rate.trim() }, nights) : 0;
            return (
              // Each line is a small box: the room type across the full width with the remove button, then rooms, rate,
              // and amount in one row (owner request 2026-12-24: the room type was squeezed in the 512 px popup).
              <li key={line.key} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700" data-testid="enquiry-room-line">
                <div className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-2">
                <select
                  aria-label={`Room type ${n}`}
                  className={inputClass}
                  value={line.roomTypeId}
                  onChange={(e) => {
                    const type = roomTypes.find((option) => option.id === e.target.value);
                    const previous = roomTypes.find((option) => option.id === line.roomTypeId);
                    // The rate follows the room type, unless staff typed their own.
                    const keepRate = line.rate && line.rate !== previous?.standardRate;
                    setLine(line.key, { roomTypeId: e.target.value, rate: keepRate ? line.rate : (type?.standardRate ?? '') });
                  }}
                >
                  <option value="">Choose room type</option>
                  {roomTypes.map((type) => (
                    <option key={type.id} value={type.id} disabled={type.id !== line.roomTypeId && lines.some((other) => other.roomTypeId === type.id)}>
                      {type.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label={`Remove room type ${n}`}
                  title="Remove"
                  className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                  disabled={lines.length === 1}
                  onClick={() => setLines((old) => old.filter((other) => other.key !== line.key))}
                >
                  <Icon name="trash" className="h-5 w-5" />
                </button>
                </div>
                <div className="grid grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)] items-end gap-2">
                <label className="block min-w-0">
                  <span className="mb-1 block text-xs font-medium text-slate-500" aria-hidden="true">Rooms</span>
                <input aria-label={`Rooms, room type ${n}`} type="number" min="1" max="500" className={inputClass} value={line.rooms} onChange={(e) => setLine(line.key, { rooms: e.target.value })} />
                </label>
                <label className="block min-w-0">
                  <span className="mb-1 block text-xs font-medium text-slate-500" aria-hidden="true">Rate / night</span>
                <input aria-label={`Rate per night, room type ${n}`} inputMode="decimal" maxLength={13} placeholder="3000.00" className={inputClass} value={line.rate} onChange={(e) => setLine(line.key, { rate: cleanMoney(e.target.value) })} />
                </label>
                <div className="min-w-0 text-right">
                  <span className="mb-1 block text-xs font-medium text-slate-500" aria-hidden="true">Amount</span>
                  <span className="flex h-11 items-center justify-end text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200" data-testid="enquiry-line-amount" aria-label={`Amount, room type ${n}`}>
                    {cents > 0 ? formatMoney((cents / 100).toFixed(2), currencyCode) : '—'}
                  </span>
                </div>
                </div>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-40"
          disabled={lines.length >= Math.min(ENQUIRY_ROOM_LINES_MAX, roomTypes.length)}
          onClick={() => setLines((old) => [...old, blankLine()])}
        >
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Add room type
        </button>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/60" data-testid="enquiry-calculated">
          <span className="text-slate-600 dark:text-slate-300">
            Calculated amount{hasCalculated ? ` · ${totalRooms} room${totalRooms === 1 ? '' : 's'} × ${nights} night${nights === 1 ? '' : 's'}` : ''} <span className="text-xs text-slate-500">(before tax)</span>
          </span>
          <strong className="text-base tabular-nums text-slate-900 dark:text-white">{hasCalculated ? formatMoney(calculated, currencyCode) : '—'}</strong>
        </div>
      </fieldset>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id={id('quotedAmount')} label="Amount quoted" hint={quoteTyped ? undefined : 'Filled from the calculated amount; type to quote a different amount.'}>
          <input
            id={id('quotedAmount')}
            className={inputClass}
            maxLength={14}
            placeholder="9000.00"
            value={quoted}
            onChange={(e) => {
              setQuoteTyped(true);
              set('quotedAmount', e.target.value);
            }}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {text('adults', 'Adults', { max: 4, type: 'number', min: '1' })}
          {text('children', 'Children', { max: 4, type: 'number', min: '0' })}
        </div>
      </div>
      <div className="mt-4" />
      <Field id={id('requirement')} label="Requirement / notes">
        <textarea id={id('requirement')} className={`${inputClass} min-h-20`} maxLength={1000} placeholder="Two deluxe rooms, early check-in" value={v.requirement} onChange={(e) => set('requirement', e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}
