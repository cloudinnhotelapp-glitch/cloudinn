// One business's subscription and payment history (/super-admin/subscriptions/:businessId).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SubscriptionDetailView } from '@/features/super-admin/subscriptions/subscription-detail-view';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function BusinessSubscriptionPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <SubscriptionDetailView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
