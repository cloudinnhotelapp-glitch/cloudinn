// Help Center → Tutorials page of the business app (owner request 2026-12-05).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { TutorialsTab } from '@/features/help-center/tutorials-tab';

// Browser tab title.
export const metadata: Metadata = { title: 'Tutorials · Help Center · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads the address and session data that are only known in the browser.
export default function HelpCenterTutorialsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <TutorialsTab />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
