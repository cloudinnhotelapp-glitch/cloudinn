// "Food & Services" section of a stay (owner request 2026-11-20), on the room's checkout page: external restaurant bills,
// food orders, and other services added to the room while the guest is in house. Each charge is unpaid on the room and
// appears on the running bill below; checkout puts it on the final bill with the room, so the existing payments and
// balance include it. Every front-desk role adds and views charges; Admins and Managers edit and void them (never delete).
'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  SERVICE_CHARGE_MAX_QUANTITY,
  SERVICE_NAME_SUGGESTIONS,
  STAY_SERVICE_CHARGE_STATUS_LABELS,
  STAY_SERVICE_CHARGE_TYPE_LABELS,
  type StayServiceChargeType,
  type StayServiceChargeView,
  type StayServicesPanel as Panel,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { formatDateTimeIn, formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { cleanMoney } from '@/lib/money-input';

// Amounts with up to 2 decimals.
const MONEY = /^\d{1,7}(\.\d{1,2})?$/;

// Button and form titles per kind of charge.
const ADD_LABELS: Record<StayServiceChargeType, string> = { RESTAURANT_BILL: 'Add Restaurant Bill', FOOD_ORDER: 'Add Food Order', SERVICE: 'Add Service' };
const STATUS_BADGES: Record<StayServiceChargeView['status'], string> = { UNPAID: 'UNPAID', BILLED: 'PAID', VOIDED: 'CANCELLED' };

// The name shown in the list for a charge.
function chargeName(charge: StayServiceChargeView): string {
  return charge.type === 'RESTAURANT_BILL' ? (charge.restaurantName ?? charge.description) : charge.description;
}

// Renders the section for one stay; onChanged reloads the running bill.
export function StayServicesPanel({ stayId, timezone, onChanged }: { stayId: string; timezone: string; onChanged: () => void }) {
  const notify = useNotify();
  const panel = useApiQuery<Panel>(`/check-out/stays/${stayId}/services`);
  const [adding, setAdding] = useState<StayServiceChargeType | null>(null);
  const [editing, setEditing] = useState<StayServiceChargeView | null>(null);
  const [viewing, setViewing] = useState<StayServiceChargeView | null>(null);
  const [voiding, setVoiding] = useState<StayServiceChargeView | null>(null);
  const data = panel.data;

  // Shows the new list and refreshes the running bill.
  function changed(message: string) {
    notify(message);
    panel.reload();
    onChanged();
  }

  return (
    <section id="food-services" aria-label="Food & Services" className="ui-card scroll-mt-4 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="ui-section-title m-0 mr-auto">Food &amp; Services</h2>
        {data?.allowed.add &&
          (Object.keys(ADD_LABELS) as StayServiceChargeType[]).map((type) => (
            <Button key={type} variant="secondary" size="sm" onClick={() => setAdding(type)}>
              <Icon name="plus" className="h-[18px] w-[18px]" />
              {ADD_LABELS[type]}
            </Button>
          ))}
      </div>
      {panel.error ? <ErrorState error={panel.error} onRetry={panel.reload} /> : null}
      {panel.loading && !data ? <LoadingState /> : null}
      {data && data.charges.length === 0 && <p className="m-0 text-sm text-slate-500">No food or service charges on this room.</p>}
      {data && data.charges.length > 0 && (
        <>
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Food and service charges">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Restaurant/Description</th>
                  <th className="text-right">Amount</th>
                  <th>Added By</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.charges.map((charge) => {
                  const name = chargeName(charge);
                  const actions: RowAction[] = [{ label: 'View', icon: 'eye', tone: 'blue', onSelect: () => setViewing(charge) }];
                  if (charge.status === 'UNPAID' && data.allowed.edit) actions.push({ label: 'Edit', icon: 'edit', tone: 'emerald', onSelect: () => setEditing(charge) });
                  if (charge.status === 'UNPAID' && data.allowed.void) actions.push({ label: 'Void', icon: 'close', tone: 'red', onSelect: () => setVoiding(charge) });
                  return (
                    <tr key={charge.id} className={charge.status === 'VOIDED' ? 'opacity-60' : undefined}>
                      <td className="whitespace-nowrap">{charge.billDate ? formatDay(charge.billDate) : formatDateTimeIn(charge.createdAt, timezone)}</td>
                      <td>{STAY_SERVICE_CHARGE_TYPE_LABELS[charge.type]}</td>
                      <td>
                        <div className={`font-semibold ${charge.status === 'VOIDED' ? 'line-through' : ''}`}>
                          {name}
                          {charge.quantity > 1 ? ` × ${charge.quantity}` : ''}
                        </div>
                        {charge.type === 'RESTAURANT_BILL' && charge.description !== name && <div className="text-xs text-slate-500">{charge.description}</div>}
                      </td>
                      <td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(charge.total, data.currencyCode)}</td>
                      <td>{charge.createdBy}</td>
                      <td>
                        <StatusBadge status={STATUS_BADGES[charge.status]} label={STAY_SERVICE_CHARGE_STATUS_LABELS[charge.status]} />
                      </td>
                      <td className="text-right">
                        <RowActions label={`Actions for ${name}`} actions={actions} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="m-0 mt-3 text-right text-sm" data-testid="services-unpaid">
            Unpaid on this room: <strong className="tabular-nums">{formatMoney(data.unpaidTotal, data.currencyCode)}</strong>
          </p>
        </>
      )}

      {data && (
        <>
          <ChargeDialog
            stayId={stayId}
            currencyCode={data.currencyCode}
            type={adding ?? editing?.type ?? null}
            charge={editing}
            onClose={() => {
              setAdding(null);
              setEditing(null);
            }}
            onDone={(message) => changed(message)}
          />
          <VoidDialog stayId={stayId} currencyCode={data.currencyCode} charge={voiding} onClose={() => setVoiding(null)} onDone={(message) => changed(message)} />
          <ViewDialog charge={viewing} currencyCode={data.currencyCode} timezone={timezone} onClose={() => setViewing(null)} />
        </>
      )}
    </section>
  );
}

// The add and edit form of a restaurant bill, food order, or service.
function ChargeDialog({
  stayId,
  currencyCode,
  type,
  charge,
  onClose,
  onDone,
}: {
  stayId: string;
  currencyCode: string;
  type: StayServiceChargeType | null;
  charge: StayServiceChargeView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const uid = useId();
  const [restaurantName, setRestaurantName] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [amount, setAmount] = useState('');
  const [tax, setTax] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (!type) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the popup is opened
    setRestaurantName(charge?.restaurantName ?? '');
    setBillNumber(charge?.billNumber ?? '');
    setBillDate(charge?.billDate ?? '');
    setDescription(charge && !(charge.type === 'RESTAURANT_BILL' && charge.description === charge.restaurantName) ? charge.description : '');
    setQuantity(String(charge?.quantity ?? 1));
    setAmount(charge ? charge.unitAmount : '');
    setTax(charge && charge.tax !== '0.00' ? charge.tax : '');
    setNotes(charge?.notes ?? '');
  }, [type, charge]);

  const restaurant = type === 'RESTAURANT_BILL';
  const count = /^\d+$/.test(quantity.trim()) ? Number(quantity.trim()) : NaN;
  const unit = MONEY.test(amount.trim()) ? Number(amount.trim()) : NaN;
  const taxValue = tax.trim() === '' ? 0 : MONEY.test(tax.trim()) ? Number(tax.trim()) : NaN;
  const total = restaurant ? unit + taxValue : unit * count;
  const totalText = Number.isFinite(total) ? formatMoney(total.toFixed(2), currencyCode) : '—';
  const nameLabel = type === 'SERVICE' ? 'Service Name' : 'Description';

  return (
    <ConfirmDialog
      open={type !== null}
      title={charge ? `Edit ${STAY_SERVICE_CHARGE_TYPE_LABELS[charge.type].toLowerCase()} charge` : type ? ADD_LABELS[type] : ''}
      confirmLabel={charge ? 'Save charge' : 'Add to Room'}
      onClose={onClose}
      onConfirm={async () => {
        const problems: string[] = [];
        if (restaurant && !restaurantName.trim()) problems.push('Enter the restaurant name.');
        if (!restaurant && description.trim().length < 2) problems.push(type === 'SERVICE' ? 'Enter the service name.' : 'Enter a description of the food order.');
        if (!MONEY.test(amount.trim()) || Number(amount) <= 0) problems.push('Enter an amount above 0 with up to 2 decimals.');
        if (restaurant && tax.trim() && !MONEY.test(tax.trim())) problems.push('Enter the tax as a number with up to 2 decimals, or leave it empty.');
        if (!restaurant && (!Number.isInteger(count) || count < 1 || count > SERVICE_CHARGE_MAX_QUANTITY)) problems.push(`Enter a quantity from 1 to ${SERVICE_CHARGE_MAX_QUANTITY}.`);
        if (problems.length) throw new FormValidationError(problems);
        const body = restaurant
          ? { restaurantName: restaurantName.trim(), billNumber: billNumber.trim() || null, billDate: billDate || null, description: description.trim() || null, amount: amount.trim(), tax: tax.trim() || null, notes: notes.trim() || null }
          : { description: description.trim(), quantity: count, amount: amount.trim(), notes: notes.trim() || null };
        if (charge) await apiRequest('PATCH', `/check-out/stays/${stayId}/services/${charge.id}`, { body });
        else await apiRequest('POST', `/check-out/stays/${stayId}/services`, { body: { type, ...body } });
        const name = restaurant ? restaurantName.trim() : description.trim();
        onDone(charge ? `${name} saved.` : `${name} added to the room (${totalText}).`);
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {restaurant && (
          <>
            <div className="sm:col-span-2">
              <Field id={`${uid}-restaurant`} label="Restaurant Name" required>
                <input id={`${uid}-restaurant`} className={inputClass} maxLength={120} value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} />
              </Field>
            </div>
            <Field id={`${uid}-bill`} label="Bill Number">
              <input id={`${uid}-bill`} className={inputClass} maxLength={40} value={billNumber} onChange={(e) => setBillNumber(e.target.value)} />
            </Field>
            <Field id={`${uid}-date`} label="Bill Date">
              <input id={`${uid}-date`} type="date" className={inputClass} value={billDate} onChange={(e) => setBillDate(e.target.value)} />
            </Field>
          </>
        )}
        <div className="sm:col-span-2">
          <Field id={`${uid}-description`} label={nameLabel} required={!restaurant}>
            <input
              id={`${uid}-description`}
              className={inputClass}
              maxLength={200}
              list={type === 'SERVICE' ? `${uid}-suggestions` : undefined}
              placeholder={restaurant ? 'For example: Dinner for 2' : type === 'SERVICE' ? 'For example: Airport Transfer' : 'For example: Dinner'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {type === 'SERVICE' && (
              <datalist id={`${uid}-suggestions`}>
                {SERVICE_NAME_SUGGESTIONS.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}
          </Field>
        </div>
        {!restaurant && (
          <Field id={`${uid}-quantity`} label="Quantity">
            <input id={`${uid}-quantity`} className={inputClass} inputMode="numeric" maxLength={4} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
        )}
        <Field id={`${uid}-amount`} label={restaurant ? `Amount (${currencyCode})` : `Amount each (${currencyCode})`} required>
          <input id={`${uid}-amount`} className={inputClass} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(cleanMoney(e.target.value))} />
        </Field>
        {restaurant && (
          <Field id={`${uid}-tax`} label={`Tax (${currencyCode})`}>
            <input id={`${uid}-tax`} className={inputClass} inputMode="decimal" placeholder="0.00" value={tax} onChange={(e) => setTax(cleanMoney(e.target.value))} />
          </Field>
        )}
        <div className={restaurant ? '' : 'sm:col-span-2'}>
          <p className="m-0 mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">Total</p>
          <p data-testid="charge-total" className="m-0 rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-bold tabular-nums dark:bg-slate-800">
            {totalText}
          </p>
        </div>
        <div className="sm:col-span-2">
          <Field id={`${uid}-notes`} label="Notes">
            <textarea id={`${uid}-notes`} className={inputClass} rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        {!restaurant && <p className="m-0 text-xs text-slate-500 sm:col-span-2">The hotel’s tax is added on the bill.</p>}
      </div>
    </ConfirmDialog>
  );
}

// Voiding a charge with a reason; it stays listed as voided and is never billed.
function VoidDialog({ stayId, currencyCode, charge, onClose, onDone }: { stayId: string; currencyCode: string; charge: StayServiceChargeView | null; onClose: () => void; onDone: (message: string) => void }) {
  const uid = useId();
  const [reason, setReason] = useState('');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    if (charge) setReason('');
  }, [charge]);
  return (
    <ConfirmDialog
      open={charge !== null}
      tone="danger"
      icon="close"
      title={`Void ${charge ? chargeName(charge) : ''}?`}
      description={charge ? `${formatMoney(charge.total, currencyCode)} is taken off the room. The charge stays listed as voided.` : undefined}
      confirmLabel="Void charge"
      onClose={onClose}
      onConfirm={async () => {
        if (reason.trim().length < 3) throw new FormValidationError(['Enter a reason for voiding the charge of at least 3 characters.']);
        await apiRequest('POST', `/check-out/stays/${stayId}/services/${charge!.id}/void`, { body: { reason: reason.trim() } });
        onDone(`${chargeName(charge!)} voided.`);
      }}
    >
      <Field id={`${uid}-reason`} label="Reason" required>
        <textarea id={`${uid}-reason`} className={inputClass} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}

// The details of one charge (built on the native <dialog> element).
function ViewDialog({ charge, currencyCode, timezone, onClose }: { charge: StayServiceChargeView | null; currencyCode: string; timezone: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = charge !== null;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => () => ref.current?.close(), []);
  const money = (value: string) => formatMoney(value, currencyCode);
  const row = (label: string, value: ReactNode) => (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0 dark:border-slate-800">
      <dt className="text-slate-500">{label}</dt>
      <dd className="m-0 text-right font-semibold">{value}</dd>
    </div>
  );
  return (
    <dialog
      ref={ref}
      aria-label={charge ? `Charge: ${chargeName(charge)}` : 'Charge'}
      tabIndex={-1}
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      className="ui-drawer w-full max-w-lg overflow-hidden border-0 bg-white p-0 text-slate-900 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      {charge && (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6 dark:border-slate-800">
            <div>
              <h2 className="m-0 text-xl font-bold">{chargeName(charge)}</h2>
              <p className="m-0 mt-1 text-sm text-slate-500">
                {STAY_SERVICE_CHARGE_TYPE_LABELS[charge.type]} · {STAY_SERVICE_CHARGE_STATUS_LABELS[charge.status]}
              </p>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="cursor-pointer rounded-xl border-0 bg-transparent p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <Icon name="close" className="h-6 w-6" />
            </button>
          </div>
          <dl className="m-0 overflow-y-auto px-6 py-4">
            {charge.type === 'RESTAURANT_BILL' && row('Restaurant', charge.restaurantName)}
            {charge.billNumber && row('Bill number', charge.billNumber)}
            {charge.billDate && row('Bill date', formatDay(charge.billDate))}
            {row('Description', charge.description)}
            {charge.type !== 'RESTAURANT_BILL' && row('Quantity', `${charge.quantity} × ${money(charge.unitAmount)}`)}
            {row('Amount', money(charge.amount))}
            {charge.type === 'RESTAURANT_BILL' && row('Tax', money(charge.tax))}
            {row('Total', money(charge.total))}
            {row('Hotel tax', charge.isTaxable ? 'Added on the bill' : 'Not added (restaurant’s own bill)')}
            {charge.notes && row('Notes', charge.notes)}
            {row('Added', `${formatDateTimeIn(charge.createdAt, timezone)} · ${charge.createdBy}`)}
            {charge.updatedBy && row('Last changed', `${formatDateTimeIn(charge.updatedAt, timezone)} · ${charge.updatedBy}`)}
            {charge.hotelBillNumber && row('On bill', charge.hotelBillNumber)}
            {charge.voidedAt && row('Voided', `${formatDateTimeIn(charge.voidedAt, timezone)} · ${charge.voidedBy ?? ''}`)}
            {charge.voidReason && row('Void reason', charge.voidReason)}
          </dl>
        </div>
      )}
    </dialog>
  );
}
