// Subscription page of the hotel app (/my-subscription, owner request 2026-12-04): business Admins and Managers see the
// business's subscription transaction details.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { OwnSubscriptionView } from '@/features/subscription/own-subscription-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function MySubscriptionPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <OwnSubscriptionView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
