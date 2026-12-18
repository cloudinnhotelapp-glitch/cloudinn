// Conference Hall page of the business app (/conference-hall, owner request 2026-11-27): hall bookings as a list or a day view.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { HallBookingsView } from '@/features/conference-halls/hall-bookings-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'Conference Hall · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session and address data that is only known at request time.
export default function ConferenceHallPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <HallBookingsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
