// Public hotel website (owner request 2026-11-29 "Create Website"). One page renders every hotel. Visitors open
// <CloudMyHotel address>/<slug> (e.g. https://cloudinn-frontend.vercel.app/grand-palace-hotel), which next.config.ts rewrites to
// /site/<slug> when no CloudMyHotel page has that name. The API
// returns only published websites of active businesses; no session or cookie is sent, and nothing is cached.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { HotelSite } from '@/features/website/hotel-site';
import { loadSite } from '@/features/website/load-site';

// Title and description for browsers and search engines; published websites may be indexed (unlike CloudMyHotel itself).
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
