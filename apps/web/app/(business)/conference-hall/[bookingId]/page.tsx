// One conference hall booking with its printable hall bill (/conference-hall/:bookingId).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { HallBookingDetailView } from '@/features/conference-halls/hall-booking-detail';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'Hall Booking · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session and address data that is only known at request time.
export default function HallBookingPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <HallBookingDetailView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
