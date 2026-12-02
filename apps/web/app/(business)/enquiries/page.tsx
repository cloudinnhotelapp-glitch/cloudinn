// Enquiries page of the hotel app (/enquiries, owner request 2026-11-30): customer enquiries with a follow-up reminder
// 3 days later and a WhatsApp follow-up.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { EnquiriesView } from '@/features/enquiries/enquiries-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function EnquiriesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <EnquiriesView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
