// All-in-One QR page of the hotel app (/all-in-one, owner request 2026-12-10): the business Admin builds and publishes
// one page with every way to reach the hotel, and gets its link and QR code to print.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { AllInOneBuilderView } from '@/features/website/all-in-one-builder-view';

export default function AllInOneBuilderPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <AllInOneBuilderView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
