// Reseller Management page (owner request 2026-12-11).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SubscriptionPricingView } from '@/features/super-admin/resellers/reseller-management-views';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <SubscriptionPricingView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
