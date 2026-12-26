// Public landing page of the reseller programme (/reseller, owner request 2026-12-07). Static: the same for every visitor.
// When the Super Admin has published a Reseller page in the CMS page builder (owner request 2026-12-24), that page is shown
// instead; unpublishing it brings this coded page back.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CmsPageView } from '@/features/cms/cms-blocks';
import { loadCmsPage } from '@/features/cms/load-cms-page';
import { ResellerLanding } from '@/features/resellers/reseller-landing';

const CODED: Metadata = {
  title: 'Become a CloudMyHotel reseller · Earn commission on hotel subscriptions',
  description: 'Refer hotels to CloudMyHotel with your coupon code and earn commission on their subscription payments. Track referrals, your commission wallet, and withdrawals.',
  openGraph: {
    title: 'CloudMyHotel reseller programme',
    description: 'Refer hotels to CloudMyHotel and earn commission on their subscriptions.',
    type: 'website',
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const page = await loadCmsPage('reseller');
  if (!page) return CODED;
  return { title: page.title, description: page.metaDescription || CODED.description, openGraph: { title: page.title, description: page.metaDescription || undefined, type: 'website' } };
}

async function Reseller() {
  const page = await loadCmsPage('reseller');
  return page ? <CmsPageView slug="reseller" blocks={page.blocks} /> : <ResellerLanding />;
}

export default function ResellerLandingPage() {
  return (
    <Suspense fallback={null}>
      <Reseller />
    </Suspense>
  );
}
