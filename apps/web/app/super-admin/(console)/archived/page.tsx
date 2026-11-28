// The Super Admin's Archived list (/super-admin/archived, owner request 2026-11-27): deleted businesses, locations,
// business users, floors, room types, and rooms, with "Delete permanently".
import { Suspense } from 'react';
import { SUPER_ADMIN_ARCHIVED_KINDS } from '@hms/shared';
import { LoadingState } from '@/components/ui/states';
import { ArchivedListView } from '@/features/archive/archived-list-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function SuperAdminArchivedPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ArchivedListView apiBase="/super-admin/archived" kinds={SUPER_ADMIN_ARCHIVED_KINDS} canPurge showPlace />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
