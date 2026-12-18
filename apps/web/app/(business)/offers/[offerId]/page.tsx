// Sending one offer to guests one by one, with the sent / not sent list (/offers/:offerId, owner request 2026-12-07).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { OfferSendView } from '@/features/offers/offer-send-view';

export const metadata: Metadata = { title: 'Send promotion · CloudMyHotel' };

export default function OfferSendPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <OfferSendView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
