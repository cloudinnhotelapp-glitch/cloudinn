// Edit form for one business user, shown on the business page's Business users step (owner request 2026-11-26: "change
// to edit user and edit form display on same page"). It edits the name, email, and assigned locations with one Save:
// the same API calls as the user page (PATCH the details, PUT the locations), each sent only when it changed. The role
// and business never change. Staff are managed in the hotel app, so this form is not offered for them.
'use client';

import { useState, type FormEvent } from 'react';
import type { BusinessUserDetail } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { titleCase } from '@/lib/format';
import { LocationChecklist } from './location-checklist';

// Props: the user, and what happens after saving or cancelling.
export interface BusinessUserEditFormProps {
  user: BusinessUserDetail;
  onSaved: () => void;
  onCancel: () => void;
}

// Renders the fields in two columns, then the locations, with Save changes and Cancel.
export function BusinessUserEditForm({ user, onSaved, onCancel }: BusinessUserEditFormProps) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [locationIds, setLocationIds] = useState(user.locations.map((l) => l.id));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Validates, then saves what changed.
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (name.trim().length < 2) problems.push('Enter a name of at least 2 characters.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) problems.push('Enter a valid email address.');
    setErrors(problems);
    if (problems.length > 0) return;
    setBusy(true);
    try {
      if (name.trim() !== user.name || email.trim() !== user.email) {
        await apiRequest('PATCH', `/super-admin/users/${user.id}`, { body: { name: name.trim(), email: email.trim() } });
      }
      const before = user.locations.map((l) => l.id).sort().join(',');
      if ([...locationIds].sort().join(',') !== before) {
        await apiRequest('PUT', `/super-admin/users/${user.id}/locations`, { body: { locationIds } });
      }
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="edit-user-name" label="Full name" required>
          <input id="edit-user-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id="edit-user-email" label="Email (used to log in)" required>
          <input id="edit-user-email" type="email" className={inputClass} maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field id="edit-user-role" label="Role" hint="The role is fixed and cannot be changed.">
          <input id="edit-user-role" className={inputClass} value={titleCase(user.role)} readOnly disabled />
        </Field>
      </div>
      <LocationChecklist businessId={user.businessId} selected={locationIds} onChange={setLocationIds} />
      <FormErrors messages={errors} />
      <div className="flex gap-2">
        <Button type="submit" busy={busy}>
          Save changes
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
