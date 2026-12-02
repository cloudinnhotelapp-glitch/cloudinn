// Maintenance page of the hotel app (/maintenance, owner request 2026-11-29): room complaints and repairs; a room taken
// out of service is available again once its issues are resolved.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { MaintenanceView } from '@/features/maintenance/maintenance-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function MaintenancePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <MaintenanceView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
