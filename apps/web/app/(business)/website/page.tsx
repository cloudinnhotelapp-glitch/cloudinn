// Create Website page of the hotel app (/website, owner request 2026-11-29): the business Admin builds and publishes the
// hotel's public website.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { WebsiteBuilderView } from '@/features/website/website-builder-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function WebsitePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <WebsiteBuilderView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
