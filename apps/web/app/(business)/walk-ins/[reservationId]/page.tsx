// A checked-in stay opened from the Check-in list (/walk-ins/:reservationId, owner question 2026-11-29: "why checkin list
// view stay go to reservations"): the same stay details as the reservation page, but under Check-in (menu, title, and
// the back link return to the Check-in list).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { ReservationDetailView } from '@/features/reservations/reservation-detail-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Browser tab title.
export const metadata: Metadata = { title: 'Stay · CloudMyHotel' };

// Renders the page body inside Suspense, because it reads the reservation ID from the URL at request time.
export default function CheckedInStayPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ReservationDetailView from="check-in" />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
