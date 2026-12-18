// Edit a confirmed conference hall booking (/conference-hall/:bookingId/edit).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { HallBookingFormView } from '@/features/conference-halls/hall-booking-form';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'Edit Hall Booking · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads session and address data that is only known at request time.
export default function EditHallBookingPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <HallBookingFormView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
