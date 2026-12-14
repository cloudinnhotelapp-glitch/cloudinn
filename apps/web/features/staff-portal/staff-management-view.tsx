// Staff Registration (/staff-management) for Admins and Managers: register an employee (role, department, designation, name,
// mobile, email, joining date, employee ID; date of birth, gender, and address were removed on 2026-11-27, owner request,
// and any stored values are kept) together with their login, and list the location's
// employees with edit, remove, and activate/deactivate. The login is part of this form (owner request 2026-11-27: there is
// no separate Add Staff Login page): Staff sign in at the Staff login with a username (or their email), a Receptionist at
// the business login with their email; a password creates the login, and without one the employee is registered
// with no login. When editing, a password replaces the current one, and the login can be removed. Passwords are sent once
// and stored only as a hash. The server checks everything again.
'use client';

import { useState, type FormEvent } from 'react';
import { PagedRows } from '@/components/ui/paged-rows';
import type { ManagedAccountRole, StaffAccount, StaffDepartmentSummary, StaffPasswordView } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass, RequiredFields } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { PasswordInput } from '@/components/ui/password-input';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages, FormValidationError } from '@/lib/api-client';
import { PhoneInput } from '@/components/ui/phone-input';

// Values of the registration form.
interface RegistrationForm {
  role: ManagedAccountRole;
  departmentId: string;
  designationId: string;
  name: string;
  phone: string;
  email: string;
  joiningDate: string;
  employeeCode: string;
  locationIds: string[];
  /** Staff login name (Staff only; empty = sign in with the email). */
  username: string;
  /** Password: creates the login, or replaces the current password; empty = no change. */
  password: string;
}

// The roles an Admin or Manager can give: Staff use the Staff login for attendance; Receptionists use the business login.
const ROLES: Record<ManagedAccountRole, { label: string; hint: string }> = {
  STAFF: { label: 'Staff', hint: 'Attendance only, at the Staff login.' },
  RECEPTIONIST: { label: 'Receptionist', hint: 'Front office work at the business login. Needs an email address.' },
};

// An empty form for the active location.
function emptyForm(locationId: string | null): RegistrationForm {
  return { role: 'STAFF', departmentId: '', designationId: '', name: '', phone: '', email: '', joiningDate: '', employeeCode: '', locationIds: locationId ? [locationId] : [], username: '', password: '' };
}

// Waits for the session, then renders the page for the active location.
export function StaffManagementView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('staff.manage')) return <EmptyState message="You do not have access to Staff Management." />;
  return <StaffRegistration key={info.activeLocationId} />;
}

