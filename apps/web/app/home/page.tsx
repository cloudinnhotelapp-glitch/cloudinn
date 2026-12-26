// Public landing page for hotel and resort owners (/home, owner request 2026-12-08). Static apart from the pricing cards and
// the Contact us form, which saves a lead for the Super Admin. When the Super Admin has published a Home page in the CMS
// page builder (owner request 2026-12-24), that page is shown instead; unpublishing it brings this coded page back.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CmsPageView } from '@/features/cms/cms-blocks';
import { loadCmsPage } from '@/features/cms/load-cms-page';
import { LandingPage } from '@/features/landing/landing-page';

const CODED: Metadata = {
  title: 'CloudMyHotel · Hotel and resort management software',
  description: 'Reservations, check-in, billing with GST, housekeeping, staff attendance, your own hotel website, and reports in one app. Plans from ₹4,000 for 3 months.',
  openGraph: {
    title: 'CloudMyHotel · Run your hotel or resort from one simple app',
    description: 'Reservations, check-in, bills, housekeeping, staff, and reports in one place. Plans from ₹4,000 for 3 months.',
    type: 'website',
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const page = await loadCmsPage('home');
  if (!page) return CODED;
  return { title: page.title, description: page.metaDescription || CODED.description, openGraph: { title: page.title, description: page.metaDescription || undefined, type: 'website' } };
}

async function Home() {
  const page = await loadCmsPage('home');
  return page ? <CmsPageView slug="home" blocks={page.blocks} /> : <LandingPage />;
}

export default function HomeLandingPage() {
  return (
    <Suspense fallback={null}>
      <Home />
    </Suspense>
  );
}
