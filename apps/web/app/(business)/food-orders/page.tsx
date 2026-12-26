// Food Orders page of the business app (/food-orders, owner request 2026-12-24): room service orders from the QR code.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { FoodOrdersView } from '@/features/room-service/food-orders-view';

export const metadata: Metadata = { title: 'Food Orders · CloudMyHotel' };

export default function FoodOrdersPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <FoodOrdersView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
