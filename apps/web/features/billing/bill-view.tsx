// Printable bill of one room (/bills/:billId, Phase 6.6): the hotel's details (no CloudMyHotel name), the bill and GRC numbers, the
// guest, room, and stay, the itemised lines (room nights, extra beds, additional charges, tax), subtotal, tax, total, the
// payments applied (reservation payments such as advances, payments at checkout, and later payments), what was paid, and
// the balance due. Reservation payments not yet applied to any room bill are shown as such, never twice. "Print" prints
// only the bill; "Record payment" (when allowed and a balance is due) records a later payment, which the server checks.
// Admins and Managers can also issue a credit note, refund a credit, and reverse a payment recorded by mistake (owner
// request 2026-12-02); credit notes and refunds are listed on the bill and printed with it.
'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { BOOKING_SOURCE_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type BillDetail, type BillLine, type PaymentMethod } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { businessLogoUrl } from '@/features/business/business-logo-form';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { SendBillOnWhatsApp } from './bill-whatsapp';
import { CreditNoteDialog, RefundDialog, ReversePaymentDialog, type RefundTarget, type ReverseTarget } from './refund-dialogs';
import { amountInWords } from '@/lib/amount-words';
import { cleanMoney } from '@/lib/money-input';

// Where an applied payment came from, in words.
const SOURCE_LABELS = { RESERVATION: 'Reservation payment', CHECKOUT: 'At checkout', LATER: 'After checkout' } as const;

