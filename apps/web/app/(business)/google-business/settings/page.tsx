// Google Business Profile → Settings (/google-business/settings, owner request 2026-12-11).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { GoogleSettingsView } from '@/features/google-business/overview-settings-views';

export const metadata: Metadata = { title: 'Settings · Google Business Profile · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session data that is only known in the browser.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <GoogleSettingsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
