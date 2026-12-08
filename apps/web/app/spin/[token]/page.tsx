// The guest's spin wheel page at /spin/<token> (owner request 2026-12-06 "change url feedback name"; old /feedback/<token>
// links redirect here, see next.config.ts), opened from the WhatsApp link without signing in. It is outside the business
// app (no session, no menu) and never indexed; the token in the address is the only key.
import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { PublicFeedbackPageView } from '@/features/guest-engagement/public-feedback-page';

export const metadata: Metadata = {
  title: 'Spin to win',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// The page for the token in the address (known only at request time).
async function Spin({ params }: { params: PageProps<'/spin/[token]'>['params'] }) {
  const { token } = await params;
  return <PublicFeedbackPageView token={token} />;
}

export default function SpinPage({ params }: PageProps<'/spin/[token]'>) {
  return (
    <Suspense fallback={null}>
      <Spin params={params} />
    </Suspense>
  );
}