// Money pattern, as on the server.
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// Loads the bill and renders it with the Print and Record payment actions.
export function BillView() {
  const { billId } = useParams<{ billId: string }>();
  const { info, can } = useBusinessSession();
  const allowed = can('billing.manage');
  const bill = useApiQuery<BillDetail>(info && allowed ? `/bills/${billId}` : null);
  const [paying, setPaying] = useState(false);
  const [crediting, setCrediting] = useState(false);
  const [refunding, setRefunding] = useState<RefundTarget | null>(null);
  const [reversing, setReversing] = useState<ReverseTarget | null>(null);
  // Right after a checkout (?checkedOut=1) the WhatsApp popup opens by itself (owner request 2026-11-24); closing it
  // drops the marker so a reload does not open it again.
  const router = useRouter();
  const [justCheckedOut, setJustCheckedOut] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the address once in the browser
    setJustCheckedOut(params.get('checkedOut') === '1');
  }, []);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to bills." />;
  if (bill.error) return <ErrorState error={bill.error} onRetry={bill.reload} />;
  if (!bill.data) return <LoadingState />;
  const b = bill.data;
  const money = (amount: string) => formatMoney(amount, b.currencyCode);
  const tz = b.property.timezone;
  const balanceDue = Number(b.balance) > 0;
  const refundDue = Number(b.refundDue) > 0;
  const credited = Number(b.credited) > 0;
  // Indian rupee bills show GST as CGST + SGST (+ IGST, always 0 for a hotel room); others one tax column.
  const gst = b.currencyCode === 'INR';
  const rows = invoiceRows(b);
  const num = (amount: string) => Number(amount).toLocaleString(gst ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Payments not reversed: advances (reservation payments) and those at or after checkout.
  const live = b.payments.filter((p) => !p.reversed);
  const advances = live.filter((p) => p.source === 'RESERVATION');
  const others = live.filter((p) => p.source !== 'RESERVATION');
  const advance = advances.reduce((total, p) => total + toCents(p.applied), 0);
  const paidLater = others.reduce((total, p) => total + toCents(p.applied), 0);
  const refunded = b.refunds.reduce((total, r) => total + toCents(r.amount), 0);

  return (
    <section className="flex flex-col gap-5">
      <div className="print-hide flex flex-wrap items-center gap-3">
        <Link href={`/reservations/${b.reservation.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
          <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
          {b.reservation.walkIn && b.grcNumber ? `GRC ${b.grcNumber}` : `Reservation ${b.reservation.reservationNumber}`}
        </Link>
        <div className="ml-auto flex flex-wrap gap-2">
          {b.allowed.recordPayment && (
            <Button variant="secondary" onClick={() => setPaying(true)}>
              <Icon name="plus" className="h-[18px] w-[18px]" />
              Record payment
            </Button>
          )}
          {b.allowed.creditNote && (
            <Button variant="secondary" onClick={() => setCrediting(true)}>
              <Icon name="file" className="h-[18px] w-[18px]" />
              Credit note
            </Button>
          )}
          {b.allowed.refund && (
            <Button variant="secondary" onClick={() => setRefunding({ url: `/bills/${b.id}/refunds`, title: `Refund on bill ${b.billNumber ?? ''}`, max: b.refundDue, currencyCode: b.currencyCode })}>
              <Icon name="payments" className="h-[18px] w-[18px]" />
              Refund
            </Button>
          )}
          {b.status === 'FINALIZED' && (
            <SendBillOnWhatsApp
              key={justCheckedOut ? 'after-checkout' : 'bill'}
              bill={b}
              initiallyOpen={justCheckedOut}
              onClose={() => {
                if (!justCheckedOut) return;
                setJustCheckedOut(false);
                router.replace(`/bills/${billId}`);
              }}
            />
          )}
          <Button onClick={() => printWithoutBrand(`${b.property.businessName} Bill ${b.billNumber ?? ''}`.trim())}>
            <Icon name="file" className="h-[18px] w-[18px]" />
            Print
          </Button>
        </div>
      </div>

      <div className="print-area">
        {/* The hotel's invoice template (owner request 2026-12-18, "use invoice template and logic with our invoice"): the
            hotel centred on top, INVOICE with the bill number and date, the GRC and guest on the left and the stay on the
            right, one row per line with its GST split into CGST and SGST, then Grand Total, Less Advance, Net Pay, and the
            invoice value in figures and in words. A hotel room is supplied where the hotel is, so GST is always CGST + SGST
            (half the rate each) and IGST stays 0. */}
        <article aria-label={`Bill ${b.billNumber ?? ''}`} data-invoice="" className="grc-card ui-card p-6 text-sm text-slate-800 dark:text-slate-100">
          <header className="flex flex-col items-center gap-1 text-center">
            {/* The business logo from Settings (owner request 2026-12-18). */}
            {b.property.logoUpdatedAt && (
              // eslint-disable-next-line @next/next/no-img-element -- a private image served by the API
              <img src={businessLogoUrl(b.property.logoUpdatedAt)} alt={`${b.property.businessName} logo`} className="mb-1 max-h-20 max-w-60 object-contain" data-testid="bill-logo" />
            )}
            <p className="m-0 text-2xl font-black">{b.property.businessName}</p>
            {b.property.locationName !== b.property.businessName && <p className="m-0 font-semibold">{b.property.locationName}</p>}
            {/* The location's tax number (owner request 2026-11-24): "GSTIN" for Indian rupee locations. */}
            {b.property.taxNumber && (
              <p className="m-0" data-testid="bill-tax-number">
                {gst ? 'GSTIN' : 'Tax No.'}: <span className="font-semibold">{b.property.taxNumber}</span>
              </p>
            )}
            {b.property.address && <p className="m-0">{b.property.address}</p>}
            {b.property.phone && <p className="m-0">Mob: {b.property.phone}</p>}
            {b.property.email && <p className="m-0">Email: {b.property.email}</p>}
            <h1 className="m-0 mt-3 text-base font-black tracking-wide">INVOICE</h1>
          </header>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-slate-400 pb-2 font-bold">
            <p className="m-0">
              Bill No: <span data-testid="bill-number">{b.billNumber}</span>
            </p>
            <div className="print-hide">
              <StatusBadge status={balanceDue || refundDue ? 'UNPAID' : 'PAID'} label={balanceDue ? 'Balance due' : refundDue ? 'Refund due' : 'Paid'} />
            </div>
            <p className="m-0">Date: {b.finalizedAt ? formatDateTimeIn(b.finalizedAt, tz) : '—'}</p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
            <dl className="m-0 flex flex-col gap-2">
              <Pair label="GRC No.">{b.grcNumber ?? '—'}</Pair>
              <Pair label="To">{b.guest.fullName}</Pair>
              <Pair label="Address">{b.guest.address ?? '—'}</Pair>
              <Pair label="State">{b.guest.state ?? '—'}</Pair>
              <Pair label="GST No">{b.guest.gstin ?? '—'}</Pair>
              {/* The guest's company, only when recorded (owner request 2026-12-21). */}
              {b.guest.companyName && <Pair label="Company">{b.guest.companyName}</Pair>}
              {b.guest.companyAddress && <Pair label="Company Address">{b.guest.companyAddress}</Pair>}
            </dl>
            <dl className="m-0 flex flex-col gap-2">
              <Pair label="Check In">{formatDateTimeIn(b.stay.checkedInAt, tz)}</Pair>
              <Pair label="Check Out">{b.stay.checkedOutAt ? formatDateTimeIn(b.stay.checkedOutAt, tz) : '—'}</Pair>
              <Pair label="Mobile No.">{b.guest.phone ?? '—'}</Pair>
              <Pair label="Booked By">
                {/* (owner request 2026-11-29: a check-in is known by its GRC number; the booking number is kept for reservations only) */}
                {b.reservation.walkIn ? 'Walk-in' : `${b.reservation.source ? `${BOOKING_SOURCE_LABELS[b.reservation.source]} · ` : ''}${b.reservation.reservationNumber}`}
                {b.reservation.roomCount > 1 ? ` · ${b.reservation.roomCount} rooms` : ''}
              </Pair>
              <Pair label="Payment Mode">{paymentModes(live) || '—'}</Pair>
            </dl>
          </div>

          <div className="mt-5 overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-xs" aria-label="Bill lines">
              <thead>
                <tr className="text-left">
                  <Th>Room No</Th>
                  <Th>Particulars</Th>
                  <Th right>Days / Qty</Th>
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
                {rows.map((row, index) => (
                  <tr key={`${row.line.type}-${index}`}>
                    <Td>{row.line.type === 'ROOM' || row.line.type === 'EXTRA_BED' ? b.room.roomNumber : ''}</Td>
                    <Td>{row.line.description}</Td>
                    <Td right>{Number(row.line.quantity)}</Td>
                    <Td right>{num(row.line.unitAmount)}</Td>
                    <Td right>{num(row.line.amount)}</Td>
                    {gst ? (
                      <>
                        <Td right>{pct(row.rate / 2)}</Td>
                        <Td right>{num(cents(row.cgst))}</Td>
                        <Td right>{pct(row.rate / 2)}</Td>
                        <Td right>{num(cents(row.sgst))}</Td>
                        <Td right />
                        <Td right>0</Td>
                      </>
                    ) : (
                      <>
                        <Td right>{pct(row.rate)}</Td>
                        <Td right>{num(cents(row.cgst + row.sgst))}</Td>
                      </>
                    )}
                    <Td right>{num(cents(row.amount + row.cgst + row.sgst))}</Td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <Td />
                  <Td>Total</Td>
                  <Td right />
                  <Td right />
                  <Td right>{num(b.subtotal)}</Td>
                  {gst ? (
                    <>
                      <Td right />
                      <Td right>{num(cents(sum(rows, 'cgst')))}</Td>
                      <Td right />
                      <Td right>{num(cents(sum(rows, 'sgst')))}</Td>
                      <Td right />
                      <Td right>0</Td>
                    </>
                  ) : (
                    <>
                      <Td right />
                      <Td right>{num(b.tax)}</Td>
                    </>
                  )}
                  <Td right>{num(b.total)}</Td>
                </tr>
              </tbody>
            </table>
          </div>
          {/* A bill without GST (owner request 2026-11-29) has a 0% rate. */}
          <p className="m-0 mt-1 text-xs text-slate-500">
            {Number(b.taxRatePercent) === 0 ? 'GST: not charged' : gst ? `GST ${Number(b.taxRatePercent)}% = CGST ${Number(b.taxRatePercent) / 2}% + SGST ${Number(b.taxRatePercent) / 2}%` : `Tax (${Number(b.taxRatePercent)}%)`}
          </p>

          <dl className="m-0 mt-4 border border-slate-400 dark:border-slate-600" aria-label="Invoice totals">
            <Total label="Grand Total">{money(b.total)}</Total>
            {credited && (
              <>
                <Total label="Less Credit notes">{money(b.credited)}</Total>
                <Total label="Net Total" strong>
                  {money(b.netTotal)}
                </Total>
              </>
            )}
            {advance > 0 && <Total label={`Less Advance (${paymentModes(advances)})`}>{money(cents(advance))}</Total>}
            {paidLater > 0 && <Total label={`Less Paid (${paymentModes(others)})`}>{money(cents(paidLater))}</Total>}
            {refunded > 0 && <Total label="Add Refunded">{money(cents(refunded))}</Total>}
            <Total label="Net Pay" strong>
              {money(b.balance)}
            </Total>
            {refundDue && (
              <Total label="Refund due" strong>
                {money(b.refundDue)}
              </Total>
            )}
            <Total label="Total Invoice Value (in figure)" left>
              {money(b.total)}
            </Total>
            <Total label="Total Invoice Value (in words)" left>
              <span data-testid="bill-amount-words">{amountInWords(b.total, b.currencyCode)}</span>
            </Total>
          </dl>

          {b.creditNotes.length > 0 && (
            <section className="mt-5" aria-label="Credit notes">
              <h2 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Credit notes</h2>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {b.creditNotes.map((note) => (
                  <li key={note.id} className="flex justify-between gap-3">
                    <span>
                      <span className="font-semibold">{note.creditNoteNumber}</span> · {formatDateTimeIn(note.createdAt, tz)} · {note.reason}
                      {Number(note.taxAmount) > 0 ? <span className="text-slate-500"> (taxable {money(note.taxableAmount)} + tax {money(note.taxAmount)})</span> : null}
                      <span className="text-slate-500"> · {note.createdBy}</span>
                    </span>
                    <span className="tabular-nums">−{money(note.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {b.refunds.length > 0 && (
            <section className="mt-5" aria-label="Refunds">
              <h2 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Refunds</h2>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {b.refunds.map((refund) => (
                  <li key={refund.id} className="flex justify-between gap-3">
                    <span>
                      {PAYMENT_METHOD_LABELS[refund.method]} · {formatDateTimeIn(refund.refundedAt, tz)}
                      {refund.reference ? ` · ${refund.reference}` : ''}
                      {refund.reason ? ` · ${refund.reason}` : ''}
                      <span className="text-slate-500"> · {refund.refundedBy}</span>
                    </span>
                    <span className="tabular-nums">−{money(refund.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-5">
            <h2 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Payments applied</h2>
            {b.payments.length === 0 ? (
              <p className="m-0 text-slate-500">No payment applied to this bill.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {b.payments.map((payment) => (
                  <li key={payment.paymentId} className="flex items-center justify-between gap-3" data-testid="bill-payment">
                    <span className={payment.reversed ? 'text-slate-400 line-through' : ''}>
                      {PAYMENT_METHOD_LABELS[payment.method]} · {SOURCE_LABELS[payment.source]} · {formatDateTimeIn(payment.receivedAt, tz)}
                      {payment.reference ? ` · ${payment.reference}` : ''}
                      {payment.applied !== payment.amount ? <span className="text-slate-500"> (part of {money(payment.amount)})</span> : null}
                    </span>
                    {payment.reversed && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">Reversed</span>}
                    {b.allowed.reversePayment && !payment.reversed && (
                      <button
                        type="button"
                        className="print-hide ml-auto rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                        aria-label={`Reverse payment ${PAYMENT_METHOD_LABELS[payment.method]} ${money(payment.amount)}`}
                        onClick={() => setReversing({ paymentId: payment.paymentId, label: `${PAYMENT_METHOD_LABELS[payment.method]} payment, ${SOURCE_LABELS[payment.source].toLowerCase()}`, amount: payment.amount, currencyCode: b.currencyCode })}
                      >
                        Reverse
                      </button>
                    )}
                    <span className={`tabular-nums ${payment.reversed ? 'text-slate-400 line-through' : ''}`}>{money(payment.applied)}</span>
                  </li>
                ))}
              </ul>
            )}
            {Number(b.reservationUnallocated) > 0 && (
              <p className="m-0 mt-2 text-xs text-slate-500">
                Reservation payments not applied to any room bill yet: {money(b.reservationUnallocated)} (for the reservation’s other rooms, or a credit to settle).
              </p>
            )}
            <p className="m-0 mt-3 text-xs text-slate-500">Card, UPI, and bank transfer payments are recorded as reported by the front desk.</p>
          </section>

          <footer className="mt-12 flex justify-between gap-8">
            <div>Guest Signature</div>
            <div className="text-right">
              Receptionist Signature
              {b.finalizedBy && <p className="m-0 mt-1 text-xs text-slate-500">{b.finalizedBy}</p>}
            </div>
          </footer>
        </article>
      </div>

      <BillPaymentDialog bill={paying ? b : null} onClose={() => setPaying(false)} onDone={() => bill.reload()} />
      <CreditNoteDialog bill={crediting ? b : null} onClose={() => setCrediting(false)} onDone={() => bill.reload()} />
      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={() => bill.reload()} />
      <ReversePaymentDialog target={reversing} onClose={() => setReversing(null)} onDone={() => bill.reload()} />
    </section>
  );
}

// Prints the bill under the hotel's own title (owner request 2026-12-18: no CloudMyHotel name on the bill; the title is
// also the suggested file name when saving as PDF), then puts the tab title back.
function printWithoutBrand(title: string) {
  const before = document.title;
  document.title = title;
  window.print();
  document.title = before;
}

// Popup for a payment received after checkout (never more than the balance; the server checks again).
function BillPaymentDialog({ bill, onClose, onDone }: { bill: BillDetail | null; onClose: () => void; onDone: () => void }) {
  const uid = useId();
  const notify = useNotify();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    if (bill) setAmount(bill.balance);
  }, [bill]);
  return (
    <ConfirmDialog
      open={bill !== null}
      title={`Record payment on bill ${bill?.billNumber ?? ''}`}
      description={bill ? `Balance due: ${formatMoney(bill.balance, bill.currencyCode)}.` : ''}
      confirmLabel="Record payment"
      onClose={onClose}
      onConfirm={async () => {
        if (!MONEY.test(amount) || Number(amount) <= 0) throw new FormValidationError(['Enter an amount more than 0.']);
        if (Number(amount) > Number(bill!.balance)) throw new FormValidationError(['The amount is more than the balance due.']);
        await apiRequest<BillDetail>('POST', `/bills/${bill!.id}/payments`, { body: { amount, method, ...(reference.trim() ? { reference: reference.trim() } : {}) } });
        notify('Payment recorded.');
        onDone();
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field id={`${uid}-amount`} label={`Amount (${bill?.currencyCode ?? ''})`}>
          <input id={`${uid}-amount`} inputMode="decimal" className={inputClass} value={amount} onChange={(e) => setAmount(cleanMoney(e.target.value))} />
        </Field>
        <Field id={`${uid}-method`} label="Method">
          <select id={`${uid}-method`} className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${uid}-reference`} label="Reference">
          <input id={`${uid}-reference`} maxLength={100} className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
    </ConfirmDialog>
  );
}

