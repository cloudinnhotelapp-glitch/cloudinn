// Spin Wheel Offers page (/spin-wheel, owner request 2026-12-06), for Admins: the offers (discounts, free items, "no
// prize"), the wheel (segments with label, colour, offer, and chance totalling 100%, a preview with a test spin, and
// publishing), the rewards guests won (free items are marked as given here; owner request 2026-12-06, after the Guest
// Feedback page was removed), and the report for a date range with a CSV export (opens in Excel). The server checks
// everything again.
'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  GUEST_REWARD_STATE_LABELS,
  SPIN_OFFER_KIND_LABELS,
  SPIN_OFFER_KINDS,
  SPIN_OFFER_SCOPE_LABELS,
  SPIN_OFFER_SCOPES,
  SPIN_REWARD_LIMIT_LABELS,
  SPIN_REWARD_LIMITS,
  SPIN_SEGMENT_COLORS,
  SPIN_WHEEL_MAX_SEGMENTS,
  SPIN_WHEEL_MAX_SPINS,
  SPIN_WHEEL_MIN_SEGMENTS,
  pickWeighted,
  probabilitiesTotal100,
  rewardDescription,
  toCents,
  type SpinOfferKind,
  type SpinOfferScope,
  type SpinRewardLimit,
  type SpinWheelOfferInput,
  type SpinWheelOfferView,
  type SpinWheelReport,
  type SpinWheelRewardList,
  type SpinWheelRewardRow,
  type SpinWheelView,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn, formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages, FormValidationError } from '@/lib/api-client';
import { SpinWheelGraphic, useWheelRotation } from './spin-wheel-graphic';

