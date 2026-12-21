// One business's subscriptions (/super-admin/subscriptions/:businessId, owner request 2026-12-04): its details, where it
// stands today, Add or Renew, every subscription (with Edit, Suspend, and Reactivate) and every payment with its receipt.
// Edit (owner request 2026-12-06) changes a subscription's plan and dates; "?edit=current" opens it for the current one.
'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  API_BASE_PATH,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_RECEIPT_MAX_BYTES,
  SUBSCRIPTION_STATUS_LABELS,
  subscriptionPlanEndDate,
  subscriptionPlanLabel,
  type BusinessSubscriptionDetail,
  type SubscriptionPlan,
  type SubscriptionView,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel } from '@/components/ui/summary-card';
import { DocumentUpload } from '@/features/documents/document-upload';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, FormValidationError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { LocationSubscriptionsPanel } from '@/features/super-admin/resellers/reseller-management-views';
import { formatDay } from '@/features/reservations/reservation-format';
import { formatAmounts, formatMoney, stateBadge } from './subscription-format';
import { YEAR_CHOICES, yearsText } from './subscription-form-view';

// The subscription being edited, with the form's values.
type Editing = { subscription: SubscriptionView; plan: SubscriptionPlan; years: string; startDate: string; endDate: string } | null;

// The edit form with one field changed; a fixed plan keeps the end date in step with the plan, the years, and the start.
function editWith(editing: NonNullable<Editing>, change: Partial<Omit<NonNullable<Editing>, 'subscription'>>): NonNullable<Editing> {
  const next = { ...editing, ...change };
  if (change.plan !== undefined || change.years !== undefined || change.startDate !== undefined) next.endDate = subscriptionPlanEndDate(next.plan, next.startDate, Number(next.years)) ?? next.endDate;
  return next;
}

// The action waiting for confirmation.
type Pending = { kind: 'suspend' | 'reactivate'; subscription: SubscriptionView } | null;

