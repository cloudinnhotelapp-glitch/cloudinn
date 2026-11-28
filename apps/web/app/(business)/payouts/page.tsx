// Payouts page of the hotel app (/payouts, owner request 2026-11-27): business Admins record and list payouts.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { PayoutsView } from '@/features/payouts/payouts-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function PayoutsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <PayoutsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
