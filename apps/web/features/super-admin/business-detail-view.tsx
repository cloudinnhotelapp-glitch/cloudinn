// Business page for the Super Admin, laid out like the New business setup page (owner request 2026-11-26: "business view
// and edit same like add page"): suspend/reactivate (with confirmation) and delete (archive) at the top, then numbered
// steps for the business details (the edit form, as on the setup page), locations (list and add), the floors, room types, and rooms of each
// location, business users (list and add), and the WhatsApp settings for sending advertisements. The address keeps the
// open step (?step=…), so a reload or a shared link opens the same step.
'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { BusinessDetail, BusinessUserDetail, LocationDetail, Paginated, TemporaryPasswordResult } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DeleteButton, DeleteRecordDialog, type DeleteTarget } from '@/components/ui/delete-record';
import { RowActions } from '@/components/ui/row-actions';
import { compactInputClass, Field, inputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { ArchivedTable } from '@/features/archive/archived-list-view';

// The role filter applied to archived users (their role is part of each row's details).
const ROLE_SEARCH: Record<string, string> = { ADMIN: 'Admin', MANAGER: 'Manager', RECEPTIONIST: 'Receptionist', STAFF: 'Staff' };
import { apiRequest } from '@/lib/api-client';
import { formatDateTime, titleCase } from '@/lib/format';
import { BusinessForm, businessFormValues } from './business-form';
import { FloorsManager } from '@/features/property/floors-manager';
import { RoomsManager } from '@/features/property/rooms-manager';
import { RoomTypesManager } from '@/features/property/room-types-manager';
import { HallsManager } from '@/features/conference-halls/halls-manager';
import { BusinessWhatsAppSection } from './business-whatsapp-section';
import { BusinessFeaturesSection } from './business-features-section';
import { GrcNumberingForm } from '@/features/business/grc-numbering-form';
import { StepCard, StepLocationPicker, StepNav } from './business-steps';
import { LocationForm, locationFormValues } from './location-form';
import { BusinessUserForm } from './user-create-view';
import { BusinessUserEditForm } from './business-user-edit-form';
import { TemporaryPasswordPanel } from './temporary-password-panel';

// The sections, in the same order as the New business setup page, plus WhatsApp.
const STEPS = [
  { id: 'business', label: 'Business details', icon: 'building' },
  { id: 'locations', label: 'Locations', icon: 'mapPin' },
  // Floors and room types share one step (owner request 2026-12-11); the old ?step=room-types opens it too.
  { id: 'floors', label: 'Floors & room types', icon: 'floors' },
  { id: 'rooms', label: 'Rooms', icon: 'bed' },
  { id: 'halls', label: 'Conference halls (optional)', icon: 'hall' },
  { id: 'users', label: 'Business users', icon: 'users' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'campaign' },
  // Feature switches of the business (owner request 2026-12-09); its invoices are with its payments on Subscriptions.
  { id: 'features', label: 'Features', icon: 'toggleOn' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type StepId = (typeof STEPS)[number]['id'];

// Loads the business from the URL and renders all of its sections.
export function BusinessDetailView() {
  const { businessId } = useParams<{ businessId: string }>();
  const notify = useNotify();
  const { data: business, error, loading, reload } = useApiQuery<BusinessDetail>(`/super-admin/businesses/${businessId}`);
  const [dialog, setDialog] = useState<'suspend' | 'reactivate' | null>(null);
  const [addingUser, setAddingUser] = useState(false);
  // The business user being edited on the Business users step (owner request 2026-11-26: edit on the same page).
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get('step') === 'room-types' ? 'floors' : params.get('step');
  const step: StepId = STEPS.find((item) => item.id === requested)?.id ?? 'business';
  const index = STEPS.findIndex((item) => item.id === step);
  const nextStep = STEPS[index + 1];
  const previousStep = STEPS[index - 1];
  // Opens a step (the first one has the plain address).
  const go = (next: StepId) => {
    setAddingUser(false);
    setEditingUserId(null);
    router.replace(next === 'business' ? pathname : `${pathname}?step=${next}`, { scroll: false });
  };
  // The location form of the Locations step is kept in the address (?step=locations&add=1 or &edit=<id>), so the
  // Locations menu page can open it here directly (owner request 2026-11-26).
  const addingLocation = step === 'locations' && params.get('add') === '1';
  const editingLocationId = step === 'locations' ? params.get('edit') : null;
  const openLocationForm = (form: { add: true } | { edit: string } | null) => {
    const query = new URLSearchParams({ step: 'locations' });
    if (form && 'add' in form) query.set('add', '1');
    if (form && 'edit' in form) query.set('edit', form.edit);
    router.replace(`${pathname}?${query.toString()}`, { scroll: false });
  };

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !business) return <LoadingState />;
  if (!business) return null;

  return (
    <section className="flex flex-col gap-6">
      <Link href="/super-admin/businesses" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 transition-colors hover:text-brand-700">
        ← Businesses
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="ui-page-title">{business.name}</h1>
        <StatusBadge status={business.status} />
        <div className="ml-auto flex gap-2">
          {business.status === 'ACTIVE' ? (
            <Button variant="danger" onClick={() => setDialog('suspend')}>
              Suspend
            </Button>
          ) : (
            <Button onClick={() => setDialog('reactivate')}>Reactivate</Button>
          )}
          <DeleteButton
            kind="business"
            name={business.name}
            onClick={() =>
              setDeleting({
                kind: 'business',
                name: business.name,
                details: [`${business.locationCount} location${business.locationCount === 1 ? '' : 's'} · ${business.userCount} user${business.userCount === 1 ? '' : 's'}`, business.contactEmail ?? ''],
                checkPath: `/super-admin/businesses/${business.id}/deletion-check`,
                deletePath: `/super-admin/businesses/${business.id}`,
              })
            }
          />
        </div>
      </div>

      {business.status === 'SUSPENDED' && (
        <p role="note" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          Suspended {formatDateTime(business.suspendedAt)}: {business.suspensionReason}. Its users cannot log in; all data is kept.
        </p>
      )}

      <StepNav label="Business sections" steps={STEPS} current={step} onSelect={go} />

      {step === 'business' && (
        <StepCard number={1} total={STEPS.length} title="Business details">
          {/* Always the edit form, as on the New business page (owner request 2026-11-26: "no view page, only edit"). */}
          <div>
            <BusinessForm
              wide
              key={business.updatedAt}
              initial={businessFormValues(business)}
              submitLabel="Save changes"
              onSubmit={async (values) => {
                await apiRequest<BusinessDetail>('PATCH', `/super-admin/businesses/${business.id}`, { body: values });
                notify('Business details saved.');
                reload();
              }}
            />
          </div>
          <p className="m-0 text-xs text-slate-500">
            Created {formatDateTime(business.createdAt)} · Last updated {formatDateTime(business.updatedAt)}
          </p>
          {/* The business's GRC number format (owner request 2026-12-11), the same form as its Admins' Settings. */}
          <section aria-labelledby="business-grc-heading" className="flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 id="business-grc-heading" className="m-0 text-base font-extrabold text-slate-800 dark:text-white">
              GRC Number Configuration
            </h3>
            <GrcNumberingForm apiPath={`/super-admin/businesses/${business.id}/grc-numbering`} />
          </section>
          {/* Reservation, bill, and conference hall booking number formats (owner request 2026-12-24). */}
          {(
            [
              ['RESERVATION', 'reservation', 'Reservation Number Configuration'],
              ['BILL', 'bill', 'Bill Number Configuration'],
              ['HALL_BOOKING', 'hall-booking', 'Conference Hall Booking Number Configuration'],
            ] as const
          ).map(([kind, path, title]) => (
            <section key={kind} aria-labelledby={`business-${path}-number-heading`} className="flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <h3 id={`business-${path}-number-heading`} className="m-0 text-base font-extrabold text-slate-800 dark:text-white">
                {title}
              </h3>
              <GrcNumberingForm kind={kind} apiPath={`/super-admin/businesses/${business.id}/number-formats/${path}`} />
            </section>
          ))}
        </StepCard>
      )}
      {step === 'locations' && (
        <StepCard
          number={2}
          total={STEPS.length}
          title="Locations"
          action={
            // Opens the add form on this page, above the list (owner request 2026-11-26: "opens on same page").
            !addingLocation && !editingLocationId && (
              <Button onClick={() => openLocationForm({ add: true })}>
                <Icon name="plus" className="h-5 w-5" />
                Add location
              </Button>
            )
          }
        >
          <LocationsSection
            businessId={business.id}
            adding={addingLocation}
            editingId={editingLocationId}
            onEdit={(id) => openLocationForm({ edit: id })}
            onFormClosed={() => openLocationForm(null)}
            onChanged={reload}
          />
        </StepCard>
      )}
      {(step === 'floors' || step === 'rooms' || step === 'halls') && (
        <StepCard number={index + 1} total={STEPS.length} title={STEPS[index]!.label}>
          <PropertyStep businessId={business.id} step={step} />
        </StepCard>
      )}
      {step === 'users' && (
        <StepCard
          number={index + 1}
          total={STEPS.length}
          title="Business users"
          action={
            // Opens the add form on this page, above the list, like the Locations step (owner request 2026-11-26).
            !addingUser && !editingUserId && (
              <Button onClick={() => setAddingUser(true)}>
                <Icon name="plus" className="h-5 w-5" />
                Add user
              </Button>
            )
          }
        >
          <UsersSection
            businessId={business.id}
            adding={addingUser}
            onAddClosed={() => setAddingUser(false)}
            editingId={editingUserId}
            onEdit={(id) => {
              setAddingUser(false);
              setEditingUserId(id);
            }}
            onEditClosed={() => setEditingUserId(null)}
            onChanged={reload}
          />
        </StepCard>
      )}
      {/* The WhatsApp section has its own card and heading. */}
      {step === 'whatsapp' && <BusinessWhatsAppSection businessId={business.id} />}
      {step === 'features' && (
        <StepCard number={index + 1} total={STEPS.length} title="Features">
          <BusinessFeaturesSection businessId={business.id} businessName={business.name} />
        </StepCard>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {previousStep && (
            <Button variant="secondary" onClick={() => go(previousStep.id)}>
              <Icon name="chevronLeft" className="h-[18px] w-[18px]" />
              {previousStep.label}
            </Button>
          )}
        </div>
        {nextStep && (
          <Button onClick={() => go(nextStep.id)}>
            Next: {nextStep.label}
            <Icon name="chevronRight" className="h-[18px] w-[18px]" />
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={dialog === 'suspend'}
        title={`Suspend ${business.name}?`}
        description="All users of this business will be signed out and blocked from logging in. No data is deleted, and you can reactivate the business later."
        confirmLabel="Suspend business"
        tone="danger"
        confirmDisabled={reason.trim().length < 3}
        onClose={() => {
          setDialog(null);
          setReason('');
        }}
        onConfirm={async () => {
          await apiRequest('POST', `/super-admin/businesses/${business.id}/suspend`, { body: { reason: reason.trim() } });
          notify('Business suspended.');
          reload();
        }}
      >
        <Field id="suspend-reason" label="Reason (recorded in the audit log)" required>
          <textarea id="suspend-reason" rows={3} maxLength={500} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'reactivate'}
        title={`Reactivate ${business.name}?`}
        description="Active users of this business will be able to log in again."
        confirmLabel="Reactivate business"
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          await apiRequest('POST', `/super-admin/businesses/${business.id}/reactivate`);
          notify('Business reactivated.');
          reload();
        }}
      />
      {/* An archived business no longer opens, so a successful delete returns to the business list. */}
      <DeleteRecordDialog target={deleting} onClose={() => setDeleting(null)} onDeleted={() => router.replace('/super-admin/businesses')} />
    </section>
  );
}

// The floors and room types (one step), rooms, or conference halls of one location (chosen in the picker), like the New business setup page.
function PropertyStep({ businessId, step }: { businessId: string; step: 'floors' | 'rooms' | 'halls' }) {
  const locations = useApiQuery<Paginated<LocationDetail>>(`/super-admin/businesses/${businessId}/locations`, { pageSize: 100 });
  const [chosen, setChosen] = useState('');
  const list = locations.data?.items ?? [];
  const locationId = list.some((l) => l.id === chosen) ? chosen : (list[0]?.id ?? '');
  const apiBase = `/super-admin/locations/${locationId}`;
  if (locations.error) return <ErrorState error={locations.error} onRetry={locations.reload} />;
  if (!locations.data) return <LoadingState />;
  if (list.length === 0) return <EmptyState message="Add a location first: floors, room types, rooms, and conference halls belong to a location." />;
  return (
    <>
      <StepLocationPicker id="business-property-location" locations={list} value={locationId} onChange={setChosen} />
      {step === 'floors' && (
        <div className="flex flex-col gap-5">
          <FloorsManager key={`floors-${locationId}`} apiBase={apiBase} canManage />
          <RoomTypesManager key={`types-${locationId}`} apiBase={apiBase} canManage />
        </div>
      )}
      {step === 'rooms' && <RoomsManager key={locationId} apiBase={apiBase} canManage />}
      {step === 'halls' && <HallsManager key={locationId} apiBase={apiBase} canManage />}
    </>
  );
}

// Paginated table of the business's locations; while adding or editing, the location form is shown above it on this page.
function LocationsSection({
  businessId,
  adding,
  editingId,
  onEdit,
  onFormClosed,
  onChanged,
}: {
  businessId: string;
  adding: boolean;
  editingId: string | null;
  onEdit: (id: string) => void;
  onFormClosed: () => void;
  onChanged: () => void;
}) {
  const notify = useNotify();
  const editing = useApiQuery<LocationDetail>(editingId ? `/super-admin/locations/${editingId}` : null);
  const [page, setPage] = useState(1);
  // Original page size of this list (users can change it with "Rows per page").
  const [pageSize, setPageSize] = useState<number>(10);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const { data, error, loading, reload } = useApiQuery<Paginated<LocationDetail>>(`/super-admin/businesses/${businessId}/locations`, {
    page,
    pageSize,
  });
  return (
    <>
    {adding && (
      <section aria-labelledby="add-location-title" className="flex flex-col gap-3 rounded-xl border border-brand-200 p-4 sm:p-5 dark:border-brand-900">
        <h3 id="add-location-title" className="m-0 text-base font-bold text-slate-900 dark:text-white">
          New location
        </h3>
        <div>
          <LocationForm
            wide
            initial={locationFormValues()}
            submitLabel="Create location"
            onCancel={onFormClosed}
            onSubmit={async (values) => {
              const created = await apiRequest<LocationDetail>('POST', `/super-admin/businesses/${businessId}/locations`, { body: values });
              notify(`Location "${created.name}" created.`);
              onFormClosed();
              reload();
              onChanged();
            }}
          />
        </div>
      </section>
    )}
    {editingId && (
      <section aria-labelledby="edit-location-title" className="flex flex-col gap-3 rounded-xl border border-brand-200 p-4 sm:p-5 dark:border-brand-900">
        <h3 id="edit-location-title" className="m-0 text-base font-bold text-slate-900 dark:text-white">
          Edit location{editing.data ? `: ${editing.data.name}` : ''}
        </h3>
        {editing.error ? <ErrorState error={editing.error} onRetry={editing.reload} /> : null}
        {!editing.data && !editing.error ? <LoadingState /> : null}
        {editing.data && editing.data.businessId === businessId && (
          <LocationForm
            key={`${editing.data.id}-${editing.data.updatedAt}`}
            wide
            initial={locationFormValues(editing.data)}
            submitLabel="Save changes"
            onCancel={onFormClosed}
            onSubmit={async (values) => {
              const saved = await apiRequest<LocationDetail>('PATCH', `/super-admin/locations/${editingId}`, { body: values });
              notify(`Location "${saved.name}" saved.`);
              onFormClosed();
              reload();
              onChanged();
            }}
          />
        )}
      </section>
    )}
    <section aria-label="Locations of this business" className="ui-list-panel">
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && data.items.length === 0 && <EmptyState message="This business has no locations yet." />}
      {data && data.items.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable
            bulkDelete={{
              kind: ['location', 'locations'],
              rows: data.items.map((location) => ({ id: location.id, name: location.name, path: `/super-admin/locations/${location.id}` })),
              check: 'deletion-check',
              onDeleted: () => {
                reload();
                onChanged();
              },
            }}
          >
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                <th>Status</th>
                <th>Time zone</th>
                <th>Tax %</th>
                <th>Users</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((location) => (
                <tr key={location.id}>
                  <td>
                    <Link href={`/super-admin/locations/${location.id}`} className="font-medium underline-offset-2 hover:underline">
                      {location.name}
                    </Link>
                  </td>
                  <td className="font-mono">{location.code}</td>
                  <td>
                    <StatusBadge status={location.status} />
                  </td>
                  <td>{location.timezone}</td>
                  <td className="tabular-nums">{location.taxRatePercent}</td>
                  <td className="tabular-nums">{location.assignedUserCount}</td>
                  <td className="text-right">
                      <RowActions
                        label={`Actions for location ${location.name}`}
                        actions={[
                          { label: 'Edit location', icon: 'edit', tone: 'blue', onSelect: () => onEdit(location.id) },
                          { label: 'Delete location', icon: 'trash', tone: 'red', onSelect: () => setDeleting({
                          kind: 'location',
                          name: location.name,
                          details: [`Code ${location.code} · ${location.timezone}`, `${location.roomCount} room${location.roomCount === 1 ? '' : 's'}`],
                          checkPath: `/super-admin/locations/${location.id}/deletion-check`,
                          deletePath: `/super-admin/locations/${location.id}`,
                        }) },
                        ]}
                      />
                    </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }} />}
      <DeleteRecordDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          reload();
          onChanged();
        }}
      />
    </section>
    </>
  );
}

