// Loads the public hotel pages (the website at /<slug>, and the All-in-One page at /<slug>/go) from the API, once per
// request (shared by a page and its metadata); null when there is none. The API returns only published
// websites of active businesses; no session or cookie is sent, and nothing is cached.
import { cache } from 'react';
import type { PublicAllInOne, PublicWebsite } from '@hms/shared';
import { resolveApiInternalUrl } from '@/lib/api-url';

// The API's address as seen from the web server.
const API_INTERNAL_URL = resolveApiInternalUrl();

export const loadSite = cache(async (slug: string): Promise<PublicWebsite | null> => {
  if (!/^[a-z0-9-]{1,63}$/i.test(slug)) return null;
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/public/websites/${encodeURIComponent(slug.toLowerCase())}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return (await response.json()) as PublicWebsite;
  } catch {
    return null;
  }
});

// The published All-in-One page at an address (owner request 2026-12-10), or null when there is none.
export const loadAllInOne = cache(async (slug: string): Promise<PublicAllInOne | null> => {
  if (!/^[a-z0-9-]{1,63}$/i.test(slug)) return null;
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/public/all-in-one/${encodeURIComponent(slug.toLowerCase())}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return (await response.json()) as PublicAllInOne;
  } catch {
    return null;
  }
});
