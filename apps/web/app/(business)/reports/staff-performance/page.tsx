// Staff Performance report page (/reports/staff-performance, owner request 2026-12-22 "add new menu under reports to view
// staff perfomance").
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { StaffPerformanceView } from '@/features/reports/staff-performance-view';

// Renders the report inside Suspense, because it reads session data that is only known at request time.
export default function StaffPerformancePage() {
  return <Suspense fallback={<LoadingState />}><InteractiveAfterHydration><StaffPerformanceView /></InteractiveAfterHydration></Suspense>;
}