type Tab = 'offers' | 'wheel' | 'rewards' | 'report';
const TABS: [Tab, string][] = [
  ['offers', 'Offers'],
  ['wheel', 'Wheel'],
  ['rewards', 'Rewards'],
  ['report', 'Report'],
];
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// The page.
export function SpinWheelView() {
  const { info, can } = useBusinessSession();
  const allowed = can('spinWheel.manage');
  const [tab, setTab] = useState<Tab>('offers');
  const wheel = useApiQuery<SpinWheelView>(allowed ? '/spin-wheel' : null);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="Only Admins can manage the spin wheel." />;
  const location = info.locations.find((l) => l.id === info.activeLocationId);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ui-page-title">Spin Wheel Offers</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Rewards guests win by spinning the wheel from their WhatsApp link. Guests see the slices, never the chances.</p>
        </div>
        {wheel.data && (
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${wheel.data.isPublished ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`} data-testid="wheel-state">
            {wheel.data.isPublished ? 'Wheel published' : 'Wheel not published'}
          </span>
        )}
      </div>
      <div role="tablist" aria-label="Spin wheel" className="flex flex-wrap gap-2">
        {TABS.map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className="ui-filter-pill">
            {label}
          </button>
        ))}
      </div>
      {wheel.error ? <ErrorState error={wheel.error} onRetry={wheel.reload} /> : null}
      {!wheel.data && !wheel.error ? <LoadingState /> : null}
      {wheel.data && tab === 'offers' && <OffersTab view={wheel.data} reload={wheel.reload} />}
      {wheel.data && tab === 'wheel' && <WheelTab key={wheel.data.publishedAt ?? 'draft'} view={wheel.data} reload={wheel.reload} timezone={location?.timezone ?? 'UTC'} />}
      {wheel.data && tab === 'rewards' && <RewardsTab timezone={location?.timezone ?? 'UTC'} />}
      {wheel.data && tab === 'report' && <ReportTab today={wheel.data.today} />}
    </section>
  );
}

// ——— Offers ———

function offerSummary(offer: SpinWheelOfferView, currency: string): string {
  return rewardDescription({ ...offer, title: offer.name }, currency);
}

function OffersTab({ view, reload }: { view: SpinWheelView; reload: () => void }) {
  const notify = useNotify();
  const [editing, setEditing] = useState<SpinWheelOfferView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SpinWheelOfferView | null>(null);

  async function toggle(offer: SpinWheelOfferView) {
    try {
      await apiRequest('PUT', `/spin-wheel/offers/${offer.id}`, { body: { ...offerInput(offer), isActive: !offer.isActive } });
      notify(offer.isActive ? `${offer.name} deactivated.` : `${offer.name} activated.`);
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
    reload();
  }

  return (
    <div className="ui-list-panel">
      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Add offer
        </Button>
      </div>
      {view.offers.length === 0 ? (
        <EmptyState message="No offers yet." hint="Add offers such as 10% off the next stay, a free welcome drink, or Better luck next time." icon="gift" />
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Offers">
            <thead>
              <tr>
                <th>Offer</th>
                <th>Type</th>
                <th>Conditions</th>
                <th>Winners</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {view.offers.map((offer) => {
                const actions: RowAction[] = [
                  { label: 'Edit', icon: 'edit', tone: 'blue', onSelect: () => setEditing(offer) },
                  { label: offer.isActive ? 'Deactivate' : 'Activate', icon: offer.isActive ? 'toggleOff' : 'toggleOn', tone: 'amber', onSelect: () => void toggle(offer) },
                ];
                if (!offer.inUse) actions.push({ label: 'Delete', icon: 'trash', tone: 'red', onSelect: () => setDeleting(offer) });
                return (
                  <tr key={offer.id}>
                    <td>
                      <div className="font-semibold">{offer.name}</div>
                      <div className="text-xs text-slate-500">{offerSummary(offer, view.currencyCode)}</div>
                    </td>
                    <td className="text-sm">{SPIN_OFFER_KIND_LABELS[offer.kind]}</td>
                    <td className="text-xs text-slate-600 dark:text-slate-300">
                      {[
                        offer.validFrom || offer.validUntil ? `Offer ${offer.validFrom ? formatDay(offer.validFrom) : '…'} – ${offer.validUntil ? formatDay(offer.validUntil) : '…'}` : null,
                        offer.kind !== 'NO_PRIZE' ? `Reward valid ${offer.rewardValidDays} days` : null,
                        offer.roomTypeIds.length ? `Room types: ${offer.roomTypeIds.map((id) => view.roomTypes.find((t) => t.id === id)?.name ?? '?').join(', ')}` : null,
                        offer.kind === 'PERCENT_DISCOUNT' || offer.kind === 'AMOUNT_DISCOUNT' ? (offer.combinable ? 'Can combine with other discounts' : 'Not with other discounts') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="text-sm tabular-nums">
                      {offer.kind === 'NO_PRIZE' ? '—' : offer.winners}
                      {offer.maxWinners !== null ? ` / ${offer.maxWinners}` : ''}
                    </td>
                    <td>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${offer.isActive ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{offer.isActive ? 'Active' : 'Inactive'}</span>
                    </td>
                    <td className="text-right">
                      <RowActions label={`Actions for offer ${offer.name}`} actions={actions} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing !== null && (
        <OfferDialog
          offer={editing === 'new' ? null : editing}
          view={view}
          onClose={() => setEditing(null)}
          onSaved={(name, created) => {
            notify(created ? `Offer ${name} added.` : `Offer ${name} saved.`);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        icon="trash"
        title={`Delete offer ${deleting?.name ?? ''}?`}
        confirmLabel="Delete offer"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await apiRequest('DELETE', `/spin-wheel/offers/${deleting!.id}`);
          notify(`Offer ${deleting!.name} deleted.`);
          reload();
        }}
      />
    </div>
  );
}

// The fields an offer is saved with.
function offerInput(offer: SpinWheelOfferView): SpinWheelOfferInput {
  return {
    name: offer.name,
    kind: offer.kind,
    value: offer.value,
    maxDiscountAmount: offer.maxDiscountAmount,
    minBillAmount: offer.minBillAmount,
    appliesTo: offer.appliesTo,
    roomTypeIds: offer.roomTypeIds,
    combinable: offer.combinable,
    validFrom: offer.validFrom,
    validUntil: offer.validUntil,
    rewardValidDays: offer.rewardValidDays,
    maxWinners: offer.maxWinners,
    terms: offer.terms,
    isActive: offer.isActive,
  };
}

interface OfferForm {
  name: string;
  kind: SpinOfferKind;
  value: string;
  maxDiscountAmount: string;
  minBillAmount: string;
  appliesTo: SpinOfferScope;
  roomTypeIds: string[];
  combinable: boolean;
  validFrom: string;
  validUntil: string;
  rewardValidDays: string;
  maxWinners: string;
  terms: string;
  isActive: boolean;
}

function OfferDialog({ offer, view, onClose, onSaved }: { offer: SpinWheelOfferView | null; view: SpinWheelView; onClose: () => void; onSaved: (name: string, created: boolean) => void }) {
  const [form, setForm] = useState<OfferForm>(() => ({
    name: offer?.name ?? '',
    kind: offer?.kind ?? 'PERCENT_DISCOUNT',
    value: offer?.value ? String(Number(offer.value)) : '',
    maxDiscountAmount: offer?.maxDiscountAmount ?? '',
    minBillAmount: offer?.minBillAmount ?? '',
    appliesTo: offer?.appliesTo ?? 'ROOM_CHARGES',
    roomTypeIds: offer?.roomTypeIds ?? [],
    combinable: offer?.combinable ?? false,
    validFrom: offer?.validFrom ?? '',
    validUntil: offer?.validUntil ?? '',
    rewardValidDays: String(offer?.rewardValidDays ?? 90),
    maxWinners: offer?.maxWinners !== null && offer?.maxWinners !== undefined ? String(offer.maxWinners) : '',
    terms: offer?.terms ?? '',
    isActive: offer?.isActive ?? true,
  }));
  const set = <K extends keyof OfferForm>(key: K, value: OfferForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const discount = form.kind === 'PERCENT_DISCOUNT' || form.kind === 'AMOUNT_DISCOUNT';
  const currency = view.currencyCode;

  function problems(): string[] {
    const list: string[] = [];
    if (form.name.trim().length < 2) list.push('Enter the offer name (at least 2 characters).');
    if (discount && (!MONEY.test(form.value) || Number(form.value) <= 0)) list.push('Enter the discount value (more than 0).');
    if (form.kind === 'PERCENT_DISCOUNT' && Number(form.value) > 100) list.push('A percentage discount can be at most 100%.');
    if (form.maxDiscountAmount && !MONEY.test(form.maxDiscountAmount)) list.push('Enter the maximum discount as an amount.');
    if (form.minBillAmount && !MONEY.test(form.minBillAmount)) list.push('Enter the minimum bill as an amount.');
    if (!/^\d{1,3}$/.test(form.rewardValidDays) || Number(form.rewardValidDays) < 1 || Number(form.rewardValidDays) > 365) list.push('A reward can be valid for 1 to 365 days.');
    if (form.maxWinners && (!/^\d{1,6}$/.test(form.maxWinners) || Number(form.maxWinners) < 1)) list.push('Most winners must be a whole number of at least 1.');
    if (form.validFrom && form.validUntil && form.validUntil < form.validFrom) list.push('The offer end date must be on or after its start date.');
    return list;
  }

  return (
    <ConfirmDialog
      open
      size="lg"
      title={offer ? `Edit offer ${offer.name}` : 'Add offer'}
      confirmLabel={offer ? 'Save offer' : 'Add offer'}
      onClose={onClose}
      onConfirm={async () => {
        const list = problems();
        if (list.length) throw new FormValidationError(list);
        const body: SpinWheelOfferInput = {
          name: form.name.trim(),
          kind: form.kind,
          value: discount ? form.value : null,
          maxDiscountAmount: form.kind === 'PERCENT_DISCOUNT' && form.maxDiscountAmount ? form.maxDiscountAmount : null,
          minBillAmount: discount && form.minBillAmount ? form.minBillAmount : null,
          appliesTo: form.appliesTo,
          roomTypeIds: discount ? form.roomTypeIds : [],
          combinable: discount && form.combinable,
          validFrom: form.validFrom || null,
          validUntil: form.validUntil || null,
          rewardValidDays: Number(form.rewardValidDays),
          maxWinners: form.kind !== 'NO_PRIZE' && form.maxWinners ? Number(form.maxWinners) : null,
          terms: form.terms.trim() || null,
          isActive: form.isActive,
        };
        if (offer) await apiRequest('PUT', `/spin-wheel/offers/${offer.id}`, { body });
        else await apiRequest('POST', '/spin-wheel/offers', { body });
        onSaved(body.name, !offer);
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="offer-name" label="Offer name">
          <input id="offer-name" className={inputClass} maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="10% off your next stay" />
        </Field>
        <Field id="offer-kind" label="Type">
          <select id="offer-kind" className={inputClass} value={form.kind} onChange={(e) => set('kind', e.target.value as SpinOfferKind)}>
            {SPIN_OFFER_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {SPIN_OFFER_KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </Field>
        {discount && (
          <>
            <Field id="offer-value" label={form.kind === 'PERCENT_DISCOUNT' ? 'Discount (%)' : `Discount (${currency})`}>
              <input id="offer-value" inputMode="decimal" className={inputClass} value={form.value} onChange={(e) => set('value', e.target.value.trim())} />
            </Field>
            {form.kind === 'PERCENT_DISCOUNT' ? (
              <Field id="offer-max" label={`Maximum discount (${currency})`} hint="Optional">
                <input id="offer-max" inputMode="decimal" className={inputClass} value={form.maxDiscountAmount} onChange={(e) => set('maxDiscountAmount', e.target.value.trim())} />
              </Field>
            ) : (
              <span className="hidden sm:block" />
            )}
            <Field id="offer-min" label={`Minimum bill before tax (${currency})`} hint="Optional">
              <input id="offer-min" inputMode="decimal" className={inputClass} value={form.minBillAmount} onChange={(e) => set('minBillAmount', e.target.value.trim())} />
            </Field>
            <Field id="offer-scope" label="Applies to">
              <select id="offer-scope" className={inputClass} value={form.appliesTo} onChange={(e) => set('appliesTo', e.target.value as SpinOfferScope)}>
                {SPIN_OFFER_SCOPES.map((scope) => (
                  <option key={scope} value={scope}>
                    {SPIN_OFFER_SCOPE_LABELS[scope]}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        <Field id="offer-from" label="Offer starts" hint="Optional: guests can win it from this day">
          <input id="offer-from" type="date" className={inputClass} value={form.validFrom} onChange={(e) => set('validFrom', e.target.value)} />
        </Field>
        <Field id="offer-until" label="Offer ends" hint="Optional: last day it can be won">
          <input id="offer-until" type="date" className={inputClass} value={form.validUntil} onChange={(e) => set('validUntil', e.target.value)} />
        </Field>
        {form.kind !== 'NO_PRIZE' && (
          <>
            <Field id="offer-days" label="Reward valid for (days)">
              <input id="offer-days" inputMode="numeric" className={inputClass} value={form.rewardValidDays} onChange={(e) => set('rewardValidDays', e.target.value.trim())} />
            </Field>
            <Field id="offer-winners" label="Most winners" hint="Optional: once reached, this offer cannot be won">
              <input id="offer-winners" inputMode="numeric" className={inputClass} value={form.maxWinners} onChange={(e) => set('maxWinners', e.target.value.trim())} />
            </Field>
          </>
        )}
      </div>
      {discount && (
        <div className="mt-4 flex flex-col gap-3">
          {view.roomTypes.length > 0 && (
            <fieldset className="m-0 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Room types (none ticked: all room types)</legend>
              <div className="flex flex-wrap gap-3">
                {view.roomTypes.map((type) => (
                  <label key={type.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-emerald-600"
                      checked={form.roomTypeIds.includes(type.id)}
                      onChange={(e) => set('roomTypeIds', e.target.checked ? [...form.roomTypeIds, type.id] : form.roomTypeIds.filter((id) => id !== type.id))}
                    />
                    {type.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={form.combinable} onChange={(e) => set('combinable', e.target.checked)} />
            Can be combined with other discounts on the bill
          </label>
        </div>
      )}
      <div className="mt-4">
        <Field id="offer-terms" label="Terms shown to the guest" hint="Optional">
          <textarea id="offer-terms" rows={2} maxLength={500} className={inputClass} value={form.terms} onChange={(e) => set('terms', e.target.value)} />
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} />
        Active
      </label>
    </ConfirmDialog>
  );
}

// ——— Wheel ———

interface SegmentForm {
  key: number;
  label: string;
  color: string;
  offerId: string;
  probabilityPercent: string;
}

let segmentKey = 0;

function WheelTab({ view, reload, timezone }: { view: SpinWheelView; reload: () => void; timezone: string }) {
  const notify = useNotify();
  const [spins, setSpins] = useState(String(view.spinsPerFeedback));
  const [limit, setLimit] = useState<SpinRewardLimit>(view.rewardLimit);
  const [message, setMessage] = useState(view.thankYouMessage ?? '');
  const [segments, setSegments] = useState<SegmentForm[]>(() => view.segments.map((s) => ({ key: segmentKey++, label: s.label, color: s.color, offerId: s.offerId, probabilityPercent: String(Number(s.probabilityPercent)) })));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const preview = useWheelRotation();
  const offers = view.offers;
  const offerById = useMemo(() => new Map(offers.map((o) => [o.id, o])), [offers]);
  const total = segments.reduce((sum, s) => sum + (PERCENT.test(s.probabilityPercent) ? toCents(s.probabilityPercent) : 0), 0) / 100;
  const totalOk = segments.length > 0 && segments.every((s) => PERCENT.test(s.probabilityPercent)) && probabilitiesTotal100(segments.map((s) => s.probabilityPercent));
  const update = (key: number, patch: Partial<SegmentForm>) => setSegments((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  function addSegment() {
    const offer = offers.find((o) => o.isActive) ?? offers[0];
    setSegments((list) => [...list, { key: segmentKey++, label: offer ? offer.name.slice(0, 40) : '', color: SPIN_SEGMENT_COLORS[list.length % SPIN_SEGMENT_COLORS.length]!, offerId: offer?.id ?? '', probabilityPercent: '' }]);
  }

  function problems(): string[] {
    const list: string[] = [];
    if (!/^\d$/.test(spins) || Number(spins) < 1 || Number(spins) > SPIN_WHEEL_MAX_SPINS) list.push(`Spins per feedback must be 1 to ${SPIN_WHEEL_MAX_SPINS}.`);
    if (segments.some((s) => !s.label.trim())) list.push('Give every segment a label.');
    if (segments.some((s) => !s.offerId)) list.push('Choose an offer for every segment.');
    if (segments.some((s) => !PERCENT.test(s.probabilityPercent) || Number(s.probabilityPercent) > 100)) list.push('Enter each chance as a percentage from 0 to 100 (at most two decimals).');
    else if (segments.length > 0 && !totalOk) list.push(`The chances must total exactly 100% (now ${total.toFixed(2)}%).`);
    return list;
  }

  async function save() {
    const list = problems();
    setErrors(list);
    if (list.length) return;
    setSaving(true);
    try {
      await apiRequest('PUT', '/spin-wheel', {
        body: {
          spinsPerFeedback: Number(spins),
          rewardLimit: limit,
          thankYouMessage: message.trim() || null,
          segments: segments.map((s) => ({ label: s.label.trim(), color: s.color, offerId: s.offerId, probabilityPercent: s.probabilityPercent })),
        },
      });
      notify('Spin wheel saved.');
      reload();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setSaving(false);
    }
  }

  async function publish(on: boolean) {
    try {
      await apiRequest('POST', on ? '/spin-wheel/publish' : '/spin-wheel/unpublish');
      notify(on ? 'Spin wheel published. Guests can spin it from their link.' : 'Spin wheel unpublished.');
      reload();
    } catch (error) {
      setErrors(errorMessages(error));
    }
  }

  // A test spin in the browser only, with the chances as entered (nothing is saved or won).
  function testSpin() {
    if (!totalOk) {
      setErrors([`The chances must total exactly 100% (now ${total.toFixed(2)}%) before a test spin.`]);
      return;
    }
    const weights = segments.map((s) => toCents(s.probabilityPercent));
    const index = pickWeighted(weights, Math.floor(Math.random() * 10_000));
    setTestResult(null);
    preview.spinTo(index, segments.length);
    setTimeout(() => setTestResult(segments[index]?.label ?? null), 4200);
  }

  if (offers.length === 0) return <Alert tone="info" title="Add offers first">Add a few offers in the Offers tab, then put them on the wheel here.</Alert>;
  const savedSame = JSON.stringify(segments.map((s) => ({ label: s.label, color: s.color, offerId: s.offerId, probabilityPercent: Number(s.probabilityPercent) }))) === JSON.stringify(view.segments.map((s) => ({ label: s.label, color: s.color, offerId: s.offerId, probabilityPercent: Number(s.probabilityPercent) })));

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="ui-card flex min-w-0 flex-col gap-4 p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="wheel-spins" label="Spins per confirmed feedback">
            <input id="wheel-spins" inputMode="numeric" className={inputClass} value={spins} onChange={(e) => setSpins(e.target.value.trim())} />
          </Field>
          <Field id="wheel-limit" label="Reward limit">
            <select id="wheel-limit" className={inputClass} value={limit} onChange={(e) => setLimit(e.target.value as SpinRewardLimit)}>
              {SPIN_REWARD_LIMITS.map((value) => (
                <option key={value} value={value}>
                  {SPIN_REWARD_LIMIT_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id="wheel-message" label="Thank-you message on the guest's page" hint="Optional">
          <textarea id="wheel-message" rows={2} maxLength={500} className={inputClass} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="ui-section-title m-0">Segments</h2>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${totalOk ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200'}`} data-testid="chance-total">
            Total {total.toFixed(2)}% {totalOk ? '✓' : '(must be 100%)'}
          </span>
        </div>
        {segments.length === 0 && <p className="m-0 text-sm text-slate-500">No segments yet. A wheel needs {SPIN_WHEEL_MIN_SEGMENTS} to {SPIN_WHEEL_MAX_SEGMENTS}.</p>}
        <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Segments">
          {segments.map((s, index) => {
            const offer = offerById.get(s.offerId);
            return (
              <li key={s.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1.4fr)_7rem_auto] sm:items-end dark:border-slate-700">
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
                  Colour
                  <input type="color" aria-label={`Colour of segment ${index + 1}`} className="h-10 w-12 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5" value={s.color} onChange={(e) => update(s.key, { color: e.target.value })} />
                </label>
                <Field id={`segment-label-${s.key}`} label={`Segment ${index + 1} label`}>
                  <input id={`segment-label-${s.key}`} className={inputClass} maxLength={40} value={s.label} onChange={(e) => update(s.key, { label: e.target.value })} />
                </Field>
                <Field id={`segment-offer-${s.key}`} label="Offer">
                  <select id={`segment-offer-${s.key}`} className={inputClass} value={s.offerId} onChange={(e) => update(s.key, { offerId: e.target.value })}>
                    <option value="">Choose…</option>
                    {offers.map((o) => (
                      <option key={o.id} value={o.id} disabled={!o.isActive && o.id !== s.offerId}>
                        {o.name}
                        {o.isActive ? '' : ' (inactive)'}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id={`segment-chance-${s.key}`} label="Chance %">
                  <input id={`segment-chance-${s.key}`} inputMode="decimal" className={inputClass} value={s.probabilityPercent} onChange={(e) => update(s.key, { probabilityPercent: e.target.value.trim() })} />
                </Field>
                <Button variant="secondary" size="sm" aria-label={`Remove segment ${index + 1}`} onClick={() => setSegments((list) => list.filter((x) => x.key !== s.key))}>
                  <Icon name="trash" className="h-4 w-4" />
                </Button>
                {offer && !offer.isActive && <p className="col-span-full m-0 text-xs text-red-600">This offer is inactive: choose another before publishing.</p>}
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={addSegment} disabled={segments.length >= SPIN_WHEEL_MAX_SEGMENTS}>
            <Icon name="plus" className="h-[18px] w-[18px]" />
            Add segment
          </Button>
        </div>
        <FormErrors messages={errors} />
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button onClick={() => void save()} busy={saving}>
            Save wheel
          </Button>
          {view.isPublished ? (
            <Button variant="secondary" onClick={() => void publish(false)}>
              Unpublish
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => void publish(true)} disabled={!savedSame || view.segments.length < SPIN_WHEEL_MIN_SEGMENTS}>
              Publish wheel
            </Button>
          )}
          {!savedSame && <span className="self-center text-xs text-amber-700 dark:text-amber-300">Unsaved changes</span>}
          {view.isPublished && view.publishedAt && <span className="self-center text-xs text-slate-500">Published {formatDateTimeIn(view.publishedAt, timezone)}</span>}
        </div>
      </div>

      <aside className="ui-card flex flex-col items-center gap-4 p-5 xl:sticky xl:top-4" aria-label="Wheel preview">
        <h2 className="ui-section-title m-0 self-start">Preview</h2>
        <SpinWheelGraphic slices={segments.map((s) => ({ label: s.label || '…', color: s.color }))} rotation={preview.rotation} durationMs={preview.spinning ? 4000 : 0} size={300} onSpinEnd={preview.done} />
        <Button variant="secondary" onClick={testSpin} disabled={preview.spinning || segments.length < SPIN_WHEEL_MIN_SEGMENTS}>
          Test spin
        </Button>
        <p className="m-0 min-h-5 text-sm font-semibold" role="status" data-testid="test-spin-result">
          {testResult ? `Test result: ${testResult}` : ''}
        </p>
        <p className="m-0 text-center text-xs text-slate-500">A test spin uses the chances above in this browser only. Real spins are picked on the server.</p>
      </aside>
    </div>
  );
}

// ——— Rewards ———

// The rewards guests won, newest first, searched by code, guest, phone, room, or bill. Free items (a beverage, late
// checkout) are marked as given here; discount codes are used at checkout.
function RewardsTab({ timezone }: { timezone: string }) {
  const notify = useNotify();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const list = useApiQuery<SpinWheelRewardList>('/spin-wheel/rewards', { search: search || undefined, page, pageSize });
  const [giving, setGiving] = useState<SpinWheelRewardRow | null>(null);
  const data = list.data;

  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(input.trim());
    setPage(1);
  }

  return (
    <div className="ui-card flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm text-slate-500">Mark free-item rewards as given here. Discount codes are used at checkout.</p>
        <form onSubmit={apply} role="search" className="flex min-w-[14rem] flex-1 gap-2 sm:max-w-[340px]">
          <label htmlFor="reward-search" className="sr-only">
            Search rewards
          </label>
          <div className="relative flex min-w-0 flex-1 items-center">
            <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
            <input id="reward-search" className={searchInputClass} placeholder="Code, guest, phone, room, bill" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" className="rounded-full! py-2!">
            Search
          </Button>
        </form>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {list.loading && !data ? <LoadingState /> : null}
      {data && data.items.length === 0 && <EmptyState message={search ? 'No reward matches this search.' : 'No rewards won yet.'} />}
      {data && data.items.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Spin wheel rewards">
            <thead>
              <tr>
                <th>Code</th>
                <th>Reward</th>
                <th>Guest</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((row) => (
                <tr key={row.id} data-testid={`reward-${row.id}`}>
                  <td>
                    <div className="font-mono font-semibold">{row.code}</div>
                    <div className="text-xs text-slate-500">Won {formatDateTimeIn(row.createdAt, timezone)}</div>
                  </td>
                  <td className="text-sm">{rewardDescription(row, row.currencyCode)}</td>
                  <td>
                    <div className="font-semibold">{row.guest.fullName}</div>
                    <div className="text-xs text-slate-500">
                      Room {row.roomNumber}
                      {row.stayBillNumber ? ` · Bill ${row.stayBillNumber}` : ''}
                      {row.guest.phone ? ` · ${row.guest.phone}` : ''}
                    </div>
                  </td>
                  <td className="text-sm">
                    <div>{GUEST_REWARD_STATE_LABELS[row.state]}</div>
                    <div className="text-xs text-slate-500">
                      {row.state === 'ISSUED' ? `Until ${formatDay(row.expiresOn)}` : ''}
                      {row.state === 'EXPIRED' ? `On ${formatDay(row.expiresOn)}` : ''}
                      {row.redeemedAt ? `${formatDateTimeIn(row.redeemedAt, timezone)}${row.redeemedByName ? ` by ${row.redeemedByName}` : ''}` : ''}
                      {row.redeemedBillNumber ? ` · bill ${row.redeemedBillNumber}` : ''}
                    </div>
                  </td>
                  <td className="text-right">
                    {row.kind === 'FREE_ITEM' && row.state === 'ISSUED' ? (
                      <Button size="sm" variant="secondary" onClick={() => setGiving(row)}>
                        <Icon name="gift" className="h-4 w-4" />
                        Mark given
                      </Button>
                    ) : (
                      <span className="text-xs text-slate-400">{row.kind !== 'FREE_ITEM' && row.state === 'ISSUED' ? 'Used at checkout' : '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}
      <ConfirmDialog
        open={giving !== null}
        title={`Mark ${giving?.code ?? ''} as given?`}
        description={giving ? `${giving.title} for ${giving.guest.fullName}. A reward can be given only once.` : undefined}
        confirmLabel="Mark given"
        icon="gift"
        onClose={() => setGiving(null)}
        onConfirm={async () => {
          try {
            await apiRequest('POST', `/spin-wheel/rewards/${giving!.id}/redeem`);
            notify(`Reward ${giving!.code} marked as given.`);
          } finally {
            list.reload();
          }
        }}
      />
    </div>
  );
}

// ——— Report ———

function addDaysTo(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function ReportTab({ today }: { today: string }) {
  const [from, setFrom] = useState(addDaysTo(today, -29));
  const [to, setTo] = useState(today);
  const valid = Boolean(from && to && from <= to);
  const report = useApiQuery<SpinWheelReport>(valid ? '/spin-wheel/report' : null, { from, to });
  const data = report.data;
  const money = (amount: string) => (data ? formatMoney(amount, data.currencyCode) : amount);
  const cards: [string, string | number][] = data
    ? [
        ['Spins', data.spins],
        ['Rewards issued', data.rewardsIssued],
        ['Rewards redeemed', data.rewardsRedeemed],
        ['Not used yet', data.rewardsPending],
        ['Expired', data.rewardsExpired],
        ['Discount given', money(data.discountRedeemed)],
      ]
    : [];

  function downloadCsv(r: SpinWheelReport) {
    const quote = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const rows: (string | number)[][] = [
      ['Spin wheel report', `${r.from} to ${r.to}`],
      [],
      ...cards.map(([label, value]) => [label, label === 'Discount given' ? r.discountRedeemed : value]),
      [],
      ['Offer', 'Type', 'Wins', 'Redeemed', `Discount given (${r.currencyCode})`],
      ...r.offers.map((o) => [o.name, SPIN_OFFER_KIND_LABELS[o.kind], o.wins, o.redeemed, o.discountRedeemed]),
    ];
    // A byte-order mark so Excel reads the file as UTF-8.
    const blob = new Blob([`﻿${rows.map((row) => row.map(quote).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `spin-wheel-report-${r.from}-to-${r.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="ui-card flex flex-wrap items-end gap-3 p-4">
        <Field id="report-from" label="From">
          <input id="report-from" type="date" className={inputClass} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field id="report-to" label="To">
          <input id="report-to" type="date" className={inputClass} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </Field>
        {data && (
          <Button variant="secondary" onClick={() => downloadCsv(data)}>
            <Icon name="download" className="h-[18px] w-[18px]" />
            Export CSV (Excel)
          </Button>
        )}
        {!valid && <p className="m-0 text-sm text-red-600">The start date must be on or before the end date.</p>}
      </div>
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {valid && !data && !report.error ? <LoadingState /> : null}
      {data && (
        <>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-5" aria-label="Spin wheel figures">
            {cards.map(([label, value]) => (
              <li key={label} className="ui-card p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
              </li>
            ))}
          </ul>
          <div className="ui-list-panel">
            <h2 className="ui-section-title m-0">Most popular offers</h2>
            {data.offers.length === 0 ? (
              <EmptyState message="No spins in this period." />
            ) : (
              <div className="ui-table-wrap">
                <table className="ui-table" aria-label="Offers won">
                  <thead>
                    <tr>
                      <th>Offer</th>
                      <th>Type</th>
                      <th className="text-right">Wins</th>
                      <th className="text-right">Redeemed</th>
                      <th className="text-right">Discount given</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.offers.map((o) => (
                      <tr key={o.offerId}>
                        <td className="font-semibold">{o.name}</td>
                        <td className="text-sm">{SPIN_OFFER_KIND_LABELS[o.kind]}</td>
                        <td className="text-right tabular-nums">{o.wins}</td>
                        <td className="text-right tabular-nums">{o.redeemed}</td>
                        <td className="text-right tabular-nums">{money(o.discountRedeemed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
