// Super Admin → Help Center → Edit Article (owner request 2026-12-05).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ArticleEditRoute } from '@/features/super-admin/help-articles/article-editor-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function EditHelpArticlePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ArticleEditRoute />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
