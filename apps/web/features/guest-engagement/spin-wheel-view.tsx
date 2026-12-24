// Spin Wheel Offers page (/spin-wheel, owner request 2026-12-06), for Admins: the wheel (segments with label, colour,
// offer, and chance totalling 100%, a preview with a test spin, and publishing), where each segment's offer (a discount,
// a free item, or "no prize") is chosen, added, or edited right in the segment (owner request 2026-12-14: no separate
// offer list; the Wheel tab comes first), the rewards guests won (free items are marked as given here; owner request 2026-12-06, after the Guest
// Feedback page was removed), and the report for a date range with a CSV export (opens in Excel). The server checks
// everything again.
'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  GUEST_REWARD_STATE_LABELS,
  SPIN_OFFER_KIND_LABELS,
  SPIN_OFFER_KINDS,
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
  type SpinRewardLimit,
  type SpinWheelOfferInput,
  type SpinWheelOfferView,
  type SpinWheelReport,
  type SpinWheelRewardList,
  type SpinWheelRewardRow,
  type SpinWheelView,
} from '@hms/shared';
import { DateRangeField } from '@/components/ui/date-range-field';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DeleteButton } from '@/components/ui/delete-record';
import { Field, FormErrors, inputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn, formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { SpinWheelGraphic, useWheelRotation } from './spin-wheel-graphic';

type Tab = 'wheel' | 'rewards' | 'report';
const TABS: [Tab, string][] = [
  ['wheel', 'Wheel'],
  ['rewards', 'Rewards'],
  ['report', 'Report'],
];
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

// What a number box keeps while typing (owner request 2026-12-18 "fix this": a chance of 1000000 could be typed): digits
// with one point and at most two decimals; a percentage above 100 is not taken (the box keeps its last value).
function typedAmount(next: string, previous: string, maxValue?: number): string {
  const text = next.trim();
  if (text === '') return '';
  if (!/^\d{0,10}(\.\d{0,2})?$/.test(text)) return previous;
  if (maxValue !== undefined && Number(text) > maxValue) return previous;
  return text;
}
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// The page.
export function SpinWheelView() {
  const { info, can } = useBusinessSession();
  const allowed = can('spinWheel.manage');
  const [tab, setTab] = useState<Tab>('wheel');
  const wheel = useApiQuery<SpinWheelView>(allowed ? '/spin-wheel' : null);
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="Only Admins can manage the spin wheel." />;
  const location = info.locations.find((l) => l.id === info.activeLocationId);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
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
      {wheel.data && tab === 'wheel' && <WheelTab key={wheel.data.publishedAt ?? 'draft'} view={wheel.data} reload={wheel.reload} timezone={location?.timezone ?? 'UTC'} />}
      {wheel.data && tab === 'rewards' && <RewardsTab timezone={location?.timezone ?? 'UTC'} />}
      {wheel.data && tab === 'report' && <ReportTab today={wheel.data.today} />}
    </section>
  );
}

// ——— Offers (set in each wheel segment) ———

// Each segment sets its offer's type and discount right in the segment (owner request 2026-12-14 "type and discount
// fields directly add to segment section no need edit popup"). Saving the wheel creates or updates the offer behind each
// segment; an existing offer keeps its other settings (maximum discount, dates, terms...). Won rewards keep their own
// copy of the title, type, and value, so editing an offer never changes a reward already won.

// Whether a type takes a discount value.
const hasValue = (kind: SpinOfferKind) => kind === 'PERCENT_DISCOUNT' || kind === 'AMOUNT_DISCOUNT';

// The offer to save for a segment: the existing offer's settings (or the defaults for a new one) with the segment's
// name, type, and discount.
function offerBody(existing: SpinWheelOfferView | undefined, name: string, kind: SpinOfferKind, value: string): SpinWheelOfferInput {
  return {
    name,
    kind,
    value: hasValue(kind) ? value : null,
    maxDiscountAmount: kind === 'PERCENT_DISCOUNT' ? (existing?.maxDiscountAmount ?? null) : null,
    minBillAmount: hasValue(kind) ? (existing?.minBillAmount ?? null) : null,
    appliesTo: existing?.appliesTo ?? 'ROOM_CHARGES',
    roomTypeIds: hasValue(kind) ? (existing?.roomTypeIds ?? []) : [],
    combinable: hasValue(kind) ? (existing?.combinable ?? false) : false,
    validFrom: existing?.validFrom ?? null,
    validUntil: existing?.validUntil ?? null,
    rewardValidDays: existing?.rewardValidDays ?? 90,
    maxWinners: kind === 'NO_PRIZE' ? null : (existing?.maxWinners ?? null),
    terms: existing?.terms ?? null,
    isActive: true,
  };
}

