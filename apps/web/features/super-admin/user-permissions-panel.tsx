// Permissions of one business user (owner requests 2026-12-05: "Super admin can set permissions for each business users",
// and "Business admin also set permissions for their each staffs"). Used by the Super Admin's user page and the business
// Admin's Staff Permissions page. Starts from the role's defaults; ticking or clearing a box adds or takes away one
// permission for this user only. A business Admin can change only the permissions the Admin holds; the others are shown
// greyed out and are kept as they are. The server checks the saved permissions on every request, so a change applies at
// the user's next step.
'use client';

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PERMISSIONS,
  PERMISSION_GROUPS,
  effectivePermissions,
  isConfigurablePermission,
  rolePermissions,
  type AccountRole,
  type Permission,
  type SetUserPermissionsRequest,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { titleCase } from '@/lib/format';

// Props: the user (with the saved changes), where to save, what the signed-in person may change, and a callback after saving.
export interface UserPermissionsPanelProps {
  user: { id: string; role: AccountRole; extraPermissions: readonly Permission[]; removedPermissions: readonly Permission[] };
  /** The PUT address that saves the full list. */
  endpoint: string;
  /** The permissions the signed-in person may change; all configurable ones when left out (the Super Admin). */
  editable?: readonly Permission[];
  /** Permissions left out of the list (features that are off for the business); their saved values are kept. */
  hidden?: readonly Permission[];
  /** One card of groups that open and close (Staff Permissions), instead of a grid of cards. */
  sections?: boolean;
  /** Where to put the buttons instead of below the groups (the page header; null until it is on the page). */
  actionsTarget?: HTMLElement | null;
  onSaved: () => void;
}

// Renders the grouped checkboxes with Save and "Use role defaults".
export function UserPermissionsPanel({ user, endpoint, editable, hidden, sections = false, actionsTarget, onSaved }: UserPermissionsPanelProps) {
  const notify = useNotify();
  const defaults = useMemo(() => rolePermissions(user.role), [user.role]);
  const saved = useMemo(() => effectivePermissions(user.role, user), [user]);
  const [chosen, setChosen] = useState<Permission[]>(saved);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const role = titleCase(user.role);
  const canEdit = (permission: Permission) => !editable || editable.includes(permission);
  const changed = (permission: Permission) => chosen.includes(permission) !== defaults.includes(permission);
  const groups = PERMISSION_GROUPS.map((group) => ({ ...group, permissions: group.permissions.filter(({ permission }) => !hidden?.includes(permission)) })).filter((group) => group.permissions.length > 0);
  const listed = groups.flatMap((group) => group.permissions);
  const changes = listed.filter(({ permission }) => changed(permission)).length;
  const editableChanges = listed.filter(({ permission }) => canEdit(permission) && changed(permission)).length;
  const someLocked = listed.some(({ permission }) => !canEdit(permission));
  const dirty = chosen.length !== saved.length || chosen.some((permission) => !saved.includes(permission));

  // Adds or removes one permission from the selection.
  const toggle = (permission: Permission, on: boolean) => setChosen((list) => (on ? [...list, permission] : list.filter((value) => value !== permission)));

  // Puts what the signed-in person may change back to the role's defaults, and keeps the rest.
  const resetToDefaults = () => setChosen((list) => PERMISSIONS.filter((permission) => (canEdit(permission) ? defaults.includes(permission) : list.includes(permission))));

  // Saves the full list.
  async function save(permissions: Permission[]) {
    setBusy(true);
    setErrors([]);
    try {
      // Role-locked permissions follow the role and are not sent.
      const body: SetUserPermissionsRequest = { permissions: permissions.filter(isConfigurablePermission) };
      await apiRequest('PUT', endpoint, { body });
      notify('Permissions saved. They apply from the user’s next action.');
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  // One permission's checkbox, with an Added or Removed tag when it differs from the role.
  const item = ({ permission, label }: { permission: Permission; label: string }) => {
    const on = chosen.includes(permission);
    const isChanged = changed(permission);
    const locked = !canEdit(permission);
    return (
      // The Added/Removed tag sits beside the label, so the checkbox is named by the permission alone.
      <div key={permission} className="flex items-start gap-2 text-sm">
        <label className={`flex min-w-0 flex-1 items-start gap-2 ${locked ? 'text-slate-400 dark:text-slate-500' : ''}`}>
          <input type="checkbox" className="mt-0.5 accent-brand-600" checked={on} disabled={locked || busy} onChange={(e) => toggle(permission, e.target.checked)} />
          <span className="min-w-0 flex-1">{label}</span>
        </label>
        {isChanged && (
          <span
            data-testid={`permission-change-${permission}`}
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${on ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'}`}
          >
            {on ? 'Added' : 'Removed'}
          </span>
        )}
      </div>
    );
  };
  const saveButton = (
    <Button onClick={() => void save(chosen)} busy={busy} disabled={!dirty}>
      Save permissions
    </Button>
  );
  const defaultsButton = (
    <Button variant="secondary" onClick={resetToDefaults} disabled={busy || editableChanges === 0}>
      Use {role} defaults
    </Button>
  );

  return (
    <section aria-labelledby="permissions-heading" className={`flex flex-col gap-3 ${sections ? 'ui-card p-4 sm:p-5' : ''}`}>
      {actionsTarget &&
        createPortal(
          <>
            {defaultsButton}
            {saveButton}
          </>,
          actionsTarget,
        )}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="permissions-heading" className="ui-section-title">
          Permissions
        </h2>
        <p className="m-0 text-sm text-slate-500" data-testid="permission-summary">
          {changes === 0 ? `Same as every ${role}.` : `${changes} ${changes === 1 ? 'change' : 'changes'} from the ${role} role.`}
        </p>
      </div>
      <p className="m-0 max-w-3xl text-sm text-slate-500">
        Ticked items are what this user can do. They start from the {role} role; changes here apply to this user only and take effect at the
        user’s next action.
        {someLocked && ' Greyed-out items are outside your own permissions, so only the Super Admin can change them.'}
      </p>
      {sections ? (
        // The groups scroll with the page (owner report 2026-12-21 "fix this page scroll issue": a scroll area of their own
        // let the hidden legends stretch the page below the app).
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <details key={group.title} open className="group relative rounded-xl border border-slate-200 dark:border-slate-700">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-white [&::-webkit-details-marker]:hidden">
                {group.title}
                <Icon name="chevronDown" className="h-5 w-5 text-slate-500 transition-transform group-open:rotate-180" />
              </summary>
              <fieldset className="m-0 grid min-w-0 grid-cols-1 gap-x-6 gap-y-2.5 border-0 border-t border-slate-100 p-4 sm:grid-cols-2 xl:grid-cols-3 dark:border-slate-800">
                <legend className="sr-only">{group.title}</legend>
                {group.permissions.map(item)}
              </fieldset>
            </details>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <fieldset key={group.title} className="ui-card flex flex-col gap-2 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">{group.title}</legend>
              {group.permissions.map(item)}
            </fieldset>
          ))}
        </div>
      )}
      <FormErrors messages={errors} />
      {actionsTarget === undefined ? (
        <div className="flex flex-wrap gap-2">
          {saveButton}
          {defaultsButton}
        </div>
      ) : (
        // The header scrolls away on a long list, so once something changed a Save stays at the bottom of the screen.
        dirty && (
          <Button className="sticky bottom-24 z-10 self-start shadow-lg sm:bottom-4" onClick={() => void save(chosen)} busy={busy}>
            Save changes
          </Button>
        )
      )}
    </section>
  );
}