// The registration form and the list of employees.
function StaffRegistration() {
  const { info } = useBusinessSession();
  const notify = useNotify();
  const accounts = useApiQuery<StaffAccount[]>('/staff-accounts');
  const settings = useApiQuery<StaffDepartmentSummary[]>('/staff-settings/departments');
  const [form, setForm] = useState<RegistrationForm>(() => emptyForm(info?.activeLocationId ?? null));
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<StaffAccount | null>(null);
  // Removing a login or activating/deactivating an employee, waiting for confirmation.
  const [confirmation, setConfirmation] = useState<{ kind: 'removeLogin' | 'status'; account: StaffAccount } | null>(null);
  // Editing an employee with a login: the password box opens only after "Change password" (owner request 2026-12-14).
  const [changingPassword, setChangingPassword] = useState(false);
  // The saved password an Admin has chosen to view (owner request 2026-12-14 "add icon to view password"), or why it
  // cannot be shown. Kept only while this employee is open; never stored in the browser.
  const [revealed, setRevealed] = useState<{ password: string | null; busy: boolean } | null>(null);
  const isAdmin = info?.user.role === 'ADMIN';
  const [addingDesignation, setAddingDesignation] = useState(false);
  const [addingDepartment, setAddingDepartment] = useState(false);
  const [newDepartment, setNewDepartment] = useState('');
  const [newDesignation, setNewDesignation] = useState('');
  const set = <K extends keyof RegistrationForm>(key: K, value: RegistrationForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const departments = (settings.data ?? []).filter((department) => department.isActive || department.id === form.departmentId);
  const designations = (settings.data?.find((department) => department.id === form.departmentId)?.designations ?? []).filter((designation) => designation.isActive || designation.id === form.designationId);

  // Fills the form with an employee's details for editing.
  function edit(account: StaffAccount) {
    setEditing(account);
    setChangingPassword(false);
    setRevealed(null);
    setErrors([]);
    setForm({ role: account.role, departmentId: account.departmentId ?? '', designationId: account.designationId ?? '', name: account.name, phone: account.phone ?? '', email: account.email ?? '', joiningDate: account.joiningDate ?? '', employeeCode: account.employeeCode ?? '', locationIds: account.locations.map((l) => l.id), username: account.username ?? '', password: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Shows or hides the saved password (Admins only; the API checks again and audits each view).
  async function togglePassword(account: StaffAccount) {
    if (revealed) return setRevealed(null);
    if (!account.passwordViewable) return setRevealed({ password: null, busy: false });
    setRevealed({ password: null, busy: true });
    try {
      const view = await apiRequest<StaffPasswordView>('GET', `/staff-accounts/${account.id}/password`);
      setRevealed({ password: view.password, busy: false });
    } catch (error) {
      setRevealed(null);
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  // Clears the form.
  function reset() {
    setEditing(null);
    setChangingPassword(false);
    setRevealed(null);
    setErrors([]);
    setForm(emptyForm(info?.activeLocationId ?? null));
  }

  // Checks and saves the registration.
  async function save(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!form.departmentId) problems.push('Choose a department.');
    if (!form.designationId) problems.push('Choose a designation.');
    if (form.name.trim().length < 2) problems.push('Enter the name.');
    if (!form.phone.trim()) problems.push('Enter the mobile number.');
    if (form.role === 'RECEPTIONIST' && !form.email.trim()) problems.push('Enter the email address. Receptionists sign in with it.');
    else if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) problems.push('Enter a valid email address, or leave it empty.');
    if (editing && editing.loginEnabled && form.role !== editing.role) problems.push('Remove the login first, then change the role.');
    if (form.locationIds.length === 0) problems.push('Choose at least one location.');
    // The login: a password creates it (or replaces the current one); Staff need a username or an email.
    const username = form.role === 'STAFF' ? form.username.trim().toLowerCase() : '';
    const hasLogin = Boolean(editing?.loginEnabled);
    if (username && !/^[a-z0-9._-]{3,60}$/.test(username)) problems.push('A username must be 3–60 letters, digits, dots, dashes, or underscores.');
    if (form.password && form.password.length < 12) problems.push('Enter a password of at least 12 characters, or leave it empty.');
    if (form.password && !hasLogin && form.role === 'STAFF' && !username && !form.email.trim()) problems.push('Enter a username (or an email id) for the Staff login.');
    if (!form.password && !hasLogin && username) problems.push('Enter a password to create the login, or clear the username.');
    if (hasLogin && form.role === 'STAFF' && !username && !form.email.trim()) problems.push('Keep a username or an email id for the Staff login.');
    setErrors(problems);
    if (problems.length > 0) return;
    const body = {
      role: form.role,
      departmentId: form.departmentId,
      designationId: form.designationId,
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      joiningDate: form.joiningDate || null,
      employeeCode: form.employeeCode.trim() || null,
      locationIds: form.locationIds,
    };
    setBusy(true);
    try {
      if (!editing) {
        // A new employee and (with a password) their login, in one step.
        await apiRequest('POST', '/staff-accounts', { body: { ...body, ...(form.password ? { temporaryPassword: form.password, ...(username ? { username } : {}) } : {}) } });
        notify(form.password ? `${body.name} was registered with a login. Give them the password in person.` : `${body.name} was registered without a login.`);
      } else {
        const usernameChanged = hasLogin && form.role === 'STAFF' && username !== (editing.username ?? '');
        await apiRequest('PATCH', `/staff-accounts/${editing.id}`, { body: { ...body, ...(usernameChanged ? { username: username || null } : {}) } });
        if (form.password && hasLogin) await apiRequest('POST', `/staff-accounts/${editing.id}/reset-password`, { body: { temporaryPassword: form.password } });
        if (form.password && !hasLogin) await apiRequest('POST', `/staff-accounts/${editing.id}/login`, { body: { identifier: form.role === 'STAFF' ? username || form.email.trim() : form.email.trim(), temporaryPassword: form.password } });
        notify(form.password ? `${body.name} was updated. Give them the password in person.` : `${body.name} was updated.`);
      }
      reset();
      accounts.reload();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  // Adds a department from the "+" button next to Department, and chooses it.
  async function addDepartment() {
    const name = newDepartment.trim();
    if (name.length < 2) throw new FormValidationError(['Enter a department of at least 2 characters.']);
    const list = await apiRequest<StaffDepartmentSummary[]>('POST', '/staff-settings/departments', { body: { name } });
    const created = list.find((department) => department.name === name);
    settings.reload();
    if (created) setForm((current) => ({ ...current, departmentId: created.id, designationId: '' }));
    notify('Department added.');
  }

  // Adds a designation to the chosen department from the "+" button.
  async function addDesignation() {
    if (newDesignation.trim().length < 2) throw new FormValidationError(['Enter a designation of at least 2 characters.']);
    const list = await apiRequest<StaffDepartmentSummary[]>('POST', '/staff-settings/designations', { body: { departmentId: form.departmentId, name: newDesignation.trim() } });
    const created = list.find((department) => department.id === form.departmentId)?.designations.find((designation) => designation.name === newDesignation.trim());
    settings.reload();
    if (created) set('designationId', created.id);
    notify('Designation added.');
  }

  // The email field; required (and shown in the required box) only for Receptionists, who sign in with it.
  const emailField = (
    <Field id="reg-email" label="Email id" required={form.role === 'RECEPTIONIST'}>
      <input id="reg-email" type="email" inputMode="email" autoCapitalize="none" className={inputClass} maxLength={254} value={form.email} onChange={(e) => set('email', e.target.value)} />
    </Field>
  );

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="ui-page-title">Staff Registration</h1>
      </div>

      <form onSubmit={(event) => void save(event)} className="ui-card flex flex-col gap-4 p-5" noValidate aria-label="Staff registration form">
        {settings.data && settings.data.filter((d) => d.isActive).length === 0 && <p className="m-0 text-sm text-amber-700 dark:text-amber-300">Add a department first with the + next to Department (or in Staff Settings).</p>}
        {/* Required fields first, in one box (owner request 2026-12-13): role, department, designation, name, mobile, and the
            email when it is needed (Receptionists sign in with it); the optional details follow. */}
        <RequiredFields className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0 md:col-span-2">
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Role</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-1">
              {(Object.keys(ROLES) as ManagedAccountRole[]).map((role) => (
                <label key={role} className="flex min-h-11 items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input type="radio" name="reg-role" className="h-4 w-4 accent-emerald-600" checked={form.role === role} disabled={Boolean(editing?.loginEnabled) && editing?.role !== role} onChange={() => set('role', role)} />
                  <span>
                    <span className="font-semibold">{ROLES[role].label}</span> <span className="text-xs text-slate-500">{ROLES[role].hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {editing?.loginEnabled && <p className="m-0 text-xs text-slate-500">This employee has a login. Remove the login below to change the role.</p>}
          </fieldset>
          <Field id="reg-department" label="Department" required>
            <div className="flex min-w-0 gap-2">
              <select id="reg-department" className={`${inputClass} min-w-0 flex-1`} value={form.departmentId} onChange={(e) => setForm((current) => ({ ...current, departmentId: e.target.value, designationId: '' }))}>
                <option value="">Select</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
              <Button
                variant="secondary"
                aria-label="Add department"
                onClick={() => {
                  setNewDepartment('');
                  setAddingDepartment(true);
                }}
              >
                <Icon name="plus" className="h-5 w-5" />
              </Button>
            </div>
          </Field>
          <Field id="reg-designation" label="Designation" required>
            <div className="flex min-w-0 gap-2">
              <select id="reg-designation" className={`${inputClass} min-w-0 flex-1`} value={form.designationId} disabled={!form.departmentId} onChange={(e) => set('designationId', e.target.value)}>
                <option value="">{form.departmentId ? 'Select' : 'Choose a department first'}</option>
                {designations.map((designation) => (
                  <option key={designation.id} value={designation.id}>
                    {designation.name}
                  </option>
                ))}
              </select>
              <Button
                variant="secondary"
                aria-label="Add designation"
                disabled={!form.departmentId}
                onClick={() => {
                  setNewDesignation('');
                  setAddingDesignation(true);
                }}
              >
                <Icon name="plus" className="h-5 w-5" />
              </Button>
            </div>
          </Field>
          <Field id="reg-name" label="Name" required>
            <input id="reg-name" className={inputClass} maxLength={120} value={form.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field id="reg-mobile" label="Mobile no." required>
            <PhoneInput id="reg-mobile" required maxLength={40} value={form.phone} onChange={(value) => set('phone', value)} />
          </Field>
          {form.role === 'RECEPTIONIST' && emailField}
        </RequiredFields>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {form.role !== 'RECEPTIONIST' && emailField}
          <Field id="reg-join" label="Join date">
            <input id="reg-join" type="date" className={inputClass} value={form.joiningDate} onChange={(e) => set('joiningDate', e.target.value)} />
          </Field>
          <Field id="reg-code" label="Employee ID (optional)">
            <input id="reg-code" className={inputClass} maxLength={40} value={form.employeeCode} onChange={(e) => set('employeeCode', e.target.value)} />
          </Field>
          {(info?.locations.length ?? 0) > 1 && (
            <fieldset className="m-0 flex flex-col gap-1 border-0 p-0 md:col-span-2">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Locations</legend>
              {info?.locations.map((location) => (
                <label key={location.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={form.locationIds.includes(location.id)} onChange={(e) => set('locationIds', e.target.checked ? [...form.locationIds, location.id] : form.locationIds.filter((id) => id !== location.id))} />
                  {location.name}
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <fieldset className="m-0 flex flex-col gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700" aria-label="Login">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Login</legend>
          <p className="m-0 text-xs text-slate-500" data-testid="login-help">
            {form.role === 'RECEPTIONIST' ? 'Signs in at the business login with the email id above.' : 'Signs in at the Staff login for attendance, with the username (or the email id above).'}{' '}
            {editing?.loginEnabled
              ? changingPassword
                ? 'Has a login. Enter a new password to replace it.'
                : 'Has a login. Choose Change password to give them a new one.'
              : 'Enter a password to create the login, or leave it empty to register without one.'}
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {form.role === 'STAFF' && (
              <Field id="reg-username" label="Username">
                <input id="reg-username" autoCapitalize="none" autoComplete="off" spellCheck={false} className={inputClass} maxLength={60} placeholder="For example ravi.k" value={form.username} onChange={(e) => set('username', e.target.value)} />
              </Field>
            )}
            {editing?.loginEnabled && !changingPassword ? (
              // The saved password shows as dots, with Change password (owner request 2026-12-14 "fill password on password
              // field and also change password option also").
              // An Admin can view a password set here with the eye (owner request 2026-12-14); it is kept encrypted and
              // shown only while it is still the login's password.
              <Field
                id="reg-current-password"
                label="Password"
                hint={
                  !isAdmin
                    ? 'Saved. Only an Admin can view it; give them a new one if they forgot it.'
                    : revealed && !revealed.busy && revealed.password === null
                      ? 'This password cannot be shown: it was set before passwords could be viewed, or changed outside Staff Management. Use Change password to set one you can view.'
                      : 'Saved. Choose the eye to view it.'
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-0 flex-1" data-capitalize="off">
                    <input
                      id="reg-current-password"
                      type={revealed?.password ? 'text' : 'password'}
                      readOnly
                      className={`${inputClass} ${isAdmin ? 'pr-11' : ''} bg-slate-50 text-slate-500`}
                      value={revealed?.password ?? '************'}
                      aria-readonly="true"
                      autoComplete="off"
                    />
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void togglePassword(editing)}
                        disabled={revealed?.busy}
                        aria-label={revealed ? 'Hide password' : 'Show password'}
                        aria-pressed={Boolean(revealed)}
                        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-slate-400 transition-colors hover:text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-wait"
                      >
                        <Icon name={revealed ? 'eyeOff' : 'eye'} className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                  <Button variant="secondary" size="sm" className="min-h-11" onClick={() => {
                      setRevealed(null);
                      setChangingPassword(true);
                    }}
                  >
                    Change password
                  </Button>
                </div>
              </Field>
            ) : (
              <Field id="reg-password" label={editing?.loginEnabled ? 'New password' : 'Password'}
                // Staff cannot choose or change their own password (owner request 2026-12-09).
                hint={form.role === 'STAFF' ? 'At least 12 characters. Give it to them in person; Staff cannot change it themselves.' : 'At least 12 characters. Give it to them in person.'}>
                <PasswordInput id="reg-password" autoComplete="new-password" autoFocus={Boolean(editing?.loginEnabled)} value={form.password} onChange={(e) => set('password', e.target.value)} />
              </Field>
            )}
          </div>
          {editing?.loginEnabled && (
            <div className="flex flex-wrap gap-2">
              {changingPassword && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setChangingPassword(false);
                    set('password', '');
                  }}
                >
                  Keep current password
                </Button>
              )}
              <Button variant="softDanger" size="sm" onClick={() => setConfirmation({ kind: 'removeLogin', account: editing })}>
                Remove login
              </Button>
            </div>
          )}
        </fieldset>
        <FormErrors messages={errors} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy} className="min-h-11">
            {editing ? 'Update' : 'Save'}
          </Button>
          {editing && (
            <Button variant="secondary" className="min-h-11" onClick={reset}>
              Cancel edit
            </Button>
          )}
        </div>
      </form>

      {accounts.error ? <ErrorState error={accounts.error} onRetry={accounts.reload} /> : null}
      {accounts.loading && !accounts.data ? <LoadingState /> : null}
      {accounts.data && accounts.data.length === 0 && <EmptyState message="No employees registered at this location yet." />}
      {accounts.data && accounts.data.length > 0 && (
        // One box for the list and its page controls, with no gap between them (owner request 2026-11-27), as on other lists.
        <div className="ui-list-panel">
        <PagedRows items={accounts.data}>
          {(pageRows) => (
            <div className="ui-table-wrap relative">
              <table className="ui-table" aria-label="Registered staff">
                <thead>
                  <tr>
                    <th>Department</th>
                    <th>Designation</th>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Email</th>
                    <th>Mobile</th>
                    <th>Join date</th>
                    <th>Login</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((account) => (
                    <tr key={account.id}>
                      <td>{account.department ?? '—'}</td>
                      <td>{account.designation ?? '—'}</td>
                      <td className="font-semibold text-slate-900 dark:text-white">
                        {account.name}
                        {account.status === 'INACTIVE' ? ' (inactive)' : ''}
                      </td>
                      <td>{ROLES[account.role].label}</td>
                      <td>{account.email ?? '—'}</td>
                      <td className="whitespace-nowrap">{account.phone ?? '—'}</td>
                      <td className="whitespace-nowrap">{account.joiningDate ? formatDay(account.joiningDate) : '—'}</td>
                      <td className="whitespace-nowrap" data-testid="login-username">
                        {account.loginEnabled ? (account.username ?? account.email) : 'No login'}
                      </td>
                      <td>
                        <div className="flex gap-1">
                          <button type="button" aria-label={`Edit ${account.name}`} title="Edit details and login" onClick={() => edit(account)} className="flex h-9 w-9 items-center justify-center rounded-lg border-0 bg-transparent text-amber-600 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-amber-300 dark:hover:bg-slate-800">
                            <Icon name="edit" className="h-5 w-5" />
                          </button>
                          <Button variant="secondary" size="sm" aria-label={`${account.status === 'ACTIVE' ? 'Deactivate' : 'Activate'} ${account.name}`} onClick={() => setConfirmation({ kind: 'status', account })}>
                            {account.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </Button>
                          <button type="button" aria-label={`Remove ${account.name}`} onClick={() => setRemoving(account)} className="flex h-9 w-9 items-center justify-center rounded-lg border-0 bg-transparent text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-red-300 dark:hover:bg-slate-800">
                            <Icon name="trash" className="h-5 w-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PagedRows>
        </div>
      )}

      <ConfirmDialog open={addingDepartment} title="Add department" description="Adds a department for this business. It is also listed in Staff Settings." confirmLabel="Add department" onConfirm={addDepartment} onClose={() => setAddingDepartment(false)}>
        <Field id="new-department" label="Department">
          <input id="new-department" className={inputClass} maxLength={80} value={newDepartment} onChange={(e) => setNewDepartment(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog open={addingDesignation} title="Add designation" description={`Adds a designation to ${settings.data?.find((d) => d.id === form.departmentId)?.name ?? 'the department'}.`} confirmLabel="Add designation" onConfirm={addDesignation} onClose={() => setAddingDesignation(false)}>
        <Field id="new-designation" label="Designation">
          <input id="new-designation" className={inputClass} maxLength={80} value={newDesignation} onChange={(e) => setNewDesignation(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title="Remove employee"
        description={removing ? `Remove ${removing.name} from the staff list? Their login stops working, and they move to the Archived list (Settings → Archived) with their attendance, salary, and audit history. An Admin can delete them permanently there.` : ''}
        confirmLabel="Remove"
        onConfirm={async () => {
          await apiRequest('DELETE', `/staff-accounts/${removing!.id}`);
          notify(`${removing!.name} was moved to the Archived list.`);
          if (editing?.id === removing!.id) reset();
          accounts.reload();
        }}
        onClose={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={confirmation !== null}
        tone={confirmation?.kind === 'removeLogin' || confirmation?.account.status === 'ACTIVE' ? 'danger' : 'primary'}
        title={confirmation?.kind === 'removeLogin' ? 'Remove login' : confirmation?.account.status === 'ACTIVE' ? 'Deactivate account' : 'Activate account'}
        description={
          !confirmation
            ? ''
            : confirmation.kind === 'removeLogin'
              ? `${confirmation.account.name} will be signed out and cannot sign in. They stay registered with all their history.`
              : confirmation.account.status === 'ACTIVE'
                ? `${confirmation.account.name} will be signed out and cannot sign in or record attendance. Their history is kept.`
                : `${confirmation.account.name} will be able to sign in again.`
        }
        confirmLabel={confirmation?.kind === 'removeLogin' ? 'Remove login' : confirmation?.account.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        onConfirm={async () => {
          const { kind, account } = confirmation!;
          if (kind === 'removeLogin') {
            await apiRequest('POST', `/staff-accounts/${account.id}/login/disable`);
            notify(`${account.name}'s login was removed.`);
            if (editing?.id === account.id) reset();
          } else {
            await apiRequest('POST', `/staff-accounts/${account.id}/${account.status === 'ACTIVE' ? 'deactivate' : 'activate'}`);
            notify(account.status === 'ACTIVE' ? `${account.name} was deactivated and signed out.` : `${account.name} was activated.`);
          }
          accounts.reload();
        }}
        onClose={() => setConfirmation(null)}
      />
    </section>
  );
}
