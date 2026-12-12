// One invoice, printable (owner request 2026-12-09: "Generate and manage invoices for each business through Super Admin").
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { InvoiceDetailView } from '@/features/super-admin/invoices/invoices-views';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <InvoiceDetailView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
