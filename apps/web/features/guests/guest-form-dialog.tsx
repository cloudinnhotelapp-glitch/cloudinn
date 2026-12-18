// "Add guest" / "Edit guest" popup (the shared form dialog): contact details, address, identification, ID files (at least one required when adding a guest; several files can be chosen)
// (uploaded right after the guest is saved, as the recorded ID type or "Other ID"), and, for roles allowed to see them,
// restricted notes, and the guest's agreement to receive offers on WhatsApp (off unless ticked; it needs a phone number with
// the country code). The browser checks the same basic rules as the server for quick feedback; the
// server checks everything again (including duplicate emails and ID documents) and its messages are shown in the popup.
'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { GSTIN_PATTERN, GUEST_DOCUMENT_ACCEPT, GUEST_DOCUMENT_MAX_PER_GUEST, GUEST_DOCUMENT_TYPE_LABELS, GUEST_DOCUMENT_TYPES, GUEST_OTHER_IDS_MAX, normalizeWhatsAppPhone, type GuestDetail, type GuestOtherId } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass, RequiredFields } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { apiRequest, apiUpload, errorMessages, FormValidationError } from '@/lib/api-client';
import { checkFile } from './guest-documents-panel';
import { PrinterScanPick } from './printer-scan-pick';
import { PhoneInput } from '@/components/ui/phone-input';

// The "Agrees to receive offers on WhatsApp" tick box is hidden for now (owner request 2026-11-30 "hide this on guest
// form now"). A guest's recorded agreement is kept as it is (saving the form never changes it), and Ads still send to
// the guests who agreed. Set to true to show it again.
const SHOW_WHATSAPP_CONSENT = false;

// Form values, all as text (empty text means "not recorded").
interface GuestFormValues {
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  nationality: string;
  addressLine: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  idDocumentType: string;
  idDocumentNumber: string;
  gstin: string;
  notes: string;
}

// One extra ID row in the form (owner request 2026-12-18 "option to add no.of guest id type and id number").
interface OtherIdRow {
  type: string;
  number: string;
}

// The extra IDs as sent: trimmed and upper-cased.
const cleanOtherIds = (rows: OtherIdRow[]) => rows.map((row) => ({ type: row.type, number: row.number.trim().toUpperCase() }));

// Same rules as the server for an ID number.
const ID_NUMBER = /^[A-Z0-9][A-Z0-9 /-]{1,58}[A-Z0-9]$/;

// Field names in the order they are sent.
const KEYS = Object.keys({
  fullName: 0,
  email: 0,
  phone: 0,
  dateOfBirth: 0,
  nationality: 0,
  addressLine: 0,
  city: 0,
  state: 0,
  postalCode: 0,
  country: 0,
  idDocumentType: 0,
  idDocumentNumber: 0,
  gstin: 0,
  notes: 0,
}) as (keyof GuestFormValues)[];

// Starting values: the guest being edited, or an empty form.
function initialValues(guest?: GuestDetail | null): GuestFormValues {
  const values = {} as GuestFormValues;
  for (const key of KEYS) values[key] = (guest?.[key] as string | null | undefined) ?? '';
  return values;
}

// Same patterns as the server.
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 ().-]{4,38}[0-9]$/;

// Lists the problems the browser can find before sending.
function problems(values: GuestFormValues): string[] {
  const list: string[] = [];
  if (values.fullName.trim().length < 2) list.push('Enter the guest’s full name (at least 2 characters).');
  if (values.email.trim() && !EMAIL.test(values.email.trim())) list.push('Enter a valid email address.');
  // The mobile number is required (owner request 2026-11-19).
  if (!values.phone.trim()) list.push('Enter the guest’s mobile number.');
  else if (!PHONE.test(values.phone.trim())) list.push('Enter a valid mobile number (digits, with an optional leading +).');
  if (values.gstin.trim() && !GSTIN_PATTERN.test(values.gstin.trim().toUpperCase())) list.push('Enter a valid GST No: 15 characters, for example 29ABCDE1234F1Z5.');
  if (values.dateOfBirth && values.dateOfBirth > new Date().toISOString().slice(0, 10)) list.push('The date of birth cannot be in the future.');
  // The ID type (owner request 2026-12-01) and the ID number next to it (owner requests 2026-12-18 "add guest id number
  // field", "make id number required") are required.
  if (!values.idDocumentType) list.push('Choose the guest’s ID type.');
  const number = values.idDocumentNumber.trim().toUpperCase();
  if (!number) list.push('Enter the guest’s ID number.');
  else {
    if (values.idDocumentType === 'AADHAAR' && !/^\d{12}$/.test(number.replace(/[\s-]/g, ''))) list.push('ID number: an Aadhaar number has 12 digits.');
    else if (!ID_NUMBER.test(number)) list.push('The ID number must be 3-60 letters or digits.');
  }
  return list;
}

