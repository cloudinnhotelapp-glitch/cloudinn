'use client';
// The Super Admin's Leads page (/super-admin/sales-leads, owner request 2026-12-08): every "Contact us" from the public
// landing page (/home), newest first, with the status (New, Contacted, Became a customer, Closed) and internal notes.
// 1-Day Demo requests from the home and reseller pages are listed too (owner request 2026-12-11), with where they came from
// and whether the demo is still running.
import Link from 'next/link';
import { useState } from 'react';
import { SALES_LEAD_SOURCE_LABELS, SALES_LEAD_SOURCES, SALES_LEAD_STATUS_LABELS, SALES_LEAD_STATUSES, SUBSCRIPTION_PLAN_LABELS, type SalesLeadRow, type SalesLeadSource, type SalesLeadStatus } from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { compactInputClass, Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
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
  const [source, setSource] = useState<SalesLeadSource | ''>('');
  // When the page opened, for "Demo running" or "Demo ended" (a demo lasts 24 hours, so this is close enough).
  const [openedAt] = useState(() => Date.now());
  const [editing, setEditing] = useState<SalesLeadRow | null>(null);
  const [form, setForm] = useState<{ status: SalesLeadStatus; internalRemarks: string }>({ status: 'NEW', internalRemarks: '' });
  const list = usePaged<SalesLeadRow>('/super-admin/sales-leads', { status: status || undefined, source: source || undefined, search: search || undefined });

  const bulkDelete: BulkDelete = {
    kind: ['enquiry', 'enquiries'],
    rows: (list.data?.items ?? []).map((row) => ({ id: row.id, name: `${row.businessName} · ${row.contactName}`, path: `/super-admin/sales-leads/${row.id}` })),
    description: 'The enquiry and its notes are deleted. A business created from it, its demo, and its referral stay. This cannot be undone.',
    onDeleted: list.reload,
  };
  const rowDelete = useRowDelete(bulkDelete);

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
      <PageTitle title="Enquiry" />
      <p className="m-0 text-sm text-slate-500">Hotels and resorts that asked to be contacted from the landing page (/home), and 1-Day Demo requests from the home and reseller pages.</p>
      <div className="ui-list-panel">
        {/* One toolbar (owner request 2026-12-12): the status pills on the left; the source and the search on the right,
            instead of a second row of pills with its own "All". */}
        <div className="ui-list-header flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <FilterPills
            label="Filter enquiries"
            options={SALES_LEAD_STATUSES}
            labels={SALES_LEAD_STATUS_LABELS}
            value={status}
            onChange={(next) => {
              setStatus(next);
              list.firstPage();
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="lead-source" className="sr-only">
              Source
            </label>
            <select
              id="lead-source"
              className={compactInputClass}
              value={source}
              onChange={(e) => {
                setSource(e.target.value as SalesLeadSource | '');
                list.firstPage();
              }}
            >
              <option value="">All sources</option>
              {SALES_LEAD_SOURCES.map((option) => (
                <option key={option} value={option}>
                  {SALES_LEAD_SOURCE_LABELS[option]}
                </option>
              ))}
            </select>
            <SearchBox
              id="lead-search"
              label="Search name, hotel, phone, email, or city"
              onSearch={(value) => {
                setSearch(value);
                list.firstPage();
              }}
            />
          </div>
        </div>
        <ListStates state={list} empty="No enquiries match these filters." />
        {list.data && list.data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable bulkDelete={bulkDelete} aria-label="Enquiries">
              <thead>
                <tr>
                  <th>Hotel or resort</th>
                  <th>Contact</th>
                  <th>Rooms</th>
                  <th>Plan</th>
                  <th>Message</th>
                  <th>Received</th>
                  <th>Source</th>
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
                    <td className="whitespace-nowrap text-sm">
                      {SALES_LEAD_SOURCE_LABELS[row.source]}
                      {row.demoExpiresAt && (
                        <span className="block text-xs text-slate-500">
                          {Date.parse(row.demoExpiresAt) > openedAt ? `Running until ${formatDateTime(row.demoExpiresAt)}` : 'Demo ended'}
                        </span>
                      )}
                      {row.referral && (
                        <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-emerald-700" data-testid="lead-referral">
                          <Icon name="gift" className="h-3.5 w-3.5" />
                          Referred by {row.referral.referrerName} <span className="font-mono font-normal">({row.referral.code})</span>
                        </span>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={BADGE[row.status]} label={SALES_LEAD_STATUS_LABELS[row.status]} />
                    </td>
                    <td className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button variant="secondary" size="sm" aria-label={`Follow up lead from ${row.businessName}`} onClick={() => open(row)}>
                          Follow up
                        </Button>
                        {/* Creates the business from the enquiry, linked to its referral (owner request 2026-12-12). */}
                        <Link
                          href={newBusinessHref(row)}
                          aria-label={`Create business from lead ${row.businessName}`}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-[11.5px] font-bold text-brand-600 hover:bg-brand-100"
                        >
                          Create business
                        </Link>
                        <RowActions label={`Actions for lead ${row.businessName}`} actions={rowDelete.actions(row.id)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
        {list.pagination}
      </div>

      {rowDelete.dialog}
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

// The New business page, filled in from the enquiry and carrying its referral code and the enquiry itself.
function newBusinessHref(row: SalesLeadRow): string {
  const params = new URLSearchParams({ lead: row.id, name: row.businessName, phone: row.phone });
  if (row.email) params.set('email', row.email);
  if (row.referral) params.set('ref', row.referral.code);
  return `/super-admin/businesses/new?${params.toString()}`;
}
