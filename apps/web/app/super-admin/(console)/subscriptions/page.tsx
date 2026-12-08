// Subscription list page (/super-admin/subscriptions, owner request 2026-12-04).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SubscriptionListView } from '@/features/super-admin/subscriptions/subscription-list-view';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function SubscriptionsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <SubscriptionListView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
