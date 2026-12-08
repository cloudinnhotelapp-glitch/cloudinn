// Leads from the public landing page (owner request 2026-12-08).
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { SalesLeadsView } from '@/features/super-admin/sales-leads-view';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <SalesLeadsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
