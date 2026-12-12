// Referral Program page of the Super Admin console (/super-admin/referrals, owner request 2026-12-12).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ReferralProgramView } from '@/features/super-admin/referrals/referral-program-view';

// The page body sits inside Suspense, because it reads request-time data.
export default function ReferralProgramPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ReferralProgramView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
