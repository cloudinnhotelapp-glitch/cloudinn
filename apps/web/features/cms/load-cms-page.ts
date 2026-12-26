// Loads a published CMS page from the API (owner request 2026-12-24), once per request (shared by a page and its metadata);
// null when there is none or the API cannot be reached, so /home and /reseller then show their coded pages. No session or
// cookie is sent, and nothing is cached: a Publish shows at the next visit.
import { cache } from 'react';
import { CMS_SLUG_PATTERN, type PublicCmsPage } from '@hms/shared';
import { resolveApiInternalUrl } from '@/lib/api-url';

const API_INTERNAL_URL = resolveApiInternalUrl();

export const loadCmsPage = cache(async (slug: string): Promise<PublicCmsPage | null> => {
  const clean = slug.toLowerCase();
  if (!CMS_SLUG_PATTERN.test(clean)) return null;
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/public/cms-pages/${encodeURIComponent(clean)}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return (await response.json()) as PublicCmsPage;
  } catch {
    return null;
  }
});
