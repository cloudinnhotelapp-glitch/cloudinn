// Super Admin → Video Tutorials (/super-admin/video-tutorials, owner request 2026-12-05): every tutorial, published or
// not, with search and category/status filters; add, edit, publish, unpublish, and delete. Business users only ever see
// published tutorials, in the Help Center's Tutorials tab.
'use client';

import Link from 'next/link';
import { useState } from 'react';
import { TUTORIAL_LANGUAGES, TUTORIAL_LANGUAGE_LABELS, formatTutorialDuration, type VideoTutorialCategory, type VideoTutorialSummary } from '@hms/shared';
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
export function TutorialLibraryView() {
  const notify = useNotify();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<'' | 'published' | 'unpublished'>('');
  const [deleting, setDeleting] = useState<VideoTutorialSummary | null>(null);
  const categories = useApiQuery<VideoTutorialCategory[]>('/super-admin/video-tutorials/categories');
  const { data, error, loading, reload } = useApiQuery<VideoTutorialSummary[]>('/super-admin/video-tutorials', {
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(status ? { status } : {}),
  });

  // Publishes or unpublishes one tutorial.
  async function setPublished(tutorial: VideoTutorialSummary, published: boolean) {
    try {
      await apiRequest('PATCH', `/super-admin/video-tutorials/${tutorial.id}/${published ? 'publish' : 'unpublish'}`);
      notify(published ? 'Tutorial published. Business users can watch it now.' : 'Tutorial unpublished. Business users no longer see it.');
      reload();
      categories.reload();
    } catch (problem) {
      notify(errorMessages(problem).join(' '), 'error');
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <HelpCenterConsoleTabs current="tutorials" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">Video Tutorials</h1>
        <Link href="/super-admin/video-tutorials/new" className="ui-btn ui-btn-primary inline-flex items-center rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-brand-600">
          Add tutorial
        </Link>
      </div>
      <div className="ui-list-panel">
        <div role="search" aria-label="Find tutorials" className="flex flex-wrap items-center gap-2">
          <SearchField id="sa-tutorial-search" label="Search tutorials" placeholder="Search title or description" value={search} onChange={(event) => setSearch(event.target.value)} className="w-full sm:w-[320px]" maxLength={100} />
          <label htmlFor="sa-tutorial-category" className="sr-only">
            Category
          </label>
          <select id="sa-tutorial-category" className={compactInputClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">All categories</option>
            {(categories.data ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name} ({category.tutorialCount})
              </option>
            ))}
          </select>
          <label htmlFor="sa-tutorial-status" className="sr-only">
            Status
          </label>
          <select id="sa-tutorial-status" className={compactInputClass} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="">Published and unpublished</option>
            <option value="published">Published</option>
            <option value="unpublished">Unpublished</option>
          </select>
        </div>

        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingState /> : null}
        {data && data.length === 0 && <EmptyState icon="play" message="No tutorials match these filters." hint="Add a tutorial to start the library." />}
        {data && data.length > 0 && (
          <div className="ui-table-wrap">
            <DataTable
              aria-label="Video tutorials"
              bulkDelete={{
                kind: ['tutorial', 'tutorials'],
                rows: data.map((tutorial) => ({ id: tutorial.id, name: tutorial.title, path: `/super-admin/video-tutorials/${tutorial.id}` })),
                description: 'Their videos, subtitles, and thumbnails are removed too. Business users will no longer see them.',
                onDeleted: () => {
                  reload();
                  categories.reload();
                },
              }}
            >
              <thead>
                <tr>
                  <th>Tutorial</th>
                  <th>Category</th>
                  <th>Languages</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.map((tutorial) => {
                  const versions = new Map(tutorial.languages.map((version) => [version.language, version]));
                  return (
                    <tr key={tutorial.id}>
                      <td>
                        <Link href={`/super-admin/video-tutorials/${tutorial.id}`} className="font-medium underline-offset-2 hover:underline">
                          {tutorial.title}
                        </Link>
                        {tutorial.titleMl && (
                          <p className="m-0 text-xs text-slate-500" lang="ml">
                            {tutorial.titleMl}
                          </p>
                        )}
                      </td>
                      <td>{tutorial.category.name}</td>
                      <td>
                        <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs">
                          {TUTORIAL_LANGUAGES.map((code) => {
                            const version = versions.get(code);
                            return (
                              <li key={code} lang={code} className={version ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}>
                                {TUTORIAL_LANGUAGE_LABELS[code]}: {version ? `${version.source === 'URL' ? 'link' : 'uploaded'}${version.durationSeconds ? ` · ${formatTutorialDuration(version.durationSeconds)}` : ''}${version.subtitleUrl ? ' · subtitles' : ''}` : 'not added'}
                              </li>
                            );
                          })}
                        </ul>
                      </td>
                      <td className="tabular-nums">{tutorial.displayOrder}</td>
                      <td>
                        <StatusBadge status={tutorial.isPublished ? 'ACTIVE' : 'INACTIVE'} label={tutorial.isPublished ? 'Published' : 'Unpublished'} />
                      </td>
                      <td className="text-right">
                        <RowActions
                          label={`Actions for tutorial ${tutorial.title}`}
                          actions={[
                            { label: 'Edit', icon: 'edit', tone: 'blue', href: `/super-admin/video-tutorials/${tutorial.id}` },
                            tutorial.isPublished
                              ? { label: 'Unpublish', icon: 'eyeOff', tone: 'slate', onSelect: () => void setPublished(tutorial, false) }
                              : { label: 'Publish', icon: 'checkCircle', tone: 'emerald', onSelect: () => void setPublished(tutorial, true), disabled: tutorial.languages.length === 0 },
                            { label: 'Delete', icon: 'trash', tone: 'red', onSelect: () => setDeleting(tutorial) },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete tutorial?"
        description={deleting ? `“${deleting.title}” and its videos, subtitles, and thumbnail will be removed. Business users will no longer see it.` : undefined}
        confirmLabel="Delete tutorial"
        tone="danger"
        icon="trash"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await apiRequest('DELETE', `/super-admin/video-tutorials/${deleting.id}`);
          notify('Tutorial deleted.');
          setDeleting(null);
          reload();
          categories.reload();
        }}
      />
    </section>
  );
}