// Props: visibility, the guest to edit (none to add), whether restricted notes may be edited and ID files uploaded, and
// callbacks. `onSaved` also receives readable messages for any ID files that could not be uploaded (the guest is saved
// either way).
export interface GuestFormDialogProps {
  open: boolean;
  guest?: GuestDetail | null;
  canEditNotes: boolean;
  canUpload?: boolean;
  /** Offer "Upload from computer" and "Scan using printer" for the ID files (at check-in; owner request 2026-11-30
   *  "use two options for guest id upload on checkin" / "add on checkin"). Otherwise only the file chooser. */
  printerScan?: boolean;
  onClose: () => void;
  onSaved: (guest: GuestDetail, failedUploads: string[]) => void;
}

// Renders the guest form inside the shared form dialog and saves it through the API.
export function GuestFormDialog({ open, guest, canEditNotes, canUpload = false, printerScan = false, onClose, onSaved }: GuestFormDialogProps) {
  const [values, setValues] = useState<GuestFormValues>(() => initialValues(guest));
  // More IDs besides the main one, added with the + button.
  const [otherIds, setOtherIds] = useState<OtherIdRow[]>(() => guest?.otherIds ?? []);
  const editing = Boolean(guest);
  // Unique per popup, so the Add and Edit popups on one page never share field IDs (labels must point at their own field).
  const uid = useId();
  const [files, setFiles] = useState<File[]>([]);
  // ID files are required when adding a guest (owner decision); when editing, more can be added but none are required.
  const filesRequired = canUpload && !editing;
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [consent, setConsent] = useState(guest?.whatsappOffersConsent ?? false);
  // How the ID files are added when printerScan is on.
  const [mode, setMode] = useState<'file' | 'printer'>('file');
  // Adds files to those already chosen (the same file is not added twice).
  const addFiles = (picked: File[]) => setFiles((current) => [...current, ...picked.filter((p) => !current.some((c) => c.name === p.name && c.size === p.size))]);

  // Refills the form each time the popup opens.
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form when the popup is reopened
    setValues(initialValues(guest));
    setOtherIds(guest?.otherIds ?? []);
    setConsent(guest?.whatsappOffersConsent ?? false);
    setFiles([]);
    setUploadStatus(null);
    setMode('file');
  }, [open, guest]);

  // Updates one field.
  const set = (key: keyof GuestFormValues) => (value: string) => setValues((current) => ({ ...current, [key]: value }));

  // Validates, then creates the guest or sends only the changed fields (empty text clears a field).
  async function save() {
    const found = problems(values);
    // Owner decision: a new guest needs at least one ID file (when the user may upload).
    if (filesRequired && files.length === 0) found.push('Upload at least one ID file (JPG, PNG, or PDF).');
    if (files.length > GUEST_DOCUMENT_MAX_PER_GUEST - (guest?.documentCount ?? 0)) found.push(`A guest can have at most ${GUEST_DOCUMENT_MAX_PER_GUEST} ID files.`);
    for (const file of files) found.push(...checkFile(file).map((message) => `${file.name}: ${message}`));
    // Offers on WhatsApp need a number WhatsApp can reach (checked only while the tick box is shown).
    if (SHOW_WHATSAPP_CONSENT && consent) {
      const phone = normalizeWhatsAppPhone(values.phone);
      if (!phone.ok) found.push(`To send offers on WhatsApp: ${phone.reason}`);
    }
    otherIds.forEach((row, index) => {
      const number = row.number.trim().toUpperCase();
      if (!row.type) found.push(`Choose the ID ${index + 2} type.`);
      if (!number) found.push(`Enter the ID ${index + 2} number.`);
      else if (row.type === 'AADHAAR' && !/^\d{12}$/.test(number.replace(/[\s-]/g, ''))) found.push(`ID ${index + 2} number: an Aadhaar number has 12 digits.`);
      else if (!ID_NUMBER.test(number)) found.push(`ID ${index + 2} number: use 3-60 letters or digits.`);
    });
    if (found.length > 0) throw new FormValidationError(found);
    const original = initialValues(guest);
    const body: Record<string, string | boolean | null | GuestOtherId[]> = {};
    const sentIds = cleanOtherIds(otherIds) as GuestOtherId[];
    if (editing ? JSON.stringify(sentIds) !== JSON.stringify(guest!.otherIds) : sentIds.length > 0) body.otherIds = sentIds;
    if (SHOW_WHATSAPP_CONSENT && consent !== (guest?.whatsappOffersConsent ?? false)) body.whatsappOffersConsent = consent;
    for (const key of KEYS) {
      if (key === 'notes' && !canEditNotes) continue;
      const value = values[key].trim();
      if (editing ? value === original[key].trim() : value === '') continue;
      body[key] = value === '' ? null : value;
    }
    const saved = editing
      ? await apiRequest<GuestDetail>('PATCH', `/guests/${guest!.id}`, { body })
      : await apiRequest<GuestDetail>('POST', '/guests', { body });

    // Uploads the chosen ID files one by one; a failed file is reported but does not undo the saved guest.
    const failed: string[] = [];
    const documentType = values.idDocumentType || 'OTHER';
    for (const [index, file] of files.entries()) {
      const form = new FormData();
      form.append('documentType', documentType);
      form.append('file', file);
      try {
        await apiUpload(`/guests/${saved.id}/documents`, form, (percent) => setUploadStatus(`Uploading ID file ${index + 1} of ${files.length}: ${percent}%`));
      } catch (error) {
        failed.push(`${file.name} was not uploaded: ${errorMessages(error).join(' ')}`);
      }
    }
    setUploadStatus(null);
    onSaved(saved, failed);
  }

  // One text input.
  const text = (key: keyof GuestFormValues, label: string, props: { type?: string; maxLength: number; required?: boolean; placeholder?: string; autoComplete?: string }) => (
    <Field id={`${uid}-${key}`} label={label} required={props.required}>
      {props.type === 'tel' ? (
        <PhoneInput id={`${uid}-${key}`} required={props.required} maxLength={props.maxLength} autoComplete={props.autoComplete ?? 'off'} value={values[key]} onChange={(value) => set(key)(value)} />
      ) : (
        <input
          id={`${uid}-${key}`}
          type={props.type ?? 'text'}
          className={inputClass}
          maxLength={props.maxLength}
          placeholder={props.placeholder}
          autoComplete={props.autoComplete ?? 'off'}
          value={values[key]}
          onChange={(e) => set(key)(e.target.value)}
        />
      )}
    </Field>
  );

  return (
    <ConfirmDialog
      open={open}
      size="xl"
      title={editing ? 'Edit guest' : 'Add guest'}
      confirmLabel={editing ? 'Save changes' : 'Add guest'}
      onClose={onClose}
      onConfirm={save}
    >
      {/* Required details first, in one box (owner requests 2026-12-01 "mandatory fields at the top of every popup form" and
          2026-12-13 "required fields at top of the form and make it one box"): name, mobile, ID type, and the ID files. */}
      <RequiredFields>
        {text('fullName', 'Full name', { maxLength: 160, required: true, autoComplete: 'name' })}
        {text('phone', 'Mobile number', { type: 'tel', maxLength: 40, required: true, placeholder: '+91 98765 43210', autoComplete: 'tel' })}
        {/* The address line sits right below the name (owner request 2026-12-18 "move address field below full name field"); city,
            state, postal code and country stay in the Address part. */}
        {/* A little taller than one line (owner request 2026-12-18 "add little height to address field"). */}
        <div className="sm:col-span-2">
          <Field id={`${uid}-addressLine`} label="Address">
            <textarea id={`${uid}-addressLine`} className={`${inputClass} min-h-20 resize-y`} rows={2} maxLength={300} autoComplete="off" value={values.addressLine} onChange={(e) => set('addressLine')(e.target.value)} />
          </Field>
        </div>
        <Field id={`${uid}-idDocumentType`} label="ID type" required>
          <select id={`${uid}-idDocumentType`} className={inputClass} value={values.idDocumentType} onChange={(e) => set('idDocumentType')(e.target.value)}>
            <option value="" disabled>
              Choose ID type
            </option>
            {GUEST_DOCUMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {GUEST_DOCUMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </Field>
        {/* The ID number sits next to the ID type, with + to add more IDs (owner request 2026-12-18). */}
        <Field id={`${uid}-idDocumentNumber`} label="ID number" required>
          {/* The button sits on the input's row, so it stays level with the input when a message shows below (owner request 2026-12-18 "fix alignment issue"). */}
          <div className="flex items-center gap-2">
            <input
              id={`${uid}-idDocumentNumber`}
              className={`${inputClass} min-w-0 flex-1 uppercase`}
              maxLength={60}
              autoComplete="off"
              spellCheck={false}
              placeholder={values.idDocumentType === 'AADHAAR' ? '1234 5678 9012' : ''}
              value={values.idDocumentNumber}
              onChange={(e) => set('idDocumentNumber')(e.target.value)}
            />
            {/* A + on the same dark background as the Cancel button (owner requests 2026-12-18 "like other plus button style",
                "use cancel button background"). */}
            <Button
              variant="secondary"
              aria-label="Add another ID"
              title={otherIds.length >= GUEST_OTHER_IDS_MAX ? `At most ${GUEST_OTHER_IDS_MAX} more IDs` : 'Add another ID'}
              disabled={otherIds.length >= GUEST_OTHER_IDS_MAX}
              onClick={() => setOtherIds((rows) => [...rows, { type: '', number: '' }])}
              className="h-11 w-11 shrink-0 px-0! py-0!"
            >
              <Icon name="plus" className="h-5 w-5" />
            </Button>
          </div>
        </Field>
        {otherIds.map((row, index) => (
          <div key={index} role="group" aria-label={`ID ${index + 2}`} className="grid grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-2" data-testid="other-id">
            <Field id={`${uid}-other-type-${index}`} label={`ID ${index + 2} type`}>
              <select
                id={`${uid}-other-type-${index}`}
                className={inputClass}
                value={row.type}
                onChange={(e) => setOtherIds((rows) => rows.map((r, i) => (i === index ? { ...r, type: e.target.value } : r)))}
              >
                <option value="" disabled>
                  Choose ID type
                </option>
                {GUEST_DOCUMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {GUEST_DOCUMENT_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={`${uid}-other-number-${index}`} label={`ID ${index + 2} number`}>
              {/* The button sits on the input's row, so it stays level with the input when a message shows below (owner request 2026-12-18 "fix alignment issue"). */}
              <div className="flex items-center gap-2">
                <input
                  id={`${uid}-other-number-${index}`}
                  className={`${inputClass} min-w-0 flex-1 uppercase`}
                  maxLength={60}
                  autoComplete="off"
                  spellCheck={false}
                  value={row.number}
                  onChange={(e) => setOtherIds((rows) => rows.map((r, i) => (i === index ? { ...r, number: e.target.value } : r)))}
                />
                <Button
                  variant="softDanger"
                  aria-label={`Remove ID ${index + 2}`}
                  title="Remove this ID"
                  onClick={() => setOtherIds((rows) => rows.filter((_, i) => i !== index))}
                  className="h-11 w-11 shrink-0 px-0! py-0!"
                >
                  <Icon name="minus" className="h-5 w-5" />
                </Button>
              </div>
            </Field>
          </div>
        ))}
        {canUpload && (
          <div className="sm:col-span-2">
            {printerScan && (
              <div role="group" aria-label="How to add the ID" className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    ['file', 'upload', 'Upload from computer'],
                    ['printer', 'file', 'Scan using printer'],
                  ] as const
                ).map(([value, icon, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                      mode === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon name={icon} className="h-[18px] w-[18px]" />
                    {label}
                  </button>
                ))}
              </div>
            )}
            {printerScan && mode === 'printer' ? (
              // Each "Use latest scan" adds the newest scan to the chosen ID files (front, then back...).
              open ? <PrinterScanPick onPicked={(scan) => scan && addFiles([scan])} /> : null
            ) : (
              <Field
                id={`${uid}-files`}
                label={filesRequired ? 'ID files' : 'ID files (optional)'}
                required={filesRequired}
                hint="Choose one or more files (front and back, several pages); you can add more files in several steps. JPG, PNG, or PDF up to 5 MB each, saved as the ID type above (or “Other ID”)."
              >
                <input
                  id={`${uid}-files`}
                  type="file"
                  multiple
                  accept={GUEST_DOCUMENT_ACCEPT}
                  className={`${inputClass} file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-emerald-700`}
                  onChange={(e) => {
                    // Adds the newly chosen files to those already chosen (the same file is not added twice).
                    addFiles(Array.from(e.target.files ?? []));
                    e.target.value = '';
                  }}
                />
              </Field>
            )}
            {files.length > 0 && (
              <ul aria-label="Chosen ID files" className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
                {files.map((file, index) => (
                  <li key={`${file.name}-${file.size}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs dark:bg-slate-800">
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                      className="rounded border-0 bg-transparent px-1 font-semibold text-red-600 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {uploadStatus && (
              <p role="status" className="m-0 mt-2 text-xs font-semibold text-emerald-700">
                {uploadStatus}
              </p>
            )}
          </div>
        )}
      </RequiredFields>
      <Section title="Other contact details">
        {text('email', 'Email address', { type: 'email', maxLength: 254, placeholder: 'guest@example.com' })}
        {text('dateOfBirth', 'Date of birth', { type: 'date', maxLength: 10 })}
        {text('nationality', 'Nationality', { maxLength: 100 })}
        {/* The guest's GST number, copied onto the GRC at check-in (owner request 2026-12-18 "guest gst number inside guest
            adding popup"). */}
        <Field id={`${uid}-gstin`} label="GST No (guest GSTIN, if any)">
          <input
            id={`${uid}-gstin`}
            className={`${inputClass} uppercase`}
            maxLength={15}
            autoComplete="off"
            spellCheck={false}
            placeholder="29ABCDE1234F1Z5"
            value={values.gstin}
            onChange={(e) => set('gstin')(e.target.value.toUpperCase().replace(/\s/g, ''))}
          />
        </Field>
        {SHOW_WHATSAPP_CONSENT && (
          <div className="sm:col-span-2">
            {/* Only the short sentence is the tick box's name; the hint is its description (so "Phone" names one field only). */}
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
              <input
                id={`${uid}-whatsapp-consent`}
                type="checkbox"
                aria-describedby={`${uid}-whatsapp-consent-hint`}
                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <div>
                <label htmlFor={`${uid}-whatsapp-consent`} className="block font-semibold text-slate-800 dark:text-white">
                  Agrees to receive offers on WhatsApp
                </label>
                <p id={`${uid}-whatsapp-consent-hint`} className="m-0 text-xs text-slate-500">
                  Tick only when the guest has said yes. Offers go to the number in the field above, with the country code.
                  {guest?.whatsappOffersConsentAt ? ` Agreed ${new Date(guest.whatsappOffersConsentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : ''}
                </p>
              </div>
            </div>
          </div>
        )}
      </Section>
      <Section title="Address">
        {text('city', 'City', { maxLength: 100 })}
        {text('state', 'State / region', { maxLength: 100 })}
        {text('postalCode', 'Postal code', { maxLength: 20 })}
        {text('country', 'Country', { maxLength: 100 })}
      </Section>
      {canEditNotes && (
        <Section title="Restricted notes">
          <div className="sm:col-span-2">
            <Field id={`${uid}-notes`} label="Notes" hint="Visible to Admins and Managers only.">
              <textarea id={`${uid}-notes`} className={inputClass} rows={3} maxLength={2000} value={values.notes} onChange={(e) => set('notes')(e.target.value)} />
            </Field>
          </div>
        </Section>
      )}
    </ConfirmDialog>
  );
}

// A titled two-column group of fields.
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-3 p-0 text-sm font-bold text-slate-800 dark:text-white">{title}</legend>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
