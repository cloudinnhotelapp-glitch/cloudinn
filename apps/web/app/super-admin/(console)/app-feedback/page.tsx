// How business users rate CloudMyHotel, for the Super Admin (owner request 2026-12-11).
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { AppFeedbackView } from '@/features/super-admin/app-feedback-view';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <AppFeedbackView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
