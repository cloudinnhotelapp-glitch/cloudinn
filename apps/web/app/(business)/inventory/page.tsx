// Inventory page of the business app (/inventory, owner request 2026-11-20): items of the active location with their stock.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InventoryView } from '@/features/inventory/inventory-view';
import { Prefetch } from '@/components/data/prefetch';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'Inventory · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session data that is only known at request time. The first
// data is fetched on the server with the signed-in user's session, so the page arrives with its content; the request
// below is exactly the view's first request.
export default function InventoryPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <Prefetch requests={[['/inventory/items']]}>
          <InventoryView />
        </Prefetch>
      </InteractiveAfterHydration>
    </Suspense>
  );
}
