// Super Admin → Help Center → Articles (/super-admin/help-articles, owner request 2026-12-05): every Knowledge Base
// article, published or not, with search and category/status filters; add, edit, publish, unpublish, and delete.
// Business users only ever see published articles, in the Help Center's Knowledge Base tab.
'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { HelpArticleCategory, HelpArticleSummary } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SearchField, compactInputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { HelpCenterConsoleTabs } from '../help-center-tabs';

// The list with its filters.
export function ArticleLibraryView() {
  const notify = useNotify();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<'' | 'published' | 'unpublished'>('');
  const [deleting, setDeleting] = useState<HelpArticleSummary | null>(null);
  const categories = useApiQuery<HelpArticleCategory[]>('/super-admin/help-articles/categories');
  const { data, error, loading, reload } = useApiQuery<HelpArticleSummary[]>('/super-admin/help-articles', {
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(status ? { status } : {}),
  });

  // Publishes or unpublishes one article.
  async function setPublished(article: HelpArticleSummary, published: boolean) {
    try {
      await apiRequest('PATCH', `/super-admin/help-articles/${article.id}/${published ? 'publish' : 'unpublish'}`);
      notify(published ? 'Article published. Business users can read it now.' : 'Article unpublished. Business users no longer see it.');
      reload();
    } catch (problem) {
      notify(errorMessages(problem).join(' '), 'error');
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <HelpCenterConsoleTabs current="articles" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">Help Articles</h1>
        <Link href="/super-admin/help-articles/new" className="ui-btn ui-btn-primary inline-flex items-center rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-brand-600">
          Add article
        </Link>
      </div>
      <div className="ui-list-panel">
        <div role="search" aria-label="Find articles" className="flex flex-wrap items-center gap-2">
          <SearchField id="sa-article-search" label="Search articles" placeholder="Search title, summary, or text" value={search} onChange={(event) => setSearch(event.target.value)} className="w-full sm:w-[320px]" maxLength={100} />
          <label htmlFor="sa-article-category" className="sr-only">
            Category
          </label>
          <select id="sa-article-category" className={compactInputClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">All categories</option>
            {(categories.data ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name} ({category.articleCount})
              </option>
            ))}
          </select>
          <label htmlFor="sa-article-status" className="sr-only">
            Status
          </label>
          <select id="sa-article-status" className={compactInputClass} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="">Published and unpublished</option>
            <option value="published">Published</option>
            <option value="unpublished">Unpublished</option>
          </select>
        </div>

        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingState /> : null}
        {data && data.length === 0 && <EmptyState icon="article" message="No articles match these filters." hint="Add an article to start the Knowledge Base." />}
        {data && data.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              aria-label="Help articles"
              bulkDelete={{
                kind: ['article', 'articles'],
                rows: data.map((article) => ({ id: article.id, name: article.title, path: `/super-admin/help-articles/${article.id}` })),
                description: 'Business users will no longer see them.',
                onDeleted: reload,
              }}
            >
              <thead>
                <tr>
                  <th>Article</th>
                  <th>Category</th>
                  <th>Malayalam</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.map((article) => (
                  <tr key={article.id}>
                    <td>
                      <Link href={`/super-admin/help-articles/${article.id}`} className="font-medium underline-offset-2 hover:underline">
                        {article.title}
                      </Link>
                      {article.titleMl && (
                        <p className="m-0 text-xs text-slate-500" lang="ml">
                          {article.titleMl}
                        </p>
                      )}
                    </td>
                    <td>{article.category.name}</td>
                    <td className="text-xs">{article.bodyMl ? 'Added' : <span className="text-slate-400">Not added</span>}</td>
                    <td className="tabular-nums">{article.displayOrder}</td>
                    <td>
                      <StatusBadge status={article.isPublished ? 'ACTIVE' : 'INACTIVE'} label={article.isPublished ? 'Published' : 'Unpublished'} />
                    </td>
                    <td className="text-right">
                      <RowActions
                        label={`Actions for article ${article.title}`}
                        actions={[
                          { label: 'Edit', icon: 'edit', tone: 'blue', href: `/super-admin/help-articles/${article.id}` },
                          article.isPublished
                            ? { label: 'Unpublish', icon: 'eyeOff', tone: 'slate', onSelect: () => void setPublished(article, false) }
                            : { label: 'Publish', icon: 'checkCircle', tone: 'emerald', onSelect: () => void setPublished(article, true) },
                          { label: 'Delete', icon: 'trash', tone: 'red', onSelect: () => setDeleting(article) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete article?"
        description={deleting ? `“${deleting.title}” will be removed. Business users will no longer see it.` : undefined}
        confirmLabel="Delete article"
        tone="danger"
        icon="trash"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await apiRequest('DELETE', `/super-admin/help-articles/${deleting.id}`);
          notify('Article deleted.');
          setDeleting(null);
          reload();
        }}
      />
    </section>
  );
}
