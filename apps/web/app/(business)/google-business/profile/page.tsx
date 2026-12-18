// Google Business Profile → Business Profile (/google-business/profile, owner request 2026-12-11).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { GoogleProfileView } from '@/features/google-business/profile-views';

export const metadata: Metadata = { title: 'Business Profile · Google Business Profile · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session data that is only known in the browser.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <GoogleProfileView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
