// Archived list of the hotel app (/archived, owner request 2026-11-27): deleted employees, advertisements, and
// reservations, with "Delete permanently" for Admins.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { BusinessArchivedView } from '@/features/archive/business-archived-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function ArchivedPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <BusinessArchivedView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
