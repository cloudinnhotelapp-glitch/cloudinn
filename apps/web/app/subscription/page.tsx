// Business subscription page (/subscription, owner request 2026-12-04): shown instead of the app while the business's
// subscription does not allow access. It sits outside the business frame, which would only show refused data.
import type { Metadata } from 'next';
import { AuthLayout } from '@/components/auth/auth-layout';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SubscriptionPageView } from '@/features/subscription/subscription-page-view';

// Browser tab title.
export const metadata: Metadata = { title: 'Subscription · CloudInn' };

// Renders the subscription answer in the sign-in layout, without the green brand panel (owner request 2026-12-07
// "expired popup remove leftside green section").
export default function SubscriptionPage() {
  return (
    <AuthLayout footnote="Subscription status" brandPanel={false}>
      <InteractiveAfterHydration>
        <SubscriptionPageView />
      </InteractiveAfterHydration>
    </AuthLayout>
  );
}
