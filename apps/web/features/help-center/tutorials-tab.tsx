// Help Center → Tutorials (/help-center/tutorials[/:id], owner request 2026-12-05, laid out like the owner's reference
// screenshot): an "All Videos" list (with the search at its top) on the left (thumbnail, title, duration) with category and
// "available in" filters, and on the right the chosen tutorial: its category, title, description, the player, and a link
// to the category's help articles. Read-only for Admins, Managers, and Receptionists; the API filters and checks access.
'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  TUTORIAL_LANGUAGES,
  TUTORIAL_LANGUAGE_LABELS,
  formatTutorialDuration,
  tutorialDescription,
  tutorialTitle,
  type TutorialLanguage,
  type VideoTutorialCategory,
  type VideoTutorialSummary,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { compactInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { HelpCenterLayout, PanelSearch, SidePanel } from './help-center-layout';
import { useTutorialLanguage } from './tutorial-language';
import { TutorialPlayer } from './tutorial-player';

// Waits for the session, then renders the tab.
export function TutorialsTab({ selectedId }: { selectedId?: string }) {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('tutorials.view')) return <EmptyState message="You do not have access to the Help Center." />;
  return <Tutorials selectedId={selectedId} />;
}

// One tutorial's address (/help-center/tutorials/:id): the same tab with that tutorial open.
export function TutorialPage() {
  const { id } = useParams<{ id: string }>();
  return <TutorialsTab key={id} selectedId={id} />;
}

// Debounces typed text.
export function useDebounced(value: string, ms = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value.trim()), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

