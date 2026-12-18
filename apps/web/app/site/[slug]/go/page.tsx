// The All-in-One QR page (owner requests 2026-12-10: "all in one Qr … Website: abc.cloudinn.com, All-in-One:
// abc.cloudinn.com/go", built in its own builder like Create Website). Visitors open <CloudMyHotel address>/<address>/go,
// usually by scanning the QR code the hotel printed; next.config.ts rewrites it here. Shown while the page is published.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { AllInOnePage } from '@/features/website/all-in-one';
import { loadAllInOne } from '@/features/website/load-site';

export async function generateMetadata({ params }: PageProps<'/site/[slug]/go'>): Promise<Metadata> {
  const page = await loadAllInOne((await params).slug);
  if (!page) return { title: 'Page not found', robots: { index: false, follow: false } };
  const title = `${page.hotelName} | All in one`;
  const description = page.tagline || `Call, WhatsApp, directions, reviews, payment and contact details of ${page.hotelName}.`;
  return { title, description, applicationName: page.hotelName, robots: { index: false, follow: true }, openGraph: { title, description, siteName: page.hotelName, type: 'website' } };
}

async function Page({ params }: { params: PageProps<'/site/[slug]/go'>['params'] }) {
  const page = await loadAllInOne((await params).slug);
  if (!page) notFound();
  return <AllInOnePage page={page} />;
}

export default function AllInOneRoute({ params }: PageProps<'/site/[slug]/go'>) {
  return (
    <Suspense fallback={null}>
      <Page params={params} />
    </Suspense>
  );
}
