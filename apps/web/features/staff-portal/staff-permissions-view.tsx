// Staff Permissions (/staff-management/permissions) for the business Admin (owner request 2026-12-05: "Business admin also
// set permissions for their each staffs"): the active location's Managers and Receptionists on the left, and the chosen
// person's permissions on the right. The Admin can give or take away only permissions the Admin holds; the server checks
// everything again and records each change in the audit log. Laid out like the owner's reference (2026-12-21): Save at the
// top right, and the people beside one card of permission groups that open and close.
'use client';

import { useState } from 'react';
import { BUSINESS_FEATURES, type Permission, type StaffPermissionsList } from '@hms/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { UserPermissionsPanel } from '@/features/super-admin/user-permissions-panel';
import { useApiQuery } from '@/hooks/use-api-query';
import { titleCase } from '@/lib/format';
import { Avatar } from '@/components/ui/avatar';
import { StaffPageHeader } from './staff-page';

// Waits for the session, then renders the page for the active location.
export function StaffPermissionsView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('staffPermissions.manage')) return <EmptyState message="You do not have access to Staff Permissions." />;
  return <StaffPermissions key={info.activeLocationId} />;
}

// The people list and the chosen person's permissions.
function StaffPermissions() {
  const { hasFeature } = useBusinessSession();
  // Permissions of features that are off for the business are not listed; the saved choice is kept (owner request 2026-12-21).
  const hidden = BUSINESS_FEATURES.filter((feature) => !hasFeature(feature.key)).flatMap((feature): readonly Permission[] => feature.permissions);
  const { data, error, loading, reload } = useApiQuery<StaffPermissionsList>('/staff-permissions');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Where the permissions panel puts its buttons: the page header.
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const users = data?.users ?? [];
  const selected = users.find((user) => user.id === selectedId) ?? users[0];

  return (
    <section className="flex flex-col gap-5">
      <StaffPageHeader title="Staff Permissions" subtitle="Choose what each Manager and Receptionist at this location can do" actionsRef={setActions} />
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && users.length === 0 && <EmptyState message="No Managers or Receptionists work at this location yet." />}
      {data && selected && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <fieldset className="ui-card m-0 self-start p-0">
            <legend className="sr-only">Choose a person</legend>
            <p aria-hidden="true" className="m-0 px-4 pt-4 text-sm font-bold text-slate-900 dark:text-white">
              Choose a person
            </p>
            <div className="grid grid-cols-1 gap-1 p-3 sm:grid-cols-2 lg:grid-cols-1">
              {users.map((user) => (
                <label
                  key={user.id}
                  className={`relative flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border-l-4 px-2 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500/40 ${selected.id === user.id ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-950/40 dark:text-brand-200' : 'border-transparent text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'}`}
                >
                  <input type="radio" name="staff-permissions-user" className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0" checked={selected.id === user.id} onChange={() => setSelectedId(user.id)} />
                  <Avatar name={user.name} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{user.name}</span>
                    <span className="block text-xs text-slate-500">
                      {titleCase(user.role)}
                      {user.status === 'INACTIVE' ? ' · Inactive' : ''}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="min-w-0">
            <UserPermissionsPanel
              key={[selected.id, ...selected.extraPermissions, '|', ...selected.removedPermissions].join(',')}
              user={selected}
              endpoint={`/staff-permissions/${selected.id}`}
              editable={data.editable}
              hidden={hidden}
              sections
              actionsTarget={actions}
              onSaved={reload}
            />
          </div>
        </div>
      )}
    </section>
  );
}
