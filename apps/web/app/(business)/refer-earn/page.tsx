// Refer & Earn page of the hotel app (/refer-earn, owner request 2026-12-12): the business Admin's referral code, link,
// cashback wallet, referrals and wallet history.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { ReferEarnView } from '@/features/referrals/refer-earn-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Renders the page body inside Suspense, because it reads request-time data.
export default function ReferEarnPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ReferEarnView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
