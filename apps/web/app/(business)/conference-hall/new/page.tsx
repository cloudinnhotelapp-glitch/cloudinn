// New conference hall booking (/conference-hall/new; ?hallId= and ?date= preselect a hall and day).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { HallBookingFormView } from '@/features/conference-halls/hall-booking-form';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'New Hall Booking · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session and address data that is only known at request time.
export default function NewHallBookingPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <HallBookingFormView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
