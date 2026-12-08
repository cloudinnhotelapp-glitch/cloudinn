// Server Component that reads the reseller's session for the reseller app layout (owner request 2026-12-07): an expired or
// revoked session goes to the reseller login before anything renders; otherwise the profile is handed to the browser.
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ResellerProfile } from '@hms/shared';
import { currentPath, serverApiGet } from '@/lib/server-api';
import { resellerLoginUrl, ResellerSessionProvider } from './reseller-session';

export async function ResellerSessionLoader({ children }: { children: ReactNode }) {
  const me = await serverApiGet<ResellerProfile>('reseller', '/reseller/auth/me');
  if (!me.ok && me.status === 401) redirect(resellerLoginUrl(await currentPath()));
  return <ResellerSessionProvider initialProfile={me.ok ? me.data : null}>{children}</ResellerSessionProvider>;
}
