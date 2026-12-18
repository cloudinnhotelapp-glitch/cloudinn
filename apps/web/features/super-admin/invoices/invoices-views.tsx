// Super Admin invoices to businesses (owner requests 2026-12-09: "Generate and manage invoices for each business through
// Super Admin", then "no need seperate invoice menu invoice generate from subscription payment"):
// - PaymentInvoiceView: generates the invoice of a recorded subscription payment (from the Subscriptions list or the
//   business’s payment history). The total is the amount received; GST is the part of it at the chosen rate.
// - InvoiceDetailView: the invoice as printed (Print / Save as PDF from the browser), with Cancel (a payment's invoice
//   can then be generated again).
'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  DEFAULT_INVOICE_GST_PERCENT,
  INVOICE_STATUS_LABELS,
  INVOICE_TAX_MODES,
  INVOICE_TAX_MODE_LABELS,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  subscriptionPlanLabel,
  gstSplit,
  inclusiveInvoiceTotals,
  rupeesInWords,
  type BusinessInvoice,
  type InvoiceParty,
  type InvoiceStatus,
  type InvoiceTaxMode,
  type PaymentInvoiceDraft,
  type PaymentInvoiceInput,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { formatDay } from '@/features/reservations/reservation-format';
import { todayLocal } from '@/features/resellers/reseller-format';
import { PageTitle } from '../resellers/reseller-console-views';
import { INVOICE_STATUS_TONES, rupees } from './invoice-format';

const BASE = '/super-admin/invoices';

