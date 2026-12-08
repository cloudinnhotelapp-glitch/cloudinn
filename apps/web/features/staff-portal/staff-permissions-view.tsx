// Staff Permissions (/staff-management/permissions) for the business Admin (owner request 2026-12-05: "Business admin also
// set permissions for their each staffs"): the active location's Managers and Receptionists on the left, and the chosen
// person's permissions on the right. The Admin can give or take away only permissions the Admin holds; the server checks
// everything again and records each change in the audit log.
'use client';

import { useState } from 'react';
import type { StaffPermissionsList } from '@hms/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { UserPermissionsPanel } from '@/features/super-admin/user-permissions-panel';
import { useApiQuery } from '@/hooks/use-api-query';
import { titleCase } from '@/lib/format';

// Waits for the session, then renders the page for the active location.
export function StaffPermissionsView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('staffPermissions.manage')) return <EmptyState message="You do not have access to Staff Permissions." />;
  return <StaffPermissions key={info.activeLocationId} />;
}

// The people list and the chosen person's permissions.
function StaffPermissions() {
  const { data, error, loading, reload } = useApiQuery<StaffPermissionsList>('/staff-permissions');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const users = data?.users ?? [];
  const selected = users.find((user) => user.id === selectedId) ?? users[0];

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="ui-page-title">Staff Permissions</h1>
        <p className="m-0 mt-1 text-sm text-slate-500">Choose what each Manager and Receptionist at this location can do.</p>
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState /> : null}
      {data && users.length === 0 && <EmptyState message="No Managers or Receptionists work at this location yet." />}
      {data && selected && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <fieldset className="ui-card m-0 self-start p-0">
            <legend className="sr-only">Choose a person</legend>
            <p aria-hidden="true" className="m-0 rounded-t-[inherit] border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              Choose a person
            </p>
            <div className="grid grid-cols-1 gap-x-3 p-3 sm:grid-cols-2 lg:grid-cols-1">
              {users.map((user) => (
                <label
                  key={user.id}
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm ${selected.id === user.id ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'text-slate-700 dark:text-slate-200'}`}
                >
                  <input type="radio" name="staff-permissions-user" className="h-4 w-4 shrink-0 accent-emerald-600" checked={selected.id === user.id} onChange={() => setSelectedId(user.id)} />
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
              onSaved={reload}
            />
          </div>
        </div>
      )}
    </section>
  );
}
