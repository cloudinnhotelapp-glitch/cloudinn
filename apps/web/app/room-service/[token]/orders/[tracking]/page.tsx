// Guest order tracking (owner request 2026-12-24). Public, no sign-in: the random tracking token is the key.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GuestOrderTracking } from '@/features/room-service/guest-order-tracking';

export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false } };

async function Tracking({ params }: { params: PageProps<'/room-service/[token]/orders/[tracking]'>['params'] }) {
  const { token, tracking } = await params;
  return <GuestOrderTracking token={token} tracking={tracking} />;
}

export default function OrderTrackingPage({ params }: PageProps<'/room-service/[token]/orders/[tracking]'>) {
  return (
    <Suspense fallback={null}>
      <Tracking params={params} />
    </Suspense>
  );
}