// The list, the filters, and the chosen tutorial.
function Tutorials({ selectedId }: { selectedId?: string }) {
  const [language] = useTutorialLanguage();
  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText);
  const params = useSearchParams();
  const [categoryId, setCategoryId] = useState(() => params.get('category') ?? '');
  const [availableIn, setAvailableIn] = useState<'' | TutorialLanguage>('');
  const categories = useApiQuery<VideoTutorialCategory[]>('/video-tutorials/categories');
  const tutorials = useApiQuery<VideoTutorialSummary[]>('/video-tutorials', {
    ...(search ? { search } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(availableIn ? { language: availableIn } : {}),
  });
  // A tutorial opened by address may be outside the filtered list, so it is loaded on its own.
  const opened = useApiQuery<VideoTutorialSummary>(selectedId ? `/video-tutorials/${selectedId}` : null);
  const filtered = Boolean(search || categoryId || availableIn);
  const current = selectedId ? opened.data : tutorials.data?.[0];

  // Clears search and both filters.
  function clearFilters() {
    setSearchText('');
    setCategoryId('');
    setAvailableIn('');
  }

  return (
    <HelpCenterLayout
      tab="tutorials"
      title="Tutorials"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <SidePanel label="All Videos">
          <div className="flex flex-col gap-2 pb-3" role="group" aria-label="Filter tutorials">
            {/* The search sits in this box, above the filters (owner request 2026-12-12 "make search inside left box"). */}
            <PanelSearch label="Search tutorials" placeholder="Search videos" value={searchText} onChange={setSearchText} />
            <label htmlFor="tutorial-category" className="sr-only">
              Category
            </label>
            <select id="tutorial-category" className={`${compactInputClass} w-full`} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">All categories</option>
              {(categories.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {language === 'ml' ? category.nameMl : category.name} ({category.tutorialCount})
                </option>
              ))}
            </select>
            <label htmlFor="tutorial-available-in" className="sr-only">
              Available in
            </label>
            <select id="tutorial-available-in" className={`${compactInputClass} w-full`} value={availableIn} onChange={(event) => setAvailableIn(event.target.value as '' | TutorialLanguage)}>
              <option value="">Any language</option>
              {TUTORIAL_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  Available in {TUTORIAL_LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
            {filtered && (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </div>
          {tutorials.error ? <ErrorState error={tutorials.error} onRetry={tutorials.reload} /> : null}
          {!tutorials.error && tutorials.loading && !tutorials.data ? <LoadingState label="Loading tutorials…" /> : null}
          {tutorials.data && tutorials.data.length === 0 && (
            <EmptyState
              icon="play"
              message={filtered ? 'No tutorials match your search.' : 'No video tutorials yet.'}
              hint={filtered ? 'Try other words, or clear the filters.' : 'New tutorials appear here as soon as they are published.'}
            />
          )}
          {tutorials.data && tutorials.data.length > 0 && (
            <ul aria-label="Tutorials" aria-busy={tutorials.loading} className="m-0 flex max-h-[70vh] list-none flex-col gap-1 overflow-y-auto p-0">
              {tutorials.data.map((tutorial) => (
                <TutorialItem key={tutorial.id} tutorial={tutorial} language={language} active={tutorial.id === current?.id} />
              ))}
            </ul>
          )}
        </SidePanel>

        <div className="ui-card min-w-0 p-5">
          {selectedId && opened.error ? <ErrorState error={opened.error} onRetry={opened.reload} /> : null}
          {selectedId && opened.loading && !opened.data ? <LoadingState label="Loading tutorial…" /> : null}
          {current ? (
            <TutorialDetails key={current.id} tutorial={current} language={language} />
          ) : (
            !selectedId && tutorials.data?.length === 0 && <EmptyState icon="play" message="Choose a tutorial to watch." />
          )}
        </div>
      </div>
    </HelpCenterLayout>
  );
}

// The language a tutorial plays in: the chosen one when it has it, otherwise the one it has.
function playsIn(tutorial: VideoTutorialSummary, language: TutorialLanguage): TutorialLanguage {
  return tutorial.languages.some((version) => version.language === language) ? language : (tutorial.languages[0]?.language ?? 'en');
}

// One row of "All Videos": thumbnail, title, duration.
function TutorialItem({ tutorial, language, active }: { tutorial: VideoTutorialSummary; language: TutorialLanguage; active: boolean }) {
  const plays = playsIn(tutorial, language);
  const duration = formatTutorialDuration(tutorial.languages.find((version) => version.language === plays)?.durationSeconds);
  const title = tutorialTitle(tutorial, language);
  return (
    <li>
      <Link
        href={`/help-center/tutorials/${tutorial.id}?lang=${plays}`}
        aria-current={active ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-xl p-1.5 no-underline transition-colors ${active ? 'bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-950/50 dark:ring-brand-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
      >
        <span className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
          {tutorial.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private image streamed by the API for signed-in users
            <img src={tutorial.thumbnailUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-slate-300 dark:text-slate-600">
              <Icon name="play" className="h-7 w-7" />
            </span>
          )}
          {duration && <span className="absolute right-1 bottom-1 rounded bg-slate-900/80 px-1 text-[10px] font-semibold text-white">{duration}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-snug font-semibold text-slate-800 dark:text-slate-100" lang={language === 'ml' && tutorial.titleMl ? 'ml' : 'en'}>
            {title}
          </span>
          <span className="mt-0.5 block truncate text-xs text-slate-500" lang={language}>
            {language === 'ml' ? tutorial.category.nameMl : tutorial.category.name}
          </span>
        </span>
      </Link>
    </li>
  );
}

// The right-hand side: category heading, title, description, the player, and the category's articles.
function TutorialDetails({ tutorial, language }: { tutorial: VideoTutorialSummary; language: TutorialLanguage }) {
  const description = tutorialDescription(tutorial, language);
  const categoryName = language === 'ml' ? tutorial.category.nameMl : tutorial.category.name;
  return (
    <article className="flex flex-col gap-4" aria-labelledby="tutorial-title">
      <header className="flex flex-col gap-1">
        <p className="m-0 text-2xl font-bold text-slate-900 dark:text-slate-100" lang={language}>
          {categoryName}
        </p>
        <h2 id="tutorial-title" className="m-0 text-lg font-semibold text-slate-800 dark:text-slate-100" lang={language === 'ml' && tutorial.titleMl ? 'ml' : 'en'}>
          {tutorialTitle(tutorial, language)}
        </h2>
        {description && <p className="m-0 max-w-3xl text-sm text-slate-500">{description}</p>}
      </header>
      {tutorial.languages.length > 0 ? <TutorialPlayer tutorial={tutorial} /> : <EmptyState icon="play" message="This tutorial has no video yet." />}
      <div>
        <Link
          href={`/help-center/knowledge-base?category=${tutorial.category.id}`}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-brand-700"
        >
          <Icon name="article" className="h-5 w-5" />
          Read {tutorial.category.name} articles
        </Link>
      </div>
    </article>
  );
}
