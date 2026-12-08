// Spin Wheel Offers page of the hotel app (/spin-wheel, owner request 2026-12-06): offers, the wheel, and the report, for Admins.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { SpinWheelView } from '@/features/guest-engagement/spin-wheel-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function SpinWheelPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <SpinWheelView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
