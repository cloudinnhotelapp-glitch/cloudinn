// Super Admin → Video Tutorials → Edit Tutorial (owner request 2026-12-05).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { TutorialEditRoute } from '@/features/super-admin/video-tutorials/tutorial-editor-view';

// Renders the page body inside Suspense, because it reads URL data that is only known at request time.
export default function EditVideoTutorialPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <TutorialEditRoute />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
