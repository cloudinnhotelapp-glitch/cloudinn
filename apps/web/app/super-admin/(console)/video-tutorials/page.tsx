// Super Admin → Video Tutorials list (owner request 2026-12-05).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { TutorialLibraryView } from '@/features/super-admin/video-tutorials/tutorial-library-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function VideoTutorialsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <TutorialLibraryView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
