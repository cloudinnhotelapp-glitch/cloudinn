// Help Center → Help article page of the business app (owner request 2026-12-05).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ArticlePage } from '@/features/help-center/knowledge-base-tab';

// Browser tab title.
export const metadata: Metadata = { title: 'Help article · Help Center · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads the address and session data that are only known in the browser.
export default function HelpCenterArticlePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ArticlePage />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
