// Channel Manager page of the hotel app (/channel-manager, owner request 2026-12-18): one room inventory shared by the
// front desk, the hotel website, and online channels, with the online and direct rooms and their state on a night.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ChannelManagerView } from '@/features/channel-manager/channel-manager-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function ChannelManagerPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ChannelManagerView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
