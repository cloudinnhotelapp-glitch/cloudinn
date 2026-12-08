// Popups for refunds, credit notes, and payment reversals (owner request 2026-12-02), used on the reservation page and the
// bill page. Each needs a reason; the server checks every amount and permission again (Admins and Managers).
'use client';

import { useEffect, useId, useState } from 'react';
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, splitCreditNote, type BillDetail, type PaymentMethod } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { formatMoney } from '@/features/reservations/reservation-format';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { cleanMoney } from '@/lib/money-input';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// A reason box (5 to 500 characters), shared by the three popups.
function ReasonField({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <Field id={id} label="Reason" required hint="Recorded with the entry and in the audit log.">
      <textarea id={id} className={`${inputClass} min-h-20`} maxLength={500} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
const reasonProblem = (reason: string) => (reason.trim().length < 5 ? ['Enter a reason (at least 5 characters).'] : []);

// The payment to reverse: its id and how it reads.
export interface ReverseTarget {
  paymentId: string;
  label: string;
  amount: string;
  currencyCode: string;
}

// Reverses a payment recorded by mistake (its full amount).
export function ReversePaymentDialog({ target, onClose, onDone }: { target: ReverseTarget | null; onClose: () => void; onDone: () => void }) {
  const uid = useId();
  const notify = useNotify();
  const [reason, setReason] = useState('');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    if (target) setReason('');
  }, [target]);
  return (
    <ConfirmDialog
      open={target !== null}
      tone="danger"
      title="Reverse this payment?"
      description={target ? `${target.label}: ${formatMoney(target.amount, target.currencyCode)}. It stays in the history but no longer counts as paid; any bill it was applied to owes this amount again.` : ''}
      confirmLabel="Reverse payment"
      onClose={onClose}
      onConfirm={async () => {
        const problems = reasonProblem(reason);
        if (problems.length > 0) throw new FormValidationError(problems);
        await apiRequest('POST', `/payments/${target!.paymentId}/reverse`, { body: { reason: reason.trim() } });
        notify('Payment reversed.');
        onDone();
      }}
    >
      <ReasonField id={`${uid}-reason`} value={reason} onChange={setReason} placeholder="Card payment declined by the bank" />
    </ConfirmDialog>
  );
}

// Where a refund goes and how much at most: the unused part of an advance, or a bill's refund due.
export interface RefundTarget {
  url: string;
  title: string;
  max: string;
  currencyCode: string;
}

// Gives money back to the guest (amount, method, reference, reason).
export function RefundDialog({ target, onClose, onDone }: { target: RefundTarget | null; onClose: () => void; onDone: () => void }) {
  const uid = useId();
  const notify = useNotify();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!target) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the popup is opened
    setAmount(target.max);
    setMethod('CASH');
    setReference('');
    setReason('');
  }, [target]);
  return (
    <ConfirmDialog
      open={target !== null}
      title={target?.title ?? 'Refund'}
      description={target ? `At most ${formatMoney(target.max, target.currencyCode)}. Record the refund once the money has been given back.` : ''}
      confirmLabel="Record refund"
      onClose={onClose}
      onConfirm={async () => {
        const problems = [...(!MONEY.test(amount) || Number(amount) <= 0 ? ['Enter a refund amount more than 0.'] : Number(amount) > Number(target!.max) ? [`The refund cannot be more than ${formatMoney(target!.max, target!.currencyCode)}.`] : []), ...reasonProblem(reason)];
        if (problems.length > 0) throw new FormValidationError(problems);
        await apiRequest('POST', target!.url, { body: { amount, method, ...(reference.trim() ? { reference: reference.trim() } : {}), reason: reason.trim() } });
        notify('Refund recorded.');
        onDone();
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field id={`${uid}-amount`} label={`Amount (${target?.currencyCode ?? ''})`} required>
          <input id={`${uid}-amount`} inputMode="decimal" className={inputClass} value={amount} onChange={(e) => setAmount(cleanMoney(e.target.value))} />
        </Field>
        <Field id={`${uid}-method`} label="Refunded by" required>
          <select id={`${uid}-method`} className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${uid}-reference`} label="Reference">
          <input id={`${uid}-reference`} maxLength={100} className={inputClass} placeholder="UPI or bank reference" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
      <ReasonField id={`${uid}-reason`} value={reason} onChange={setReason} placeholder="Reservation cancelled by the guest" />
    </ConfirmDialog>
  );
}

// Issues a credit note on a finalized bill (the amount includes tax; its tax part is shown before saving).
export function CreditNoteDialog({ bill, onClose, onDone }: { bill: BillDetail | null; onClose: () => void; onDone: () => void }) {
  const uid = useId();
  const notify = useNotify();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!bill) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is opened
    setAmount('');
    setReason('');
  }, [bill]);
  const money = (value: string) => formatMoney(value, bill?.currencyCode ?? 'INR');
  const valid = MONEY.test(amount) && Number(amount) > 0;
  const split = valid && bill ? splitCreditNote(Math.round(Number(amount) * 100), Number(bill.taxRatePercent)) : null;
  return (
    <ConfirmDialog
      open={bill !== null}
      title={`Credit note on bill ${bill?.billNumber ?? ''}`}
      description={bill ? `Lowers what the guest owes. Bill total after earlier credit notes: ${money(bill.netTotal)}. If the guest has already paid more, a refund becomes due.` : ''}
      confirmLabel="Issue credit note"
      onClose={onClose}
      onConfirm={async () => {
        const problems = [...(!valid ? ['Enter a credit note amount more than 0.'] : Number(amount) > Number(bill!.netTotal) ? [`The credit note cannot be more than ${money(bill!.netTotal)}.`] : []), ...reasonProblem(reason)];
        if (problems.length > 0) throw new FormValidationError(problems);
        await apiRequest('POST', `/bills/${bill!.id}/credit-notes`, { body: { amount, reason: reason.trim() } });
        notify('Credit note issued.');
        onDone();
      }}
    >
      <Field id={`${uid}-amount`} label={`Amount including tax (${bill?.currencyCode ?? ''})`} required hint={split && Number(bill?.taxRatePercent) > 0 ? `Taxable ${money((split.taxableCents / 100).toFixed(2))} + tax ${money((split.taxCents / 100).toFixed(2))}` : undefined}>
        <input id={`${uid}-amount`} inputMode="decimal" className={inputClass} placeholder="500.00" value={amount} onChange={(e) => setAmount(cleanMoney(e.target.value))} />
      </Field>
      <ReasonField id={`${uid}-reason`} value={reason} onChange={setReason} placeholder="Air conditioning not working on the first night" />
    </ConfirmDialog>
  );
}
