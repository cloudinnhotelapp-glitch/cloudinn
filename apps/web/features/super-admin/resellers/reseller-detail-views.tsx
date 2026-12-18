// Super Admin detail pages for Reseller Management (owner request 2026-12-07): reviewing one referral (approve, reject,
// remarks, create the reseller account with the password the Super Admin sets, link the business it became, history) and
// one reseller account (edit, enable or disable, set a new password, wallets). There is no temporary password and no
// forced change at first sign-in (owner decision 2026-12-07).
'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { RESELLER_APPLICATION_STATUS_LABELS, RESELLER_TYPE_DESCRIPTIONS, RESELLER_TYPE_LABELS, RESELLER_TYPES, type Paginated, type ResellerAccountDetail, type ResellerAccountRow, type ResellerApplicationDetail, type ResellerStatus, type ResellerType } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { PasswordInput } from '@/components/ui/password-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { commissionRule } from '@/features/resellers/reseller-format';
import { QuoteSummary } from '@/features/resellers/reseller-quote';
import { WalletCards } from '@/features/resellers/reseller-pages';
import { BusinessSelect } from '../business-select';
import { DeleteReferralDialog, DeleteResellerDialog } from './reseller-console-views';

const API = '/super-admin/resellers';

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
          <dd className="m-0 whitespace-pre-wrap break-words font-medium text-slate-900 dark:text-slate-100">{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

// ───────────── Referral review ─────────────

type ReviewAction = 'approve' | 'reject' | 'remarks' | 'account' | 'link' | 'unlink' | 'delete';

export function ApplicationDetailView({ applicationId }: { applicationId: string }) {
  const notify = useNotify();
  const { data, error, loading, reload } = useApiQuery<ResellerApplicationDetail>(`${API}/applications/${applicationId}`);
  const router = useRouter();
  const [action, setAction] = useState<ReviewAction | null>(null);
  const [remarks, setRemarks] = useState('');
  const [reason, setReason] = useState('');
  const [account, setAccount] = useState({
    name: '',
    email: '',
    phone: '',
    username: '',
    password: '',
    type: 'BULK' as ResellerType,
  });
  // Where the new locations are (approval creates them; editable later in the business setup).
  const [placement, setPlacement] = useState({ timezone: 'Asia/Kolkata', currencyCode: 'INR' });
  const [link, setLink] = useState({ businessId: '', resellerId: '' });
  const resellers = useApiQuery<Paginated<ResellerAccountRow>>(action === 'link' && data && !data.reseller ? `${API}/accounts` : null, { status: 'ACTIVE', pageSize: 100 });

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;

  function open(next: ReviewAction) {
    if (!data) return;
    setRemarks(data.internalRemarks ?? '');
    setReason('');
    if (next === 'account') {
      const base = data.contactName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 40);
      setAccount({
        name: data.contactName,
        email: data.email,
        phone: data.phone,
        username: base.length >= 3 ? base : `reseller.${data.id.slice(0, 6)}`,
        password: '',
        type: 'BULK',
      });
    }
    if (next === 'link') setLink({ businessId: '', resellerId: data.reseller?.id ?? '' });
    setAction(next);
  }

  const canCreateAccount = data.status === 'APPROVED' && !data.createdReseller && !data.reseller;
  const canLink = data.status === 'APPROVED' && !data.referral;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="ui-page-title">{data.businessName}</h1>
          <StatusBadge status={data.status} label={RESELLER_APPLICATION_STATUS_LABELS[data.status]} />
        </div>
        <div className="flex flex-wrap gap-2">
          {data.status === 'PENDING_REVIEW' && (
            <>
              <Button onClick={() => open('approve')}>Approve</Button>
              <Button variant="softDanger" onClick={() => open('reject')}>
                Reject
              </Button>
            </>
          )}
          {canCreateAccount && <Button onClick={() => open('account')}>Create reseller account</Button>}
          {canLink && (
            <Button variant={canCreateAccount ? 'secondary' : 'primary'} onClick={() => open('link')}>
              Link to business
            </Button>
          )}
          {/* Unlink (owner request 2026-12-07): only while the business has no commission under this link. */}
          {data.referral && (
            <Button
              variant="softDanger"
              disabled={data.referral.commissions > 0}
              title={data.referral.commissions > 0 ? 'This business already has commission under this link, so the link is kept for the wallet history.' : undefined}
              onClick={() => open('unlink')}
            >
              Unlink business
            </Button>
          )}
          <Button variant="secondary" onClick={() => open('remarks')}>
            Internal remarks
          </Button>
          {/* Delete (owner request 2026-12-07): refused once commission was earned under the link. */}
          <Button variant="softDanger" disabled={!data.canDelete} title={data.canDelete ? undefined : 'This referral has commission under its link, so it is kept for the wallet history.'} onClick={() => open('delete')}>
            <Icon name="trash" className="h-4 w-4" />
            Delete
          </Button>
        </div>
      </div>

      <Panel title="Business details" icon="building">
        <Facts
          items={[
            ['Owner / contact', data.contactName],
            ['Email', data.email],
            ['Phone', data.phone],
            // City, country, and remarks are shown only for referrals that have them (the form no longer asks, 2026-12-07).
            ...(data.city ? ([['City', data.city]] as [string, ReactNode][]) : []),
            ...(data.country ? ([['Country', data.country]] as [string, ReactNode][]) : []),
            ['Address', data.address],
            ...(data.remarks ? ([['Remarks', data.remarks]] as [string, ReactNode][]) : []),
            ['Submitted', formatDateTime(data.createdAt)],
            ['Source', data.source === 'PUBLIC_FORM' ? 'Public referral form' : 'Reseller app'],
          ]}
        />
      </Panel>
      {(data.locations.length > 0 || data.quote) && (
        <Panel title="Locations and quote" icon="bed">
          <div className="grid gap-4 md:grid-cols-2">
            <table className="ui-table" aria-label="Locations">
              <thead>
                <tr>
                  <th>Location</th>
                  <th className="text-right">Rooms</th>
                </tr>
              </thead>
              <tbody>
                {data.locations.map((location, index) => (
                  <tr key={index}>
                    <td>{location.name}</td>
                    <td className="text-right tabular-nums">{location.rooms || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.quote && (
              <div className="flex flex-col gap-1">
                <QuoteSummary quote={data.quote} />
                <p className="m-0 text-xs text-slate-500">As shown to the {data.source === 'PUBLIC_FORM' ? 'person who sent the public form' : 'reseller'} when it was sent.</p>
              </div>
            )}
          </div>
        </Panel>
      )}
      <Panel title="Coupon and reseller" icon="tag">
        <Facts
          items={[
            ['Coupon', `${data.coupon.name} (${data.couponCode})`],
            ['Reseller', data.reseller ? <Link href={`/super-admin/resellers/accounts/${data.reseller.id}`}>{data.reseller.name}</Link> : 'No reseller account yet'],
            [
              'Linked business',
              data.business ? (
                <>
                  <Link href={`/super-admin/subscriptions/${data.business.id}`}>{data.business.name}</Link>
                  {data.referral && data.referral.commissions > 0 && (
                    <span className="block text-xs font-normal text-slate-500">
                      {data.referral.commissions} commission
                      {data.referral.commissions === 1 ? '' : 's'} recorded; the link can no longer be removed.
                    </span>
                  )}
                </>
              ) : (
                'Not linked'
              ),
            ],
            ['Commission rules', data.referral ? commissionRule(data.referral) : 'Copied from the coupon when linked'],
          ]}
        />
      </Panel>
      <Panel title="Review" icon="clipboard">
        <Facts
          items={[
            ['Reviewed', data.reviewedAt ? `${formatDateTime(data.reviewedAt)}${data.reviewedBy ? ` by ${data.reviewedBy}` : ''}` : 'Not yet'],
            ['Rejection reason', data.rejectionReason],
            ['Internal remarks', data.internalRemarks],
          ]}
        />
      </Panel>
      <Panel title="History" icon="list">
        <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Referral history">
          {data.history.map((h, index) => (
            <li key={`${h.at}-${index}`} className="text-sm">
              <span className="font-semibold">{h.action}</span>
              <span className="text-slate-500">
                {' '}
                · {formatDateTime(h.at)}
                {h.by ? ` · ${h.by}` : ''}
              </span>
              {h.details && <p className="m-0 text-xs text-slate-500">{h.details}</p>}
            </li>
          ))}
        </ol>
      </Panel>

      <DeleteReferralDialog referral={action === 'delete' ? data : null} onClose={() => setAction(null)} onDeleted={() => router.push('/super-admin/resellers/applications')} />

      <ConfirmDialog
        open={action === 'unlink'}
        title={`Unlink ${data.business?.name ?? 'business'}?`}
        description={`${data.businessName} will no longer be linked to ${data.business?.name ?? 'this business'}. Its subscription payments stop earning commission until the referral is linked again. The referral stays approved.`}
        confirmLabel="Unlink"
        tone="danger"
        onClose={() => setAction(null)}
        onConfirm={async () => {
          await apiRequest('POST', `${API}/applications/${applicationId}/unlink`);
          notify('Business unlinked. You can link the referral to another business.');
          setAction(null);
          reload();
        }}
      />

      <ConfirmDialog
        open={action === 'approve' || action === 'reject' || action === 'remarks'}
        title={action === 'approve' ? 'Approve referral?' : action === 'reject' ? 'Reject referral' : 'Internal remarks'}
        description={
          action === 'approve'
            ? data.reseller
              ? `Approving creates the CloudMyHotel business ${data.businessName} with its ${data.locations.length || 1} location${data.locations.length === 1 ? '' : 's'}, links it to ${data.reseller.name}, and gives each location a Pending subscription at today's price. Nothing can be used until each location's payment is recorded (Subscriptions).`
              : 'No CloudMyHotel account is created. Next, create the reseller account (if needed) and link the business once it is set up.'
            : undefined
        }
        confirmLabel={action === 'approve' ? 'Approve' : action === 'reject' ? 'Reject' : 'Save remarks'}
        tone={action === 'reject' ? 'danger' : 'primary'}
        confirmDisabled={action === 'reject' && reason.trim().length < 3}
        onClose={() => setAction(null)}
        onConfirm={async () => {
          const body = { internalRemarks: remarks.trim() || null };
          if (action === 'approve') await apiRequest('POST', `${API}/applications/${applicationId}/approve`, { body: data.reseller ? { ...body, timezone: placement.timezone.trim(), currencyCode: placement.currencyCode.trim().toUpperCase() } : body });
          else if (action === 'reject') await apiRequest('POST', `${API}/applications/${applicationId}/reject`, { body: { ...body, reason: reason.trim() } });
          else await apiRequest('PATCH', `${API}/applications/${applicationId}/remarks`, { body });
          notify(action === 'approve' ? 'Referral approved.' : action === 'reject' ? 'Referral rejected.' : 'Remarks saved.');
          setAction(null);
          reload();
        }}
      >
        <div className="flex flex-col gap-4">
          {action === 'approve' && data.reseller && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="approve-timezone" label="Time zone of the locations" required>
                <input id="approve-timezone" className={inputClass} value={placement.timezone} onChange={(e) => setPlacement({ ...placement, timezone: e.target.value })} />
              </Field>
              <Field id="approve-currency" label="Guest billing currency" required>
                <input id="approve-currency" className={`${inputClass} uppercase`} maxLength={3} value={placement.currencyCode} onChange={(e) => setPlacement({ ...placement, currencyCode: e.target.value })} />
              </Field>
            </div>
          )}
          {action === 'reject' && (
            <Field id="review-reason" label="Reason (shown to the reseller)" required>
              <input id="review-reason" className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
          <Field id="review-remarks" label="Internal remarks (only the Super Admin sees these)">
            <textarea id="review-remarks" rows={3} className={inputClass} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </Field>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={action === 'account'}
        title="Create reseller account"
        description="Set the reseller's username and password, then give them to the reseller. They sign in with these directly."
        confirmLabel="Create account"
        size="lg"
        confirmDisabled={account.password.length < 12}
        onClose={() => setAction(null)}
        onConfirm={async () => {
          await apiRequest('POST', `${API}/applications/${applicationId}/account`, {
            body: {
              name: account.name.trim(),
              email: account.email.trim(),
              phone: account.phone.trim() || null,
              username: account.username.trim(),
              status: 'ACTIVE',
              type: account.type,
              password: account.password,
            },
          });
          notify(`Reseller account created. Give the reseller the username ${account.username.trim()} and the password you set.`);
          setAction(null);
          reload();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="account-name" label="Reseller name" required>
            <input id="account-name" className={inputClass} value={account.name} onChange={(e) => setAccount({ ...account, name: e.target.value })} />
          </Field>
          <Field id="account-email" label="Email" required>
            <input id="account-email" type="email" className={inputClass} value={account.email} onChange={(e) => setAccount({ ...account, email: e.target.value })} />
          </Field>
          <Field id="account-phone" label="Phone">
            <PhoneInput id="account-phone" value={account.phone} onChange={(phone) => setAccount({ ...account, phone })} />
          </Field>
          <Field id="account-username" label="Username" required hint="Lowercase letters, digits, . _ or -">
            <input id="account-username" className={inputClass} value={account.username} onChange={(e) => setAccount({ ...account, username: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="account-type" label="Reseller type" required hint={RESELLER_TYPE_DESCRIPTIONS[account.type]}>
              <select id="account-type" className={inputClass} value={account.type} onChange={(e) => setAccount({ ...account, type: e.target.value as ResellerType })}>
                {RESELLER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RESELLER_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="account-password" label="Password" required hint="At least 12 characters; not a common password; must not contain the reseller's name or email.">
              <PasswordInput id="account-password" autoComplete="new-password" maxLength={128} value={account.password} onChange={(e) => setAccount({ ...account, password: e.target.value })} />
            </Field>
          </div>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={action === 'link'}
        title="Link to a CloudMyHotel business"
        description="Choose the business this referral became. From now on its subscription payments earn the reseller commission by the coupon's current rules (copied now; later coupon changes do not apply)."
        confirmLabel="Link business"
        size="lg"
        confirmDisabled={!link.businessId || !link.resellerId}
        onClose={() => setAction(null)}
        onConfirm={async () => {
          await apiRequest('POST', `${API}/applications/${applicationId}/link`, {
            body: {
              businessId: link.businessId,
              ...(data.reseller ? {} : { resellerId: link.resellerId }),
            },
          });
          notify('Business linked. Its next subscription payments earn commission.');
          setAction(null);
          reload();
        }}
      >
        <div className="flex flex-col gap-4">
          <BusinessSelect id="link-business" label="Business" labelVisible value={link.businessId} onChange={(businessId) => setLink({ ...link, businessId })} />
          {!data.reseller && (
            <Field id="link-reseller" label="Reseller" required>
              <select id="link-reseller" className={inputClass} value={link.resellerId} onChange={(e) => setLink({ ...link, resellerId: e.target.value })}>
                <option value="">Choose the reseller</option>
                {(resellers.data?.items ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.username})
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
      </ConfirmDialog>
    </section>
  );
}

// ───────────── Reseller account ─────────────

export function AccountDetailView({ resellerId }: { resellerId: string }) {
  const notify = useNotify();
  const { data, error, loading, reload } = useApiQuery<ResellerAccountDetail>(`${API}/accounts/${resellerId}`);
  const [editing, setEditing] = useState<{
    name: string;
    email: string;
    phone: string;
    status: ResellerStatus;
    type: ResellerType;
  } | null>(null);
  const [confirm, setConfirm] = useState<'toggle' | 'reset' | 'delete' | null>(null);
  const router = useRouter();
  const [newPassword, setNewPassword] = useState('');

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  const save = (
    patch: Partial<{
      name: string;
      email: string;
      phone: string | null;
      status: ResellerStatus;
      type: ResellerType;
    }>,
  ) =>
    apiRequest('PATCH', `${API}/accounts/${resellerId}`, {
      body: {
        name: data.name,
        email: data.email,
        phone: data.phone,
        status: data.status,
        type: data.type,
        ...patch,
      },
    });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="ui-page-title">{data.name}</h1>
          <StatusBadge status={data.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              setEditing({
                name: data.name,
                email: data.email,
                phone: data.phone ?? '',
                status: data.status,
                type: data.type,
              })
            }
          >
            Edit
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setNewPassword('');
              setConfirm('reset');
            }}
          >
            Set new password
          </Button>
          <Button variant={data.status === 'ACTIVE' ? 'softDanger' : 'primary'} onClick={() => setConfirm('toggle')}>
            {data.status === 'ACTIVE' ? 'Disable' : 'Enable'}
          </Button>
          {/* Delete (owner request 2026-12-07): only with no linked business or money history. */}
          <Button variant="softDanger" disabled={!data.canDelete} title={data.canDelete ? undefined : 'This reseller has a linked business or money history, so the account is kept. Disable it instead.'} onClick={() => setConfirm('delete')}>
            <Icon name="trash" className="h-4 w-4" />
            Delete
          </Button>
        </div>
      </div>
      <Panel title="Reseller details" icon="user">
        <Facts
          items={[
            ['Email', data.email],
            ['Phone', data.phone],
            ['Username', data.username],
            ['Reseller type', RESELLER_TYPE_LABELS[data.type]],
            ['Referrals', data.referrals],
            ['Last sign-in', data.lastLoginAt ? formatDateTime(data.lastLoginAt) : 'Never'],
            ['Address', data.address],
            ['Payout details', data.payoutDetails],
            ['Created', formatDateTime(data.createdAt)],
          ]}
        />
      </Panel>
      <Panel title="Wallets" icon="payments">
        <WalletCards wallets={data.wallets} />
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href={`/super-admin/resellers/commissions`}>Commissions</Link>
          <Link href={`/super-admin/resellers/payouts`}>Wallet &amp; Payouts</Link>
          <Link href={`/super-admin/resellers/transactions`}>Transaction History</Link>
        </div>
      </Panel>

      <ConfirmDialog
        open={editing !== null}
        title="Edit reseller"
        confirmLabel="Save"
        size="lg"
        onClose={() => setEditing(null)}
        onConfirm={async () => {
          if (!editing) return;
          await save({
            name: editing.name.trim(),
            email: editing.email.trim(),
            phone: editing.phone.trim() || null,
            status: editing.status,
            type: editing.type,
          });
          notify('Reseller saved.');
          setEditing(null);
          reload();
        }}
      >
        {editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="edit-name" label="Name" required>
              <input id="edit-name" className={inputClass} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </Field>
            <Field id="edit-email" label="Email" required>
              <input id="edit-email" type="email" className={inputClass} value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
            </Field>
            <Field id="edit-phone" label="Phone">
              <PhoneInput id="edit-phone" value={editing.phone} onChange={(phone) => setEditing({ ...editing, phone })} />
            </Field>
            <Field id="edit-type" label="Reseller type" required hint={RESELLER_TYPE_DESCRIPTIONS[editing.type]}>
              <select id="edit-type" className={inputClass} value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value as ResellerType })}>
                {RESELLER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RESELLER_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </ConfirmDialog>

      <DeleteResellerDialog reseller={confirm === 'delete' ? data : null} onClose={() => setConfirm(null)} onDeleted={() => router.push('/super-admin/resellers/accounts')} />
      <ConfirmDialog
        open={confirm === 'reset' || confirm === 'toggle'}
        title={confirm === 'reset' ? `Set a new password for ${data.name}` : data.status === 'ACTIVE' ? `Disable ${data.name}?` : `Enable ${data.name}?`}
        description={
          confirm === 'reset'
            ? 'The reseller is signed out everywhere and signs in with the new password. Give it to them through a safe channel.'
            : data.status === 'ACTIVE'
              ? 'The reseller is signed out and cannot sign in. Their wallet and referrals are kept.'
              : 'The reseller can sign in again.'
        }
        confirmLabel={confirm === 'reset' ? 'Save password' : data.status === 'ACTIVE' ? 'Disable' : 'Enable'}
        tone={confirm === 'toggle' && data.status === 'ACTIVE' ? 'danger' : 'primary'}
        confirmDisabled={confirm === 'reset' && newPassword.length < 12}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (confirm === 'reset') {
            await apiRequest('POST', `${API}/accounts/${resellerId}/reset-password`, { body: { password: newPassword } });
            notify('New password saved. The reseller was signed out.');
          } else {
            await save({
              status: data.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
            });
            notify(data.status === 'ACTIVE' ? 'Reseller disabled.' : 'Reseller enabled.');
          }
          setConfirm(null);
          reload();
        }}
      >
        {confirm === 'reset' && (
          <Field id="reseller-new-password" label="New password" required hint="At least 12 characters; not a common password; must not contain the reseller's name or email.">
            <PasswordInput id="reseller-new-password" autoComplete="new-password" maxLength={128} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
        )}
      </ConfirmDialog>
    </section>
  );
}

// Route wrappers that read the ID from the address.
export function ApplicationDetailRoute() {
  const { applicationId } = useParams<{ applicationId: string }>();
  return <ApplicationDetailView key={applicationId} applicationId={applicationId} />;
}

export function AccountDetailRoute() {
  const { resellerId } = useParams<{ resellerId: string }>();
  return <AccountDetailView key={resellerId} resellerId={resellerId} />;
}
