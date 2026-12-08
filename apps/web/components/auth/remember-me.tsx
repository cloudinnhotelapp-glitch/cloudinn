// "Remember me" for the sign-in pages (owner request 2026-11-26: "for all login pages add remember me option"). When it
// is ticked at a successful sign-in, the email or username (never the password) is kept in this browser and filled in
// the next time that sign-in page opens; signing in with it unticked forgets it. Each sign-in page has its own key, so
// the Admin, Manager, Receptionist, Staff, and Super Admin pages remember separately. The session itself is unchanged:
// the server's idle and absolute session limits still apply. Browser storage can be unavailable (private windows,
// blocked site data); every read and write is guarded, and the page then simply works without remembering.
'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n/language';

// Prefix of the browser storage keys.
const PREFIX = 'cloudinn.remember.';

// Reads the remembered sign-in name for one page ('' when none or storage is unavailable).
function readRemembered(key: string): string {
  try {
    return window.localStorage.getItem(PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

// The sign-in name field's value and the "Remember me" choice for one sign-in page, filled from this browser after load.
export function useRememberedLogin(key: string) {
  const [value, setValue] = useState('');
  const [remember, setRemember] = useState(false);

  // Fills the field and ticks the box when this page has a remembered name (after load, so the server HTML matches).
  useEffect(() => {
    const saved = readRemembered(key);
    if (!saved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is only readable after hydration
    setValue((current) => current || saved);
    setRemember(true);
  }, [key]);

  // Keeps or forgets the name after a successful sign-in, as the box says.
  const commit = (signedInAs: string) => {
    try {
      if (remember && signedInAs) window.localStorage.setItem(PREFIX + key, signedInAs);
      else window.localStorage.removeItem(PREFIX + key);
    } catch {
      // Storage unavailable: nothing is remembered.
    }
  };

  return { value, setValue, remember, setRemember, commit };
}

// The "Remember me" checkbox shown under the password.
export function RememberMe({ id, checked, onChange }: { id: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const t = useT();
  return (
    <label htmlFor={id} className="ms-1 flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-600">
      <input id={id} type="checkbox" className="h-4 w-4 cursor-pointer accent-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {t('Remember me')}
    </label>
  );
}
