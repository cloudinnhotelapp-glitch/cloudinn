// Offers page of the business app (/offers, owner request 2026-12-07).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { OffersView } from '@/features/offers/offers-view';

export const metadata: Metadata = { title: 'Promotions · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session data that is only known in the browser.
export default function OffersPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <OffersView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
