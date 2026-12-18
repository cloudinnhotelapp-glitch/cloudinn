// Business subscription page (/subscription, owner request 2026-12-04): shown instead of the app while the business's
// subscription does not allow access. It sits outside the business frame, which would only show refused data.
import type { Metadata } from 'next';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SubscriptionPageView } from '@/features/subscription/subscription-page-view';

// Browser tab title.
export const metadata: Metadata = { title: 'Subscription · CloudMyHotel' };

// Renders the subscription answer as a popup over a plain page (owner request 2026-12-08 "change popup like this"); the
// popup draws its own dimmed backdrop and CloudMyHotel logo, so the page is only the light background behind it.
export default function SubscriptionPage() {
  return (
    <div className="theme-auth light-surface flex min-h-screen w-full items-center justify-center bg-slate-100 p-4 font-sans">
      <InteractiveAfterHydration>
        <SubscriptionPageView />
      </InteractiveAfterHydration>
    </div>
  );
}