// One invoice row: a bill line (never the tax line) with its GST in paise, split into CGST and SGST.
interface InvoiceRow {
  line: BillLine;
  rate: number;
  amount: number;
  cgst: number;
  sgst: number;
}

// A decimal string in cents (paise), and back.
function toCents(amount: string): number {
  return Math.round(Number(amount) * 100);
}
function cents(value: number): string {
  return (value / 100).toFixed(2);
}

// The total of one column of the rows, in cents.
function sum(rows: InvoiceRow[], key: 'cgst' | 'sgst'): number {
  return rows.reduce((total, row) => total + row[key], 0);
}

// A GST rate such as "6%" (0 when none).
function pct(rate: number): string {
  return rate ? `${rate}%` : '0';
}

// The payment methods, in words, e.g. "UPI, Cash".
function paymentModes(payments: BillDetail['payments']): string {
  return [...new Set(payments.map((p) => PAYMENT_METHOD_LABELS[p.method]))].join(', ');
}

// The bill's lines as invoice rows. The bill's tax is worked out once on the taxable total, so each taxable line gets its
// share at the bill's rate and any paise left over from rounding go to the largest line: the rows always add up to the
// bill's tax and total.
function invoiceRows(b: BillDetail): InvoiceRow[] {
  const rate = Number(b.taxRatePercent);
  const rows: InvoiceRow[] = b.lines
    .filter((line) => line.type !== 'TAX')
    .map((line) => {
      const amount = toCents(line.amount);
      const taxable = rate > 0 && line.taxable !== false;
      const tax = taxable ? Math.round((amount * rate) / 100) : 0;
      const sgst = Math.floor(tax / 2);
      return { line, rate: taxable ? rate : 0, amount, cgst: tax - sgst, sgst };
    });
  const diff = toCents(b.tax) - rows.reduce((total, row) => total + row.cgst + row.sgst, 0);
  const largest = rows.filter((row) => row.rate > 0).sort((x, y) => y.amount - x.amount)[0];
  if (diff !== 0 && largest) {
    const tax = largest.cgst + largest.sgst + diff;
    largest.sgst = Math.floor(tax / 2);
    largest.cgst = tax - largest.sgst;
  }
  return rows;
}

// One label/value pair of the invoice's guest and stay details.
function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-28 shrink-0">{label}</dt>
      <dd className="m-0 min-w-0 break-words font-bold">{children}</dd>
    </div>
  );
}

// A header cell and a cell of the invoice table (bordered, as on the hotel's template).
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