// The status badge.
function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${INVOICE_STATUS_TONES[status]}`}>{INVOICE_STATUS_LABELS[status]}</span>;
}

// ───────────── Generate from a payment ─────────────

// "1 Jan 2026 – 31 Mar 2026"
const period = (start: string, end: string) => `${formatDay(start)} – ${formatDay(end)}`;

// The subscription history page of a business (where its payments and invoices are listed).
export const subscriptionHistoryHref = (businessId: string) => `/super-admin/subscriptions/${businessId}`;

// The party fields (seller or buyer).
function PartyFields({ prefix, title, value, onChange }: { prefix: string; title: string; value: InvoiceParty; onChange: (next: InvoiceParty) => void }) {
  const set = (key: keyof InvoiceParty, text: string) => onChange({ ...value, [key]: key === 'name' ? text : text || null });
  return (
    <fieldset className="m-0 flex flex-col gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700" aria-label={title}>
      <legend className="px-1 text-sm font-bold text-slate-700 dark:text-slate-200">{title}</legend>
      <Field id={`${prefix}-name`} label="Name" required>
        <input id={`${prefix}-name`} className={inputClass} maxLength={200} value={value.name} onChange={(e) => set('name', e.target.value)} />
      </Field>
      <Field id={`${prefix}-address`} label="Address">
        <textarea id={`${prefix}-address`} rows={2} className={inputClass} maxLength={500} value={value.address ?? ''} onChange={(e) => set('address', e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id={`${prefix}-gstin`} label="GSTIN">
          <input id={`${prefix}-gstin`} className={`${inputClass} uppercase`} maxLength={15} value={value.gstin ?? ''} onChange={(e) => set('gstin', e.target.value)} />
        </Field>
        <Field id={`${prefix}-phone`} label="Phone">
          <input id={`${prefix}-phone`} className={inputClass} maxLength={40} value={value.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field id={`${prefix}-email`} label="Email">
          <input id={`${prefix}-email`} type="email" className={inputClass} maxLength={254} value={value.email ?? ''} onChange={(e) => set('email', e.target.value)} />
        </Field>
      </div>
    </fieldset>
  );
}

// The form, once the payment is loaded: the amount is the payment's; GST is the part of it at the chosen rate.
function PaymentInvoiceForm({ draft }: { draft: PaymentInvoiceDraft }) {
  const router = useRouter();
  const notify = useNotify();
  const [values, setValues] = useState<PaymentInvoiceInput>(() => ({
    invoiceDate: draft.paymentDate,
    description: `CloudMyHotel subscription – ${subscriptionPlanLabel(draft.subscription.plan, draft.subscription.termYears)} plan (${period(draft.subscription.startDate, draft.subscription.endDate)})`,
    issuer: draft.issuer,
    billTo: draft.billTo,
    taxMode: 'CGST_SGST',
    taxPercent: DEFAULT_INVOICE_GST_PERCENT,
    notes: null,
  }));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof PaymentInvoiceInput>(key: K, value: PaymentInvoiceInput[K]) => setValues((current) => ({ ...current, [key]: value }));
  const validRate = /^\d+(\.\d{1,2})?$/.test(values.taxPercent) && Number(values.taxPercent) <= 100;
  const totals = inclusiveInvoiceTotals(draft.amount, values.taxMode, values.taxMode === 'NONE' || !validRate ? '0' : values.taxPercent);
  const half = (Number(values.taxPercent) / 2).toString();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!values.invoiceDate) problems.push('Enter the invoice date.');
    if (values.description.trim().length < 2) problems.push('Enter what the invoice is for.');
    if (values.issuer.name.trim().length < 2) problems.push('Enter the seller’s name (From).');
    if (values.billTo.name.trim().length < 2) problems.push('Enter the customer’s name (Bill to).');
    if (values.taxMode !== 'NONE' && !validRate) problems.push('Enter the GST rate as a percentage from 0 to 100.');
    setErrors(problems);
    if (problems.length > 0) return;
    setBusy(true);
    try {
      const saved = await apiRequest<BusinessInvoice>('POST', `/super-admin/subscription-payments/${draft.paymentId}/invoice`, { body: values });
      notify(`Invoice ${saved.invoiceNumber} generated.`);
      router.push(`${BASE}/${saved.id}`);
    } catch (error) {
      setErrors(errorMessages(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-5">
      <dl aria-label="Payment" className="m-0 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4 dark:bg-slate-800/50">
        <div>
          <dt className="text-xs text-slate-500">Amount received</dt>
          <dd className="m-0 font-bold tabular-nums" data-testid="payment-amount">
            {rupees(draft.amount)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Paid on</dt>
          <dd className="m-0 font-semibold">{formatDay(draft.paymentDate)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Method</dt>
          <dd className="m-0 font-semibold">{SUBSCRIPTION_PAYMENT_METHOD_LABELS[draft.method]}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Reference</dt>
          <dd className="m-0 font-semibold">{draft.referenceNumber ?? '—'}</dd>
        </div>
      </dl>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <Field id="invoice-date" label="Invoice date" required>
          <input id="invoice-date" type="date" className={inputClass} value={values.invoiceDate} onChange={(e) => set('invoiceDate', e.target.value)} />
        </Field>
        <Field id="invoice-description" label="Description" required>
          <input id="invoice-description" className={inputClass} maxLength={300} value={values.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PartyFields prefix="issuer" title="From (CloudMyHotel)" value={values.issuer} onChange={(next) => set('issuer', next)} />
        <PartyFields prefix="bill-to" title="Bill to" value={values.billTo} onChange={(next) => set('billTo', next)} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="invoice-tax-mode" label="GST" hint="Included in the amount received.">
              <select id="invoice-tax-mode" className={inputClass} value={values.taxMode} onChange={(e) => set('taxMode', e.target.value as InvoiceTaxMode)}>
                {INVOICE_TAX_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {INVOICE_TAX_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </Field>
            {values.taxMode !== 'NONE' && (
              <Field id="invoice-tax-percent" label="GST rate (%)">
                <input id="invoice-tax-percent" inputMode="decimal" className={inputClass} value={values.taxPercent} onChange={(e) => set('taxPercent', e.target.value)} />
              </Field>
            )}
          </div>
          <Field id="invoice-notes" label="Notes" hint="Printed at the bottom, for example bank details.">
            <textarea id="invoice-notes" rows={3} maxLength={1000} className={inputClass} value={values.notes ?? ''} onChange={(e) => set('notes', e.target.value || null)} />
          </Field>
        </div>
        <dl aria-label="Invoice totals" className="m-0 flex flex-col gap-1.5 self-start rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
          <div className="flex justify-between">
            <dt>Amount before GST</dt>
            <dd className="m-0 tabular-nums" data-testid="invoice-form-subtotal">
              {rupees(totals.subtotal)}
            </dd>
          </div>
          {values.taxMode === 'CGST_SGST' && (
            <>
              <div className="flex justify-between">
                <dt>CGST ({half}%)</dt>
                <dd className="m-0 tabular-nums">{rupees(totals.cgst)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>SGST ({half}%)</dt>
                <dd className="m-0 tabular-nums">{rupees(totals.sgst)}</dd>
              </div>
            </>
          )}
          {values.taxMode === 'IGST' && (
            <div className="flex justify-between">
              <dt>IGST ({values.taxPercent}%)</dt>
              <dd className="m-0 tabular-nums">{rupees(totals.igst)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-200 pt-1.5 text-base font-extrabold dark:border-slate-700">
            <dt>Total</dt>
            <dd className="m-0 tabular-nums" data-testid="invoice-form-total">
              {rupees(totals.total)}
            </dd>
          </div>
        </dl>
      </div>
      <FormErrors messages={errors} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" busy={busy}>
          Generate invoice
        </Button>
      </div>
    </form>
  );
}

// Generate the invoice of a subscription payment (/super-admin/invoices/new?paymentId=…), opened from the Subscriptions
// list or a business's payment history.
export function PaymentInvoiceView() {
  const paymentId = useSearchParams().get('paymentId') ?? '';
  const draft = useApiQuery<PaymentInvoiceDraft>(paymentId ? `/super-admin/subscription-payments/${paymentId}/invoice-draft` : null);
  const data = draft.data;

  // Kept to a paper-like width, centred, not stretched across wide screens (owner request 2026-12-09).
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-4" data-testid="invoice-form-page">
      <Link href={data ? subscriptionHistoryHref(data.businessId) : '/super-admin/subscriptions'} className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 hover:text-brand-700">
        ← {data ? data.businessName : 'Subscriptions'}
      </Link>
      <PageTitle title={data ? `Invoice for ${data.businessName}` : 'Generate invoice'} />
      <div className="ui-card flex flex-col gap-4 p-5">
        {!paymentId ? (
          <p className="m-0 text-sm text-slate-500">Open Subscriptions and choose Generate invoice on a payment.</p>
        ) : draft.error && !data ? (
          <ErrorState error={draft.error} onRetry={draft.reload} />
        ) : !data ? (
          <LoadingState />
        ) : data.invoice ? (
          <p className="m-0 text-sm text-slate-600 dark:text-slate-300">
            Invoice{' '}
            <Link href={`${BASE}/${data.invoice.id}`} className="font-semibold text-brand-700 hover:underline">
              {data.invoice.invoiceNumber}
            </Link>{' '}
            was already generated for this payment. Cancel it first to generate a new one.
          </p>
        ) : (
          <PaymentInvoiceForm draft={data} />
        )}
      </div>
    </section>
  );
}

// ───────────── Detail (printable) ─────────────

// One party block of the printed invoice.
function PartyBlock({ title, party }: { title: string; party: InvoiceParty }) {
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</span>
      <span className="text-base font-bold text-slate-900 dark:text-white">{party.name}</span>
      {party.address && <span className="whitespace-pre-line text-slate-600 dark:text-slate-300">{party.address}</span>}
      {party.gstin && <span className="text-slate-600 dark:text-slate-300">GSTIN: {party.gstin}</span>}
      {party.phone && <span className="text-slate-600 dark:text-slate-300">Phone: {party.phone}</span>}
      {party.email && <span className="text-slate-600 dark:text-slate-300">Email: {party.email}</span>}
    </div>
  );
}

// The invoice page: printable, with its actions.
export function InvoiceDetailView() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const notify = useNotify();
  const { data: invoice, error, loading, reload } = useApiQuery<BusinessInvoice>(`${BASE}/${invoiceId}`);
  const [dialog, setDialog] = useState<'paid' | 'cancel' | null>(null);
  const [paidOn, setPaidOn] = useState(todayLocal());
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !invoice) return <LoadingState />;
  if (!invoice) return null;
  const totals = gstSplit(invoice.taxAmount, invoice.taxMode);
  // A payment's invoice can be cancelled (and generated again); an unpaid one too.
  const cancellable = invoice.status === 'ISSUED' || (invoice.status === 'PAID' && invoice.paymentId !== null);
  const half = (Number(invoice.taxPercent) / 2).toString();
  const percent = Number(invoice.taxPercent).toString();

  // A4-like width, centred (owner request 2026-12-09: "box strech on screen reduce right side box width").
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-4 print:max-w-none" data-testid="invoice-page">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={subscriptionHistoryHref(invoice.businessId)} className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 hover:text-brand-700">
          ← {invoice.businessName}
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => window.print()}>
            <Icon name="pdf" className="h-5 w-5" />
            Print / PDF
          </Button>
          {invoice.status === 'CANCELLED' && invoice.paymentId && (
            <Link href={`${BASE}/new?paymentId=${invoice.paymentId}`} className="no-underline">
              <Button>Generate again</Button>
            </Link>
          )}
          {cancellable && (
            <Button variant="danger" onClick={() => setDialog('cancel')}>
              Cancel invoice
            </Button>
          )}
          {invoice.status === 'ISSUED' && (
            <Button onClick={() => setDialog('paid')}>
              <Icon name="checkCircle" className="h-5 w-5" />
              Mark paid
            </Button>
          )}
        </div>
      </div>

      {invoice.status === 'PAID' && (
        <p role="note" className="m-0 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          Paid on {formatDay(invoice.paidOn!)}
          {invoice.paymentReference ? ` · Reference ${invoice.paymentReference}` : ''}.
        </p>
      )}
      {invoice.status === 'CANCELLED' && (
        <p role="note" className="m-0 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 print:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          Cancelled: {invoice.cancellationReason}
        </p>
      )}

      <article aria-label={`Invoice ${invoice.invoiceNumber}`} className="ui-card relative flex flex-col gap-6 p-6 sm:p-10 print:border-0 print:p-0 print:shadow-none">
        {invoice.status === 'CANCELLED' && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center text-7xl font-black uppercase tracking-widest text-red-500/15 sm:text-8xl">
            Cancelled
          </span>
        )}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-700">
          <PartyBlock title="From" party={invoice.issuer} />
          <div className="flex flex-col items-end gap-1 text-right">
            <h1 className="m-0 text-2xl font-black tracking-wide text-slate-900 dark:text-white">{invoice.taxMode === 'NONE' ? 'INVOICE' : 'TAX INVOICE'}</h1>
            <span className="text-sm font-semibold" data-testid="invoice-number">
              {invoice.invoiceNumber}
            </span>
            <span className="text-sm text-slate-600 dark:text-slate-300">Date: {formatDay(invoice.invoiceDate)}</span>
            {invoice.dueDate && <span className="text-sm text-slate-600 dark:text-slate-300">Due: {formatDay(invoice.dueDate)}</span>}
            <span className="mt-1 print:hidden">
              <InvoiceStatusBadge status={invoice.status} />
            </span>
          </div>
        </header>
        <PartyBlock title="Bill to" party={invoice.billTo} />
        <table className="w-full border-collapse text-sm" aria-label="Invoice lines">
          <thead>
            <tr className="border-b-2 border-slate-300 text-left text-xs uppercase tracking-wider text-slate-500 dark:border-slate-600">
              <th scope="col" className="py-2 pr-2">
                #
              </th>
              <th scope="col" className="py-2 pr-2">
                Description
              </th>
              <th scope="col" className="py-2 pr-2 text-right">
                Qty
              </th>
              <th scope="col" className="py-2 pr-2 text-right">
                Price
              </th>
              <th scope="col" className="py-2 text-right">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr key={index} className="border-b border-slate-100 dark:border-slate-800">
                <td className="py-2.5 pr-2 align-top text-slate-500">{index + 1}</td>
                <td className="py-2.5 pr-2 align-top">{line.description}</td>
                <td className="py-2.5 pr-2 text-right align-top tabular-nums">{Number(line.quantity).toString()}</td>
                <td className="py-2.5 pr-2 text-right align-top tabular-nums">{rupees(line.unitPrice)}</td>
                <td className="py-2.5 text-right align-top tabular-nums">{rupees(line.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <p className="m-0 max-w-md text-sm italic text-slate-600 dark:text-slate-300" data-testid="invoice-words">
            {rupeesInWords(invoice.total)}
          </p>
          <dl className="m-0 flex w-full max-w-xs flex-col gap-1.5 text-sm" aria-label="Totals">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd className="m-0 tabular-nums">{rupees(invoice.subtotal)}</dd>
            </div>
            {invoice.taxMode === 'CGST_SGST' && (
              <>
                <div className="flex justify-between">
                  <dt>CGST ({half}%)</dt>
                  <dd className="m-0 tabular-nums">{rupees(totals.cgst)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>SGST ({half}%)</dt>
                  <dd className="m-0 tabular-nums">{rupees(totals.sgst)}</dd>
                </div>
              </>
            )}
            {invoice.taxMode === 'IGST' && (
              <div className="flex justify-between">
                <dt>IGST ({percent}%)</dt>
                <dd className="m-0 tabular-nums">{rupees(invoice.taxAmount)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t-2 border-slate-300 pt-2 text-base font-extrabold dark:border-slate-600">
              <dt>Total</dt>
              <dd className="m-0 tabular-nums" data-testid="invoice-total">
                {rupees(invoice.total)}
              </dd>
            </div>
          </dl>
        </div>
        {invoice.notes && (
          <div className="border-t border-slate-200 pt-4 text-sm dark:border-slate-700">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Notes</span>
            <p className="m-0 mt-1 whitespace-pre-line text-slate-700 dark:text-slate-200">{invoice.notes}</p>
          </div>
        )}
        <p className="m-0 text-center text-xs text-slate-400">This is a computer-generated invoice.</p>
      </article>

      <ConfirmDialog
        open={dialog === 'paid'}
        title={`Mark ${invoice.invoiceNumber} paid?`}
        description={`Records that ${invoice.businessName} paid ${rupees(invoice.total)}. A paid invoice can no longer be edited or cancelled.`}
        confirmLabel="Mark paid"
        confirmDisabled={!paidOn}
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          await apiRequest('POST', `${BASE}/${invoice.id}/paid`, { body: { paidOn, paymentReference: reference.trim() || null } });
          notify(`Invoice ${invoice.invoiceNumber} marked paid.`);
          reload();
        }}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="invoice-paid-on" label="Paid on" required>
            <input id="invoice-paid-on" type="date" className={inputClass} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </Field>
          <Field id="invoice-reference" label="Reference">
            <input id="invoice-reference" className={inputClass} maxLength={120} placeholder="UPI / bank reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'cancel'}
        title={`Cancel ${invoice.invoiceNumber}?`}
        description={invoice.paymentId ? 'The invoice stays in the business’s payment history, marked cancelled, with its number. A new invoice can then be generated for the payment.' : 'The invoice stays, marked cancelled, with its number. It cannot be used again.'}
        confirmLabel="Cancel invoice"
        tone="danger"
        confirmDisabled={reason.trim().length < 3}
        onClose={() => {
          setDialog(null);
          setReason('');
        }}
        onConfirm={async () => {
          await apiRequest('POST', `${BASE}/${invoice.id}/cancel`, { body: { reason: reason.trim() } });
          notify(`Invoice ${invoice.invoiceNumber} cancelled.`);
          reload();
        }}
      >
        <Field id="invoice-cancel-reason" label="Reason (recorded in the audit log)" required>
          <textarea id="invoice-cancel-reason" rows={3} maxLength={500} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </section>
  );
}
