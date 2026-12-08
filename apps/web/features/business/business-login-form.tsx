// Login form for one business role (used by /login/admin, /login/manager, and /login/receptionist), styled after the
// reference login form. The role comes from the page the user chose; it grants nothing: the server compares it with the
// account's stored role and rejects a mismatch with the same generic message as a wrong password. Sessions stay in
// HttpOnly cookies.
'use client';

import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { startFresh } from '@/lib/start-fresh';
import { forgetClosedSidebarGroups } from '@/lib/sidebar-groups';
import { SUBSCRIPTION_PAGE_PATH, type BusinessSessionInfo } from '@hms/shared';
import { AuthError, AuthField, AuthSubmit } from '@/components/auth/auth-fields';
import { RememberMe, useRememberedLogin } from '@/components/auth/remember-me';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { BUSINESS_PATHS } from './business-session';
import { useT } from '@/lib/i18n/language';
import { safeNextPath, type RoleOption } from './login/business-roles';

// Field-level messages shown under the inputs.
interface FieldErrors {
  email?: string;
  password?: string;
}

// Checks the fields locally before contacting the server.
function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email.trim()) errors.email = 'Enter your email address.';
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) errors.email = 'Enter a valid email address.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}

// Renders email, password (with show/hide), and the sign-in button, then sends the user to the right first page.
export function BusinessLoginForm({ option }: { option: RoleOption }) {
  const searchParams = useSearchParams();
  const t = useT();
  // The email (never the password) can be remembered in this browser, separately for each role's page.
  const { value: email, setValue: setEmail, remember, setRemember, commit } = useRememberedLogin(`business.${option.role}`);
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Validates, signs in through the existing API, and opens the location choice (several locations) or the dashboard.
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems = validate(email, password);
    setFieldErrors(problems);
    setErrors([]);
    if (problems.email || problems.password) return;
    setBusy(true);
    try {
      const info = await apiRequest<BusinessSessionInfo>('POST', '/auth/login', {
        body: { role: option.role, email: email.trim(), password },
      });
      setPassword('');
      commit(email.trim());
      // Every login starts with all sidebar groups open, also after a session that ended without a log out.
      forgetClosedSidebarGroups();
      // A full page load, so nothing kept in memory from an earlier session shows (see lib/start-fresh.ts).
      // A business whose subscription does not allow access goes to the subscription page (owner request 2026-12-04).
      if (!info.subscription.access) startFresh(SUBSCRIPTION_PAGE_PATH);
      else if (!info.activeLocationId && info.locations.length > 1) startFresh(BUSINESS_PATHS.selectLocation);
      else startFresh(safeNextPath(searchParams.get('next')) ?? BUSINESS_PATHS.dashboard);
    } catch (error) {
      setErrors(errorMessages(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate>
      <AuthField
        id="email"
        label={t('Email address')}
        icon="mail"
        type="email"
        autoComplete="username"
        placeholder="you@yourhotel.com"
        required
        error={fieldErrors.email && t(fieldErrors.email)}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <AuthField
        id="password"
        label={t('Password')}
        icon="lock"
        type="password"
        autoComplete="current-password"
        placeholder="••••••••"
        required
        error={fieldErrors.password && t(fieldErrors.password)}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <RememberMe id="remember-me" checked={remember} onChange={setRemember} />
      <AuthError messages={errors.map((message) => t(message))} />
      <AuthSubmit busy={busy} busyLabel={t('Signing in…')}>
        {t('Sign In')}
      </AuthSubmit>
    </form>
  );
}
