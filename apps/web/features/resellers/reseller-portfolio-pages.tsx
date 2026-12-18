// The reseller's own portfolio (owner request 2026-12-11): the summary on the dashboard, the referred businesses with each
// location's subscription and commission (expandable), Add Location requests, and package units. Only the signed-in
// reseller's own data is returned by the API.
'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  RESELLER_COMMISSION_STATUS_LABELS,
  RESELLER_PRICING_PERIOD_LABELS,
  RESELLER_TYPE_DESCRIPTIONS,
  RESELLER_TYPE_LABELS,
  locationQuote,
  type CurrentSubscriptionPricing,
  type ResellerLocationRequestRow,
  type ResellerOwnSummary,
  type ResellerPackagePurchaseView,
  type ResellerPricingPeriod,
  type ResellerReferredBusiness,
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
import { money } from './reseller-format';
import { AllocateUnitDialog, PurchaseTable } from './reseller-packages';
import { LocationQuoteSummary } from './reseller-quote';

const LOCATION_STATUS_LABELS: Record<ResellerReferredBusiness['locations'][number]['status'], string> = { PAID: 'Paid', PENDING: 'Payment pending', EXPIRED: 'Expired', NONE: 'No subscription' };

// ───────────── Dashboard summary ─────────────

export function ResellerSummaryPanel() {
  const { data, error, reload } = useApiQuery<ResellerOwnSummary>('/reseller/summary');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <LoadingState />;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="Businesses and locations">
        <SummaryCard label="Reseller type" value={RESELLER_TYPE_LABELS[data.type]} icon="badge" tone="violet" detail={RESELLER_TYPE_DESCRIPTIONS[data.type]} />
        <SummaryCard label="Referred businesses" value={data.businesses} icon="building" tone="blue" href="/reseller/businesses" />
        <SummaryCard label="Paid locations" value={data.locations.paid} icon="mapPin" tone="green" href="/reseller/businesses" detail={`${data.locations.pending} pending of ${data.locations.total}`} />
        <SummaryCard label="Package units left" value={data.packages.remaining} icon="package" tone="orange" href="/reseller/packages" detail={`${data.packages.allocated} used of ${data.packages.purchased}`} />
      </dl>
      {!data.canAddBusiness && (
        <p className="m-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          As a single-business reseller you already have a business referral. You can still add locations to it from <Link href="/reseller/businesses">My Businesses</Link>.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="My coupons" icon="tag">
          {data.coupons.length === 0 ? (
            <EmptyState message="No coupon is assigned to you yet." icon="tag" />
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {data.coupons.map((c) => (
                <li key={c.code} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-mono font-semibold">{c.code}</span>
                  <span className="text-slate-500">
                    {c.commissionType === 'PERCENTAGE' ? `${Number(c.commissionValue)}%` : `Fixed ${c.commissionValue}`} per paid location
                    {c.expiryDate ? ` · until ${formatDay(c.expiryDate)}` : ''}
                  </span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Commissions" icon="gift">
          {data.commissions.length === 0 ? (
            <EmptyState message="No commission yet." icon="gift" />
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th className="text-right">Pending</th>
                    <th className="text-right">Approved</th>
                    <th className="text-right">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {data.commissions.map((c) => (
                    <tr key={c.currency}>
                      <td className="font-semibold">{c.currency}</td>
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
      </div>
    </>
  );
}

/** Whether the reseller may register another business (a single-business reseller only one). */
export function useCanAddBusiness(): boolean | undefined {
  return useApiQuery<ResellerOwnSummary>('/reseller/summary').data?.canAddBusiness;
}

// ───────────── My Businesses ─────────────

function CommissionList({ rows }: { rows: ResellerReferredBusiness['businessCommissions'] }) {
  if (rows.length === 0) return <span className="text-xs text-slate-400">No commission yet</span>;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {rows.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold tabular-nums">{money(c.currency, c.amount)}</span>
          <StatusBadge status={c.status} label={RESELLER_COMMISSION_STATUS_LABELS[c.status]} />
          <span className="text-slate-400">
            {formatDay(c.createdAt.slice(0, 10))}
            {c.renewal ? ' · Renewal' : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ResellerBusinessesView() {
  const businesses = useApiQuery<ResellerReferredBusiness[]>('/reseller/businesses');
  const requests = useApiQuery<ResellerLocationRequestRow[]>('/reseller/location-requests');
  const [adding, setAdding] = useState<ResellerReferredBusiness | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">My Businesses</h1>
      </div>
      <p className="m-0 text-sm text-slate-500">Each location has its own subscription, and you earn commission for each location once its payment is recorded. Added locations stay under the business&apos;s original referral.</p>
      {businesses.error ? (
        <ErrorState error={businesses.error} onRetry={businesses.reload} />
      ) : !businesses.data ? (
        <LoadingState />
      ) : businesses.data.length === 0 ? (
        <EmptyState message="No business is linked to you yet. Businesses appear here once the Super Admin approves your referral." icon="building" />
      ) : (
        <div className="flex flex-col gap-3">
          {businesses.data.map((b) => {
            const paid = b.locations.filter((l) => l.status === 'PAID').length;
            return (
              <details key={b.referralId} className="ui-list-panel group">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                  <span className="flex flex-col">
                    <span className="text-base font-bold">{b.business.name}</span>
                    <span className="text-xs text-slate-500">
                      Coupon {b.couponCode} · linked {formatDay(b.linkedAt.slice(0, 10))} · {paid} of {b.locations.length} location{b.locations.length === 1 ? '' : 's'} paid
                    </span>
                  </span>
                  {b.pendingLocationRequest ? (
                    <StatusBadge status="PENDING" label="Add Location pending" />
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.preventDefault();
                        setAdding(b);
                      }}
                    >
                      Add location
                    </Button>
                  )}
                </summary>
                <div className="ui-table-wrap mt-3">
                  <table className="ui-table">
                    <thead>
                      <tr>
                        <th>Location</th>
                        <th>Subscription</th>
                        <th>Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {b.locations.map((l) => (
                        <tr key={l.id}>
                          <td className="font-medium">{l.name}</td>
                          <td>
                            <StatusBadge status={l.status === 'PAID' ? 'ACTIVE' : l.status} label={LOCATION_STATUS_LABELS[l.status]} />
                            {l.endDate && <p className="m-0 mt-1 text-xs text-slate-400">until {formatDay(l.endDate)}</p>}
                          </td>
                          <td>
                            <CommissionList rows={l.commissions} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {b.businessCommissions.length > 0 && (
                  <div className="mt-3 text-sm">
                    <p className="m-0 mb-1 font-semibold">Business-wide commissions</p>
                    <CommissionList rows={b.businessCommissions} />
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
      <Panel title="Add Location requests" icon="mapPin">
        {requests.error ? (
          <ErrorState error={requests.error} onRetry={requests.reload} />
        ) : !requests.data ? (
          <LoadingState />
        ) : requests.data.length === 0 ? (
          <EmptyState message="No Add Location request yet." icon="mapPin" />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Locations</th>
                  <th className="text-right">Quote</th>
                  <th>Submitted</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {requests.data.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.business.name}</td>
                    <td>{r.locations.map((l) => l.name).join(', ')}</td>
                    <td className="text-right tabular-nums">{money(r.quote.currency, r.quote.total)}</td>
                    <td>{formatDay(r.createdAt.slice(0, 10))}</td>
                    <td>
                      <StatusBadge status={r.status} label={r.status === 'PENDING_REVIEW' ? 'Pending review' : undefined} />
                      {r.rejectionReason && <p className="m-0 mt-1 text-xs text-slate-500">{r.rejectionReason}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <AddLocationDialog
        business={adding}
        onClose={() => setAdding(null)}
        onDone={() => {
          setAdding(null);
          businesses.reload();
          requests.reload();
        }}
      />
    </section>
  );
}

function AddLocationDialog({ business, onClose, onDone }: { business: ResellerReferredBusiness | null; onClose: () => void; onDone: () => void }) {
  const notify = useNotify();
  const pricing = useApiQuery<CurrentSubscriptionPricing>(business ? '/reseller/subscription-pricing' : null);
  const [names, setNames] = useState<string[]>(['']);
  const [plan, setPlan] = useState<ResellerPricingPeriod | ''>('');
  const [remarks, setRemarks] = useState('');
  const plans = pricing.data?.plans ?? [];
  const chosen = plans.find((p) => p.plan === (plan || pricing.data?.settings.defaultPlan)) ?? plans[0];
  const cleaned = names.map((n) => n.trim()).filter(Boolean);
  const existing = new Set(business?.locations.map((l) => l.name.trim().toLowerCase()) ?? []);
  const duplicate = cleaned.some((n, i) => cleaned.findIndex((m) => m.toLowerCase() === n.toLowerCase()) !== i || existing.has(n.toLowerCase()));
  const quote = chosen && pricing.data && cleaned.length > 0 ? locationQuote({ id: chosen.priceId, currency: pricing.data.settings.currency, plan: chosen.plan, pricePerLocation: chosen.pricePerLocation }, cleaned.length, pricing.data.settings, null) : null;
  const reset = () => {
    setNames(['']);
    setPlan('');
    setRemarks('');
  };
  return (
    <ConfirmDialog
      open={business !== null}
      title={business ? `Add locations to ${business.business.name}` : 'Add locations'}
      description="The request goes to the Super Admin for review. Each approved location gets its own subscription; you earn commission once its payment is recorded."
      confirmLabel="Submit request"
      size="lg"
      confirmDisabled={!quote || duplicate || cleaned.some((n) => n.length < 2)}
      onClose={() => {
        reset();
        onClose();
      }}
      onConfirm={async () => {
        if (!business || !quote) return;
        await apiRequest('POST', `/reseller/businesses/${business.business.id}/location-requests`, {
          body: { locations: cleaned.map((name) => ({ name })), plan: quote.plan, quotedTotal: quote.total, remarks: remarks.trim() || null },
        });
        notify('Add Location request submitted.');
        reset();
        onDone();
      }}
    >
      {pricing.error ? (
        <ErrorState error={pricing.error} onRetry={pricing.reload} />
      ) : !pricing.data ? (
        <LoadingState />
      ) : plans.length === 0 ? (
        <EmptyState message="Pricing has not been set up yet. Please try again later." icon="tag" />
      ) : (
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="ui-field-label mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">New locations</legend>
            {names.map((name, i) => (
              <div key={i} className="flex items-center gap-2">
                <label htmlFor={`new-location-${i}`} className="sr-only">
                  Location {i + 1} name
                </label>
                <input id={`new-location-${i}`} className={inputClass} maxLength={80} placeholder={`Location ${i + 1} name`} value={name} onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)))} />
                {names.length > 1 && (
                  <Button size="sm" variant="secondary" onClick={() => setNames(names.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                )}
              </div>
            ))}
            {names.length < 20 && (
              <Button size="sm" variant="secondary" className="self-start" onClick={() => setNames([...names, ''])}>
                Add another
              </Button>
            )}
            {duplicate && <p className="m-0 text-sm text-red-600">Each location needs a different name from the others and from the business&apos;s existing locations.</p>}
          </fieldset>
          {plans.length > 1 && (
            <Field id="new-location-plan" label="Duration" required>
              <select id="new-location-plan" className={inputClass} value={chosen?.plan ?? ''} onChange={(e) => setPlan(e.target.value as ResellerPricingPeriod)}>
                {plans.map((p) => (
                  <option key={p.plan} value={p.plan}>
                    {RESELLER_PRICING_PERIOD_LABELS[p.plan]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {quote && <LocationQuoteSummary quote={quote} />}
          <Field id="new-location-remarks" label="Remarks">
            <textarea id="new-location-remarks" className={inputClass} rows={2} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </Field>
        </div>
      )}
    </ConfirmDialog>
  );
}

// ───────────── My Packages ─────────────

export function ResellerPackagesPage() {
  const purchases = useApiQuery<ResellerPackagePurchaseView[]>('/reseller/packages');
  const [allocating, setAllocating] = useState<ResellerPackagePurchaseView | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">My Packages</h1>
      </div>
      <p className="m-0 text-sm text-slate-500">Packages are bought from CloudMyHotel. One unit activates one location of a business you referred, for the package&apos;s duration, from the day you use it.</p>
      <div className="ui-list-panel">
        {purchases.error ? (
          <ErrorState error={purchases.error} onRetry={purchases.reload} />
        ) : !purchases.data ? (
          <LoadingState />
        ) : purchases.data.length === 0 ? (
          <EmptyState message="You have no packages. Contact CloudMyHotel to buy location units." icon="package" />
        ) : (
          <PurchaseTable
            rows={purchases.data}
            action={(row) =>
              row.status === 'ACTIVE' && row.usable && row.remainingUnits > 0 ? (
                <Button size="sm" onClick={() => setAllocating(row)}>
                  Use a unit
                </Button>
              ) : null
            }
          />
        )}
      </div>
      <AllocateUnitDialog
        purchase={allocating}
        locationsPath={allocating ? '/reseller/packages/allocatable-locations' : null}
        allocatePath="/reseller/packages/allocations"
        onClose={() => setAllocating(null)}
        onDone={() => {
          setAllocating(null);
          purchases.reload();
        }}
      />
    </section>
  );
}
