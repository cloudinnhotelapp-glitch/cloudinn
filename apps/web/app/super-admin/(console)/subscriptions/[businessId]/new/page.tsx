// Add or renew a business's subscription (/super-admin/subscriptions/:businessId/new).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SubscriptionFormView } from '@/features/super-admin/subscriptions/subscription-form-view';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function NewSubscriptionPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <SubscriptionFormView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
