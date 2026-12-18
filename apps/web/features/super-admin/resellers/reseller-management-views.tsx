// CloudMyHotel Reseller Management System (owner request 2026-12-11): Subscription Pricing (price per location with history and
// GST), Reseller Packages (units sold to resellers and used per location), Add Location requests, Mark commission paid,
// the statistics panel, and the per-location subscriptions of a business. Every figure comes from the API.
'use client';

import { useState } from 'react';
import {
  INVOICE_TAX_MODE_LABELS,
  INVOICE_TAX_MODES,
  RESELLER_PACKAGE_STATUS_LABELS,
  RESELLER_PACKAGE_STATUSES,
  RESELLER_PACKAGE_UNIT_CHOICES,
  RESELLER_PAYOUT_METHOD_LABELS,
  RESELLER_PAYOUT_METHODS,
  RESELLER_PRICING_PERIOD_LABELS,
  RESELLER_PRICING_PERIODS,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PERSON_MAX,
  SUBSCRIPTION_PLAN_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  sumMoney,
  type BusinessLocationSubscriptions,
  type InvoiceTaxMode,
  type LocationSubscriptionView,
  type ResellerAccountRow,
  type ResellerCommissionRow,
  type ResellerLocationRequestRow,
  type ResellerManagementStats,
  type ResellerPackagePurchaseView,
  type ResellerPackageStatus,
  type ResellerPackageView,
  type ResellerPayoutMethod,
  type ResellerPricingPeriod,
  type SubscriptionBillingSettings,
  type SubscriptionCurrency,
  type SubscriptionPaymentMethod,
  type SubscriptionPriceRow,
  type Paginated,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel, SummaryCard } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDay } from '@/features/reservations/reservation-format';
import { money, todayLocal } from '@/features/resellers/reseller-format';
import { LocationQuoteSummary } from '@/features/resellers/reseller-quote';
import { AllocateUnitDialog, PurchaseTable } from '@/features/resellers/reseller-packages';
import { PageTitle } from './reseller-console-views';

const MONEY_TEXT = /^\d{1,10}(\.\d{1,2})?$/;

/** Amounts per currency, joined for one line ("INR 1,000.00 · USD 20.00"); a dash when there are none. */
function moneyList(rows: { currency: SubscriptionCurrency; amount: string }[]): string {
  return rows.length ? rows.map((r) => money(r.currency, r.amount)).join(' · ') : '—';
}

// ───────────── Statistics (Reseller Dashboard) ─────────────

