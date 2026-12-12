// Detailed report page (/reports/non-gst-statement, owner request 2026-12-12 "need separate report").
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { DetailedReportView } from '@/features/reports/detailed-report-view';

// Renders the report inside Suspense, because it reads session data that is only known at request time.
export default function DetailedReportPage() {
  return <Suspense fallback={<LoadingState />}><InteractiveAfterHydration><DetailedReportView kind="non-gst-statement" /></InteractiveAfterHydration></Suspense>;
}
