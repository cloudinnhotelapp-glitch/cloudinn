// Building blocks shared by the two check-in pages (Phase 6.5): a numbered step card, the guest check panel (details,
// edit through the existing guest popup, and ID files through the existing private document panel), the payments
// editor with the explicit "No payment received" choice, the travel fields printed on the GRC, and the estimate panel.
// Everything shown here is a preview: the server checks guests, rooms, prices, payments, and permissions again.
'use client';

import { useId, useState, type ReactNode } from 'react';
import { GUEST_DOCUMENT_TYPE_LABELS, GUEST_TYPE_LABELS, GUEST_TYPE_NAME_LABELS, GUEST_TYPES, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type GuestDetail, type GuestType, type PaymentMethod, type StayTimingPolicy } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Alert, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { GuestDocumentsPanel } from '@/features/guests/guest-documents-panel';
import { GuestFormDialog } from '@/features/guests/guest-form-dialog';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { cleanMoney } from '@/lib/money-input';

// Money pattern, as on the server.
export const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// Most payment entries one check-in may record (as on the server).
export const MAX_PAYMENTS = 5;

// A numbered step of a check-in page.
export function Step({ number, title, children, aside }: { number: number; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-label={title} className="ui-card p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="ui-section-title m-0 flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-950">{number}</span>
          {title}
        </h2>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

// One label/value pair inside a step.
export function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="ui-detail-label">{label}</dt>
      <dd className="ui-detail-value m-0 break-words">{children}</dd>
    </div>
  );
}

// Shows the guest's details and ID, lets staff correct them with the existing guest popup (same permissions and checks as
// the Guests page), and upload or check ID files with the existing private document panel.
export function GuestCheckPanel({ guestId, onChanged }: { guestId: string; onChanged?: (guest: GuestDetail) => void }) {
  const { can } = useBusinessSession();
  const notify = useNotify();
  const guest = useApiQuery<GuestDetail>(`/guests/${guestId}`);
  const [editing, setEditing] = useState(false);
  if (guest.error) return <ErrorState error={guest.error} onRetry={guest.reload} />;
  if (!guest.data) return <LoadingState />;
  const g = guest.data;
  const address = [g.addressLine, g.city, g.state, g.postalCode, g.country].filter(Boolean).join(', ');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <dl className="m-0 grid min-w-0 flex-1 grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          <Item label="Full name">{g.fullName}</Item>
          <Item label="Phone">{g.phone ?? '—'}</Item>
          <Item label="Email address">{g.email ?? '—'}</Item>
          <Item label="Address">{address || '—'}</Item>
          <Item label="Nationality">{g.nationality ?? '—'}</Item>
          <Item label="Identification">{g.idDocumentType ? [GUEST_DOCUMENT_TYPE_LABELS[g.idDocumentType], g.idDocumentNumber].filter(Boolean).join(' · ') : '—'}</Item>
        </dl>
        {/* Only Admins and Managers edit a saved guest (owner request 2026-12-22). */}
        {can('guests.edit') && (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Icon name="edit" className="h-[18px] w-[18px]" />
            Edit guest details
          </Button>
        )}
      </div>
      {!g.idDocumentType && (
        <Alert tone="warning" title="ID type missing">
          {can('guests.edit') ? 'The guest’s ID type is required before check-in. Use “Edit guest details” to add it.' : 'The guest’s ID type is required before check-in. Ask someone allowed to edit guests to add it.'}
        </Alert>
      )}
      {can('guestDocuments.manage') && (
        <GuestDocumentsPanel
          // Loads again when the file count changes (files added or removed in the Edit guest popup; owner report 2026-12-22).
          key={g.documentCount}
          guestId={g.id}
          defaultType={g.idDocumentType}
          canDelete={can('guestDocuments.delete')}
          onChanged={() => {
            guest.reload();
            onChanged?.(g);
          }}
        />
      )}
      <GuestFormDialog
        open={editing}
        guest={g}
        canEditNotes={can('guests.notes.view')}
        // ID files can be added while editing too (owner request 2026-12-01), from the computer or a printer scan.
        canUpload={can('guestDocuments.manage')}
        printerScan
        canDeleteFiles={can('guestDocuments.delete')}
        onClose={() => setEditing(false)}
        onSaved={(saved, failedUploads) => {
          setEditing(false);
          if (failedUploads.length > 0) notify(failedUploads.join(' '), 'warning');
          guest.reload();
          onChanged?.(saved);
        }}
      />
    </div>
  );
}

// One payment being entered.
export interface PaymentDraft {
  amount: string;
  method: PaymentMethod;
  reference: string;
}

