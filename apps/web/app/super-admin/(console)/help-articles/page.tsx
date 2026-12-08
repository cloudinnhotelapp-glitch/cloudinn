// Super Admin → Help Center → Articles (owner request 2026-12-05).
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ArticleLibraryView } from '@/features/super-admin/help-articles/article-library-view';

// Renders the page body inside Suspense, because it reads data that is only known at request time.
export default function HelpArticlesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <ArticleLibraryView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
