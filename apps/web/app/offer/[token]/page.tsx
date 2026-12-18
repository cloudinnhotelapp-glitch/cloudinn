// Public offer page (/offer/<token>, owner request 2026-12-07). The link in an offer's WhatsApp message opens this page,
// which shows the offer's image, title, and description. Its og:image (the small preview copy, owner request 2026-12-07
// "link preview") lets WhatsApp show the picture as the link's preview card (only when CloudMyHotel runs on a public address;
// WhatsApp cannot reach localhost). The unguessable token is the key; no session or cookie is
// sent, nothing is cached, and search engines are asked not to index it.
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';
import type { PublicOffer } from '@hms/shared';
import { siteFont } from '@/features/website/site-font';
import { resolveApiInternalUrl } from '@/lib/api-url';

// The API's address as seen from the web server.
const API_INTERNAL_URL = resolveApiInternalUrl();
const TOKEN_PATTERN = /^[A-Za-z0-9]{32}$/;

// Loads the offer once per request (shared by the page and its metadata); null when there is none.
const loadOffer = cache(async (token: string): Promise<PublicOffer | null> => {
  if (!TOKEN_PATTERN.test(token)) return null;
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/public/offers/${encodeURIComponent(token)}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return (await response.json()) as PublicOffer;
  } catch {
    return null;
  }
});

// This site's own address from the request, so the preview image link is absolute (WhatsApp needs a full URL).
async function origin(): Promise<string | null> {
  const list = await headers();
  const host = list.get('x-forwarded-host') ?? list.get('host');
  if (!host || !/^[A-Za-z0-9.:-]+$/.test(host)) return null;
  const proto = list.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'http' || host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https';
  return `${proto}://${host}`;
}

export async function generateMetadata({ params }: PageProps<'/offer/[token]'>): Promise<Metadata> {
  const offer = await loadOffer((await params).token);
  if (!offer) return { title: 'Offer not available', robots: { index: false, follow: false } };
  const base = await origin();
  const image = base ? `${base}${offer.previewUrl}` : offer.previewUrl;
  const description = offer.description || `An offer from ${offer.hotelName}`;
  return {
    title: `${offer.title} · ${offer.hotelName}`,
    description,
    robots: { index: false, follow: false },
    openGraph: { title: offer.title, description, siteName: offer.hotelName, type: 'website', images: [{ url: image, alt: offer.title }] },
    twitter: { card: 'summary_large_image', title: offer.title, description, images: [image] },
  };
}

async function Offer({ params }: { params: PageProps<'/offer/[token]'>['params'] }) {
  const offer = await loadOffer((await params).token);
  if (!offer) notFound();
  return (
    <main className={`${siteFont.className} flex min-h-dvh items-start justify-center bg-[#f5f6fa] px-4 py-8 sm:items-center`}>
      <article className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-lg">
        {/* eslint-disable-next-line @next/next/no-img-element -- served by the API, not by Next's image optimizer */}
        <img src={offer.imageUrl} alt={offer.title} className="block w-full object-cover" />
        <div className="flex flex-col gap-3 p-6">
          <p className="m-0 text-xs font-bold uppercase tracking-wide text-[#2f5bea]">{offer.hotelName}</p>
          <h1 className="m-0 text-2xl font-extrabold text-slate-900">{offer.title}</h1>
          {offer.description && <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed text-slate-600">{offer.description}</p>}
        </div>
      </article>
    </main>
  );
}

export default function PublicOfferPage({ params }: PageProps<'/offer/[token]'>) {
  return (
    <Suspense fallback={null}>
      <Offer params={params} />
    </Suspense>
  );
}
