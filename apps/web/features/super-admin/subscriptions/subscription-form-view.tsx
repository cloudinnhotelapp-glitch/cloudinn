// Add or renew a business's subscription (/super-admin/subscriptions/:businessId/new, owner request 2026-12-04): the
// business details (filled in), the payment received, the receipt (required, owner request 2026-12-07), and the subscription period. "Save and
// Activate Subscription" stores the payment and the subscription together; a renewal starts the day after the current
// subscription ends, so no paid day is lost. A Yearly plan runs for 1 to 10 whole years (owner request 2026-12-11:
// "flexible customer subscriptions for 1 year or more"), and a renewal starts from the previous subscription's plan, term,
// currency, and amount, which can all be changed.
'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_MAX_YEARS,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PERSON_MAX,
  SUBSCRIPTION_PLAN_LABELS,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_RECEIPT_MAX_BYTES,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUSES,
  subscriptionPlanEndDate,
  subscriptionPlanLabel,
  type BusinessSubscriptionDetail,
  type CreateSubscriptionRequest,
  type CreateSubscriptionResult,
  type SubscriptionCurrency,
  type SubscriptionPaymentMethod,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Panel } from '@/components/ui/summary-card';
import { SubscriptionReferralNotice } from '@/features/super-admin/referrals/subscription-referral-notice';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { formatDay } from '@/features/reservations/reservation-format';

// Field values of the form.
interface FormState {
  amount: string;
  currency: SubscriptionCurrency;
  paymentDate: string;
  method: SubscriptionPaymentMethod;
  referenceNumber: string;
  notes: string;
  /** Who received the payment and who added the subscription (owner request 2026-12-04); empty until chosen. */
  receivedBy: string;
  plan: SubscriptionPlan;
  /** Whole years of a Yearly plan, as the select's value. */
  years: string;
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  addedBy: string;
}

/** The choices of the Number of Years select: 1 to SUBSCRIPTION_MAX_YEARS. */
export const YEAR_CHOICES = Array.from({ length: SUBSCRIPTION_MAX_YEARS }, (_, i) => String(i + 1));

/** "1 year", "3 years". */
export function yearsText(years: string | number): string {
  return Number(years) === 1 ? '1 year' : `${years} years`;
}

/**
 * What a renewal starts from: the latest subscription's plan and term, and its latest payment that was not refunded
 * (currency and amount). A first subscription starts from a monthly plan with no amount.
 */
function renewalDefaults(detail: BusinessSubscriptionDetail): { plan: SubscriptionPlan; years: number; currency: SubscriptionCurrency; amount: string } {
  const latest = [...detail.subscriptions].sort((a, b) => b.endDate.localeCompare(a.endDate) || b.createdAt.localeCompare(a.createdAt))[0];
  if (!latest) return { plan: 'MONTHLY', years: 1, currency: 'INR', amount: '' };
  const payment = detail.payments.filter((p) => p.subscriptionId === latest.id && !p.refundedAt).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0];
  return { plan: latest.plan, years: latest.termYears ?? 1, currency: payment?.currency ?? 'INR', amount: payment?.amount ?? '' };
}

// Checks the form before sending; returns a message per field.
function validate(form: FormState, receipt: File | null): Partial<Record<keyof FormState | 'receipt', string>> {
  const problems: Partial<Record<keyof FormState | 'receipt', string>> = {};
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(form.amount.trim()) || Number(form.amount) <= 0) problems.amount = 'Enter an amount greater than zero, with at most two decimals.';
  if (form.receivedBy.trim().length < 2) problems.receivedBy = 'Enter who received the payment.';
  if (form.addedBy.trim().length < 2) problems.addedBy = 'Enter who is adding this subscription.';
  if (!form.paymentDate) problems.paymentDate = 'Choose the payment date.';
  if (!form.startDate) problems.startDate = 'Choose the start date.';
  if (!form.endDate) problems.endDate = 'Choose the end date.';
  else if (form.startDate && form.endDate < form.startDate) problems.endDate = 'The end date must be on or after the start date.';
  // The receipt is required (owner request 2026-12-07 "payment recipt upload mandatory"): JPG, PNG, or PDF, up to 5 MB.
  if (!receipt) problems.receipt = 'Upload the payment receipt (JPG, PNG, or PDF).';
  else if (!/\.(jpe?g|png|pdf)$/i.test(receipt.name)) problems.receipt = 'The receipt must be a JPG, PNG, or PDF file.';
  else if (receipt.size > SUBSCRIPTION_RECEIPT_MAX_BYTES) problems.receipt = 'The receipt is larger than 5 MB.';
  return problems;
}

