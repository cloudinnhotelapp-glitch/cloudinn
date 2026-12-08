// Reseller app session (owner request 2026-12-07): loads the signed-in reseller and sends an expired session to the reseller
// login. There is no forced password change: the Super Admin sets the password (owner decision 2026-12-07). Display only:
// the API checks everything.
// Like the other apps, the provider always renders its children; <ResellerSessionGate> shows the loading or error state.
'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { ResellerProfile } from '@hms/shared';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { ApiError, apiGet, apiRequest, setUnauthorizedHandler } from '@/lib/api-client';
import { forgetClosedSidebarGroups } from '@/lib/sidebar-groups';
import { startFresh } from '@/lib/start-fresh';

// Reseller app paths with special rules.
export const RESELLER_PATHS = { login: '/reseller/login', changePassword: '/reseller/change-password', dashboard: '/reseller/dashboard' } as const;

interface ResellerSession {
  profile: ResellerProfile | null;
  loadError: unknown;
  retry: () => void;
  setProfile: (profile: ResellerProfile) => void;
  logout: () => Promise<void>;
}

const SessionContext = createContext<ResellerSession | null>(null);

// The login address that returns to the current page afterwards.
export function resellerLoginUrl(next?: string | null): string {
  return next && next.startsWith('/reseller/') && next !== RESELLER_PATHS.login ? `${RESELLER_PATHS.login}?next=${encodeURIComponent(next)}` : RESELLER_PATHS.login;
}

// Loads the profile (unless the server already did) and shares it with the reseller pages.
export function ResellerSessionProvider({ children, initialProfile = null }: { children: ReactNode; initialProfile?: ResellerProfile | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [profile, setProfile] = useState<ResellerProfile | null>(initialProfile);
  const serverProfile = useRef(initialProfile);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  // Any 401 (expired, revoked, or disabled) returns to the reseller login.
  useEffect(() => setUnauthorizedHandler(() => router.replace(resellerLoginUrl(pathname))), [router, pathname]);

  useEffect(() => {
    if (attempt === 0 && serverProfile.current) return;
    let cancelled = false;
    apiGet<ResellerProfile>('/reseller/auth/me')
      .then((me) => {
        if (!cancelled) setProfile(me);
      })
      .catch((error: unknown) => {
        if (!cancelled && !(error instanceof ApiError && error.status === 401)) setLoadError(error);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('POST', '/reseller/auth/logout');
    } finally {
      forgetClosedSidebarGroups();
      startFresh(RESELLER_PATHS.login);
    }
  }, []);

  const retry = useCallback(() => {
    setLoadError(null);
    setAttempt((value) => value + 1);
  }, []);

  return <SessionContext.Provider value={{ profile, loadError, retry, setProfile, logout }}>{children}</SessionContext.Provider>;
}

export function useResellerSession(): ResellerSession {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useResellerSession must be used inside ResellerSessionProvider');
  return session;
}

// Page-area guard: the page once the profile is loaded, otherwise a loading or error state.
export function ResellerSessionGate({ children }: { children: ReactNode }) {
  const { profile, loadError, retry } = useResellerSession();
  if (loadError) return <ErrorState error={loadError} onRetry={retry} />;
  if (!profile) return <LoadingState label="Checking your session…" />;
  return <>{children}</>;
}