// The payment choice: payments received, or explicitly none.
export interface PaymentChoice {
  mode: 'received' | 'none' | '';
  entries: PaymentDraft[];
}

// An empty payment choice (nothing chosen yet, so staff must decide).
export const NO_CHOICE: PaymentChoice = { mode: '', entries: [{ amount: '', method: 'CASH', reference: '' }] };

// The total of the entered payments (0 for invalid amounts).
export function paymentTotal(choice: PaymentChoice): number {
  if (choice.mode !== 'received') return 0;
  return choice.entries.reduce((sum, entry) => sum + (MONEY.test(entry.amount) ? Number(entry.amount) : 0), 0);
}

// Browser checks of the payment choice (the server checks again).
export function paymentProblems(choice: PaymentChoice, outstanding: number): string[] {
  if (choice.mode === '') return ['Record the payment received, or choose “No payment received”.'];
  if (choice.mode === 'none') return [];
  const problems: string[] = [];
  if (choice.entries.some((entry) => !MONEY.test(entry.amount) || Number(entry.amount) <= 0)) problems.push('Each payment amount must be more than 0.');
  if (paymentTotal(choice) > outstanding + 0.0001) problems.push('The payments are more than the outstanding estimate.');
  return problems;
}

// The request part for the payments: entries, or "No payment received".
export function paymentBody(choice: PaymentChoice): { payments?: { amount: string; method: PaymentMethod; reference?: string }[]; noPaymentReceived?: true } {
  if (choice.mode === 'none') return { noPaymentReceived: true };
  return { payments: choice.entries.map((e) => ({ amount: e.amount, method: e.method, ...(e.reference.trim() ? { reference: e.reference.trim() } : {}) })) };
}

