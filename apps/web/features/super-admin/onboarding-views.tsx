'use client';
// Super Admin → Onboarding (owner request 2026-12-18, "Customer Business Onboarding System"): the business registrations
// sent from /register-business. The list filters by status (with counts) and searches; the detail page shows everything
// the owner sent, the review (status, internal remarks, other registrations and logins with the same email or phone), the
// setup that activation creates (suggested from the registration until saved), and the actions: Approve, Reject, Reopen,
// Back to review, and Activate, which creates the business, its first location, room types, and the Admin login, and shows
// the Admin's one-time password with links to the next steps (floors and rooms, subscription).
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  BUSINESS_APPLICATION_STATUS_LABELS,
  BUSINESS_APPLICATION_STATUSES,
  GRC_NUMBERING_LABELS,
  formatCustomGrc,
  ONBOARDING_LIMITS,
  ONBOARDING_MODULE_LABELS,
  ONBOARDING_USER_ROLE_LABELS,
  PROPERTY_TYPE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
  type BusinessActivationResult,
  type BusinessApplicationCounts,
  type BusinessApplicationDetail,
  type BusinessApplicationRow,
  type BusinessApplicationSetup,
  type BusinessApplicationStatus,
  formatClock,
} from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages, FormValidationError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { FilterPills, ListStates, PageTitle, SearchBox, usePaged } from './resellers/reseller-console-views';

// Badge colours (StatusBadge picks a tone from the word).
const BADGE: Record<BusinessApplicationStatus, string> = { SUBMITTED: 'PENDING', IN_REVIEW: 'IN_PROGRESS', ON_HOLD: 'ON_HOLD', APPROVED: 'APPROVED', ACTIVATED: 'ACTIVE', REJECTED: 'REJECTED' };

function ApplicationBadge({ status }: { status: BusinessApplicationStatus }) {
  return <StatusBadge status={BADGE[status]} label={BUSINESS_APPLICATION_STATUS_LABELS[status]} />;
}

