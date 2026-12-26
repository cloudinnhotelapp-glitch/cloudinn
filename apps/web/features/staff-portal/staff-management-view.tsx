// Staff Registration (/staff-management) for Admins and Managers: register an employee (role, department, designation, name,
// mobile, email, joining date, employee ID; date of birth, gender, and address were removed on 2026-11-27, owner request,
// and any stored values are kept) together with their login, and list the location's
// employees with edit, remove, and activate/deactivate. The login is part of this form (owner request 2026-11-27: there is
// no separate Add Staff Login page): Staff sign in at the Staff login with a username (or their email), a Receptionist or
// Manager at the business login with their email; a password creates the login, and without one the employee is registered
// with no login. When editing, a password replaces the current one, and the login can be removed. Passwords are sent once
// and stored only as a hash. The server checks everything again.
// An ID proof (JPG, PNG, or PDF up to 5 MB) is required for every employee (owner request 2026-12-19): it is uploaded
// right after the employee is saved; when editing, the saved proofs are listed (view, delete; the last one stays) and
// more can be added. Employees registered before then show "ID proof missing" until one is uploaded.
// The list follows the owner's reference (2026-12-21): search, department and status filters, then staff ID, name,
// department, role, email, status, and one actions menu per row; designation, mobile, join date, and login are small lines.
'use client';

import { useState, type FormEvent } from 'react';
import { GUEST_DOCUMENT_CONTENT_TYPES, GUEST_DOCUMENT_MAX_BYTES, GUEST_DOCUMENT_TYPE_LABELS, GUEST_DOCUMENT_TYPES, STAFF_DOCUMENT_MAX_PER_STAFF, type GuestDocumentType, type StaffDocumentSummary } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { PagedRows } from '@/components/ui/paged-rows';
import { managedAccountRoles, type ManagedAccountRole, type StaffAccount, type StaffDepartmentSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormDrawer } from '@/components/ui/form-drawer';
import { Field, FormErrors, inputClass, RequiredFields, SearchField } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { RowActions } from '@/components/ui/row-actions';
import { StatusBadge } from '@/components/ui/status-badge';
import { PasswordInput } from '@/components/ui/password-input';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { chosenFiles, DocumentUpload, type DocumentFiles } from '@/features/documents/document-upload';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, apiRequest, apiUpload, errorMessages, FormValidationError } from '@/lib/api-client';
import { PhoneInput } from '@/components/ui/phone-input';
import { FilterSelect, PersonCell, ResetFilters, StaffPageHeader } from './staff-page';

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