// The payments editor: "Payment received" with one or more entries (amount, method, reference), or "No payment received".
// Card and bank transfer entries are recorded as told; nothing is charged or verified.
export function PaymentsEditor({ value, onChange, currency, outstanding }: { value: PaymentChoice; onChange: (next: PaymentChoice) => void; currency: string; outstanding: number }) {
  const uid = useId();
  const total = paymentTotal(value);
  const update = (index: number, patch: Partial<PaymentDraft>) => onChange({ ...value, entries: value.entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) });
  return (
    <div className="flex flex-col gap-4">
      {/* Two cards with a short line each; the chosen one is clearly highlighted (owner request 2026-12-22 "this section is
          not visible high light like with our logic", from a "Payment option" example). Nothing is chosen at first, on
          purpose: the receptionist must decide. */}
      <div role="radiogroup" aria-label="Payment at check-in" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(
          [
            ['received', 'Payment received', 'Enter what the guest paid now'],
            ['none', 'No payment received', 'The guest pays later, on the bill'],
          ] as const
        ).map(([mode, label, line]) => {
          const on = value.mode === mode;
          return (
            <label
              key={mode}
              htmlFor={`${uid}-${mode}`}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500/50 ${
                on
                  ? 'border-emerald-500 bg-emerald-50 dark:border-emerald-600 dark:bg-emerald-950'
                  : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-slate-900'
              }`}
            >
              <input id={`${uid}-${mode}`} type="radio" name={`${uid}-mode`} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" checked={on} onChange={() => onChange({ ...value, mode })} />
              <span className="flex min-w-0 flex-col">
                <span className={`text-sm font-semibold ${on ? 'text-emerald-800 dark:text-emerald-200' : 'text-slate-900 dark:text-white'}`}>{label}</span>
                <span className={`text-xs ${on ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500'}`}>{line}</span>
              </span>
            </label>
          );
        })}
      </div>
      {value.mode === 'received' && (
        <div className="flex flex-col gap-3">
          {value.entries.map((entry, index) => (
            <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto]" data-testid="payment-entry">
              <Field id={`${uid}-amount-${index}`} label={`Amount (${currency})`}>
                <input id={`${uid}-amount-${index}`} inputMode="decimal" placeholder="0.00" className={inputClass} value={entry.amount} onChange={(e) => update(index, { amount: cleanMoney(e.target.value) })} />
              </Field>
              <Field id={`${uid}-method-${index}`} label="Method">
                <select id={`${uid}-method-${index}`} className={inputClass} value={entry.method} onChange={(e) => update(index, { method: e.target.value as PaymentMethod })}>
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {PAYMENT_METHOD_LABELS[method]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={`${uid}-reference-${index}`} label="Reference">
                <input id={`${uid}-reference-${index}`} maxLength={100} placeholder="Slip, UPI, or bank reference" className={inputClass} value={entry.reference} onChange={(e) => update(index, { reference: e.target.value })} />
              </Field>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove payment ${index + 1}`}
                disabled={value.entries.length === 1}
                onClick={() => onChange({ ...value, entries: value.entries.filter((_, i) => i !== index) })}
              >
                <Icon name="trash" className="h-[18px] w-[18px]" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="sm" disabled={value.entries.length >= MAX_PAYMENTS} onClick={() => onChange({ ...value, entries: [...value.entries, { amount: '', method: 'CASH', reference: '' }] })}>
              <Icon name="plus" className="h-[18px] w-[18px]" />
              Add another payment
            </Button>
            <span className="text-sm text-slate-600 dark:text-slate-300">
              Entered {formatMoney(total.toFixed(2), currency)} · balance after {formatMoney(Math.max(outstanding - total, 0).toFixed(2), currency)}
            </span>
          </div>
          <p className="m-0 text-xs text-slate-500">Card, UPI, and bank transfer entries are recorded as you enter them; CloudMyHotel does not charge or verify payments.</p>
        </div>
      )}
      {value.mode === 'none' && <p className="m-0 text-sm text-slate-600 dark:text-slate-300">No payment will be recorded. The full balance stays outstanding until checkout.</p>}
    </div>
  );
}

// Travel details printed on the GRC.
export interface Travel {
  arrivingFrom: string;
  goingTo: string;
  purposeOfVisit: string;
}

// Empty travel details.
export const NO_TRAVEL: Travel = { arrivingFrom: '', goingTo: '', purposeOfVisit: '' };

// The travel fields.
export function TravelFields({ value, onChange }: { value: Travel; onChange: (next: Travel) => void }) {
  const uid = useId();
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <Field id={`${uid}-from`} label="Arriving from">
        <input id={`${uid}-from`} maxLength={120} className={inputClass} value={value.arrivingFrom} onChange={(e) => onChange({ ...value, arrivingFrom: e.target.value })} />
      </Field>
      <Field id={`${uid}-to`} label="Going to">
        <input id={`${uid}-to`} maxLength={120} className={inputClass} value={value.goingTo} onChange={(e) => onChange({ ...value, goingTo: e.target.value })} />
      </Field>
      <Field id={`${uid}-purpose`} label="Purpose of visit">
        <input id={`${uid}-purpose`} maxLength={120} className={inputClass} value={value.purposeOfVisit} onChange={(e) => onChange({ ...value, purposeOfVisit: e.target.value })} />
      </Field>
    </div>
  );
}

// The travel part of a check-in request (empty fields left out).
export function travelBody(travel: Travel) {
  return {
    ...(travel.arrivingFrom.trim() ? { arrivingFrom: travel.arrivingFrom.trim() } : {}),
    ...(travel.goingTo.trim() ? { goingTo: travel.goingTo.trim() } : {}),
    ...(travel.purposeOfVisit.trim() ? { purposeOfVisit: travel.purposeOfVisit.trim() } : {}),
  };
}

// The estimated money for the stay (preview only; the server's numbers are final).
export interface MoneyPreview {
  roomCharges: number;
  extraBedCharges: number;
  /** Group check-in discount (owner request 2026-11-29), taken off before tax. */
  discount: number;
  tax: number;
  total: number;
  paidBefore: number;
  payingNow: number;
  outstanding: number;
  taxRate: number;
  nights: number;
}

// Works out the preview from rates per room, nights, tax, and payments (tax rounded on the subtotal, as on the server).
export function previewMoney(rooms: { rate: number; extraBedRate: number; extraBeds: number }[], nights: number, taxRate: number, paidBefore: number, payingNow: number, discount = 0): MoneyPreview {
  const roomCharges = rooms.reduce((sum, r) => sum + r.rate * nights, 0);
  const extraBedCharges = rooms.reduce((sum, r) => sum + r.extraBedRate * r.extraBeds * nights, 0);
  const subtotal = Math.round((roomCharges + extraBedCharges - discount) * 100) / 100;
  const tax = Math.round(subtotal * taxRate) / 100;
  const total = subtotal + tax;
  return { roomCharges, extraBedCharges, discount, tax, total, paidBefore, payingNow, outstanding: Math.max(total - paidBefore - payingNow, 0), taxRate, nights };
}

// The estimate panel beside a check-in page.
// `stayLabel` names the length charged when it is not nights (hours of an hourly stay, days of a 24-hour check-in).
export function EstimatePanel({ money, currency, stayLabel, children }: { money: MoneyPreview; currency: string; stayLabel?: string; children?: ReactNode }) {
  const m = (n: number) => formatMoney(n.toFixed(2), currency);
  return (
    <aside aria-label="Estimate" className="ui-card flex flex-col gap-3 p-5 xl:sticky xl:top-4">
      <h2 className="ui-section-title m-0">Estimated bill</h2>
      <dl className="m-0 flex flex-col gap-2 text-sm">
        <Line label={`Room charges (${stayLabel ?? `${money.nights} night${money.nights === 1 ? '' : 's'}`})`}>{m(money.roomCharges)}</Line>
        <Line label="Extra beds">{m(money.extraBedCharges)}</Line>
        {money.discount > 0 && <Line label="Group discount">−{m(money.discount)}</Line>}
        <Line label={`Tax (${money.taxRate}%)`}>{m(money.tax)}</Line>
        <Line label="Estimated total" strong>
          {m(money.total)}
        </Line>
        <Line label="Advance already received">{m(money.paidBefore)}</Line>
        <Line label="Paying now">{m(money.payingNow)}</Line>
        <Line label="Outstanding after check-in" strong>
          {m(money.outstanding)}
        </Line>
      </dl>
      <p className="m-0 text-xs text-slate-500">Preview from your property’s rates and tax. The final bill is made at checkout.</p>
      {children}
    </aside>
  );
}

// One line of the estimate.
function Line({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t border-slate-100 pt-2 font-bold dark:border-slate-800' : ''}`}>
      <dt className={strong ? '' : 'text-slate-500'}>{label}</dt>
      <dd className="m-0 tabular-nums">{children}</dd>
    </div>
  );
}

// The property's ID rule as the check-in pages apply it: the ID type is always required (owner request 2026-12-01: no ID
// number); when the property
// requires an uploaded ID document and none is on file, an Admin or Manager may continue with a reason (audited).
export interface IdCheck {
  /** The guest has an ID type. */
  hasIdType: boolean;
  documentCount: number;
  uploadRequired: boolean;
  canOverride: boolean;
}

// Browser checks of the ID rule (the server checks again).
export function idProblems(check: IdCheck, overrideReason: string): string[] {
  if (!check.hasIdType) return ['Add the guest’s ID type before check-in (Edit guest details).'];
  if (!check.uploadRequired || check.documentCount > 0) return [];
  if (!check.canOverride) return ['This property requires an uploaded ID document before check-in. Upload one, or ask an Admin or Manager.'];
  if (overrideReason.trim().length < 5) return ['Upload an ID document, or enter a reason (at least 5 characters) for checking in without one.'];
  return [];
}

// Shows the uploaded-ID rule and, for Admins and Managers, the override reason field.
export function IdRequirement({ check, reason, onReason }: { check: IdCheck; reason: string; onReason: (value: string) => void }) {
  const uid = useId();
  if (!check.uploadRequired || check.documentCount > 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="warning" title="Uploaded ID document required">
        This property requires an uploaded ID document before check-in.{' '}
        {check.canOverride ? 'Upload one above, or give a reason to continue without it (the reason is recorded in the audit log).' : 'Upload one above, or ask an Admin or Manager.'}
      </Alert>
      {check.canOverride && (
        <Field id={`${uid}-override`} label="Reason for checking in without an uploaded ID">
          <input id={`${uid}-override`} maxLength={500} className={inputClass} value={reason} onChange={(e) => onReason(e.target.value)} />
        </Field>
      )}
    </div>
  );
}

// "With GST / Without GST" (owner request 2026-11-29) was removed site-wide (owner request 2026-12-10): every room is billed
// with GST. A room checked in without GST before the removal keeps it until checkout; this note tells staff why.
export function KeptWithoutGstNote({ reason }: { reason: string | null }) {
  return (
    <p className="m-0 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" data-testid="kept-without-gst">
      This room was checked in without GST{reason ? ` (${reason})` : ''}, before that option was removed, so its bill has no GST.
    </p>
  );
}

// Check-in options (owner request 2026-12-18, "add these option while checkin"): common check-out or 24 hours,
// chargeable or complimentary, and who the guest came through. Anyone who can check a guest in may give a complimentary
// room, with a reason (owner request 2026-12-22 "admin manager receptionist can acess this").
export interface CheckInOptions {
  stayTiming: StayTimingPolicy;
  complimentary: boolean;
  complimentaryReason: string;
  guestType: GuestType;
  guestTypeName: string;
}

// The options a check-in starts with: the location's check-out rule, chargeable, and the given guest type (Direct by default).
export function initialCheckInOptions(stayTiming: StayTimingPolicy, guestType?: GuestType | null, guestTypeName?: string | null): CheckInOptions {
  return { stayTiming, complimentary: false, complimentaryReason: '', guestType: guestType ?? 'DIRECT', guestTypeName: guestTypeName ?? '' };
}

// Problems to fix before the review.
export function checkInOptionProblems(options: CheckInOptions): string[] {
  return options.complimentary && options.complimentaryReason.trim().length < 3 ? ['Enter a reason for the complimentary stay (at least 3 characters).'] : [];
}

// The request fields for the options (the check-out rule is left out for an hourly stay).
export function checkInOptionsBody(options: CheckInOptions, hourly = false) {
  return {
    ...(hourly ? {} : { stayTiming: options.stayTiming }),
    ...(options.complimentary ? { complimentary: true, complimentaryReason: options.complimentaryReason.trim() } : {}),
    guestType: options.guestType,
    guestTypeName: options.guestType === 'DIRECT' ? null : options.guestTypeName.trim() || null,
  };
}

// A row of choices, one of which is picked.
export function ChoicePills<T extends string>({ label, value, choices, onChange }: { label: string; value: T; choices: readonly { value: T; label: string; disabled?: boolean }[]; onChange: (next: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <button key={choice.value} type="button" role="radio" aria-checked={value === choice.value} disabled={choice.disabled} onClick={() => onChange(choice.value)} className="ui-filter-pill disabled:cursor-not-allowed disabled:opacity-50">
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// The stay type (owner request 2026-12-18 "make simple logic"): Nights (the guest leaves at the check-out time) or 24
// hours from the guest's arrival.
export function StayTimingChoice({ value, onChange }: { value: StayTimingPolicy; onChange: (next: StayTimingPolicy) => void }) {
  return (
    <ChoicePills
      label="Stay type"
      value={value}
      onChange={onChange}
      choices={[
        { value: 'FIXED_TIMES', label: 'Nights' },
        { value: 'TWENTY_FOUR_HOURS', label: '24 hours' },
      ]}
    />
  );
}

// The three option rows (the check-out row only when `timing`), with the complimentary reason and the agency, agent, or company name when they apply.
export function CheckInOptionsFields({ value, onChange, hourly = false, timing = true, canComplimentary = true }: { value: CheckInOptions; onChange: (next: CheckInOptions) => void; hourly?: boolean; timing?: boolean; canComplimentary?: boolean }) {
  const set = (patch: Partial<CheckInOptions>) => onChange({ ...value, ...patch });
  return (
    <div data-testid="check-in-options" className="flex flex-col gap-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {timing && !hourly && <StayTimingChoice value={value.stayTiming} onChange={(stayTiming) => set({ stayTiming })} />}
        <ChoicePills
          label="Charges"
          value={value.complimentary ? 'COMPLIMENTARY' : 'CHARGEABLE'}
          onChange={(choice) => set({ complimentary: choice === 'COMPLIMENTARY' })}
          choices={[
            { value: 'CHARGEABLE', label: 'Chargeable' },
            { value: 'COMPLIMENTARY', label: 'Complimentary', disabled: !canComplimentary },
          ]}
        />
      </div>
      <p className="m-0 -mt-2 text-xs text-slate-500" data-testid="check-in-options-hint">
        {timing && !hourly && (value.stayTiming === 'TWENTY_FOUR_HOURS' ? '24 hours: each day lasts 24 hours from arrival. ' : 'Nights: the guest leaves at the check-out time. ')}
        {value.complimentary ? 'Complimentary: the room and extra beds are free; food and services are still charged.' : canComplimentary ? '' : 'Only users who can change room rates can give a complimentary room.'}
      </p>
      {value.complimentary && (
        <Field id="checkin-complimentary-reason" label="Reason for the complimentary stay" required>
          <input id="checkin-complimentary-reason" maxLength={200} className={inputClass} value={value.complimentaryReason} onChange={(e) => set({ complimentaryReason: e.target.value })} />
        </Field>
      )}
      <ChoicePills label="Guest type" value={value.guestType} onChange={(guestType) => set({ guestType })} choices={GUEST_TYPES.map((type) => ({ value: type, label: GUEST_TYPE_LABELS[type] }))} />
      {value.guestType !== 'DIRECT' && (
        <div className="max-w-md">
          <Field id="checkin-guest-type-name" label={`${GUEST_TYPE_NAME_LABELS[value.guestType]} (optional)`}>
            <input id="checkin-guest-type-name" maxLength={120} className={inputClass} value={value.guestTypeName} onChange={(e) => set({ guestTypeName: e.target.value })} />
          </Field>
        </div>
      )}
    </div>
  );
}