// Paginated, filterable table of the business's users; while adding, the new-user form is shown above it on this page.
function UsersSection({
  businessId,
  adding,
  onAddClosed,
  editingId,
  onEdit,
  onEditClosed,
  onChanged,
}: {
  businessId: string;
  adding: boolean;
  onAddClosed: () => void;
  editingId: string | null;
  onEdit: (id: string) => void;
  onEditClosed: () => void;
  onChanged: () => void;
}) {
  const notify = useNotify();
  const [page, setPage] = useState(1);
  // Original page size of this list (users can change it with "Rows per page").
  const [pageSize, setPageSize] = useState<number>(10);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  // "Archived" in the status filter shows the business's archived users with "Delete permanently" (owner request 2026-11-27).
  const showArchived = status === 'ARCHIVED';
  const { data, error, loading, reload } = useApiQuery<Paginated<BusinessUserDetail>>(showArchived ? null : `/super-admin/businesses/${businessId}/users`, {
    page,
    pageSize,
    role,
    status,
  });
  const editingUser = data?.items.find((user) => user.id === editingId && user.role !== 'STAFF') ?? null;
  // An activate/deactivate or password reset waiting for confirmation, and the one-time password after a reset.
  const [pending, setPending] = useState<{ kind: 'status' | 'reset'; user: BusinessUserDetail } | null>(null);
  const [temporary, setTemporary] = useState<TemporaryPasswordResult | null>(null);
  return (
    <>
    {temporary && <TemporaryPasswordPanel email={temporary.user.email} password={temporary.temporaryPassword} onDone={() => setTemporary(null)} />}
    {adding && (
      <section aria-labelledby="add-user-title" className="flex flex-col gap-3 rounded-xl border border-brand-200 p-4 sm:p-5 dark:border-brand-900">
        <h3 id="add-user-title" className="m-0 text-base font-bold text-slate-900 dark:text-white">
          New user
        </h3>
        <BusinessUserForm
          wide
          businessId={businessId}
          onCancel={onAddClosed}
          onCreated={(user) => {
            notify(`User ${user.email} created. They can sign in with the initial password.`);
            onAddClosed();
            reload();
            onChanged();
          }}
        />
      </section>
    )}
    {editingUser && (
      <section aria-labelledby="edit-user-title" className="flex flex-col gap-3 rounded-xl border border-brand-200 p-4 sm:p-5 dark:border-brand-900">
        <h3 id="edit-user-title" className="m-0 text-base font-bold text-slate-900 dark:text-white">
          Edit user: {editingUser.name}
        </h3>
        <BusinessUserEditForm
          key={editingUser.id}
          user={editingUser}
          onCancel={onEditClosed}
          onSaved={() => {
            notify('User details saved.');
            onEditClosed();
            reload();
            onChanged();
          }}
        />
      </section>
    )}
    <section aria-label="Users of this business" className="ui-list-panel">
      <div className="ui-list-header flex flex-wrap items-center gap-2">
        <label htmlFor="user-role-filter" className="sr-only">
          Role
        </label>
        <select
          id="user-role-filter"
          className={`${compactInputClass}`}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All roles</option>
          <option value="ADMIN">Admin</option>
          <option value="MANAGER">Manager</option>
          <option value="RECEPTIONIST">Receptionist</option>
          <option value="STAFF">Staff</option>
        </select>
        <label htmlFor="user-status-filter" className="sr-only">
          Status
        </label>
        <select
          id="user-status-filter"
          className={`${compactInputClass}`}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </div>
      {showArchived && <ArchivedTable apiBase="/super-admin/archived" kind="BUSINESS_USER" businessId={businessId} search={ROLE_SEARCH[role] ?? ''} canPurge />}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {!showArchived && data && data.items.length === 0 && <EmptyState message="No users match these filters." />}
      {!showArchived && data && data.items.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable
            bulkDelete={{
              kind: ['business user', 'business users'],
              rows: data.items.map((user) => ({ id: user.id, name: `${user.name} · ${titleCase(user.role)}`, path: `/super-admin/users/${user.id}` })),
              check: 'deletion-check',
              onDeleted: () => {
                reload();
                onChanged();
              },
            }}
          >
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Locations</th>
                <th>Last login</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((user) => (
                <tr key={user.id}>
                  <td>
                    <Link href={`/super-admin/users/${user.id}`} className="font-medium underline-offset-2 hover:underline">
                      {user.name}
                    </Link>
                  </td>
                  <td>{user.email}</td>
                  <td>{titleCase(user.role)}</td>
                  <td>
                    <StatusBadge status={user.status} />
                  </td>
                  <td>{user.locations.map((l) => l.code).join(', ') || '—'}</td>
                  <td>{formatDateTime(user.lastLoginAt)}</td>
                  <td className="text-right">
                      <RowActions
                        label={`Actions for business user ${user.name}`}
                        actions={[
                          // The same actions as the Business Users page (owner request 2026-11-27); View / Edit opens the edit
                          // form on this page. Staff are edited in the hotel app, so they get View (their page) and no password reset.
                          user.role === 'STAFF'
                            ? { label: 'View', icon: 'edit', tone: 'blue', href: `/super-admin/users/${user.id}` }
                            : { label: 'View / Edit', icon: 'edit', tone: 'blue', onSelect: () => onEdit(user.id) },
                          user.status === 'ACTIVE'
                            ? { label: 'Deactivate user', icon: 'toggleOff', tone: 'amber', onSelect: () => setPending({ kind: 'status', user }) }
                            : { label: 'Activate user', icon: 'toggleOn', tone: 'emerald', onSelect: () => setPending({ kind: 'status', user }) },
                          // Per-user permissions on the user's page (owner request 2026-12-05); Staff keep fixed permissions.
                          ...(user.role === 'STAFF' ? [] : [{ label: 'Permissions', icon: 'shield' as const, tone: 'slate' as const, href: `/super-admin/users/${user.id}#permissions-heading` }]),
                          ...(user.role === 'STAFF' ? [] : [{ label: 'Reset password', icon: 'key' as const, tone: 'purple' as const, onSelect: () => setPending({ kind: 'reset', user }) }]),
                          { label: 'Delete user', icon: 'trash', tone: 'red', onSelect: () => setDeleting({
                          kind: 'business user',
                          name: user.name,
                          details: [user.email, titleCase(user.role)].filter(Boolean),
                          checkPath: `/super-admin/users/${user.id}/deletion-check`,
                          deletePath: `/super-admin/users/${user.id}`,
                        }) },
                        ]}
                      />
                    </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      {!showArchived && data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }} />}
      <DeleteRecordDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          reload();
          onChanged();
        }}
      />
    </section>
    <ConfirmDialog
      open={pending?.kind === 'status'}
      title={pending?.user.status === 'ACTIVE' ? `Deactivate ${pending?.user.name}?` : `Activate ${pending?.user.name}?`}
      description={
        pending?.user.status === 'ACTIVE'
          ? 'The user is signed out everywhere and cannot log in until activated again. Their records are kept.'
          : 'The user will be able to log in again.'
      }
      confirmLabel={pending?.user.status === 'ACTIVE' ? 'Deactivate user' : 'Activate user'}
      tone={pending?.user.status === 'ACTIVE' ? 'danger' : 'primary'}
      onClose={() => setPending(null)}
      onConfirm={async () => {
        const user = pending!.user;
        await apiRequest('POST', `/super-admin/users/${user.id}/${user.status === 'ACTIVE' ? 'deactivate' : 'activate'}`);
        notify(user.status === 'ACTIVE' ? 'User deactivated.' : 'User activated.');
        reload();
        onChanged();
      }}
    />
    <ConfirmDialog
      open={pending?.kind === 'reset'}
      title={`Reset the password of ${pending?.user.name}?`}
      description="A new temporary password is created and shown once. The old password stops working, the user is signed out everywhere, and any login lock is cleared."
      confirmLabel="Reset password"
      tone="danger"
      onClose={() => setPending(null)}
      onConfirm={async () => {
        setTemporary(await apiRequest<TemporaryPasswordResult>('POST', `/super-admin/users/${pending!.user.id}/reset-password`));
        reload();
      }}
    />
    </>
  );
}
