// Help Center → Knowledge Base (/help-center/knowledge-base[?category=], /help-center/knowledge-base/:id; owner request
// 2026-12-05): a search in the left box, the help categories with their article counts on the left, and on the right the
// matching articles or one article (English or Malayalam, following the Help Center language) with a link to the
// category's video tutorials. Read-only for Admins, Managers, and Receptionists; the API serves published articles only.
'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { TUTORIAL_LANGUAGE_LABELS, articleText, type HelpArticleCategory, type HelpArticleSummary, type TutorialLanguage } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { ArticleBody } from './article-body';
import { HelpCenterLayout, PanelSearch, SidePanel } from './help-center-layout';
import { useTutorialLanguage } from './tutorial-language';
import { useDebounced } from './tutorials-tab';

// Waits for the session, then renders the tab.
export function KnowledgeBaseTab({ articleId }: { articleId?: string }) {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('tutorials.view')) return <EmptyState message="You do not have access to the Help Center." />;
  return <KnowledgeBase articleId={articleId} />;
}

// One article's address (/help-center/knowledge-base/:id).
export function ArticlePage() {
  const { id } = useParams<{ id: string }>();
  return <KnowledgeBaseTab articleId={id} />;
}

// The categories, and the articles or the open article.
function KnowledgeBase({ articleId }: { articleId?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [language] = useTutorialLanguage();
  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText);
  const categoryId = params.get('category') ?? '';
  const categories = useApiQuery<HelpArticleCategory[]>('/help-articles/categories');
  // Searching from an open article goes back to the list.
  const showList = !articleId || search !== '';
  const articles = useApiQuery<HelpArticleSummary[]>(showList ? '/help-articles' : null, {
    ...(search ? { search } : {}),
    ...(categoryId ? { categoryId } : {}),
  });
  const category = categories.data?.find((entry) => entry.id === categoryId);
  const categoryName = (entry: Pick<HelpArticleCategory, 'name' | 'nameMl'>) => (language === 'ml' ? entry.nameMl : entry.name);

  // Opens a category (or all), leaving any open article.
  function openCategory(id: string) {
    setSearchText('');
    router.push(id ? `/help-center/knowledge-base?category=${id}` : '/help-center/knowledge-base');
  }

  return (
    <HelpCenterLayout
      tab="knowledge-base"
      title="Knowledge Base"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <SidePanel label="Topics">
          {/* The search sits in this box, above the topics (owner request 2026-12-12). */}
          <div className="pb-3">
            <PanelSearch label="Search help articles" placeholder="Search articles" value={searchText} onChange={setSearchText} />
          </div>
          {categories.error ? <ErrorState error={categories.error} onRetry={categories.reload} /> : null}
          <ul aria-label="Topics" className="m-0 flex max-h-[70vh] list-none flex-col gap-0.5 overflow-y-auto p-0">
            <TopicItem label="All articles" active={showList && !categoryId} onClick={() => openCategory('')} />
            {(categories.data ?? []).map((entry) => (
              <TopicItem key={entry.id} label={categoryName(entry)} count={entry.articleCount} lang={language} active={entry.id === categoryId} onClick={() => openCategory(entry.id)} />
            ))}
          </ul>
        </SidePanel>

        <div className="ui-card min-w-0 p-5">
          {showList ? (
            <section aria-labelledby="articles-heading" className="flex flex-col gap-4">
              <h2 id="articles-heading" className="m-0 text-2xl font-bold text-slate-900 dark:text-slate-100" lang={language}>
                {search ? 'Search results' : category ? categoryName(category) : 'All articles'}
              </h2>
              {articles.error ? <ErrorState error={articles.error} onRetry={articles.reload} /> : null}
              {!articles.error && articles.loading && !articles.data ? <LoadingState label="Loading articles…" /> : null}
              {articles.data && articles.data.length === 0 && (
                <EmptyState
                  icon="article"
                  message={search ? 'No articles match your search.' : 'No help articles here yet.'}
                  hint={search ? 'Try other words, or choose another topic.' : 'New articles appear here as soon as they are published.'}
                />
              )}
              {articles.data && articles.data.length > 0 && (
                <ul aria-label="Articles" aria-busy={articles.loading} className="m-0 grid list-none grid-cols-1 gap-3 p-0 xl:grid-cols-2">
                  {articles.data.map((article) => (
                    <ArticleCard key={article.id} article={article} language={language} />
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <ArticleLoader id={articleId!} language={language} />
          )}
        </div>
      </div>
    </HelpCenterLayout>
  );
}

// One topic in the left panel.
function TopicItem({ label, count, lang, active, onClick }: { label: string; count?: number; lang?: string; active: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'true' : undefined}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
          active ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-950/50 dark:text-brand-200' : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <span lang={lang} className="min-w-0 truncate">
          {label}
        </span>
        {count !== undefined && <span className="shrink-0 rounded-full bg-slate-100 px-2 text-xs text-slate-500 dark:bg-slate-800">{count}</span>}
      </button>
    </li>
  );
}

// An article in the list: title, summary, and topic.
function ArticleCard({ article, language }: { article: HelpArticleSummary; language: TutorialLanguage }) {
  const text = articleText(article, language);
  return (
    <li className="relative flex flex-col gap-1.5 rounded-xl border border-slate-200 p-4 transition-shadow focus-within:ring-2 focus-within:ring-brand-500/40 hover:shadow-md dark:border-slate-700">
      <p className="m-0 text-xs font-semibold tracking-wide text-brand-600 uppercase dark:text-brand-400" lang={language}>
        {language === 'ml' ? article.category.nameMl : article.category.name}
      </p>
      <h3 className="m-0 text-base font-semibold text-slate-900 dark:text-slate-100" lang={language === 'ml' && article.titleMl ? 'ml' : 'en'}>
        {/* The whole card opens the article; the link covers it. */}
        <Link href={`/help-center/knowledge-base/${article.id}`} className="text-inherit no-underline after:absolute after:inset-0 after:content-[''] focus:outline-none">
          {text.title}
        </Link>
      </h3>
      {text.summary && <p className="m-0 line-clamp-2 text-sm text-slate-500">{text.summary}</p>}
    </li>
  );
}

// Loads and shows one published article.
function ArticleLoader({ id, language }: { id: string; language: TutorialLanguage }) {
  const { data, error, loading, reload } = useApiQuery<HelpArticleSummary>(`/help-articles/${id}`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <LoadingState label="Loading article…" />;
  if (!data) return null;
  const text = articleText(data, language);
  return (
    <article className="flex flex-col gap-4" aria-labelledby="article-title">
      <Link href={`/help-center/knowledge-base?category=${data.category.id}`} className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-brand-600 no-underline hover:underline dark:text-brand-400">
        <Icon name="chevronLeft" className="h-4 w-4" />
        <span lang={language}>{language === 'ml' ? data.category.nameMl : data.category.name}</span>
      </Link>
      <h2 id="article-title" className="m-0 text-2xl font-bold text-slate-900 dark:text-slate-100" lang={language === 'ml' && data.titleMl ? 'ml' : 'en'}>
        {text.title}
      </h2>
      {text.summary && <p className="m-0 text-base text-slate-500">{text.summary}</p>}
      {language !== text.bodyLanguage && <Alert tone="info">This article is not available in {TUTORIAL_LANGUAGE_LABELS[language]} yet, so it is shown in {TUTORIAL_LANGUAGE_LABELS[text.bodyLanguage]}.</Alert>}
      <ArticleBody body={text.body} lang={text.bodyLanguage} />
      <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
        <Link
          href={`/help-center/tutorials?category=${data.category.id}`}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-brand-700"
        >
          <Icon name="play" className="h-5 w-5" />
          Watch {data.category.name} tutorials
        </Link>
      </div>
    </article>
  );
}
