// Staff Permissions page of the business app (owner request 2026-12-05: "Business admin also set permissions for their each staffs").
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { StaffPermissionsView } from '@/features/staff-portal/staff-permissions-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'Staff Permissions · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session data that is only known in the browser.
export default function StaffPermissionsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <StaffPermissionsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
