// Add offer page (/offers/new, owner request 2026-12-07): the offer's picture, title, and description beside the guest
// list, with the save and send buttons fixed at the bottom.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { OfferComposerView } from '@/features/offers/offer-composer-view';

export const metadata: Metadata = { title: 'Add promotion · CloudMyHotel' };

export default function AddOfferPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <OfferComposerView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