// Loads the business and shows the form.
export function SubscriptionFormView() {
  const { businessId } = useParams<{ businessId: string }>();
  const { data, error, loading, reload } = useApiQuery<BusinessSubscriptionDetail>(`/super-admin/subscriptions/businesses/${businessId}`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  return <SubscriptionForm detail={data} />;
}

// The form itself, prefilled from the business's history.
function SubscriptionForm({ detail }: { detail: BusinessSubscriptionDetail }) {
  const router = useRouter();
  const notify = useNotify();
  const { business } = detail;
  const renewal = detail.subscriptions.length > 0;
  const [form, setForm] = useState<FormState>(() => {
    const from = renewalDefaults(detail);
    return {
    amount: from.amount,
    currency: from.currency,
    paymentDate: detail.today,
    method: 'BANK_TRANSFER',
    referenceNumber: '',
    notes: '',
    receivedBy: '',
    plan: from.plan,
    years: String(from.years),
    startDate: detail.suggestedStartDate,
    endDate: subscriptionPlanEndDate(from.plan, detail.suggestedStartDate, from.years) ?? '',
    status: 'ACTIVE',
    addedBy: '',
    };
  });
  const [receipt, setReceipt] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ReturnType<typeof validate>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);
  useEffect(() => firstInput.current?.focus(), []);

  // Changes one field; a fixed plan keeps the end date in step with the start date and the number of years.
  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'plan' || key === 'startDate' || key === 'years') next.endDate = subscriptionPlanEndDate(next.plan, next.startDate, Number(next.years)) ?? next.endDate;
      return next;
    });
  }

  // Saves the payment and subscription, then uploads the receipt and opens the business's history. If the upload fails,
  // the history offers "Upload receipt" for that payment.
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems = validate(form, receipt);
    setFieldErrors(problems);
    setErrors([]);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    const body: CreateSubscriptionRequest = {
      payment: { amount: form.amount.trim(), currency: form.currency, paymentDate: form.paymentDate, method: form.method, referenceNumber: form.referenceNumber.trim() || null, notes: form.notes.trim() || null, receivedBy: form.receivedBy.trim() },
      subscription: { plan: form.plan, termYears: form.plan === 'YEARLY' ? Number(form.years) : null, startDate: form.startDate, endDate: form.endDate, status: form.status, addedBy: form.addedBy.trim() },
    };
    try {
      const result = await apiRequest<CreateSubscriptionResult>('POST', `/super-admin/subscriptions/businesses/${business.id}`, { body });
      if (receipt) {
        const upload = new FormData();
        upload.append('file', receipt);
        try {
          await apiUpload(`/super-admin/subscriptions/payments/${result.paymentId}/receipt`, upload);
        } catch (uploadError) {
          notify(`The subscription was saved, but the receipt could not be uploaded: ${errorMessages(uploadError)[0] ?? 'please try again.'} Use "Upload receipt" in the payment history.`, 'warning');
        }
      }
      notify(form.status === 'ACTIVE' ? 'Payment saved and subscription activated.' : 'Payment and subscription saved.');
      router.push(`/super-admin/subscriptions/${business.id}`);
    } catch (caught) {
      setErrors(errorMessages(caught));
      setBusy(false);
    }
  }

  // A name typed in (owner request 2026-12-08: "Payment Received By and Subscription Added By change to text box").
  const person = (id: 'receivedBy' | 'addedBy', label: string) => (
    <Field id={id} label={label} required error={fieldErrors[id]}>
      <input id={id} className={inputClass} maxLength={SUBSCRIPTION_PERSON_MAX} autoComplete="name" placeholder="Enter name" value={form[id]} onChange={(e) => update(id, e.target.value)} aria-invalid={fieldErrors[id] ? true : undefined} />
    </Field>
  );

  const select = (id: keyof FormState, label: string, options: readonly string[], labels?: Record<string, string>, placeholder?: string) => (
    <Field id={id} label={label} required error={fieldErrors[id]}>
      <select id={id} className={inputClass} value={form[id]} onChange={(e) => update(id, e.target.value as never)} aria-invalid={fieldErrors[id] ? true : undefined}>
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option} value={option}>
            {labels?.[option] ?? option}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">{renewal ? 'Renew Subscription' : 'Add Subscription'}</h1>
        <Link href={`/super-admin/subscriptions/${business.id}`} className="text-sm font-medium text-brand-700 hover:underline">
          Back to history
        </Link>
      </div>
      <FormErrors messages={errors} />

      <Panel title="Business Details" icon="building">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="business-name" label="Business Name">
            <input id="business-name" className={inputClass} value={business.name} readOnly />
          </Field>
          <Field id="business-id" label="Business ID">
            <input id="business-id" className={`${inputClass} font-mono text-xs`} value={business.id} readOnly />
          </Field>
          <Field id="contact-person" label="Contact Person">
            <input id="contact-person" className={inputClass} value={business.contactPerson ?? '—'} readOnly />
          </Field>
          <Field id="contact-email" label="Email Address">
            <input id="contact-email" className={inputClass} value={business.contactEmail ?? '—'} readOnly />
          </Field>
        </div>
      </Panel>

      <SubscriptionReferralNotice businessId={business.id} firstPayment={!renewal} />

      <Panel title="Payment Details" icon="payments">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Field id="amount" label="Payment Amount" required error={fieldErrors.amount}>
            <input
              id="amount"
              ref={firstInput}
              inputMode="decimal"
              className={inputClass}
              value={form.amount}
              onChange={(e) => update('amount', e.target.value)}
              aria-invalid={fieldErrors.amount ? true : undefined}
              aria-describedby={fieldErrors.amount ? 'amount-error' : undefined}
            />
          </Field>
          {select('currency', 'Currency', SUBSCRIPTION_CURRENCIES)}
          <Field id="paymentDate" label="Payment Date" required error={fieldErrors.paymentDate}>
            <input id="paymentDate" type="date" className={inputClass} value={form.paymentDate} onChange={(e) => update('paymentDate', e.target.value)} />
          </Field>
          {select('method', 'Payment Method', SUBSCRIPTION_PAYMENT_METHODS, SUBSCRIPTION_PAYMENT_METHOD_LABELS)}
          {person('receivedBy', 'Payment Received By')}
          <Field id="referenceNumber" label="Transaction Reference Number">
            <input id="referenceNumber" className={inputClass} maxLength={120} value={form.referenceNumber} onChange={(e) => update('referenceNumber', e.target.value)} />
          </Field>
          <Field id="receipt" label="Upload Payment Receipt" required hint="JPG, PNG, or PDF, up to 5 MB." error={fieldErrors.receipt}>
            <input id="receipt" type="file" required aria-invalid={fieldErrors.receipt ? true : undefined} accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className={`${inputClass} py-1.5`} onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
          </Field>
          <div className="sm:col-span-2 xl:col-span-3">
            <Field id="notes" label="Payment Notes">
              <textarea id="notes" rows={3} maxLength={1000} className={inputClass} value={form.notes} onChange={(e) => update('notes', e.target.value)} />
            </Field>
          </div>
        </div>
      </Panel>

      <Panel title="Subscription Details" icon="calendar">
        {renewal && detail.suggestedStartDate !== detail.today && (
          <p className="m-0 mb-4 text-sm text-slate-600 dark:text-slate-300">
            The current subscription runs until {formatDay(detail.subscriptions.map((s) => s.endDate).sort().pop()!)}; the renewal starts on {formatDay(detail.suggestedStartDate)} so no paid day is lost.
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {select('plan', 'Subscription Plan', SUBSCRIPTION_PLANS, SUBSCRIPTION_PLAN_LABELS)}
          {form.plan === 'YEARLY' && (
            <Field id="years" label="Number of Years" required hint={`1 to ${SUBSCRIPTION_MAX_YEARS} years.`}>
              <select id="years" className={inputClass} value={form.years} onChange={(e) => update('years', e.target.value)}>
                {YEAR_CHOICES.map((years) => (
                  <option key={years} value={years}>
                    {yearsText(years)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field id="startDate" label="Subscription Start Date" required error={fieldErrors.startDate}>
            <input id="startDate" type="date" className={inputClass} value={form.startDate} onChange={(e) => update('startDate', e.target.value)} />
          </Field>
          <Field id="endDate" label="Subscription End Date" required error={fieldErrors.endDate} hint={form.plan === 'CUSTOM' ? undefined : 'Set by the plan; change it if needed.'}>
            <input id="endDate" type="date" className={inputClass} value={form.endDate} onChange={(e) => update('endDate', e.target.value)} aria-invalid={fieldErrors.endDate ? true : undefined} />
          </Field>
          {select('status', 'Subscription Status', SUBSCRIPTION_STATUSES, SUBSCRIPTION_STATUS_LABELS)}
          {person('addedBy', 'Subscription Added By')}
        </div>
        <p className="m-0 mt-3 text-sm text-slate-600 dark:text-slate-300" data-testid="subscription-term">
          {subscriptionPlanLabel(form.plan, form.plan === 'YEARLY' ? Number(form.years) : null)}
          {form.startDate && form.endDate && form.endDate >= form.startDate ? `: ${formatDay(form.startDate)} to ${formatDay(form.endDate)}` : ''}
        </p>
      </Panel>

      <div className="flex flex-wrap justify-end gap-2">
        <Link href={`/super-admin/subscriptions/${business.id}`} className="inline-flex items-center rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
          Cancel
        </Link>
        <Button type="submit" busy={busy}>
          {busy ? 'Saving…' : 'Save and Activate Subscription'}
        </Button>
      </div>
    </form>
  );
}