// "Upload receipt" for a payment without one (owner request 2026-12-07: the receipt is required; a failed upload when
// adding, or an older payment, is completed here). The server accepts JPG, PNG, or PDF up to 5 MB, once per payment.
// It opens a popup with the upload box used for every document (owner request 2026-12-21).
function UploadReceiptDialog({ paymentId, onClose, onUploaded }: { paymentId: string | null; onClose: () => void; onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  // Checks the file and uploads it.
  async function upload() {
    if (!file) throw new FormValidationError(['Choose the receipt file.']);
    if (!/\.(jpe?g|png|pdf)$/i.test(file.name)) throw new FormValidationError(['The receipt file must be a JPG, PNG, or PDF file.']);
    if (file.size > SUBSCRIPTION_RECEIPT_MAX_BYTES) throw new FormValidationError(['The receipt file is larger than 5 MB.']);
    const form = new FormData();
    form.append('file', file);
    await apiUpload(`/super-admin/subscriptions/payments/${paymentId}/receipt`, form);
    setFile(null);
    onUploaded();
  }
  return (
    <ConfirmDialog
      open={paymentId !== null}
      title="Upload receipt"
      confirmLabel="Upload"
      onConfirm={upload}
      onClose={() => {
        setFile(null);
        onClose();
      }}
    >
      <DocumentUpload id="late-receipt" label="Receipt file" required name="receipt" active={paymentId !== null} hint="JPG, PNG, or PDF, up to 5 MB." files={[file]} onChange={([next]) => setFile(next ?? null)} />
    </ConfirmDialog>
  );
}

// Loads and shows the business's subscription page.
export function SubscriptionDetailView() {
  const { businessId } = useParams<{ businessId: string }>();
  const notify = useNotify();
  const { data, error, loading, reload } = useApiQuery<BusinessSubscriptionDetail>(`/super-admin/subscriptions/businesses/${businessId}`);
  const [pending, setPending] = useState<Pending>(null);
  // The payment whose missing receipt is being uploaded.
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [editState, setEditState] = useState<Editing>(null);
  // Whether the edit form asked for by the list's "Edit subscription" (?edit=current) was already opened or closed.
  const [autoEditDone, setAutoEditDone] = useState(false);
  // Marking a payment refunded (owner request 2026-12-07): cancels or reverses the reseller commission it earned.
  const [refunding, setRefunding] = useState<{ id: string; label: string } | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const router = useRouter();
  const wantsEdit = useSearchParams().get('edit') === 'current';

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;

  const badge = stateBadge(data.state);
  const { business } = data;
  const current = data.subscriptions.find((s) => s.id === data.currentSubscriptionId) ?? data.subscriptions[0];
  const editing: Editing =
    editState ?? (wantsEdit && !autoEditDone && current ? { subscription: current, plan: current.plan, years: String(current.termYears ?? 1), startDate: current.startDate, endDate: current.endDate } : null);

  // Opens, changes, or closes the edit form (the first change also drops "?edit=current" from the address).
  function setEditing(next: Editing) {
    setEditState(next);
    if (wantsEdit && !autoEditDone) {
      setAutoEditDone(true);
      router.replace(`/super-admin/subscriptions/${businessId}`);
    }
  }

  // Saves the edited plan and dates and shows the updated page.
  async function saveEdit() {
    if (!editing) return;
    await apiRequest<BusinessSubscriptionDetail>('PATCH', `/super-admin/subscriptions/${editing.subscription.id}`, {
      body: { plan: editing.plan, termYears: editing.plan === 'YEARLY' ? Number(editing.years) : null, startDate: editing.startDate, endDate: editing.endDate },
    });
    reload();
    notify('Subscription updated.');
  }

  // Runs the confirmed suspend or reactivate and shows the updated page.
  async function confirm() {
    if (!pending) return;
    const path = `/super-admin/subscriptions/${pending.subscription.id}/${pending.kind}`;
    await apiRequest<BusinessSubscriptionDetail>('POST', path, { body: pending.kind === 'suspend' ? { reason: reason.trim() || null } : {} });
    reload();
    notify(pending.kind === 'suspend' ? 'Subscription suspended. The business is blocked now.' : 'Subscription reactivated.');
    setPending(null);
    setReason('');
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="ui-page-title">{business.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={badge.status} label={badge.label} />
            {data.expiringSoon && <StatusBadge status="PENDING" label="Expiring soon" />}
            {business.status === 'SUSPENDED' && <StatusBadge status="SUSPENDED" label="Business suspended" />}
          </div>
        </div>
        <Link
          href={`/super-admin/subscriptions/${business.id}/new`}
          className="inline-flex items-center gap-2 rounded-xl border-0 bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-brand-600"
        >
          <Icon name="plus" className="h-5 w-5" />
          {data.subscriptions.length === 0 ? 'Add Subscription' : 'Renew Subscription'}
        </Link>
      </div>

      <Panel title="Business Details" icon="building">
        <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {[
            ['Business name', business.name],
            ['Business ID', business.id],
            ['Contact person', business.contactPerson ?? '—'],
            ['Email address', business.contactEmail ?? '—'],
            ['Phone', business.contactPhone ?? '—'],
            ['Last subscription ended', data.state === 'EXPIRED' && data.previousEndDate ? formatDay(data.previousEndDate) : '—'],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className={`m-0 mt-0.5 break-all text-slate-900 dark:text-slate-100 ${label === 'Business ID' ? 'font-mono text-xs' : ''}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {/* Each location's own subscription (owner request 2026-12-11). */}
      <LocationSubscriptionsPanel businessId={business.id} onChanged={reload} />

      <Panel title="Subscription History" icon="calendar">
        {data.subscriptions.length === 0 ? (
          <EmptyState message="No subscription recorded yet." hint="Add the first payment and subscription to let this business use CloudMyHotel." />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Subscription history">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Status</th>
                  <th>Paid</th>
                  <th>Type</th>
                  <th>Added By</th>
                  <th>Recorded</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.subscriptions.map((subscription) => (
                  <tr key={subscription.id} aria-current={subscription.id === data.currentSubscriptionId ? 'true' : undefined}>
                    <td className="font-medium">
                      {subscriptionPlanLabel(subscription.plan, subscription.termYears)}
                      {subscription.id === data.currentSubscriptionId && <span className="ml-2 text-xs font-semibold text-brand-700">Current</span>}
                    </td>
                    <td>{formatDay(subscription.startDate)}</td>
                    <td>{formatDay(subscription.endDate)}</td>
                    <td>
                      <StatusBadge status={subscription.status} label={SUBSCRIPTION_STATUS_LABELS[subscription.status]} />
                      {subscription.suspensionReason && <p className="m-0 mt-1 text-xs text-slate-500">{subscription.suspensionReason}</p>}
                    </td>
                    <td className="tabular-nums">{formatAmounts(subscription.paid)}</td>
                    <td>{subscription.renewalOfId ? 'Renewal' : 'New'}</td>
                    <td className="font-medium">{subscription.addedBy ?? '—'}</td>
                    <td className="text-xs text-slate-500">
                      {formatDateTime(subscription.createdAt)}
                      {subscription.createdByName ? ` · ${subscription.createdByName}` : ''}
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <button
                        type="button"
                        aria-label={`Edit subscription ${formatDay(subscription.startDate)} to ${formatDay(subscription.endDate)}`}
                        onClick={() => setEditing({ subscription, plan: subscription.plan, years: String(subscription.termYears ?? 1), startDate: subscription.startDate, endDate: subscription.endDate })}
                        className="rounded-lg px-2 py-1 text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800"
                      >
                        Edit
                      </button>
                      {(subscription.status === 'ACTIVE' || subscription.status === 'PENDING') && (
                        <button type="button" onClick={() => setPending({ kind: 'suspend', subscription })} className="rounded-lg px-2 py-1 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                          Suspend
                        </button>
                      )}
                      {subscription.status === 'SUSPENDED' && (
                        <button type="button" onClick={() => setPending({ kind: 'reactivate', subscription })} className="rounded-lg px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50 dark:hover:bg-slate-800">
                          Reactivate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Payment History" icon="payments">
        {data.payments.length === 0 ? (
          <EmptyState message="No payment recorded yet." />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Payment history">
              <thead>
                <tr>
                  <th>Payment Date</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Notes</th>
                  <th>Receipt</th>
                  <th>Invoice</th>
                  <th>Received By</th>
                  <th>Recorded</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{formatDay(payment.paymentDate)}</td>
                    <td className="font-medium tabular-nums">
                      {formatMoney(payment.currency, payment.amount)}
                      {payment.refundedAt && (
                        <div className="mt-1">
                          <StatusBadge status="REFUNDED" label="Refunded" />
                          {payment.refundReason && <p className="m-0 mt-1 text-xs font-normal text-slate-500">{payment.refundReason}</p>}
                        </div>
                      )}
                    </td>
                    <td>{SUBSCRIPTION_PAYMENT_METHOD_LABELS[payment.method]}</td>
                    <td>{payment.referenceNumber ?? '—'}</td>
                    <td className="max-w-[260px] whitespace-pre-wrap break-words text-sm">{payment.notes ?? '—'}</td>
                    <td>
                      {payment.receipt ? (
                        <a href={`${API_BASE_PATH}/super-admin/subscriptions/payments/${payment.id}/receipt`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                          <Icon name="file" className="h-4 w-4" />
                          View receipt
                        </a>
                      ) : (
                        <button type="button" onClick={() => setReceiptFor(payment.id)} className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-medium text-amber-700 hover:underline">
                          <Icon name="upload" className="h-4 w-4" />
                          Upload receipt
                        </button>
                      )}
                    </td>
                    <td>
                      {/* Generate or view the payment's invoice (owner request 2026-12-09: "invoice generate from subscription payment"). */}
                      {payment.invoice ? (
                        <Link href={`/super-admin/invoices/${payment.invoice.id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                          <Icon name="receipt" className="h-4 w-4" />
                          {payment.invoice.invoiceNumber}
                        </Link>
                      ) : payment.refundedAt || payment.currency !== 'INR' ? (
                        '—'
                      ) : (
                        <Link href={`/super-admin/invoices/new?paymentId=${payment.id}`} className="no-underline">
                          <Button size="sm" variant="secondary" aria-label={`Generate invoice for ${formatMoney(payment.currency, payment.amount)} on ${formatDay(payment.paymentDate)}`}>
                            Generate invoice
                          </Button>
                        </Link>
                      )}
                    </td>
                    <td className="font-medium">{payment.receivedBy ?? '—'}</td>
                    <td className="text-xs text-slate-500">
                      {formatDateTime(payment.createdAt)}
                      {payment.recordedByName ? ` · ${payment.recordedByName}` : ''}
                    </td>
                    <td className="text-right">
                      {!payment.refundedAt && (
                        <Button
                          variant="softDanger"
                          size="sm"
                          onClick={() => {
                            setRefundReason('');
                            setRefunding({ id: payment.id, label: `${formatMoney(payment.currency, payment.amount)} on ${formatDay(payment.paymentDate)}` });
                          }}
                        >
                          Refund
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={editing !== null}
        title="Edit subscription"
        description={editing ? `Status now: ${SUBSCRIPTION_STATUS_LABELS[editing.subscription.status]}. An end date before today expires the subscription and blocks the business; a later end date makes an expired one active again. Payments are not changed.` : undefined}
        confirmLabel="Save changes"
        confirmDisabled={!editing || !editing.startDate || !editing.endDate || editing.endDate < editing.startDate}
        onConfirm={saveEdit}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="edit-plan" label="Subscription Plan" required>
              <select id="edit-plan" className={inputClass} value={editing.plan} onChange={(e) => setEditing(editWith(editing, { plan: e.target.value as SubscriptionPlan }))}>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {SUBSCRIPTION_PLAN_LABELS[plan]}
                  </option>
                ))}
              </select>
            </Field>
            {editing.plan === 'YEARLY' && (
              <Field id="edit-years" label="Number of Years" required>
                <select id="edit-years" className={inputClass} value={editing.years} onChange={(e) => setEditing(editWith(editing, { years: e.target.value }))}>
                  {YEAR_CHOICES.map((years) => (
                    <option key={years} value={years}>
                      {yearsText(years)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field id="edit-start" label="Start Date" required>
              <input id="edit-start" type="date" className={inputClass} value={editing.startDate} onChange={(e) => setEditing(editWith(editing, { startDate: e.target.value }))} />
            </Field>
            <Field id="edit-end" label="End Date" required error={editing.endDate && editing.startDate && editing.endDate < editing.startDate ? 'Must be on or after the start date.' : undefined}>
              <input id="edit-end" type="date" className={inputClass} value={editing.endDate} onChange={(e) => setEditing({ ...editing, endDate: e.target.value })} />
            </Field>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === 'suspend' ? 'Suspend subscription?' : 'Reactivate subscription?'}
        description={
          pending
            ? `${subscriptionPlanLabel(pending.subscription.plan, pending.subscription.termYears)} · ${formatDay(pending.subscription.startDate)} – ${formatDay(pending.subscription.endDate)}. ${
                pending.kind === 'suspend' ? 'Every user of this business is blocked at once.' : 'The business can use CloudMyHotel again while the dates allow.'
              }`
            : undefined
        }
        confirmLabel={pending?.kind === 'suspend' ? 'Suspend' : 'Reactivate'}
        tone={pending?.kind === 'suspend' ? 'danger' : 'primary'}
        onConfirm={confirm}
        onClose={() => {
          setPending(null);
          setReason('');
        }}
      >
        {pending?.kind === 'suspend' && (
          <Field id="suspend-reason" label="Reason (optional)">
            <input id="suspend-reason" className={inputClass} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </ConfirmDialog>
      <UploadReceiptDialog
        paymentId={receiptFor}
        onClose={() => setReceiptFor(null)}
        onUploaded={() => {
          notify('Receipt uploaded.');
          reload();
        }}
      />
      <ConfirmDialog
        open={refunding !== null}
        title="Mark payment as refunded?"
        description={refunding ? `${refunding.label}. The payment stays in the history marked Refunded. A reseller commission on it is cancelled (if pending) or reversed from the wallet (if credited). The subscription is not changed; suspend it separately if access should stop.` : undefined}
        confirmLabel="Mark as refunded"
        tone="danger"
        confirmDisabled={refundReason.trim().length < 3}
        onClose={() => setRefunding(null)}
        onConfirm={async () => {
          if (!refunding) return;
          await apiRequest('POST', `/super-admin/subscriptions/payments/${refunding.id}/refund`, { body: { reason: refundReason.trim() } });
          notify('Payment marked as refunded.');
          setRefunding(null);
          reload();
        }}
      >
        <Field id="refund-reason" label="Reason" required>
          <input id="refund-reason" className={inputClass} value={refundReason} maxLength={500} onChange={(e) => setRefundReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </section>
  );
}
