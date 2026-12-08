// Reseller login form (owner request 2026-12-07): username or email and password; the API sets the reseller's own
// HttpOnly session cookie, separate from the console and the hotel app.
'use client';

import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import type { ResellerProfile } from '@hms/shared';
import { AuthError, AuthField, AuthSubmit } from '@/components/auth/auth-fields';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { forgetClosedSidebarGroups } from '@/lib/sidebar-groups';
import { startFresh } from '@/lib/start-fresh';
import { RESELLER_PATHS } from './reseller-session';

// Only reseller app paths are accepted as a return address.
function safeNext(next: string | null): string {
  return next && next.startsWith('/reseller/') && !next.startsWith('//') && next !== RESELLER_PATHS.login ? next : RESELLER_PATHS.dashboard;
}

export function ResellerLoginForm() {
  const searchParams = useSearchParams();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!login.trim() || !password) {
      setErrors(['Enter your username or email and your password.']);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      await apiRequest<ResellerProfile>('POST', '/reseller/auth/login', { body: { login: login.trim(), password } });
      setPassword('');
      forgetClosedSidebarGroups();
      startFresh(safeNext(searchParams.get('next')));
    } catch (error) {
      setErrors(errorMessages(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate>
      <AuthField id="reseller-login" label="Username or email" icon="user" autoComplete="username" placeholder="your.username" required value={login} onChange={(e) => setLogin(e.target.value)} />
      <AuthField id="reseller-password" label="Password" icon="lock" type="password" autoComplete="current-password" placeholder="••••••••" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <AuthError messages={errors} />
      <AuthSubmit busy={busy} busyLabel="Signing in…">
        Log in
      </AuthSubmit>
    </form>
  );
}
