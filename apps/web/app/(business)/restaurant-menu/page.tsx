// Restaurant Menu page of the business app (/restaurant-menu, owner request 2026-12-24): outlets, categories, items, and
// the room service QR code.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { RestaurantMenuView } from '@/features/room-service/restaurant-menu-view';

export const metadata: Metadata = { title: 'Restaurant Menu · CloudMyHotel' };

export default function RestaurantMenuPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <RestaurantMenuView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