// The roles that can be given, in the owner's order (2026-12-21 "here add options manager receptionist staff"); only an Admin
// is offered Manager. Staff use the Staff login; Receptionists and Managers use the business login.
// Each card shows only the icon and the role name: the words under it were removed (owner request 2026-12-24 "remove sub text").
const ROLES: Record<ManagedAccountRole, { label: string; icon: IconName }> = {
  MANAGER: { label: 'Manager', icon: 'briefcase' },
  RECEPTIONIST: { label: 'Receptionist', icon: 'concierge' },
  STAFF: { label: 'Staff', icon: 'badge' },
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
  // The list's filters; the choices come from the listed employees, so an older free-text department can be chosen too.
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const everyone = accounts.data ?? [];
  const departmentNames = [...new Set(everyone.flatMap((account) => (account.department ? [account.department] : [])))].sort((a, b) => a.localeCompare(b));
  const needle = search.trim().toLowerCase();
  const listed = everyone.filter(
    (account) =>
      (!needle || [account.name, account.email, account.employeeCode, account.phone, account.username].some((value) => value?.toLowerCase().includes(needle))) &&
      (!department || account.department === department) &&
      (!status || account.status === status),
  );
  const [form, setForm] = useState<RegistrationForm>(() => emptyForm(info?.activeLocationId ?? null));
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  // The list comes first; "Add staff" or a row's Edit opens the form in a side panel (owner request 2026-12-19).
  const [formOpen, setFormOpen] = useState(false);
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
  const [proofFiles, setProofFiles] = useState<DocumentFiles>([]);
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
    setFormOpen(true);
  }

  // Clears the form and closes the panel.
  function reset() {
    setEditing(null);
    setChangingPassword(false);
    setErrors([]);
    clearProof();
    setForm(emptyForm(info?.activeLocationId ?? null));
    setFormOpen(false);
  }

  // Opens an empty form for a new employee.
  function add() {
    reset();
    setFormOpen(true);
  }

  // Forgets the chosen ID proof files.
  function clearProof() {
    setProofFiles([]);
    setProofType('AADHAAR');
  }

  // Uploads the chosen ID proof (front, then back) for an employee. A saved file leaves its box, so trying again after a
  // problem never saves it twice.
  async function uploadProof(accountId: string) {
    for (const file of chosenFiles(proofFiles)) {
      const data = new FormData();
      data.append('documentType', proofType);
      data.append('file', file);
      await apiUpload<StaffDocumentSummary>(`/staff-accounts/${accountId}/documents`, data);
      setProofFiles((current) => current.map((item) => (item === file ? null : item)));
    }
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
    if (form.role !== 'STAFF' && !form.email.trim()) problems.push(`Enter the email address. ${ROLES[form.role].label}s sign in with it.`);
    else if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) problems.push('Enter a valid email address, or leave it empty.');
    if (editing && editing.loginEnabled && form.role !== editing.role) problems.push('Remove the login first, then change the role.');
    if (form.locationIds.length === 0) problems.push('Choose at least one location.');
    const savedProofs = editing ? (proofs.data?.length ?? editing.proofCount) : 0;
    const chosenProofs = chosenFiles(proofFiles);
    if (chosenProofs.length === 0 && savedProofs === 0) problems.push('Upload the staff ID proof.');
    if (chosenProofs.some((file) => !(GUEST_DOCUMENT_CONTENT_TYPES as readonly string[]).includes(file.type))) problems.push('The ID proof must be a JPG, PNG, or PDF file.');
    else if (chosenProofs.some((file) => file.size > GUEST_DOCUMENT_MAX_BYTES)) problems.push('The ID proof must be 5 MB or smaller.');
    if (chosenProofs.length > 0 && savedProofs + chosenProofs.length > STAFF_DOCUMENT_MAX_PER_STAFF) problems.push(`An employee can have at most ${STAFF_DOCUMENT_MAX_PER_STAFF} ID proofs. Delete one before adding another.`);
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
        await uploadProof(editing.id);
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

  // The roles this person can give, one card each.
  const roles = info ? managedAccountRoles(info.user.role) : [];

  // The email field; required (and shown in the required box) for Receptionists and Managers, who sign in with it.
  const emailField = (
    <Field id="reg-email" label="Email id" required={form.role !== 'STAFF'}>
      <input id="reg-email" type="email" inputMode="email" autoCapitalize="none" className={inputClass} maxLength={254} value={form.email} onChange={(e) => set('email', e.target.value)} />
    </Field>
  );

  return (
    <section className="flex flex-col gap-5">
      <StaffPageHeader title="Staff Registration" subtitle="Add and manage hotel staff members">
        <Button onClick={add}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          Add staff
        </Button>
      </StaffPageHeader>

      <FormDrawer open={formOpen} size="xl" title={editing ? `Edit ${editing.name}` : 'Register staff'} onClose={reset}>
      <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4" noValidate aria-label="Staff registration form">
        {settings.data && settings.data.filter((d) => d.isActive).length === 0 && <p className="m-0 text-sm text-amber-700 dark:text-amber-300">Add a department first with the + next to Department (or in Staff Settings).</p>}
        {/* Required fields first, in one box (owner request 2026-12-13): role, department, designation, name, mobile, and the
            email when it is needed (Receptionists and Managers sign in with it); the optional details follow. */}
        <RequiredFields className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0 md:col-span-2">
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">What will this person do in the app?</legend>
            <div className={`grid gap-3 ${roles.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              {roles.map((role) => (
                <label
                  key={role}
                  className={`relative flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-3 text-sm transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500/40 ${form.role === role ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'}`}
                >
                  <input type="radio" name="reg-role" className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" checked={form.role === role} disabled={Boolean(editing?.loginEnabled) && editing?.role !== role} onChange={() => set('role', role)} />
                  {/* Icon and check on one row, the role name below with the full card width, so a long name such as
                      "Receptionist" never runs under the check circle in a narrow card. */}
                  <span className="flex items-start justify-between gap-2">
                    <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${form.role === role ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'}`}>
                      <Icon name={ROLES[role].icon} className="h-5 w-5" />
                    </span>
                    <Icon name={form.role === role ? 'checkCircle' : 'radioOff'} className={`h-5 w-5 shrink-0 ${form.role === role ? 'text-brand-600 dark:text-brand-400' : 'text-slate-300 dark:text-slate-600'}`} />
                  </span>{' '}
                  <span className="min-w-0 font-bold leading-snug text-slate-900 [overflow-wrap:anywhere] dark:text-white">{ROLES[role].label}</span>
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
            {/* Tells the person filling the form to give the WhatsApp number here: housekeeping tasks are sent to staff on
                WhatsApp (owner request 2026-12-24). */}
            <p className="m-0 flex items-center gap-1.5 text-[13px] text-slate-700 dark:text-slate-200">
              <Icon name="checkCircle" className="h-[18px] w-[18px] text-emerald-600 dark:text-emerald-400" />
              Same as WhatsApp Number
            </p>
          </Field>
          {form.role !== 'STAFF' && emailField}
          {/* The ID proof (owner request 2026-12-19): required for every employee. */}
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0 md:col-span-2" aria-label="ID proof">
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
            <Field id="reg-proof-type" label="Proof type">
              <select id="reg-proof-type" className={inputClass} value={proofType} onChange={(e) => setProofType(e.target.value as GuestDocumentType)}>
                {GUEST_DOCUMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {GUEST_DOCUMENT_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </Field>
            <DocumentUpload
              id="reg-proof-file"
              label={editing && (proofs.data ?? []).length > 0 ? 'ID proof (add another)' : 'ID proof'}
              required={!editing || (proofs.data ?? []).length === 0}
              name={GUEST_DOCUMENT_TYPE_LABELS[proofType]}
              sides
              active={formOpen}
              hint="JPG, PNG, or PDF, up to 5 MB each."
              files={proofFiles}
              onChange={(next) => {
                setProofFiles(next);
                setErrors((current) => current.filter((message) => !/ID proof/.test(message)));
              }}
            />
          </fieldset>
        </RequiredFields>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {form.role === 'STAFF' && emailField}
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
            {form.role !== 'STAFF' ? 'Signs in at the business login with the email id above.' : 'Signs in at the Staff login for attendance, with the username (or the email id above).'}{' '}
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
          <Button variant="secondary" className="min-h-11" onClick={reset}>
            Cancel
          </Button>
        </div>
      </form>
      </FormDrawer>

      {accounts.error ? <ErrorState error={accounts.error} onRetry={accounts.reload} /> : null}
      {accounts.loading && !accounts.data ? <LoadingState /> : null}
      {accounts.data && accounts.data.length === 0 && <EmptyState message="No employees registered at this location yet." />}
      {accounts.data && accounts.data.length > 0 && (
        // One box for the list and its page controls, with no gap between them (owner request 2026-11-27), as on other lists.
        <div className="ui-list-panel">
        <div role="search" aria-label="Find staff" className="flex flex-wrap items-center gap-2">
          <SearchField id="staff-search" label="Search staff" className="min-w-[14rem] flex-1" placeholder="Search by name, email or staff ID…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <FilterSelect id="staff-department" label="Department filter" value={department} onChange={setDepartment}>
            <option value="">All departments</option>
            {departmentNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </FilterSelect>
          <FilterSelect id="staff-status" label="Status filter" value={status} onChange={setStatus}>
            <option value="">All status</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </FilterSelect>
          <ResetFilters
            disabled={!search && !department && !status}
            onReset={() => {
              setSearch('');
              setDepartment('');
              setStatus('');
            }}
          />
        </div>
        {listed.length === 0 && <EmptyState message="No staff match these filters." />}
        {listed.length > 0 && (
        <PagedRows items={listed}>
          {(pageRows) => (
            <div className="ui-table-wrap relative">
              <DataTable
                aria-label="Registered staff"
                bulkDelete={{
                  kind: ['staff member', 'staff members'],
                  rows: pageRows.map((account) => ({ id: account.id, name: account.name, path: `/staff-accounts/${account.id}` })),
                  description: 'Their logins stop working, and they move to the Archived list (Settings → Archived) with their attendance, salary, and audit history. An Admin can delete them permanently there.',
                  onDeleted: (ids) => {
                    if (editing && ids.includes(editing.id)) reset();
                    accounts.reload();
                  },
                }}
              >
                <thead>
                  <tr>
                    <th>Staff ID</th>
                    <th>Name</th>
                    <th>Department</th>
                    <th>Role</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((account) => (
                    <tr key={account.id}>
                      <td className="whitespace-nowrap">
                        {account.employeeCode ?? '—'}
                        {account.joiningDate && <span className="block text-[11px] font-normal text-slate-500">Joined {formatDay(account.joiningDate)}</span>}
                      </td>
                      <td>
                        <PersonCell name={account.name}>
                          {account.phone && <span className="block whitespace-nowrap text-[11px] text-slate-500">{account.phone}</span>}
                          {account.proofCount === 0 && <span className="mt-0.5 inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">ID proof missing</span>}
                        </PersonCell>
                      </td>
                      <td>
                        {account.department ?? '—'}
                        {account.designation && <span className="block text-[11px] text-slate-500">{account.designation}</span>}
                      </td>
                      <td>{ROLES[account.role].label}</td>
                      <td>
                        {account.email ?? '—'}
                        <span className="block whitespace-nowrap text-[11px] text-slate-500">
                          {account.loginEnabled && 'Login: '}
                          <span data-testid="login-username">{account.loginEnabled ? (account.username ?? account.email) : 'No login'}</span>
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={account.status} />
                      </td>
                      <td>
                        <RowActions
                          label={`Actions for ${account.name}`}
                          actions={[
                            { label: 'Edit', icon: 'edit', tone: 'amber', onSelect: () => edit(account) },
                            account.status === 'ACTIVE'
                              ? { label: 'Deactivate', icon: 'toggleOff', onSelect: () => setConfirmation({ kind: 'status', account }) }
                              : { label: 'Activate', icon: 'toggleOn', tone: 'emerald', onSelect: () => setConfirmation({ kind: 'status', account }) },
                            { label: 'Remove', icon: 'trash', tone: 'red', onSelect: () => setRemoving(account) },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          )}
        </PagedRows>
        )}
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