// The list.
export function OnboardingListView() {
  const [status, setStatus] = useState<BusinessApplicationStatus | ''>('');
  const [search, setSearch] = useState('');
  const list = usePaged<BusinessApplicationRow>('/super-admin/business-applications', { status: status || undefined, search: search || undefined });
  // An activated registration is a business now and stays.
  const bulkDelete: BulkDelete = {
    kind: ['registration', 'registrations'],
    rows: (list.data?.items ?? []).filter((row) => row.status !== 'ACTIVATED').map((row) => ({ id: row.id, name: `${row.referenceNumber} · ${row.businessName}`, path: `/super-admin/business-applications/${row.id}` })),
    description: 'The registration is deleted with everything the owner sent and its saved setup. This cannot be undone.',
    onDeleted: list.reload,
  };
  const rowDelete = useRowDelete(bulkDelete);
  const counts = (list.data as { counts?: BusinessApplicationCounts } | undefined)?.counts;
  const labels = Object.fromEntries(BUSINESS_APPLICATION_STATUSES.map((s) => [s, counts ? `${BUSINESS_APPLICATION_STATUS_LABELS[s]} (${counts[s]})` : BUSINESS_APPLICATION_STATUS_LABELS[s]])) as Record<BusinessApplicationStatus, string>;

  return (
    <section className="flex flex-col gap-4">
      <PageTitle
        title="Onboarding"
        action={
          <a href="/register-business" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
            <Icon name="link" className="h-4 w-4" />
            Open the registration form
          </a>
        }
      />
      <p className="m-0 text-sm text-slate-500">Businesses that registered online. Review each one, configure the setup, approve it, and activate it to create the business and its Admin login.</p>
      <div className="ui-list-panel">
        <div className="ui-list-header flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <FilterPills
            label="Filter registrations"
            options={BUSINESS_APPLICATION_STATUSES}
            labels={labels}
            value={status}
            onChange={(next) => {
              setStatus(next);
              list.firstPage();
            }}
          />
          <SearchBox
            id="onboarding-search"
            label="Search reference, business, owner, phone, email, or city"
            onSearch={(value) => {
              setSearch(value);
              list.firstPage();
            }}
          />
        </div>
        <ListStates state={list} empty="No registrations match these filters." />
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable bulkDelete={bulkDelete} aria-label="Business registrations">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Business</th>
                  <th>Owner</th>
                  <th>Rooms</th>
                  <th>Plan</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((row) => (
                  <tr key={row.id}>
                    <td className="font-mono text-xs">{row.referenceNumber}</td>
                    <td>
                      <span className="font-medium">{row.businessName}</span>
                      <p className="m-0 text-xs text-slate-400">
                        {PROPERTY_TYPE_LABELS[row.propertyType]} · {row.city}, {row.state}
                      </p>
                    </td>
                    <td>
                      {row.ownerName}
                      <p className="m-0 text-xs text-slate-400">
                        {row.phone} · {row.email}
                      </p>
                    </td>
                    <td>{row.totalRooms}</td>
                    <td>{row.interestedPlan ? SUBSCRIPTION_PLAN_LABELS[row.interestedPlan] : '—'}</td>
                    <td className="whitespace-nowrap">{formatDateTime(row.createdAt)}</td>
                    <td>
                      <ApplicationBadge status={row.status} />
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                      <Link href={`/super-admin/onboarding/${row.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 no-underline hover:underline" aria-label={`Open registration ${row.referenceNumber} of ${row.businessName}`}>
                        Open
                        <Icon name="chevronRight" className="h-4 w-4" />
                      </Link>
                      {rowDelete.can(row.id) && <RowActions label={`Actions for registration ${row.referenceNumber}`} actions={rowDelete.actions(row.id)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {rowDelete.dialog}
        {list.pagination}
      </div>
    </section>
  );
}

// What the Super Admin should do next, by status.
const NEXT_STEP: Record<BusinessApplicationStatus, string> = {
  SUBMITTED: 'New registration. Review the details, call the owner if needed, then check and save the setup below.',
  IN_REVIEW: 'In review. Check and save the setup below, then approve.',
  ON_HOLD: 'On hold. Waiting for the owner; approve or reject when ready.',
  APPROVED: 'Approved. Activate to create the business, its location, room types, and the Admin login.',
  ACTIVATED: 'Activated. The business exists; finish floors, rooms, and the subscription on its pages.',
  REJECTED: 'Rejected. Reopen it to review it again.',
};

// One registration.
export function OnboardingDetailView() {
  const { applicationId } = useParams<{ applicationId: string }>();
  const notify = useNotify();
  const query = useApiQuery<BusinessApplicationDetail>(`/super-admin/business-applications/${applicationId}`);
  const [app, setApp] = useState<BusinessApplicationDetail | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [confirm, setConfirm] = useState<'approve' | 'activate' | 'unapprove' | null>(null);
  const [result, setResult] = useState<BusinessActivationResult | null>(null);
  const [actionErrors, setActionErrors] = useState<string[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the latest answer of the server
    if (query.data) setApp(query.data);
  }, [query.data]);

  if (query.error) return <ErrorState error={query.error} onRetry={query.reload} />;
  if (!app) return <LoadingState />;
  const a = app;
  const base = `/super-admin/business-applications/${a.id}`;

  async function run(action: () => Promise<BusinessApplicationDetail>, message: string) {
    setActionErrors([]);
    try {
      setApp(await action());
      notify(message);
    } catch (error) {
      setActionErrors(errorMessages(error));
    }
  }

  const open = ['SUBMITTED', 'IN_REVIEW', 'ON_HOLD'].includes(a.status);
  const created = Boolean(a.created.businessId);

  return (
    <section className="flex flex-col gap-5">
      <Link href="/super-admin/onboarding" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
        <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
        Onboarding
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="ui-page-title m-0">{a.businessName}</h1>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className="font-mono">{a.referenceNumber}</span>
            <span>· Received {formatDateTime(a.createdAt)}</span>
            <ApplicationBadge status={a.status} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Registration actions">
          {open && a.status !== 'IN_REVIEW' && (
            <Button variant="secondary" onClick={() => void run(() => apiRequest('PATCH', base, { body: { status: 'IN_REVIEW' } }), 'Marked in review.')}>
              Mark in review
            </Button>
          )}
          {open && a.status !== 'ON_HOLD' && (
            <Button variant="secondary" onClick={() => void run(() => apiRequest('PATCH', base, { body: { status: 'ON_HOLD' } }), 'Put on hold.')}>
              Put on hold
            </Button>
          )}
          {open && (
            <Button onClick={() => setConfirm('approve')} disabled={!a.setupSaved} title={a.setupSaved ? undefined : 'Save the setup first'}>
              <Icon name="checkCircle" className="h-[18px] w-[18px]" />
              Approve
            </Button>
          )}
          {a.status === 'APPROVED' && !created && (
            <Button variant="secondary" onClick={() => setConfirm('unapprove')}>
              Back to review
            </Button>
          )}
          {a.status === 'APPROVED' && (
            <Button onClick={() => setConfirm('activate')}>
              <Icon name="rocket" className="h-[18px] w-[18px]" />
              {created ? 'Finish activation' : 'Activate business'}
            </Button>
          )}
          {(open || (a.status === 'APPROVED' && !created)) && (
            <Button variant="softDanger" onClick={() => setRejecting(true)}>
              Reject
            </Button>
          )}
          {a.status === 'REJECTED' && (
            <Button variant="secondary" onClick={() => void run(() => apiRequest('POST', `${base}/reopen`), 'Registration reopened.')}>
              Reopen
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200" role="status" data-testid="onboarding-next-step">
        {NEXT_STEP[a.status]}
        {a.status === 'APPROVED' && created && ' Activation stopped part-way; Finish activation continues from where it stopped.'}
        {!a.setupSaved && open && ' Approve opens once the setup is saved.'}
      </div>
      <FormErrors messages={actionErrors} />

      {a.status === 'ACTIVATED' && a.created.businessId && <NextSteps businessId={a.created.businessId} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-5">
          <SubmittedDetails app={a} />
          <SetupForm key={`${a.updatedAt}-${a.setupSaved}`} app={a} onSaved={(next) => setApp(next)} />
        </div>
        <aside className="flex flex-col gap-5" aria-label="Review">
          <ReviewPanel key={a.updatedAt} app={a} onSaved={(next) => setApp(next)} />
          <Card title="History">
            <dl className="m-0 flex flex-col gap-1.5 text-sm">
              <Row label="Received">{formatDateTime(a.createdAt)}</Row>
              <Row label="Terms accepted">{formatDateTime(a.termsAcceptedAt)}</Row>
              <Row label="Last review">{a.reviewedAt ? `${formatDateTime(a.reviewedAt)}${a.reviewedBy ? ` · ${a.reviewedBy}` : ''}` : '—'}</Row>
              <Row label="Approved">{a.approvedAt ? formatDateTime(a.approvedAt) : '—'}</Row>
              <Row label="Activated">{a.activatedAt ? formatDateTime(a.activatedAt) : '—'}</Row>
              {a.rejectionReason && <Row label="Rejected because">{a.rejectionReason}</Row>}
            </dl>
          </Card>
          <Card title="Same email or phone">
            {a.matches.length === 0 ? (
              <p className="m-0 text-sm text-slate-500">No other registration or login uses this email or phone.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm" data-testid="onboarding-matches">
                {a.matches.map((match) => (
                  <li key={match.label} className="flex items-start gap-2">
                    <Icon name={match.kind === 'USER' ? 'user' : 'clipboard'} className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    {match.link ? (
                      <Link href={match.link} className="text-brand-700 hover:underline">
                        {match.label}
                      </Link>
                    ) : (
                      match.label
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={confirm === 'approve'}
        title={`Approve ${a.businessName}?`}
        description="The saved setup is checked again. After approval, Activate creates the business."
        confirmLabel="Approve"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          setApp(await apiRequest<BusinessApplicationDetail>('POST', `${base}/approve`));
          notify('Registration approved.');
        }}
      />
      <ConfirmDialog
        open={confirm === 'unapprove'}
        title="Back to review?"
        description="The approval is withdrawn; nothing has been created yet."
        confirmLabel="Back to review"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          setApp(await apiRequest<BusinessApplicationDetail>('POST', `${base}/unapprove`));
          notify('Back in review.');
        }}
      />
      <ConfirmDialog
        open={confirm === 'activate'}
        title={`Activate ${a.setup.businessName}?`}
        description={`This creates the business, the location ${a.setup.locationName} (${a.setup.locationCode}), ${a.setup.roomTypes.length} room type${a.setup.roomTypes.length === 1 ? '' : 's'}, and the Admin login ${a.setup.adminEmail}. The Admin’s temporary password is shown once.`}
        confirmLabel="Activate"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            const done = await apiRequest<BusinessActivationResult>('POST', `${base}/activate`);
            setApp(done.application);
            setResult(done);
            notify('Business activated.');
          } catch (error) {
            // Whatever was created is kept; reload so the page shows it and "Finish activation".
            query.reload();
            throw error;
          }
        }}
      />
      <RejectDialog open={rejecting} onClose={() => setRejecting(false)} onDone={(next) => setApp(next)} base={base} />
      {result && <ActivationResultDialog result={result} onClose={() => setResult(null)} />}
    </section>
  );
}

function Card({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="ui-card flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="m-0 text-base font-extrabold text-slate-800 dark:text-white">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="m-0 min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}

// Everything the owner sent: the business, owner, billing and check-out, plan and features, then every location with its
// rooms and the business users (owner request 2026-12-18). Registrations sent before locations were asked show their one
// property instead.
function SubmittedDetails({ app: a }: { app: BusinessApplicationDetail }) {
  const f = a.form;
  const money = (rate: string) => `₹${Number(rate).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const grc =
    f.grcMode === 'CUSTOM'
      ? `Custom: ${formatCustomGrc(f.grcPrefix ?? '', f.grcDigits ?? 4, f.grcStartNumber ?? 1)} onwards`
      : f.grcMode === 'STANDARD'
        ? GRC_NUMBERING_LABELS.STANDARD
        : '—';
  const checkout =
    f.stayTimingPolicy === 'TWENTY_FOUR_HOURS'
      ? 'Arrival time (24 hours)'
      : f.checkInTime && f.checkOutTime
        ? `Fixed: check-in ${formatClock(f.checkInTime)}, check-out ${formatClock(f.checkOutTime)}`
        : '—';
  const sections: { title: string; rows: [string, ReactNode][] }[] = [
    {
      title: 'Business',
      rows: [
        ['Business name', f.businessName],
        ['Registered name', f.legalName ?? '—'],
        ['Type', PROPERTY_TYPE_LABELS[f.propertyType]],
        ['Contact number', f.businessPhone ? <a key="bp" href={`tel:${f.businessPhone.replace(/[^0-9+]/g, '')}`}>{f.businessPhone}</a> : '—'],
        ['GSTIN', f.gstin ?? '—'],
        ['City', [f.city, f.state, f.country].filter(Boolean).join(', ')],
      ],
    },
    {
      title: 'Owner',
      rows: [
        ['Name', [f.ownerName, f.designation].filter(Boolean).join(', ')],
        ['Email', <a key="e" href={`mailto:${f.email}`}>{f.email}</a>],
        ['Mobile', <a key="p" href={`tel:${f.phone.replace(/[^0-9+]/g, '')}`}>{f.phone}</a>],
        ['WhatsApp', f.whatsapp ?? '—'],
      ],
    },
    {
      title: 'Billing and check-out',
      rows: [
        ['Tax rate', f.gstRatePercent === null ? '—' : `${f.gstRatePercent}%`],
        ['GRC numbers', grc],
        ['Check-out type', checkout],
        ['Locations', `${f.branches.length || f.locationsCount} · ${f.totalRooms} room${f.totalRooms === 1 ? '' : 's'} in total`],
      ],
    },
    {
      title: 'Plan and features',
      rows: [
        ['Plan', f.interestedPlan ? SUBSCRIPTION_PLAN_LABELS[f.interestedPlan] : 'Not sure yet'],
        ['Features', f.modules.map((m) => ONBOARDING_MODULE_LABELS[m]).join(', ') || '—'],
        ['Referred by', a.referral ? `${a.referral.businessName} (${a.referral.code})` : '—'],
        ['Notes', f.notes ?? '—'],
      ],
    },
  ];
  const locations =
    f.branches.length > 0
      ? f.branches
      : [{ name: f.propertyName, address: [f.addressLine, f.postalCode].filter(Boolean).join(' ') || '—', rooms: f.totalRooms, floors: f.floors, roomTypes: f.roomTypes }];
  const heading = 'm-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500';
  return (
    <Card title="Registration details">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {sections.map((section) => (
          <div key={section.title}>
            <h3 className={heading}>{section.title}</h3>
            <dl className="m-0 flex flex-col gap-1.5 text-sm">
              {section.rows.map(([label, value]) => (
                <Row key={label} label={label}>
                  {value}
                </Row>
              ))}
            </dl>
          </div>
        ))}
      </div>
      {locations.map((location, i) => (
        <section key={i} aria-label={`Registered location ${i + 1}`} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <h3 className={heading}>
            Location {i + 1}: {location.name}
          </h3>
          <p className="m-0 mb-2 text-sm">
            {location.address} · {location.rooms} room{location.rooms === 1 ? '' : 's'}
            {location.floors ? ` on ${location.floors} floor${location.floors === 1 ? '' : 's'}` : ''}
          </p>
          {location.roomTypes.length > 0 ? (
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label={`Room types of location ${i + 1}`}>
                <thead>
                  <tr>
                    <th>Room type</th>
                    <th>Rooms</th>
                    <th>Price / night</th>
                    <th>Guests</th>
                  </tr>
                </thead>
                <tbody>
                  {location.roomTypes.map((type) => (
                    <tr key={type.name}>
                      <td>{type.name}</td>
                      <td>{type.rooms}</td>
                      <td>{money(type.rate)}</td>
                      <td>{type.capacity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="m-0 text-sm text-slate-500">No room types given.</p>
          )}
        </section>
      ))}
      <div>
        <h3 className={heading}>Business users</h3>
        {f.businessUsers.length > 0 ? (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Registered business users">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {f.businessUsers.map((user) => (
                  <tr key={user.email}>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{ONBOARDING_USER_ROLE_LABELS[user.role]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="m-0 text-sm text-slate-500">Only the owner.</p>
        )}
      </div>
    </Card>
  );
}

// Internal remarks.
function ReviewPanel({ app, onSaved }: { app: BusinessApplicationDetail; onSaved: (next: BusinessApplicationDetail) => void }) {
  const id = useId();
  const notify = useNotify();
  const [remarks, setRemarks] = useState(app.internalRemarks ?? '');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const changed = remarks.trim() !== (app.internalRemarks ?? '');
  return (
    <Card title="Internal remarks">
      <Field id={id} label="Notes for the team (never shown to the owner)">
        <textarea id={id} rows={4} maxLength={2000} className={`${inputClass} resize-y`} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      <FormErrors messages={errors} />
      <Button
        variant="secondary"
        disabled={!changed}
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setErrors([]);
          try {
            onSaved(await apiRequest<BusinessApplicationDetail>('PATCH', `/super-admin/business-applications/${app.id}`, { body: { internalRemarks: remarks.trim() || null } }));
            notify('Remarks saved.');
          } catch (error) {
            setErrors(errorMessages(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        Save remarks
      </Button>
    </Card>
  );
}

// Common time zones (any IANA zone can be typed).
const TIME_ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Kathmandu', 'Asia/Colombo', 'Asia/Singapore', 'Europe/London', 'UTC'];

// What activation creates.
function SetupForm({ app, onSaved }: { app: BusinessApplicationDetail; onSaved: (next: BusinessApplicationDetail) => void }) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const notify = useNotify();
  const [s, setS] = useState<BusinessApplicationSetup>(app.setup);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const editable = ['SUBMITTED', 'IN_REVIEW', 'ON_HOLD', 'APPROVED'].includes(app.status);
  // Parts activation has already created keep their values (change them on the business's pages).
  const lockBusiness = Boolean(app.created.businessId);
  const lockLocation = Boolean(app.created.locationId);
  const lockAdmin = Boolean(app.created.adminUserId);
  const set = <K extends keyof BusinessApplicationSetup>(key: K, value: BusinessApplicationSetup[K]) => setS((current) => ({ ...current, [key]: value }));
  const setType = (index: number, key: keyof BusinessApplicationSetup['roomTypes'][number], value: string | number) =>
    setS((current) => ({ ...current, roomTypes: current.roomTypes.map((type, i) => (i === index ? { ...type, [key]: value } : type)) }));
  const input = (key: keyof BusinessApplicationSetup, label: string, opts: { locked?: boolean; required?: boolean; type?: string; list?: string; upper?: boolean; maxLength?: number } = {}) => (
    <Field id={id(key)} label={label} required={opts.required !== false}>
      <input
        id={id(key)}
        type={opts.type ?? 'text'}
        list={opts.list}
        maxLength={opts.maxLength}
        className={`${inputClass} ${opts.upper ? 'uppercase' : ''}`}
        readOnly={!editable || opts.locked}
        value={(s[key] as string | null) ?? ''}
        onChange={(e) => set(key, (e.target.value || (opts.required === false ? null : '')) as never)}
      />
    </Field>
  );

  async function save() {
    setErrors([]);
    if (s.roomTypes.some((type) => !type.name.trim())) return setErrors(['Enter each room type name.']);
    setBusy(true);
    try {
      onSaved(await apiRequest<BusinessApplicationDetail>('PUT', `/super-admin/business-applications/${app.id}/setup`, { body: s }));
      notify('Setup saved.');
    } catch (error) {
      setErrors(error instanceof FormValidationError ? error.messages : errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Setup"
      action={
        app.setupSaved ? (
          <StatusBadge status="ACTIVE" label="Saved" />
        ) : (
          <StatusBadge status="PENDING" label="Suggested, not saved" />
        )
      }
    >
      <p className="m-0 text-sm text-slate-500">
        What activation creates. Filled in from the registration; check and change anything, then save. The same rules as the business, location, room type, and user pages apply.
      </p>
      <fieldset className="m-0 grid grid-cols-1 gap-4 border-0 p-0 sm:grid-cols-2" aria-label="Business">
        <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Business{lockBusiness ? ' (created)' : ''}</legend>
        {input('businessName', 'Business name', { locked: lockBusiness, maxLength: 160 })}
        {input('legalName', 'Registered company name', { locked: lockBusiness, required: false, maxLength: 200 })}
        {input('contactEmail', 'Business email', { locked: lockBusiness, type: 'email', maxLength: 254 })}
        {input('contactPhone', 'Business phone', { locked: lockBusiness, maxLength: 40 })}
        <div className="sm:col-span-2">{input('businessAddress', 'Business address', { locked: lockBusiness, maxLength: 500 })}</div>
      </fieldset>
      <fieldset className="m-0 grid grid-cols-1 gap-4 border-0 p-0 sm:grid-cols-3" aria-label="First location">
        <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">First location{lockLocation ? ' (created)' : ''}</legend>
        {input('locationName', 'Location name', { locked: lockLocation, maxLength: 160 })}
        {input('locationCode', 'Location code', { locked: lockLocation, upper: true, maxLength: 12 })}
        {input('locationPhone', 'Location phone', { locked: lockLocation, required: false, maxLength: 40 })}
        <div className="sm:col-span-3">{input('locationAddress', 'Location address', { locked: lockLocation, maxLength: 500 })}</div>
        {input('timezone', 'Time zone', { locked: lockLocation, list: id('zones'), maxLength: 64 })}
        <datalist id={id('zones')}>
          {TIME_ZONES.map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        {input('currencyCode', 'Currency', { locked: lockLocation, upper: true, maxLength: 3 })}
        {input('taxRatePercent', 'Tax rate (%)', { locked: lockLocation, maxLength: 6 })}
        {input('taxNumber', 'GSTIN / tax number', { locked: lockLocation, required: false, upper: true, maxLength: 30 })}
        {input('checkInTime', 'Check-in time', { locked: lockLocation, type: 'time' })}
        {input('checkOutTime', 'Check-out time', { locked: lockLocation, type: 'time' })}
      </fieldset>
      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0" aria-label="Room types to create">
        <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Room types</legend>
        {s.roomTypes.length === 0 && <p className="m-0 text-sm text-slate-500">No room types; add them later on the business page.</p>}
        {s.roomTypes.map((type, i) => (
          <div key={i} role="group" aria-label={`Setup room type ${i + 1}`} className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end dark:bg-slate-800/60">
            <Field id={id(`n${i}`)} label={`Room type ${i + 1}`} required>
              <input id={id(`n${i}`)} className={inputClass} maxLength={80} readOnly={!editable} value={type.name} onChange={(e) => setType(i, 'name', e.target.value)} />
            </Field>
            <Field id={id(`c${i}`)} label="Guests" required>
              <input id={id(`c${i}`)} inputMode="numeric" className={inputClass} readOnly={!editable} value={type.capacity} onChange={(e) => setType(i, 'capacity', Number(e.target.value.replace(/\D/g, '')) || 0)} />
            </Field>
            <Field id={id(`r${i}`)} label="Price / night" required>
              <input id={id(`r${i}`)} inputMode="decimal" className={inputClass} readOnly={!editable} value={type.rate} onChange={(e) => setType(i, 'rate', e.target.value.replace(/[^\d.]/g, ''))} />
            </Field>
            <Field id={id(`x${i}`)} label="Extra bed" required>
              <input id={id(`x${i}`)} inputMode="decimal" className={inputClass} readOnly={!editable} value={type.extraBedRate} onChange={(e) => setType(i, 'extraBedRate', e.target.value.replace(/[^\d.]/g, ''))} />
            </Field>
            {editable && (
              <Button variant="softDanger" size="sm" aria-label={`Remove setup room type ${i + 1}`} onClick={() => setS((current) => ({ ...current, roomTypes: current.roomTypes.filter((_, j) => j !== i) }))}>
                <Icon name="minus" className="h-4 w-4" />
              </Button>
            )}
          </div>
        ))}
        {editable && s.roomTypes.length < ONBOARDING_LIMITS.roomTypesMax && (
          <Button variant="secondary" size="sm" className="w-fit" onClick={() => setS((current) => ({ ...current, roomTypes: [...current.roomTypes, { name: '', capacity: 2, rate: '0', extraBedRate: '0' }] }))}>
            <Icon name="plus" className="h-4 w-4" />
            Add room type
          </Button>
        )}
      </fieldset>
      <fieldset className="m-0 grid grid-cols-1 gap-4 border-0 p-0 sm:grid-cols-2" aria-label="Admin login">
        <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Admin login{lockAdmin ? ' (created)' : ''}</legend>
        {input('adminName', 'Admin name', { locked: lockAdmin, maxLength: 120 })}
        {input('adminEmail', 'Admin login email', { locked: lockAdmin, type: 'email', maxLength: 254 })}
      </fieldset>
      <FormErrors messages={errors} />
      {editable && (
        <div>
          <Button onClick={() => void save()} busy={busy}>
            Save setup
          </Button>
        </div>
      )}
    </Card>
  );
}

function RejectDialog({ open, onClose, onDone, base }: { open: boolean; onClose: () => void; onDone: (next: BusinessApplicationDetail) => void; base: string }) {
  const id = useId();
  const notify = useNotify();
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      open={open}
      title="Reject this registration?"
      description="The reason is kept with the registration. It can be reopened later."
      confirmLabel="Reject"
      tone="danger"
      onClose={onClose}
      onConfirm={async () => {
        if (reason.trim().length < 3) throw new FormValidationError(['Enter the reason for rejecting.']);
        onDone(await apiRequest<BusinessApplicationDetail>('POST', `${base}/reject`, { body: { reason: reason.trim() } }));
        notify('Registration rejected.');
        setReason('');
      }}
    >
      <Field id={id} label="Reason for rejecting" required>
        <textarea id={id} rows={3} maxLength={500} className={`${inputClass} resize-y`} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}

// Where to go next after activation.
function NextSteps({ businessId }: { businessId: string }) {
  const links: [string, string, string][] = [
    [`/super-admin/businesses/${businessId}`, 'Open the business', 'building'],
    [`/super-admin/businesses/new?id=${businessId}&step=floors`, 'Set up floors and rooms', 'floors'],
    [`/super-admin/subscriptions/${businessId}/new`, 'Add the subscription', 'payments'],
  ];
  return (
    <nav aria-label="Next steps" className="flex flex-wrap gap-2">
      {links.map(([href, label, icon]) => (
        <Link key={href} href={href} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 no-underline hover:border-brand-300 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <Icon name={icon as 'building'} className="h-[18px] w-[18px]" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

function ActivationResultDialog({ result, onClose }: { result: BusinessActivationResult; onClose: () => void }) {
  const notify = useNotify();
  const businessId = result.application.created.businessId!;
  return (
    <ConfirmDialog
      open
      title="Business activated"
      description="The business, its first location, room types, and the Admin login are ready. A business can sign in once it has a subscription."
      confirmLabel="Done"
      icon="checkCircle"
      onClose={onClose}
      onConfirm={async () => {}}
    >
      <div className="flex flex-col gap-3 text-sm" data-testid="activation-result">
        <p className="m-0">
          Admin login: <span className="font-semibold">{result.adminEmail}</span>
        </p>
        {result.temporaryPassword ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <p className="m-0 font-semibold">Temporary password (shown only now)</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="rounded-lg bg-white px-2 py-1 text-base font-bold" data-testid="activation-password">
                {result.temporaryPassword}
              </code>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Copy the temporary password"
                onClick={async () => {
                  await navigator.clipboard.writeText(result.temporaryPassword!);
                  notify('Password copied.');
                }}
              >
                <Icon name="copy" className="h-4 w-4" />
              </Button>
            </div>
            <p className="m-0 mt-2 text-xs">Share it with the owner privately. A new one can be made later with Reset password on the user’s page.</p>
          </div>
        ) : (
          <p className="m-0 text-slate-500">The Admin login was created by an earlier activation; use Reset password on the user’s page for a new password.</p>
        )}
        <NextSteps businessId={businessId} />
      </div>
    </ConfirmDialog>
  );
}