export function ResellerStatsPanel({ stats }: { stats: ResellerManagementStats }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6" aria-label="Reseller statistics">
        <SummaryCard label="Single resellers" value={stats.resellers.single} icon="user" tone="blue" href="/super-admin/resellers/accounts" detail={`${stats.resellers.bulk} bulk · ${stats.resellers.active} active`} />
        <SummaryCard label="Referred businesses" value={stats.referredBusinesses} icon="building" tone="violet" href="/super-admin/resellers/applications" />
        <SummaryCard label="Paid locations" value={stats.locations.paid} icon="mapPin" tone="green" detail={`${stats.locations.pending} pending of ${stats.locations.total}`} />
        <SummaryCard label="Add Location requests" value={stats.pendingLocationRequests} icon="pending" tone="amber" href="/super-admin/resellers/applications?tab=locations" />
        <SummaryCard label="Package units left" value={stats.packages.remaining} icon="package" tone="orange" href="/super-admin/resellers/packages" detail={`${stats.packages.allocated} used of ${stats.packages.purchased}`} />
        <SummaryCard label="Subscription revenue" value={moneyList(stats.revenue)} icon="payments" tone="rose" href="/super-admin/resellers/subscription-pricing" />
      </dl>
      <Panel title="Commission per currency" icon="gift">
        {stats.commissions.length === 0 ? (
          <EmptyState message="No commission yet." icon="gift" />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Pending</th>
                  <th className="text-right">Approved</th>
                  <th className="text-right">Paid</th>
                </tr>
              </thead>
              <tbody>
                {stats.commissions.map((c) => (
                  <tr key={c.currency}>
                    <td className="font-semibold">{c.currency}</td>
                    <td className="text-right tabular-nums">{money(c.currency, c.total)}</td>
                    <td className="text-right tabular-nums">{money(c.currency, c.pending)}</td>
                    <td className="text-right tabular-nums">{money(c.currency, c.approved)}</td>
                    <td className="text-right tabular-nums">{money(c.currency, c.paid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

// ───────────── Mark commission paid ─────────────

export function MarkCommissionPaidDialog({ commission, onClose, onPaid }: { commission: ResellerCommissionRow | null; onClose: () => void; onPaid: () => void }) {
  const notify = useNotify();
  const [form, setForm] = useState<{ method: ResellerPayoutMethod; reference: string; notes: string }>({ method: 'BANK_TRANSFER', reference: '', notes: '' });
  return (
    <ConfirmDialog
      open={commission !== null}
      title="Mark commission as paid?"
      description={commission ? `${money(commission.currency, commission.amount)} paid to ${commission.reseller.name} for ${commission.business.name}${commission.location ? ` · ${commission.location.name}` : ''}. It leaves their available balance.` : undefined}
      confirmLabel="Mark as paid"
      size="lg"
      confirmDisabled={form.reference.trim().length < 2}
      onClose={() => {
        setForm({ method: 'BANK_TRANSFER', reference: '', notes: '' });
        onClose();
      }}
      onConfirm={async () => {
        if (!commission) return;
        await apiRequest('POST', `/super-admin/resellers/commissions/${commission.id}/paid`, { body: { method: form.method, reference: form.reference.trim(), notes: form.notes.trim() || null } });
        notify('Commission marked as paid.');
        setForm({ method: 'BANK_TRANSFER', reference: '', notes: '' });
        onPaid();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="paid-method" label="Paid by" required>
          <select id="paid-method" className={inputClass} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as ResellerPayoutMethod })}>
            {RESELLER_PAYOUT_METHODS.map((m) => (
              <option key={m} value={m}>
                {RESELLER_PAYOUT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="paid-reference" label="Payment reference" required>
          <input id="paid-reference" className={inputClass} maxLength={120} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <Field id="paid-notes" label="Notes">
            <textarea id="paid-notes" className={inputClass} rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
      </div>
    </ConfirmDialog>
  );
}

// ───────────── Add Location requests ─────────────

export function LocationRequestsPanel() {
  const notify = useNotify();
  const [status, setStatus] = useState<'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | ''>('PENDING_REVIEW');
  const list = useApiQuery<ResellerLocationRequestRow[]>('/super-admin/resellers/location-requests', { status: status || undefined });
  const [acting, setActing] = useState<{ row: ResellerLocationRequestRow; action: 'approve' | 'reject' } | null>(null);
  const [remarks, setRemarks] = useState('');
  const [placement, setPlacement] = useState({ timezone: 'Asia/Kolkata', currencyCode: 'INR' });
  const close = () => {
    setActing(null);
    setRemarks('');
  };
  return (
    <div className="ui-list-panel">
      <p className="m-0 text-sm text-slate-500">A reseller asks to add locations to a business they referred. Approving creates the locations under the same referral, each with a Pending subscription; commission follows each location&apos;s payment.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="location-request-status" className="sr-only">
          Status
        </label>
        <select id="location-request-status" className={`${inputClass} w-auto`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="PENDING_REVIEW">Pending review</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="">All</option>
        </select>
      </div>
      {list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <LoadingState />
      ) : list.data.length === 0 ? (
        <EmptyState message="No Add Location requests." icon="mapPin" />
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Reseller</th>
                <th>New locations</th>
                <th className="text-right">Quote</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((row) => (
                <tr key={row.id}>
                  <td className="font-medium">
                    {row.business.name}
                    <p className="m-0 text-xs text-slate-400">{formatDay(row.createdAt.slice(0, 10))}</p>
                  </td>
                  <td>{row.reseller.name}</td>
                  <td>
                    {row.locations.map((l) => l.name).join(', ')}
                    {row.remarks && <p className="m-0 text-xs text-slate-500">{row.remarks}</p>}
                  </td>
                  <td className="text-right tabular-nums">
                    {money(row.quote.currency, row.quote.total)}
                    <p className="m-0 text-xs text-slate-400">{RESELLER_PRICING_PERIOD_LABELS[row.quote.plan]}</p>
                  </td>
                  <td>
                    <StatusBadge status={row.status} label={row.status === 'PENDING_REVIEW' ? 'Pending review' : undefined} />
                    {row.rejectionReason && <p className="m-0 mt-1 text-xs text-slate-500">{row.rejectionReason}</p>}
                  </td>
                  <td className="text-right">
                    {row.status === 'PENDING_REVIEW' && (
                      <div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => setActing({ row, action: 'approve' })}>
                          Approve
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setActing({ row, action: 'reject' })}>
                          Reject
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={acting !== null}
        title={acting?.action === 'approve' ? 'Approve Add Location request?' : 'Reject Add Location request?'}
        description={acting ? (acting.action === 'approve' ? `Creates ${acting.row.locations.length} location${acting.row.locations.length === 1 ? '' : 's'} in ${acting.row.business.name}, each with a Pending subscription at today's price.` : `${acting.row.reseller.name} sees the reason.`) : undefined}
        confirmLabel={acting?.action === 'approve' ? 'Approve' : 'Reject'}
        tone={acting?.action === 'reject' ? 'danger' : 'primary'}
        size="lg"
        confirmDisabled={acting?.action === 'reject' && remarks.trim().length < 3}
        onClose={close}
        onConfirm={async () => {
          if (!acting) return;
          if (acting.action === 'approve') {
            await apiRequest('POST', `/super-admin/resellers/location-requests/${acting.row.id}/approve`, {
              body: { internalRemarks: remarks.trim() || null, timezone: placement.timezone.trim(), currencyCode: placement.currencyCode.trim().toUpperCase() },
            });
            notify('Request approved; the locations were created.');
          } else {
            await apiRequest('POST', `/super-admin/resellers/location-requests/${acting.row.id}/reject`, { body: { reason: remarks.trim() } });
            notify('Request rejected.');
          }
          close();
          list.reload();
        }}
      >
        {acting && (
          <div className="flex flex-col gap-4">
            {acting.action === 'approve' && (
              <>
                <LocationQuoteSummary quote={acting.row.quote} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="request-timezone" label="Time zone of the locations" required>
                    <input id="request-timezone" className={inputClass} value={placement.timezone} onChange={(e) => setPlacement({ ...placement, timezone: e.target.value })} />
                  </Field>
                  <Field id="request-currency" label="Guest billing currency" required>
                    <input id="request-currency" className={`${inputClass} uppercase`} maxLength={3} value={placement.currencyCode} onChange={(e) => setPlacement({ ...placement, currencyCode: e.target.value })} />
                  </Field>
                </div>
              </>
            )}
            <Field id="request-remarks" label={acting.action === 'approve' ? 'Internal remarks' : 'Reason'} required={acting.action === 'reject'}>
              <textarea id="request-remarks" className={inputClass} rows={2} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </Field>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

// ───────────── Subscription Pricing ─────────────

export function SubscriptionPricingView() {
  const notify = useNotify();
  const page = useApiQuery<{ settings: SubscriptionBillingSettings; prices: SubscriptionPriceRow[] }>('/super-admin/subscription-pricing');
  const [adding, setAdding] = useState(false);
  const [price, setPrice] = useState({ currency: 'INR' as SubscriptionCurrency, plan: 'YEARLY' as ResellerPricingPeriod, pricePerLocation: '', renewalPricePerLocation: '', effectiveFrom: todayLocal(), notes: '' });
  const [settings, setSettings] = useState<{ currency: SubscriptionCurrency; defaultPlan: ResellerPricingPeriod; taxMode: InvoiceTaxMode; taxPercent: string } | null>(null);
  if (page.error) return <ErrorState error={page.error} onRetry={page.reload} />;
  if (!page.data) return <LoadingState />;
  const { prices } = page.data;
  const current = settings ?? { ...page.data.settings, taxPercent: page.data.settings.taxMode === 'NONE' ? '' : page.data.settings.taxPercent };
  const priceValid = MONEY_TEXT.test(price.pricePerLocation) && Number(price.pricePerLocation) > 0 && MONEY_TEXT.test(price.renewalPricePerLocation) && Number(price.renewalPricePerLocation) > 0 && price.effectiveFrom >= todayLocal();
  const taxValid = current.taxMode === 'NONE' || (MONEY_TEXT.test(current.taxPercent) && Number(current.taxPercent) > 0 && Number(current.taxPercent) <= 100);
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Subscription Pricing" action={<Button onClick={() => setAdding(true)}>Add price</Button>} />
      <p className="m-0 text-sm text-slate-500">
        Each location of a business has its own subscription: total = locations × price per location, plus GST. A new price takes over from its effective date; subscriptions already created keep the price they were given.
      </p>
      <Panel title="Billing and GST" icon="percent">
        <form
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            void apiRequest('PUT', '/super-admin/subscription-pricing/settings', {
              body: { currency: current.currency, defaultPlan: current.defaultPlan, taxMode: current.taxMode, taxPercent: current.taxMode === 'NONE' ? '0' : current.taxPercent },
            })
              .then(() => {
                notify('Billing settings saved.');
                setSettings(null);
                page.reload();
              })
              .catch((err: unknown) => notify(err instanceof Error ? err.message : 'Could not save the settings.', 'error'));
          }}
        >
          <Field id="billing-currency" label="Referral currency" required>
            <select id="billing-currency" className={inputClass} value={current.currency} onChange={(e) => setSettings({ ...current, currency: e.target.value as SubscriptionCurrency })}>
              {SUBSCRIPTION_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field id="billing-plan" label="Duration offered first" required>
            <select id="billing-plan" className={inputClass} value={current.defaultPlan} onChange={(e) => setSettings({ ...current, defaultPlan: e.target.value as ResellerPricingPeriod })}>
              {RESELLER_PRICING_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {RESELLER_PRICING_PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="billing-tax-mode" label="GST" required>
            <select id="billing-tax-mode" className={inputClass} value={current.taxMode} onChange={(e) => setSettings({ ...current, taxMode: e.target.value as InvoiceTaxMode })}>
              {INVOICE_TAX_MODES.map((m) => (
                <option key={m} value={m}>
                  {INVOICE_TAX_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="billing-tax-percent" label="GST %" required={current.taxMode !== 'NONE'}>
            <input id="billing-tax-percent" className={inputClass} inputMode="decimal" disabled={current.taxMode === 'NONE'} value={current.taxMode === 'NONE' ? '' : current.taxPercent} onChange={(e) => setSettings({ ...current, taxPercent: e.target.value })} />
          </Field>
          <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
            <Button type="submit" disabled={!taxValid || settings === null}>
              Save settings
            </Button>
            {page.data.settings.updatedAt && <span className="text-xs text-slate-400">Last saved {formatDay(page.data.settings.updatedAt.slice(0, 10))}</span>}
          </div>
        </form>
      </Panel>
      <Panel title="Price history" icon="tag">
        {prices.length === 0 ? (
          <EmptyState message="No price yet. Referrals cannot be quoted until a price is added." icon="tag" />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Duration</th>
                  <th className="text-right">Price per location</th>
                  <th className="text-right">Renewal price</th>
                  <th>Effective</th>
                  <th>Status</th>
                  <th className="text-right">Subscriptions</th>
                  <th>Added by</th>
                </tr>
              </thead>
              <tbody>
                {prices.map((row) => (
                  <tr key={row.id}>
                    <td className="font-medium">
                      {RESELLER_PRICING_PERIOD_LABELS[row.plan]}
                      {row.notes && <p className="m-0 text-xs text-slate-500">{row.notes}</p>}
                    </td>
                    <td className="text-right tabular-nums">{money(row.currency, row.pricePerLocation)}</td>
                    <td className="text-right tabular-nums">{money(row.currency, row.renewalPricePerLocation)}</td>
                    <td>
                      {formatDay(row.effectiveFrom)}
                      {row.effectiveUntil ? ` – ${formatDay(row.effectiveUntil)}` : ' onwards'}
                    </td>
                    <td>
                      <StatusBadge status={row.current ? 'ACTIVE' : row.upcoming ? 'PENDING' : 'EXPIRED'} label={row.current ? 'Current' : row.upcoming ? 'Upcoming' : 'Past'} />
                    </td>
                    <td className="text-right tabular-nums">{row.subscriptions}</td>
                    <td>{row.createdByName ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <ConfirmDialog
        open={adding}
        title="Add price"
        description="Prices are never edited: add a new row with the day it takes over."
        confirmLabel="Add price"
        size="lg"
        confirmDisabled={!priceValid}
        onClose={() => setAdding(false)}
        onConfirm={async () => {
          await apiRequest('POST', '/super-admin/subscription-pricing/prices', {
            body: { currency: price.currency, plan: price.plan, pricePerLocation: price.pricePerLocation, renewalPricePerLocation: price.renewalPricePerLocation, effectiveFrom: price.effectiveFrom, notes: price.notes.trim() || null },
          });
          notify('Price added.');
          setAdding(false);
          setPrice({ ...price, pricePerLocation: '', renewalPricePerLocation: '', notes: '' });
          page.reload();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="price-currency" label="Currency" required>
            <select id="price-currency" className={inputClass} value={price.currency} onChange={(e) => setPrice({ ...price, currency: e.target.value as SubscriptionCurrency })}>
              {SUBSCRIPTION_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field id="price-plan" label="Duration" required>
            <select id="price-plan" className={inputClass} value={price.plan} onChange={(e) => setPrice({ ...price, plan: e.target.value as ResellerPricingPeriod })}>
              {RESELLER_PRICING_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {RESELLER_PRICING_PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="price-amount" label="Price per location" required hint="Before GST.">
            <input id="price-amount" className={inputClass} inputMode="decimal" value={price.pricePerLocation} onChange={(e) => setPrice({ ...price, pricePerLocation: e.target.value })} />
          </Field>
          <Field id="price-renewal" label="Renewal price per location" required hint="Charged when a location renews.">
            <input id="price-renewal" className={inputClass} inputMode="decimal" value={price.renewalPricePerLocation} onChange={(e) => setPrice({ ...price, renewalPricePerLocation: e.target.value })} />
          </Field>
          <Field id="price-from" label="Effective from" required>
            <input id="price-from" type="date" className={inputClass} min={todayLocal()} value={price.effectiveFrom} onChange={(e) => setPrice({ ...price, effectiveFrom: e.target.value })} />
          </Field>
          <Field id="price-notes" label="Notes">
            <input id="price-notes" className={inputClass} maxLength={300} value={price.notes} onChange={(e) => setPrice({ ...price, notes: e.target.value })} />
          </Field>
        </div>
      </ConfirmDialog>
    </section>
  );
}

// ───────────── Reseller Packages ─────────────

interface PackageForm {
  name: string;
  units: string;
  price: string;
  currency: SubscriptionCurrency;
  plan: ResellerPricingPeriod;
  validityDays: string;
  commissionEnabled: boolean;
  description: string;
  status: ResellerPackageStatus;
}

function packageForm(pkg?: ResellerPackageView): PackageForm {
  return {
    name: pkg?.name ?? '',
    units: String(pkg?.units ?? 10),
    price: pkg?.price ?? '',
    currency: pkg?.currency ?? 'INR',
    plan: pkg?.plan ?? 'YEARLY',
    validityDays: String(pkg?.validityDays ?? 365),
    commissionEnabled: pkg?.commissionEnabled ?? false,
    description: pkg?.description ?? '',
    status: pkg?.status ?? 'ACTIVE',
  };
}

export function ResellerPackagesView() {
  const notify = useNotify();
  const packages = useApiQuery<ResellerPackageView[]>('/super-admin/resellers/packages');
  const purchases = useApiQuery<ResellerPackagePurchaseView[]>('/super-admin/resellers/package-purchases');
  const accounts = useApiQuery<Paginated<ResellerAccountRow>>('/super-admin/resellers/accounts', { status: 'ACTIVE', page: 1, pageSize: 100 });
  const [editing, setEditing] = useState<{ id: string | null; form: PackageForm } | null>(null);
  const [assigning, setAssigning] = useState<{ packageId: string; resellerId: string; purchaseDate: string; paymentMethod: SubscriptionPaymentMethod; paymentReference: string; notes: string } | null>(null);
  const [cancelling, setCancelling] = useState<ResellerPackagePurchaseView | null>(null);
  const [reason, setReason] = useState('');
  const [allocating, setAllocating] = useState<ResellerPackagePurchaseView | null>(null);
  const reload = () => {
    packages.reload();
    purchases.reload();
  };
  const form = editing?.form;
  const units = Number(form?.units);
  const formValid = !!form && form.name.trim().length >= 2 && Number.isInteger(units) && units >= 1 && units <= 10000 && MONEY_TEXT.test(form.price) && Number.isInteger(Number(form.validityDays)) && Number(form.validityDays) >= 1 && Number(form.validityDays) <= 3650;
  const active = packages.data?.filter((p) => p.status === 'ACTIVE') ?? [];
  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Reseller Packages" action={<Button onClick={() => setEditing({ id: null, form: packageForm() })}>New package</Button>} />
      <p className="m-0 text-sm text-slate-500">
        A package is a number of location units sold to a reseller. One unit activates one location for the package&apos;s duration; units cannot be over-allocated, and no commission is created unless the package allows it.
      </p>
      <Panel title="Packages" icon="package">
        {packages.error ? (
          <ErrorState error={packages.error} onRetry={packages.reload} />
        ) : !packages.data ? (
          <LoadingState />
        ) : packages.data.length === 0 ? (
          <EmptyState message="No packages yet." icon="package" />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Package</th>
                  <th className="text-right">Units</th>
                  <th className="text-right">Price</th>
                  <th>Duration</th>
                  <th>Validity</th>
                  <th>Commission</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {packages.data.map((pkg) => (
                  <tr key={pkg.id}>
                    <td className="font-medium">
                      {pkg.name}
                      {pkg.description && <p className="m-0 text-xs text-slate-500">{pkg.description}</p>}
                    </td>
                    <td className="text-right tabular-nums">{pkg.units}</td>
                    <td className="text-right tabular-nums">{money(pkg.currency, pkg.price)}</td>
                    <td>{RESELLER_PRICING_PERIOD_LABELS[pkg.plan]}</td>
                    <td>{pkg.validityDays} days</td>
                    <td>{pkg.commissionEnabled ? 'Yes' : 'No'}</td>
                    <td>
                      <StatusBadge status={pkg.status} label={RESELLER_PACKAGE_STATUS_LABELS[pkg.status]} />
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        {pkg.status === 'ACTIVE' && (
                          <Button size="sm" onClick={() => setAssigning({ packageId: pkg.id, resellerId: '', purchaseDate: todayLocal(), paymentMethod: 'BANK_TRANSFER', paymentReference: '', notes: '' })}>
                            Assign
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" onClick={() => setEditing({ id: pkg.id, form: packageForm(pkg) })}>
                          Edit
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Assigned packages" icon="users">
        {purchases.error ? (
          <ErrorState error={purchases.error} onRetry={purchases.reload} />
        ) : !purchases.data ? (
          <LoadingState />
        ) : purchases.data.length === 0 ? (
          <EmptyState message="No package assigned yet." icon="users" />
        ) : (
          <PurchaseTable
            rows={purchases.data}
            showReseller
            action={(row) =>
              row.status === 'ACTIVE' ? (
                <div className="flex justify-end gap-2">
                  {row.usable && row.remainingUnits > 0 && (
                    <Button size="sm" onClick={() => setAllocating(row)}>
                      Allocate
                    </Button>
                  )}
                  {row.allocatedUnits === 0 && (
                    <Button size="sm" variant="secondary" onClick={() => setCancelling(row)}>
                      Cancel
                    </Button>
                  )}
                </div>
              ) : null
            }
          />
        )}
      </Panel>
      <ConfirmDialog
        open={editing !== null}
        title={editing?.id ? 'Edit package' : 'New package'}
        description={editing?.id ? 'Changes apply to future assignments; packages already assigned keep their terms.' : undefined}
        confirmLabel="Save"
        size="lg"
        confirmDisabled={!formValid}
        onClose={() => setEditing(null)}
        onConfirm={async () => {
          if (!editing || !form) return;
          const body = { name: form.name.trim(), units, price: form.price, currency: form.currency, plan: form.plan, validityDays: Number(form.validityDays), commissionEnabled: form.commissionEnabled, description: form.description.trim() || null, status: form.status };
          if (editing.id) await apiRequest('PUT', `/super-admin/resellers/packages/${editing.id}`, { body });
          else await apiRequest('POST', '/super-admin/resellers/packages', { body });
          notify('Package saved.');
          setEditing(null);
          packages.reload();
        }}
      >
        {editing && form && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="package-name" label="Name" required>
              <input id="package-name" className={inputClass} maxLength={80} value={form.name} onChange={(e) => setEditing({ ...editing, form: { ...form, name: e.target.value } })} />
            </Field>
            <Field id="package-units" label="Location units" required hint="5, 10, 20, 50 or any custom number.">
              <input id="package-units" className={inputClass} list="package-unit-choices" inputMode="numeric" value={form.units} onChange={(e) => setEditing({ ...editing, form: { ...form, units: e.target.value } })} />
              <datalist id="package-unit-choices">
                {RESELLER_PACKAGE_UNIT_CHOICES.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
            <Field id="package-price" label="Package price" required>
              <input id="package-price" className={inputClass} inputMode="decimal" value={form.price} onChange={(e) => setEditing({ ...editing, form: { ...form, price: e.target.value } })} />
            </Field>
            <Field id="package-currency" label="Currency" required>
              <select id="package-currency" className={inputClass} value={form.currency} onChange={(e) => setEditing({ ...editing, form: { ...form, currency: e.target.value as SubscriptionCurrency } })}>
                {SUBSCRIPTION_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="package-plan" label="Subscription duration per unit" required>
              <select id="package-plan" className={inputClass} value={form.plan} onChange={(e) => setEditing({ ...editing, form: { ...form, plan: e.target.value as ResellerPricingPeriod } })}>
                {RESELLER_PRICING_PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {RESELLER_PRICING_PERIOD_LABELS[p]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="package-validity" label="Validity (days)" required hint="Units must be used within this many days of assignment.">
              <input id="package-validity" className={inputClass} inputMode="numeric" value={form.validityDays} onChange={(e) => setEditing({ ...editing, form: { ...form, validityDays: e.target.value } })} />
            </Field>
            <Field id="package-status" label="Status" required>
              <select id="package-status" className={inputClass} value={form.status} onChange={(e) => setEditing({ ...editing, form: { ...form, status: e.target.value as ResellerPackageStatus } })}>
                {RESELLER_PACKAGE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {RESELLER_PACKAGE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <label className="flex items-center gap-2 self-end text-sm">
              <input type="checkbox" checked={form.commissionEnabled} onChange={(e) => setEditing({ ...editing, form: { ...form, commissionEnabled: e.target.checked } })} />
              Create reseller commission per allocated location
            </label>
            <div className="sm:col-span-2">
              <Field id="package-description" label="Description">
                <textarea id="package-description" className={inputClass} rows={2} maxLength={500} value={form.description} onChange={(e) => setEditing({ ...editing, form: { ...form, description: e.target.value } })} />
              </Field>
            </div>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={assigning !== null}
        title="Assign package"
        description="Records the reseller's payment for the package and gives them its units."
        confirmLabel="Assign"
        size="lg"
        confirmDisabled={!assigning?.resellerId || !assigning.packageId}
        onClose={() => setAssigning(null)}
        onConfirm={async () => {
          if (!assigning) return;
          await apiRequest('POST', '/super-admin/resellers/package-purchases', {
            body: { packageId: assigning.packageId, resellerId: assigning.resellerId, purchaseDate: assigning.purchaseDate, paymentMethod: assigning.paymentMethod, paymentReference: assigning.paymentReference.trim() || null, notes: assigning.notes.trim() || null },
          });
          notify('Package assigned.');
          setAssigning(null);
          reload();
        }}
      >
        {assigning && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="assign-package" label="Package" required>
              <select id="assign-package" className={inputClass} value={assigning.packageId} onChange={(e) => setAssigning({ ...assigning, packageId: e.target.value })}>
                {active.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.units} units · {money(p.currency, p.price)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="assign-reseller" label="Reseller" required>
              <select id="assign-reseller" className={inputClass} value={assigning.resellerId} onChange={(e) => setAssigning({ ...assigning, resellerId: e.target.value })}>
                <option value="">Choose a reseller</option>
                {accounts.data?.items.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.username})
                  </option>
                ))}
              </select>
            </Field>
            <Field id="assign-date" label="Purchase date" required>
              <input id="assign-date" type="date" className={inputClass} max={todayLocal()} value={assigning.purchaseDate} onChange={(e) => setAssigning({ ...assigning, purchaseDate: e.target.value })} />
            </Field>
            <Field id="assign-method" label="Paid by" required>
              <select id="assign-method" className={inputClass} value={assigning.paymentMethod} onChange={(e) => setAssigning({ ...assigning, paymentMethod: e.target.value as SubscriptionPaymentMethod })}>
                {SUBSCRIPTION_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {SUBSCRIPTION_PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="assign-reference" label="Payment reference">
              <input id="assign-reference" className={inputClass} maxLength={120} value={assigning.paymentReference} onChange={(e) => setAssigning({ ...assigning, paymentReference: e.target.value })} />
            </Field>
            <Field id="assign-notes" label="Notes">
              <input id="assign-notes" className={inputClass} maxLength={500} value={assigning.notes} onChange={(e) => setAssigning({ ...assigning, notes: e.target.value })} />
            </Field>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel assigned package?"
        description={cancelling ? `${cancelling.package.name} for ${cancelling.reseller.name}. Its units can no longer be used.` : undefined}
        confirmLabel="Cancel package"
        tone="danger"
        confirmDisabled={reason.trim().length < 3}
        onClose={() => {
          setCancelling(null);
          setReason('');
        }}
        onConfirm={async () => {
          if (!cancelling) return;
          await apiRequest('POST', `/super-admin/resellers/package-purchases/${cancelling.id}/cancel`, { body: { reason: reason.trim() } });
          notify('Package cancelled.');
          setCancelling(null);
          setReason('');
          reload();
        }}
      >
        <Field id="cancel-reason" label="Reason" required>
          <textarea id="cancel-reason" className={inputClass} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <AllocateUnitDialog
        purchase={allocating}
        locationsPath={allocating ? `/super-admin/resellers/accounts/${allocating.reseller.id}/allocatable-locations` : null}
        allocatePath="/super-admin/resellers/package-allocations"
        onClose={() => setAllocating(null)}
        onDone={() => {
          setAllocating(null);
          reload();
        }}
      />
    </section>
  );
}

// ───────────── Location subscriptions (Super Admin subscription page) ─────────────

function locationAmount(sub: LocationSubscriptionView | null): string {
  if (!sub?.currency || !sub.totalAmount) return '—';
  return money(sub.currency, sub.totalAmount);
}

export function LocationSubscriptionsPanel({ businessId, onChanged }: { businessId: string; onChanged?: () => void }) {
  const notify = useNotify();
  const { data, error, reload } = useApiQuery<BusinessLocationSubscriptions>(`/super-admin/subscriptions/${businessId}/locations`);
  const [paying, setPaying] = useState<string[] | null>(null);
  const [payment, setPayment] = useState({ paymentDate: todayLocal(), method: 'BANK_TRANSFER' as SubscriptionPaymentMethod, referenceNumber: '', notes: '', receivedBy: '' });
  const [creating, setCreating] = useState<{ locationId: string; name: string; plan: ResellerPricingPeriod } | null>(null);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <LoadingState />;
  const pending = data.locations.flatMap((l) => (l.current && l.current.status === 'PENDING' && !l.current.paid && l.current.totalAmount ? [l.current] : []));
  const chosen = pending.filter((s) => paying?.includes(s.id));
  const chosenCurrency = chosen[0]?.currency ?? null;
  const done = () => {
    reload();
    onChanged?.();
  };
  return (
    <Panel
      title="Location Subscriptions"
      icon="mapPin"
      action={
        pending.length > 0 ? (
          <Button size="sm" onClick={() => setPaying(pending.map((p) => p.id))}>
            Record payment
          </Button>
        ) : undefined
      }
    >
      <p className="m-0 text-sm text-slate-500">
        Each location has its own subscription. A location can be used only once its payment is recorded{data.hasBusinessWide ? ', or while the business-wide subscription runs' : ''}.
        {data.referral && ` Referred by ${data.referral.resellerName} (coupon ${data.referral.couponCode}); commission is created per paid location.`}
      </p>
      {data.locations.length === 0 ? (
        <EmptyState message="No locations." icon="mapPin" />
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Subscription</th>
                <th className="text-right">Amount (incl. GST)</th>
                <th>Status</th>
                <th>Access</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.locations.map((loc) => {
                const sub = loc.current;
                return (
                  <tr key={loc.id}>
                    <td className="font-medium">
                      {loc.name}
                      <p className="m-0 font-mono text-xs text-slate-400">{loc.code}</p>
                    </td>
                    <td>
                      {sub ? (
                        <>
                          {SUBSCRIPTION_PLAN_LABELS[sub.plan]}
                          {sub.renewal && <span className="ms-1 text-xs text-slate-500">· Renewal</span>}
                          <p className="m-0 text-xs text-slate-400">
                            {formatDay(sub.startDate)} – {formatDay(sub.endDate)}
                            {sub.package ? ` · ${sub.package.name}` : ''}
                          </p>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="text-right tabular-nums">
                      {locationAmount(sub)}
                      {sub?.currency && sub.taxAmount && Number(sub.taxAmount) > 0 && <p className="m-0 text-xs text-slate-400">GST {money(sub.currency, sub.taxAmount)}</p>}
                    </td>
                    <td>{sub ? <StatusBadge status={sub.status} label={`${SUBSCRIPTION_STATUS_LABELS[sub.status]}${sub.paid ? '' : sub.status === 'PENDING' ? ' · Unpaid' : ''}`} /> : <StatusBadge status="NONE" label="No subscription" />}</td>
                    <td>{loc.access ? 'Yes' : 'No'}</td>
                    <td className="text-right">
                      {(!sub || (sub.status !== 'PENDING' && sub.paid) || sub.status === 'EXPIRED' || sub.status === 'SUSPENDED') && (
                        <Button size="sm" variant="secondary" onClick={() => setCreating({ locationId: loc.id, name: loc.name, plan: 'YEARLY' })}>
                          {sub ? 'Renew' : 'New subscription'}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={paying !== null}
        title="Record location payment"
        description="Each chosen location gets its own payment for its own total. The location is activated and the reseller's commission is created."
        confirmLabel="Record payment"
        size="lg"
        confirmDisabled={chosen.length === 0 || payment.receivedBy.trim().length < 2 || chosen.some((s) => s.currency !== chosenCurrency)}
        onClose={() => setPaying(null)}
        onConfirm={async () => {
          await apiRequest('POST', `/super-admin/subscriptions/${businessId}/locations/payments`, {
            body: { subscriptionIds: chosen.map((s) => s.id), paymentDate: payment.paymentDate, method: payment.method, referenceNumber: payment.referenceNumber.trim() || null, notes: payment.notes.trim() || null, receivedBy: payment.receivedBy.trim() },
          });
          notify('Payment recorded; the locations are active.');
          setPaying(null);
          setPayment({ ...payment, referenceNumber: '', notes: '' });
          done();
        }}
      >
        {paying && (
          <div className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="ui-field-label mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Locations</legend>
              {pending.map((s) => (
                <label key={s.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={paying.includes(s.id)} onChange={(e) => setPaying(e.target.checked ? [...paying, s.id] : paying.filter((id) => id !== s.id))} />
                    {s.locationName} · {SUBSCRIPTION_PLAN_LABELS[s.plan]}
                  </span>
                  <span className="tabular-nums">{locationAmount(s)}</span>
                </label>
              ))}
              {chosenCurrency && (
                <p className="m-0 text-right text-sm font-semibold">
                  Total {money(chosenCurrency, sumMoney(chosen.map((s) => s.totalAmount ?? '0')))}
                </p>
              )}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="loc-pay-date" label="Payment date" required>
                <input id="loc-pay-date" type="date" className={inputClass} max={todayLocal()} value={payment.paymentDate} onChange={(e) => setPayment({ ...payment, paymentDate: e.target.value })} />
              </Field>
              <Field id="loc-pay-method" label="Method" required>
                <select id="loc-pay-method" className={inputClass} value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value as SubscriptionPaymentMethod })}>
                  {SUBSCRIPTION_PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {SUBSCRIPTION_PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="loc-pay-reference" label="Reference number">
                <input id="loc-pay-reference" className={inputClass} maxLength={120} value={payment.referenceNumber} onChange={(e) => setPayment({ ...payment, referenceNumber: e.target.value })} />
              </Field>
              <Field id="loc-pay-received" label="Received by" required>
                <input id="loc-pay-received" className={inputClass} maxLength={SUBSCRIPTION_PERSON_MAX} value={payment.receivedBy} onChange={(e) => setPayment({ ...payment, receivedBy: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <Field id="loc-pay-notes" label="Notes">
                  <textarea id="loc-pay-notes" className={inputClass} rows={2} maxLength={500} value={payment.notes} onChange={(e) => setPayment({ ...payment, notes: e.target.value })} />
                </Field>
              </div>
            </div>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={creating !== null}
        title={creating ? `Subscription for ${creating.name}` : 'Location subscription'}
        description="Creates a Pending subscription at today's price (the renewal price when the location had one before). It starts after the running one ends and is activated when its payment is recorded."
        confirmLabel="Create"
        onClose={() => setCreating(null)}
        onConfirm={async () => {
          if (!creating) return;
          await apiRequest('POST', `/super-admin/subscriptions/${businessId}/locations`, { body: { locationId: creating.locationId, plan: creating.plan } });
          notify('Pending subscription created.');
          setCreating(null);
          done();
        }}
      >
        {creating && (
          <Field id="loc-sub-plan" label="Duration" required>
            <select id="loc-sub-plan" className={inputClass} value={creating.plan} onChange={(e) => setCreating({ ...creating, plan: e.target.value as ResellerPricingPeriod })}>
              {RESELLER_PRICING_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {RESELLER_PRICING_PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
        )}
      </ConfirmDialog>
    </Panel>
  );
}
