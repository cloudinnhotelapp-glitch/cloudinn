// Assets page of the hotel app (/assets, owner request 2026-11-30): equipment such as ACs, fans, and refrigerators with
// purchase, shop / vendor, warranty or guarantee details, and document scans.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { AssetsView } from '@/features/assets/assets-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function AssetsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <AssetsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
