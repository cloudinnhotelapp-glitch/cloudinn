'use client';
// The Super Admin's Leads page (/super-admin/sales-leads, owner request 2026-12-08): every "Contact us" from the public
// landing page (/home), newest first, with the status (New, Contacted, Became a customer, Closed) and internal notes.
import { useState } from 'react';
import { SALES_LEAD_STATUS_LABELS, SALES_LEAD_STATUSES, SUBSCRIPTION_PLAN_LABELS, type SalesLeadRow, type SalesLeadStatus } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { StatusBadge } from '@/components/ui/status-badge';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { FilterPills, ListStates, PageTitle, SearchBox, usePaged } from './resellers/reseller-console-views';

// Badge colours of the statuses (StatusBadge picks a tone from the word).
const BADGE: Record<SalesLeadStatus, string> = { NEW: 'PENDING', CONTACTED: 'IN_PROGRESS', CONVERTED: 'ACTIVE', CLOSED: 'INACTIVE' };

export function SalesLeadsView() {
  const notify = useNotify();
  const [status, setStatus] = useState<SalesLeadStatus | ''>('NEW');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SalesLeadRow | null>(null);
  const [form, setForm] = useState<{ status: SalesLeadStatus; internalRemarks: string }>({ status: 'NEW', internalRemarks: '' });
  const list = usePaged<SalesLeadRow>('/super-admin/sales-leads', { status: status || undefined, search: search || undefined });

  function open(row: SalesLeadRow) {
    setEditing(row);
    setForm({ status: row.status, internalRemarks: row.internalRemarks ?? '' });
  }

  async function save() {
    await apiRequest('PATCH', `/super-admin/sales-leads/${editing!.id}`, { body: { status: form.status, internalRemarks: form.internalRemarks.trim() || null } });
    notify(`Lead from ${editing!.businessName} saved.`);
    list.reload();
  }

  return (
    <section className="flex flex-col gap-4">
      <PageTitle title="Leads" />
      <p className="m-0 text-sm text-slate-500">Hotels and resorts that asked to be contacted from the landing page (/home). Prices are given on request.</p>
      <div className="ui-list-panel">
        <FilterPills
          label="Filter leads"
          options={SALES_LEAD_STATUSES}
          labels={SALES_LEAD_STATUS_LABELS}
          value={status}
          onChange={(next) => {
            setStatus(next);
            list.firstPage();
          }}
        />
        <SearchBox
          id="lead-search"
          label="Search name, hotel, phone, email, or city"
          onSearch={(value) => {
            setSearch(value);
            list.firstPage();
          }}
        />
        <ListStates state={list} empty="No leads match these filters." />
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Leads">
              <thead>
                <tr>
                  <th>Hotel or resort</th>
                  <th>Contact</th>
                  <th>Rooms</th>
                  <th>Plan</th>
                  <th>Message</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="font-medium">{row.businessName}</span>
                      {row.city && <p className="m-0 text-xs text-slate-400">{row.city}</p>}
                    </td>
                    <td>
                      {row.contactName}
                      <p className="m-0 text-xs text-slate-400">
                        <a href={`tel:${row.phone.replace(/[^0-9+]/g, '')}`} className="text-inherit underline-offset-2 hover:underline">
                          {row.phone}
                        </a>
                        {row.email && (
                          <>
                            {' · '}
                            <a href={`mailto:${row.email}`} className="text-inherit underline-offset-2 hover:underline">
                              {row.email}
                            </a>
                          </>
                        )}
                      </p>
                    </td>
                    <td className="tabular-nums">{row.rooms ?? '—'}</td>
                    <td>{row.interestedPlan ? SUBSCRIPTION_PLAN_LABELS[row.interestedPlan] : '—'}</td>
                    <td className="max-w-xs">
                      <p className="m-0 line-clamp-2 text-sm" title={row.message ?? undefined}>
                        {row.message ?? '—'}
                      </p>
                      {row.internalRemarks && <p className="m-0 mt-1 line-clamp-1 text-xs italic text-slate-400">Note: {row.internalRemarks}</p>}
                    </td>
                    <td className="whitespace-nowrap text-sm">{formatDateTime(row.createdAt)}</td>
                    <td>
                      <StatusBadge status={BADGE[row.status]} label={SALES_LEAD_STATUS_LABELS[row.status]} />
                    </td>
                    <td className="text-right">
                      <Button variant="secondary" size="sm" aria-label={`Follow up lead from ${row.businessName}`} onClick={() => open(row)}>
                        Follow up
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.pagination}
      </div>

      <ConfirmDialog
        open={editing !== null}
        title={editing ? `Lead from ${editing.businessName}` : 'Lead'}
        description={editing ? `${editing.contactName} · ${editing.phone}${editing.email ? ` · ${editing.email}` : ''}` : undefined}
        confirmLabel="Save"
        size="lg"
        onConfirm={save}
        onClose={() => setEditing(null)}
      >
        <div className="flex flex-col gap-3">
          {editing?.message && (
            <p className="m-0 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{editing.message}</p>
          )}
          <Field id="lead-status" label="Status">
            <select id="lead-status" className={inputClass} value={form.status} onChange={(e) => setForm((current) => ({ ...current, status: e.target.value as SalesLeadStatus }))}>
              {SALES_LEAD_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {SALES_LEAD_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="lead-notes" label="Internal notes" hint="Only Super Admins see these.">
            <textarea
              id="lead-notes"
              className={`${inputClass} min-h-24`}
              maxLength={2000}
              value={form.internalRemarks}
              onChange={(e) => setForm((current) => ({ ...current, internalRemarks: e.target.value }))}
            />
          </Field>
        </div>
      </ConfirmDialog>
    </section>
  );
}
