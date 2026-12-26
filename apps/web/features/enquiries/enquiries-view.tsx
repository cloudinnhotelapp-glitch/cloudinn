// Enquiries page (owner request 2026-11-30: "Add an Enquiry menu to enter customer enquiry details. After 3 days, show a
// notification/reminder, and allow staff to click the notification to send a WhatsApp message to the customer"): the
// active location's enquiries with counters, views (active, due for follow-up, booked, closed, all), search, New
// enquiry / Edit, a WhatsApp follow-up on each, and Booked / Closed / Open again. The header's reminder bell lists the
// same due enquiries on every page.
'use client';

import { useState, type FormEvent } from 'react';
import { ENQUIRY_SOURCE_LABELS, ENQUIRY_STATUS_LABELS, enquiryCalculatedAmount, enquiryNights, enquiryRoomsSummary, type EnquiryList, type EnquiryRoomTypeOption, type EnquiryStatus, type EnquiryView, propertyLabel } from '@hms/shared';
import { useRowDelete, type BulkDelete } from '@/components/ui/bulk-delete';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { PastelTile } from '@/components/ui/pastel-tile';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { EnquiryFormDialog } from './enquiry-form-dialog';
import { EnquiryWhatsAppButton } from './enquiry-whatsapp';

type View = 'active' | 'due' | 'booked' | 'closed' | 'all';
const VIEWS: [View, string][] = [
  ['active', 'Active'],
  ['due', 'Due for follow-up'],
  ['booked', 'Booked'],
  ['closed', 'Closed'],
  ['all', 'All'],
];
const STATUS_TONE: Record<EnquiryStatus, string> = {
  OPEN: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200',
  FOLLOWED_UP: 'bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-200',
  BOOKED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

// Today at the hotel ("YYYY-MM-DD").
function hotelToday(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// The page.
export function EnquiriesView() {
  const { info, can } = useBusinessSession();
  const allowed = can('enquiries.manage');
  const notify = useNotify();
  const [view, setView] = useState<View>('active');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const list = useApiQuery<EnquiryList>(allowed ? '/enquiries' : null, { view, search: search || undefined, page, pageSize });
  const roomTypes = useApiQuery<EnquiryRoomTypeOption[]>(allowed ? '/enquiries/room-types' : null);
  const [editing, setEditing] = useState<EnquiryView | 'new' | null>(null);
  // A new enquiry, offered straight away for the WhatsApp follow-up (owner request 2026-12-24 "after add new enquiry
  // show whatsapp send popup").
  const [justAdded, setJustAdded] = useState<EnquiryView | null>(null);
  const location = info?.locations.find((l) => l.id === info.activeLocationId);
  const today = hotelToday(location?.timezone ?? 'UTC');

  const bulkDelete: BulkDelete = {
    kind: ['enquiry', 'enquiries'],
    rows: (list.data?.items ?? []).map((enquiry) => ({ id: enquiry.id, name: `${enquiry.customerName} · ${enquiry.phone}`, path: `/enquiries/${enquiry.id}` })),
    description: 'The enquiry and its follow-up reminder are deleted. This cannot be undone.',
    onDeleted: list.reload,
  };
  const rowDelete = useRowDelete(bulkDelete);

  if (!allowed) return <EmptyState message="You do not have access to enquiries." />;

  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(input.trim());
    setPage(1);
  }

  function show(next: View) {
    setView(next);
    setPage(1);
  }

  // Booked, closed, or open again.
  async function setStatus(enquiry: EnquiryView, status: 'OPEN' | 'BOOKED' | 'CLOSED') {
    try {
      await apiRequest('POST', `/enquiries/${enquiry.id}/status`, { body: { status } });
      notify(status === 'BOOKED' ? `${enquiry.customerName}: marked booked.` : status === 'CLOSED' ? `${enquiry.customerName}: enquiry closed.` : `${enquiry.customerName}: enquiry open again.`);
      list.reload();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  const data = list.data;
  const counts = data?.counts;
  const hotel = { name: data?.hotelName ?? (propertyLabel(info?.business.name, location?.name) || 'our hotel'), phone: data?.hotelPhone ?? null, currencyCode: data?.currencyCode };
  const tiles: [View, 'blue' | 'peach' | 'lavender' | 'green', 'enquiry' | 'bell' | 'mail' | 'checkCircle', number | undefined, string][] = [
    ['active', 'blue', 'enquiry', counts ? counts.open + counts.followedUp : undefined, 'Active enquiries'],
    ['due', 'peach', 'bell', counts?.due, 'Due for follow-up'],
    ['active', 'lavender', 'mail', counts?.followedUp, 'Followed up'],
    ['booked', 'green', 'checkCircle', counts?.booked, 'Booked'],
  ];
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="ui-page-title">Enquiries</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Customer enquiries. A reminder to follow up on WhatsApp comes 3 days after the enquiry (bell at the top).</p>
        </div>
        <Button className="ml-auto" onClick={() => setEditing('new')}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          New enquiry
        </Button>
      </div>

      <ul aria-label="Enquiry counts" className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
        {tiles.map(([target, tone, icon, count, label]) => (
          <li key={label}>
            <button type="button" aria-label={`${label}: ${count ?? 0}`} className="w-full cursor-pointer border-0 bg-transparent p-0 text-left" onClick={() => show(target)}>
              <PastelTile tone={tone} icon={icon} value={count ?? 0} label={label} labelInside selected={view === target && label !== 'Followed up'} />
            </button>
          </li>
        ))}
      </ul>

      <div className="ui-list-panel">
        <div className="flex flex-wrap items-center gap-3">
          {/* Separate pills with the chosen one filled dark, like the other filter pills (owner request 2026-11-30). */}
          <div role="tablist" aria-label="Show" className="flex flex-wrap gap-2">
            {VIEWS.map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => show(value)} className="ui-filter-pill">
                {label}
              </button>
            ))}
          </div>
          <form onSubmit={apply} role="search" className="ml-auto flex min-w-[14rem] flex-1 gap-2 sm:max-w-[340px]">
            <label htmlFor="enquiry-search" className="sr-only">
              Search enquiries
            </label>
            <div className="relative flex min-w-0 flex-1 items-center">
              <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
              <input id="enquiry-search" className={searchInputClass} placeholder="Name, phone, email, requirement" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" className="rounded-full! py-2!">
              Search
            </Button>
          </form>
        </div>

        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.loading && !data ? <LoadingState /> : null}
        {data && data.items.length === 0 && <EmptyState message={search ? 'No enquiries match this search.' : view === 'due' ? 'No enquiries are due for a follow-up.' : 'No enquiries here yet.'} />}
        {data && data.items.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable bulkDelete={bulkDelete} aria-label="Enquiries">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Stay asked for</th>
                  <th>Requirement</th>
                  <th>Follow-up</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((enquiry) => {
                  const active = enquiry.status === 'OPEN' || enquiry.status === 'FOLLOWED_UP';
                  const actions: RowAction[] = [{ label: 'Edit', icon: 'edit', tone: 'blue', onSelect: () => setEditing(enquiry) }];
                  if (active) {
                    actions.push({ label: 'Mark booked', icon: 'checkCircle', tone: 'emerald', onSelect: () => void setStatus(enquiry, 'BOOKED') });
                    actions.push({ label: 'Close enquiry', icon: 'close', tone: 'red', onSelect: () => void setStatus(enquiry, 'CLOSED') });
                  } else {
                    actions.push({ label: 'Open again', icon: 'enquiry', tone: 'amber', onSelect: () => void setStatus(enquiry, 'OPEN') });
                  }
                  actions.push(...rowDelete.actions(enquiry.id));
                  return (
                    <tr key={enquiry.id} data-testid={`enquiry-${enquiry.id}`}>
                      <td>
                        <div className="font-semibold">{enquiry.customerName}</div>
                        <div className="text-xs text-slate-500">{enquiry.phone}</div>
                        <div className="text-xs text-slate-500">
                          {ENQUIRY_SOURCE_LABELS[enquiry.source]} · {formatDay(enquiry.enquiryDate)}
                        </div>
                      </td>
                      <td className="text-sm">
                        {enquiry.checkInDate ? (
                          <div>
                            {formatDay(enquiry.checkInDate)}
                            {enquiry.checkOutDate ? ` – ${formatDay(enquiry.checkOutDate)}` : ''}
                          </div>
                        ) : (
                          <div className="text-slate-400">Dates not given</div>
                        )}
                        <div className="text-xs text-slate-500">
                          {[enquiryRoomsSummary(enquiry) ?? (enquiry.rooms && `${enquiry.rooms} room${enquiry.rooms === 1 ? '' : 's'}`), enquiry.adults && `${enquiry.adults} adult${enquiry.adults === 1 ? '' : 's'}`, enquiry.children && `${enquiry.children} child${enquiry.children === 1 ? '' : 'ren'}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </td>
                      <td className="max-w-[18rem] text-sm">
                        {enquiry.requirement && <div className="line-clamp-2">{enquiry.requirement}</div>}
                        {enquiry.quotedAmount && <div className="text-xs text-slate-500">Quoted {formatMoney(enquiry.quotedAmount, data.currencyCode)}</div>}
                        {enquiry.roomLines.length > 0 && (
                          <div className="text-xs text-slate-500">
                            Calculated {formatMoney(enquiryCalculatedAmount(enquiry.roomLines, enquiryNights(enquiry.checkInDate, enquiry.checkOutDate)), data.currencyCode)}
                          </div>
                        )}
                        {!enquiry.requirement && !enquiry.quotedAmount && enquiry.roomLines.length === 0 && '—'}
                      </td>
                      <td className="whitespace-nowrap text-sm">
                        {enquiry.reminderDue ? (
                          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">Due {formatDay(enquiry.remindOn!)}</span>
                        ) : enquiry.remindOn && active ? (
                          <span className="text-slate-600 dark:text-slate-300">Remind {formatDay(enquiry.remindOn)}</span>
                        ) : (
                          <span className="text-slate-400">No reminder</span>
                        )}
                        {enquiry.followUpCount > 0 && (
                          <div className="mt-1 text-xs text-slate-500">
                            Followed up {enquiry.followUpCount}× · last by {enquiry.lastFollowUpBy}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[enquiry.status]}`}>{ENQUIRY_STATUS_LABELS[enquiry.status]}</span>
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {active && <EnquiryWhatsAppButton enquiry={enquiry} hotel={hotel} today={today} onDone={list.reload} />}
                          <RowActions label={`Actions for enquiry of ${enquiry.customerName}`} actions={actions} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
      </div>

      {rowDelete.dialog}
      {justAdded && <EnquiryWhatsAppButton key={justAdded.id} enquiry={justAdded} hotel={hotel} today={today} openNow onDone={list.reload} onClose={() => setJustAdded(null)} />}
      <EnquiryFormDialog
        open={editing !== null}
        enquiry={editing === 'new' ? null : editing}
        roomTypes={roomTypes.data ?? []}
        currencyCode={data?.currencyCode ?? 'INR'}
        onClose={() => setEditing(null)}
        onSaved={(saved, created) => {
          list.reload();
          if (created) setJustAdded(saved);
          notify(created ? (saved.remindOn ? `Enquiry saved. Reminder on ${formatDay(saved.remindOn)}.` : 'Enquiry saved.') : 'Enquiry updated.');
        }}
      />
    </section>
  );
}
