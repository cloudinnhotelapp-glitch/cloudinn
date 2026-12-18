// Partner Expenses: CloudMyHotel's own expenses and the partner-wise summary (owner request 2026-12-09).
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { PartnerExpensesView } from '@/features/super-admin/partner-expenses-view';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <PartnerExpensesView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
