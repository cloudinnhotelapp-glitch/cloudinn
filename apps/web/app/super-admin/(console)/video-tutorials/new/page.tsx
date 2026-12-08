// Super Admin → Video Tutorials → Add Tutorial (owner request 2026-12-05).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { TutorialEditorView } from '@/features/super-admin/video-tutorials/tutorial-editor-view';

// Renders the empty tutorial form.
export default function NewVideoTutorialPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <TutorialEditorView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
