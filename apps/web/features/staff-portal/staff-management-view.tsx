// Staff Registration (/staff-management) for Admins and Managers: register an employee (role, department, designation, name,
// mobile, email, joining date, employee ID; date of birth, gender, and address were removed on 2026-11-27, owner request,
// and any stored values are kept) together with their login, and list the location's
// employees with edit, remove, and activate/deactivate. The login is part of this form (owner request 2026-11-27: there is
// no separate Add Staff Login page): Staff sign in at the Staff login with a username (or their email), a Receptionist at
// the business login with their email; a password creates the login, and without one the employee is registered
// with no login. When editing, a password replaces the current one, and the login can be removed. Passwords are sent once
// and stored only as a hash. The server checks everything again.
// An ID proof (JPG, PNG, or PDF up to 5 MB) is required for every employee (owner request 2026-12-19): it is uploaded
// right after the employee is saved; when editing, the saved proofs are listed (view, delete; the last one stays) and
// more can be added. Employees registered before then show "ID proof missing" until one is uploaded.
'use client';

import { useState, type FormEvent } from 'react';
import { GUEST_DOCUMENT_ACCEPT, GUEST_DOCUMENT_CONTENT_TYPES, GUEST_DOCUMENT_MAX_BYTES, GUEST_DOCUMENT_TYPE_LABELS, GUEST_DOCUMENT_TYPES, STAFF_DOCUMENT_MAX_PER_STAFF, type GuestDocumentType, type StaffDocumentSummary } from '@hms/shared';
import { PagedRows } from '@/components/ui/paged-rows';
import type { ManagedAccountRole, StaffAccount, StaffDepartmentSummary } from '@hms/shared';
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
import { apiBlob, apiRequest, apiUpload, errorMessages, FormValidationError } from '@/lib/api-client';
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
  const [addingDesignation, setAddingDesignation] = useState(false);
  const [addingDepartment, setAddingDepartment] = useState(false);
  const [newDepartment, setNewDepartment] = useState('');
  const [newDesignation, setNewDesignation] = useState('');
  // The ID proof to upload with the save, and the saved proofs of the employee being edited.
  const [proofType, setProofType] = useState<GuestDocumentType>('AADHAAR');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofInputKey, setProofInputKey] = useState(0);
  const [deletingProof, setDeletingProof] = useState<StaffDocumentSummary | null>(null);
  const proofs = useApiQuery<StaffDocumentSummary[]>(editing ? `/staff-accounts/${editing.id}/documents` : null);
  const set = <K extends keyof RegistrationForm>(key: K, value: RegistrationForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const departments = (settings.data ?? []).filter((department) => department.isActive || department.id === form.departmentId);
  const designations = (settings.data?.find((department) => department.id === form.departmentId)?.designations ?? []).filter((designation) => designation.isActive || designation.id === form.designationId);

  // Fills the form with an employee's details for editing.
  function edit(account: StaffAccount) {
    setEditing(account);
    setChangingPassword(false);
    setErrors([]);
    clearProof();
    setForm({ role: account.role, departmentId: account.departmentId ?? '', designationId: account.designationId ?? '', name: account.name, phone: account.phone ?? '', email: account.email ?? '', joiningDate: account.joiningDate ?? '', employeeCode: account.employeeCode ?? '', locationIds: account.locations.map((l) => l.id), username: account.username ?? '', password: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Clears the form.
  function reset() {
    setEditing(null);
    setChangingPassword(false);
    setErrors([]);
    clearProof();
    setForm(emptyForm(info?.activeLocationId ?? null));
  }

  // Forgets the chosen ID proof file.
  function clearProof() {
    setProofFile(null);
    setProofType('AADHAAR');
    setProofInputKey((key) => key + 1);
  }

  // Uploads the chosen ID proof for an employee.
  async function uploadProof(accountId: string) {
    const data = new FormData();
    data.append('documentType', proofType);
    data.append('file', proofFile!);
    await apiUpload<StaffDocumentSummary>(`/staff-accounts/${accountId}/documents`, data);
  }

  // Opens a saved ID proof in a new tab (the file is fetched with the session, never through a public link).
  async function viewProof(accountId: string, document: StaffDocumentSummary) {
    const tab = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await apiBlob(`/staff-accounts/${accountId}/documents/${document.id}/content`));
      if (tab) tab.location.assign(url);
      else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      tab?.close();
      setErrors(errorMessages(error));
    }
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
    const savedProofs = editing ? (proofs.data?.length ?? editing.proofCount) : 0;
    if (!proofFile && savedProofs === 0) problems.push('Upload the staff ID proof.');
    if (proofFile && !(GUEST_DOCUMENT_CONTENT_TYPES as readonly string[]).includes(proofFile.type)) problems.push('The ID proof must be a JPG, PNG, or PDF file.');
    else if (proofFile && proofFile.size > GUEST_DOCUMENT_MAX_BYTES) problems.push('The ID proof must be 5 MB or smaller.');
    if (proofFile && savedProofs >= STAFF_DOCUMENT_MAX_PER_STAFF) problems.push(`This employee already has ${STAFF_DOCUMENT_MAX_PER_STAFF} ID proofs. Delete one before adding another.`);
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
        const created = await apiRequest<StaffAccount>('POST', '/staff-accounts', { body: { ...body, ...(form.password ? { temporaryPassword: form.password, ...(username ? { username } : {}) } : {}) } });
        try {
          await uploadProof(created.id);
        } catch (error) {
          // The employee is saved; keep the form open on them so the proof can be uploaded again.
          accounts.reload();
          setEditing(created);
          setForm((current) => ({ ...current, password: '' }));
          setErrors([`${created.name} was registered, but the ID proof was not uploaded. Select Update to try again.`, ...errorMessages(error)]);
          return;
        }
        notify(form.password ? `${body.name} was registered with a login. Give them the password in person.` : `${body.name} was registered without a login.`);
      } else {
        const usernameChanged = hasLogin && form.role === 'STAFF' && username !== (editing.username ?? '');
        await apiRequest('PATCH', `/staff-accounts/${editing.id}`, { body: { ...body, ...(usernameChanged ? { username: username || null } : {}) } });
        if (form.password && hasLogin) await apiRequest('POST', `/staff-accounts/${editing.id}/reset-password`, { body: { temporaryPassword: form.password } });
        if (proofFile) await uploadProof(editing.id);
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
          {/* The ID proof (owner request 2026-12-19): required for every employee. */}
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0 md:col-span-2" aria-label="ID proof">
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              ID proof <span className="text-red-600" aria-hidden="true">*</span>
            </legend>
            {editing && (proofs.data ?? []).length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Saved ID proofs">
                {proofs.data!.map((document) => (
                  <li key={document.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-700">
                    <Icon name="file" className="h-5 w-5 shrink-0 text-slate-500" />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-semibold">{GUEST_DOCUMENT_TYPE_LABELS[document.documentType]}</span> · {document.fileName}
                    </span>
                    <button type="button" aria-label={`View ${document.fileName}`} title="View" onClick={() => void viewProof(editing.id, document)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-sky-600 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-sky-300 dark:hover:bg-slate-800">
                      <Icon name="eye" className="h-5 w-5" />
                    </button>
                    {proofs.data!.length > 1 && (
                      <button type="button" aria-label={`Delete ${document.fileName}`} title="Delete" onClick={() => setDeletingProof(document)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-red-300 dark:hover:bg-slate-800">
                        <Icon name="trash" className="h-5 w-5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editing && proofs.data && proofs.data.length === 0 && <p className="m-0 text-xs font-semibold text-amber-700 dark:text-amber-300">No ID proof saved yet. Upload one to update this employee.</p>}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <Field id="reg-proof-type" label="Proof type">
                <select id="reg-proof-type" className={inputClass} value={proofType} onChange={(e) => setProofType(e.target.value as GuestDocumentType)}>
                  {GUEST_DOCUMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {GUEST_DOCUMENT_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="reg-proof-file" label={editing && (proofs.data ?? []).length > 0 ? 'Add another file' : 'File'} hint="JPG, PNG, or PDF, up to 5 MB.">
                <input key={proofInputKey} id="reg-proof-file" type="file" accept={GUEST_DOCUMENT_ACCEPT} className={`${inputClass} py-2 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-sm file:font-semibold dark:file:bg-slate-800 dark:file:text-slate-200`} onChange={(e) => setProofFile(e.target.files?.[0] ?? null)} />
              </Field>
            </div>
          </fieldset>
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
            {/* The saved password is not shown (owner request 2026-12-14 "remove this password field for staff edit"): a
                login that has one only offers Change password below. */}
            {(!editing?.loginEnabled || changingPassword) && (
              <Field id="reg-password" label={editing?.loginEnabled ? 'New password' : 'Password'}
                // Staff cannot choose or change their own password (owner request 2026-12-09).
                hint={form.role === 'STAFF' ? 'At least 12 characters. Give it to them in person; Staff cannot change it themselves.' : 'At least 12 characters. Give it to them in person.'}>
                <PasswordInput id="reg-password" autoComplete="new-password" autoFocus={Boolean(editing?.loginEnabled)} value={form.password} onChange={(e) => set('password', e.target.value)} />
              </Field>
            )}
          </div>
          {editing?.loginEnabled && (
            <div className="flex flex-wrap gap-2">
              {changingPassword ? (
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
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setChangingPassword(true)}>
                  Change password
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
                        {account.proofCount === 0 && <span className="ml-2 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">ID proof missing</span>}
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
        open={deletingProof !== null}
        tone="danger"
        title="Delete ID proof"
        description={deletingProof ? `Delete ${deletingProof.fileName}? The file is removed; the audit history keeps a record that it was deleted.` : ''}
        confirmLabel="Delete"
        onConfirm={async () => {
          await apiRequest('DELETE', `/staff-accounts/${editing!.id}/documents/${deletingProof!.id}`);
          notify('ID proof deleted.');
          proofs.reload();
          accounts.reload();
        }}
        onClose={() => setDeletingProof(null)}
      />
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