// Whether an offer already matches a segment's name, type, and discount (and is active).
function offerMatches(offer: SpinWheelOfferView | undefined, name: string, kind: SpinOfferKind, value: string): boolean {
  if (!offer || !offer.isActive || offer.name !== name || offer.kind !== kind) return false;
  return hasValue(kind) ? Number(offer.value) === Number(value) : true;
}

// ——— Wheel ———

interface SegmentForm {
  key: number;
  label: string;
  color: string;
  /** The offer behind the segment ('' until the wheel is saved). */
  offerId: string;
  kind: SpinOfferKind;
  value: string;
  probabilityPercent: string;
}

let segmentKey = 0;

function WheelTab({ view, reload, timezone }: { view: SpinWheelView; reload: () => void; timezone: string }) {
  const notify = useNotify();
  const [spins, setSpins] = useState(String(view.spinsPerFeedback));
  const [limit, setLimit] = useState<SpinRewardLimit>(view.rewardLimit);
  const [message, setMessage] = useState(view.thankYouMessage ?? '');
  const [segments, setSegments] = useState<SegmentForm[]>(() =>
    view.segments.map((s) => {
      const offer = view.offers.find((o) => o.id === s.offerId);
      return { key: segmentKey++, label: s.label, color: s.color, offerId: s.offerId, kind: offer?.kind ?? 'PERCENT_DISCOUNT', value: offer?.value ? String(Number(offer.value)) : '', probabilityPercent: String(Number(s.probabilityPercent)) };
    }),
  );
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
    setSegments((list) => [...list, { key: segmentKey++, label: '', color: SPIN_SEGMENT_COLORS[list.length % SPIN_SEGMENT_COLORS.length]!, offerId: '', kind: 'PERCENT_DISCOUNT', value: '', probabilityPercent: '' }]);
  }

  function problems(): string[] {
    const list: string[] = [];
    if (!/^\d$/.test(spins) || Number(spins) < 1 || Number(spins) > SPIN_WHEEL_MAX_SPINS) list.push(`Spins per feedback must be 1 to ${SPIN_WHEEL_MAX_SPINS}.`);
    if (segments.some((s) => !s.label.trim())) list.push('Give every segment a label.');
    if (segments.some((s) => hasValue(s.kind) && (!MONEY.test(s.value) || Number(s.value) <= 0))) list.push('Enter the discount for every discount segment (more than 0).');
    if (segments.some((s) => s.kind === 'PERCENT_DISCOUNT' && Number(s.value) > 100)) list.push('A percentage discount can be at most 100%.');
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
      // The offer behind each segment: kept when it already matches; updated when only this segment uses it; otherwise
      // a new offer (so segments that shared an offer can differ).
      const offerIds: string[] = [];
      for (const s of segments) {
        const name = s.label.trim();
        const existing = offerById.get(s.offerId);
        const value = hasValue(s.kind) ? s.value : '';
        if (existing && offerMatches(existing, name, s.kind, value)) offerIds.push(existing.id);
        else if (existing && segments.filter((x) => x.offerId === existing.id).length === 1) offerIds.push((await apiRequest<SpinWheelOfferView>('PUT', `/spin-wheel/offers/${existing.id}`, { body: offerBody(existing, name, s.kind, value) })).id);
        else offerIds.push((await apiRequest<SpinWheelOfferView>('POST', '/spin-wheel/offers', { body: offerBody(existing, name, s.kind, value) })).id);
      }
      setSegments((list) => list.map((s, i) => ({ ...s, offerId: offerIds[i] ?? s.offerId })));
      await apiRequest('PUT', '/spin-wheel', {
        body: {
          spinsPerFeedback: Number(spins),
          rewardLimit: limit,
          thankYouMessage: message.trim() || null,
          segments: segments.map((s, i) => ({ label: s.label.trim(), color: s.color, offerId: offerIds[i]!, probabilityPercent: s.probabilityPercent })),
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

  const offersSame = segments.every((s) => offerMatches(offerById.get(s.offerId), s.label.trim(), s.kind, s.value));
  const savedSame = offersSame && JSON.stringify(segments.map((s) => ({ label: s.label, color: s.color, offerId: s.offerId, probabilityPercent: Number(s.probabilityPercent) }))) === JSON.stringify(view.segments.map((s) => ({ label: s.label, color: s.color, offerId: s.offerId, probabilityPercent: Number(s.probabilityPercent) })));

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
            return (
              <li key={s.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1.3fr)_7rem_6rem_auto] sm:items-end dark:border-slate-700">
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
                  Colour
                  <input type="color" aria-label={`Colour of segment ${index + 1}`} className="h-10 w-12 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5" value={s.color} onChange={(e) => update(s.key, { color: e.target.value })} />
                </label>
                <Field id={`segment-label-${s.key}`} label={`Segment ${index + 1} label`}>
                  <input id={`segment-label-${s.key}`} className={inputClass} maxLength={40} placeholder="10% OFF" value={s.label} onChange={(e) => update(s.key, { label: e.target.value })} />
                </Field>
                <Field id={`segment-type-${s.key}`} label="Type">
                  <select id={`segment-type-${s.key}`} className={inputClass} value={s.kind} onChange={(e) => update(s.key, { kind: e.target.value as SpinOfferKind })}>
                    {SPIN_OFFER_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {SPIN_OFFER_KIND_LABELS[kind]}
                      </option>
                    ))}
                  </select>
                </Field>
                {hasValue(s.kind) ? (
                  <Field id={`segment-value-${s.key}`} label={s.kind === 'PERCENT_DISCOUNT' ? 'Discount (%)' : `Discount (${view.currencyCode})`}>
                    <input id={`segment-value-${s.key}`} inputMode="decimal" className={inputClass} value={s.value} maxLength={s.kind === 'PERCENT_DISCOUNT' ? 6 : 13} onChange={(e) => update(s.key, { value: typedAmount(e.target.value, s.value, s.kind === 'PERCENT_DISCOUNT' ? 100 : undefined) })} />
                  </Field>
                ) : (
                  <span className="hidden sm:block" aria-hidden="true" />
                )}
                <Field id={`segment-chance-${s.key}`} label="Chance %">
                  <input id={`segment-chance-${s.key}`} inputMode="decimal" className={inputClass} value={s.probabilityPercent} maxLength={6} onChange={(e) => update(s.key, { probabilityPercent: typedAmount(e.target.value, s.probabilityPercent, 100) })} />
                </Field>
                <Button variant="secondary" size="sm" aria-label={`Remove segment ${index + 1}`} onClick={() => setSegments((list) => list.filter((x) => x.key !== s.key))}>
                  <Icon name="trash" className="h-4 w-4" />
                </Button>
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
  const [deleting, setDeleting] = useState<SpinWheelRewardRow | null>(null);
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
          <DataTable
            aria-label="Spin wheel rewards"
            bulkDelete={{
              kind: ['reward', 'rewards'],
              rows: data.items.filter((row) => row.state !== 'REDEEMED').map((row) => ({ id: row.id, name: `${row.code} · ${row.guest.fullName}`, path: `/spin-wheel/rewards/${row.id}` })),
              description: 'The codes will stop working and the rewards are removed from this list. This cannot be undone.',
              onDeleted: list.reload,
            }}
          >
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
                    <div className="inline-flex flex-wrap items-center justify-end gap-2">
                      {row.kind === 'FREE_ITEM' && row.state === 'ISSUED' ? (
                        <Button size="sm" variant="secondary" onClick={() => setGiving(row)}>
                          <Icon name="gift" className="h-4 w-4" />
                          Mark given
                        </Button>
                      ) : row.kind !== 'FREE_ITEM' && row.state === 'ISSUED' ? (
                        <span className="text-xs text-slate-400">Used at checkout</span>
                      ) : null}
                      {/* A redeemed reward is part of a bill and of the report, so only unused ones can be deleted. */}
                      {row.state === 'REDEEMED' ? <span className="text-xs text-slate-400">—</span> : <DeleteButton small kind="reward" name={row.code} onClick={() => setDeleting(row)} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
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
        open={deleting !== null}
        tone="danger"
        icon="trash"
        title={`Delete reward ${deleting?.code ?? ''}?`}
        description={deleting ? `${deleting.title} for ${deleting.guest.fullName}. The code will stop working and the reward is removed from this list. This cannot be undone.` : undefined}
        confirmLabel="Delete reward"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          try {
            await apiRequest('DELETE', `/spin-wheel/rewards/${deleting!.id}`);
            notify(`Reward ${deleting!.code} deleted.`);
          } finally {
            list.reload();
          }
        }}
      />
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
        {/* One date range field (owner request 2026-12-23; separate From / To dates before). */}
        <DateRangeField
          idBase="report"
          label="Dates"
          value={{ from, to }}
          onChange={(range) => {
            setFrom(range.from);
            setTo(range.to);
          }}
          buttonClassName="w-[17rem] py-2.5!"
        />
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
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-6" aria-label="Spin wheel figures">
            {cards.map(([label, value]) => (
              <li key={label} className="ui-card min-w-0 p-4">
                <div className="truncate text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
                <div className="mt-1 truncate text-2xl font-bold tabular-nums" title={String(value)}>{value}</div>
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
