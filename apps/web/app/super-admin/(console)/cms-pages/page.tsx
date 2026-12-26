// CMS Pages of the Super Admin console (/super-admin/cms-pages, owner request 2026-12-24): the Home, Reseller and added pages.
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { CmsPagesView } from '@/features/super-admin/cms/cms-pages-view';

export default function CmsPagesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <CmsPagesView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
