// Super Admin → Onboarding (owner request 2026-12-18): business registrations from /register-business.
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { OnboardingDetailView } from '@/features/super-admin/onboarding-views';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <OnboardingDetailView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
