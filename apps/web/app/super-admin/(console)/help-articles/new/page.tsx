// Super Admin → Help Center → Add Article (owner request 2026-12-05).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ArticleEditorView } from '@/features/super-admin/help-articles/article-editor-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function NewHelpArticlePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ArticleEditorView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
