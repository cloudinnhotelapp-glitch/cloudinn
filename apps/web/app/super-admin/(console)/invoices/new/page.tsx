// Generate the invoice of a subscription payment (owner request 2026-12-09: "invoice generate from subscription payment").
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { PaymentInvoiceView } from '@/features/super-admin/invoices/invoices-views';

// The page body sits inside Suspense, because it reads request-time data.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <PaymentInvoiceView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
