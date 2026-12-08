// Public hotel website (owner request 2026-11-29 "Create Website"). One page renders every hotel. Visitors open
// <CloudInn address>/<slug> (e.g. https://cloudinn-frontend.vercel.app/grand-palace-hotel), which next.config.ts rewrites to
// /site/<slug> when no CloudInn page has that name. The API
// returns only published websites of active businesses; no session or cookie is sent, and nothing is cached.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';
import type { PublicWebsite } from '@hms/shared';
import { HotelSite } from '@/features/website/hotel-site';
import { resolveApiInternalUrl } from '@/lib/api-url';

// The API's address as seen from the web server.
const API_INTERNAL_URL = resolveApiInternalUrl();

// Loads a published website once per request (shared by the page and its metadata); null when there is none.
const loadSite = cache(async (slug: string): Promise<PublicWebsite | null> => {
  if (!/^[a-z0-9-]{1,63}$/i.test(slug)) return null;
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/public/websites/${encodeURIComponent(slug.toLowerCase())}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return (await response.json()) as PublicWebsite;
  } catch {
    return null;
  }
});

// Title and description for browsers and search engines; published websites may be indexed (unlike CloudInn itself).
export async function generateMetadata({ params }: PageProps<'/site/[slug]'>): Promise<Metadata> {
  const site = await loadSite((await params).slug);
  if (!site) return { title: 'Website not found', robots: { index: false, follow: false } };
  return {
    title: site.seo.title,
    description: site.seo.description || undefined,
    applicationName: site.hotelName,
    robots: { index: true, follow: true },
    openGraph: { title: site.seo.title, description: site.seo.description || undefined, siteName: site.hotelName, type: 'website' },
  };
}

// The website, loaded at request time.
async function Site({ params }: { params: PageProps<'/site/[slug]'>['params'] }) {
  const site = await loadSite((await params).slug);
  if (!site) notFound();
  return <HotelSite site={site} />;
}

export default function HotelWebsitePage({ params }: PageProps<'/site/[slug]'>) {
  return (
    <Suspense fallback={null}>
      <Site params={params} />
    </Suspense>
  );
}
