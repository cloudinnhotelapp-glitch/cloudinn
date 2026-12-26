// The CMS page builder (/super-admin/cms-pages/<id>, owner requests 2026-12-24 "cms page builder like wordpress elementor").
import { Suspense } from 'react';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoadingState } from '@/components/ui/states';
import { CmsBuilderView } from '@/features/super-admin/cms/cms-builder';

async function Builder({ params }: { params: PageProps<'/super-admin/cms-pages/[id]'>['params'] }) {
  const { id } = await params;
  return (
    <InteractiveAfterHydration>
      <CmsBuilderView id={id} />
    </InteractiveAfterHydration>
  );
}

export default function CmsBuilderPage({ params }: PageProps<'/super-admin/cms-pages/[id]'>) {
  return (
    <Suspense fallback={<LoadingState label="Opening the page builder…" />}>
      <Builder params={params} />
    </Suspense>
  );
}
