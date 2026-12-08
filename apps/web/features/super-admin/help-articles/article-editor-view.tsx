// Super Admin: add or edit one Knowledge Base article (owner request 2026-12-05): English and Malayalam title, summary,
// and text, category, and display order, with a preview of how business users see the text. The text is plain: "## "
// starts a heading, "- " a bullet, and a blank line a new paragraph. Once saved, the article can be published,
// unpublished, or deleted. The API checks everything again.
'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { HELP_ARTICLE_BODY_MAX, type HelpArticleCategory, type HelpArticleSummary, type SaveHelpArticleRequest } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { ArticleBody } from '@/features/help-center/article-body';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';

// The edit page: reads the article id from the address.
export function ArticleEditRoute() {
  const { id } = useParams<{ id: string }>();
  return <ArticleEditorView key={id} id={id} />;
}

// Loads the categories (and the article when editing), then shows the form.
export function ArticleEditorView({ id }: { id?: string }) {
  const categories = useApiQuery<HelpArticleCategory[]>('/super-admin/help-articles/categories');
  const article = useApiQuery<HelpArticleSummary>(id ? `/super-admin/help-articles/${id}` : null);
  const error = categories.error ?? article.error;
  if (error) return <ErrorState error={error} onRetry={() => (categories.error ? categories.reload() : article.reload())} />;
  if (!categories.data || (id && !article.data)) return <LoadingState />;
  const current = article.data;
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="ui-page-title">{current ? 'Edit Article' : 'Add Article'}</h1>
        {current && <StatusBadge status={current.isPublished ? 'ACTIVE' : 'INACTIVE'} label={current.isPublished ? 'Published' : 'Unpublished'} />}
      </div>
      <ArticleForm key={current?.updatedAt ?? 'new'} article={current} categories={categories.data} onSaved={article.reload} />
      {current && <ArticleActions article={current} onChanged={article.reload} />}
    </section>
  );
}

// The article's fields with a preview.
function ArticleForm({ article, categories, onSaved }: { article?: HelpArticleSummary; categories: HelpArticleCategory[]; onSaved: () => void }) {
  const router = useRouter();
  const notify = useNotify();
  const [title, setTitle] = useState(article?.title ?? '');
  const [titleMl, setTitleMl] = useState(article?.titleMl ?? '');
  const [summary, setSummary] = useState(article?.summary ?? '');
  const [summaryMl, setSummaryMl] = useState(article?.summaryMl ?? '');
  const [body, setBody] = useState(article?.body ?? '');
  const [bodyMl, setBodyMl] = useState(article?.bodyMl ?? '');
  const [categoryId, setCategoryId] = useState(article?.category.id ?? '');
  const [displayOrder, setDisplayOrder] = useState(String(article?.displayOrder ?? 0));
  const [preview, setPreview] = useState<'en' | 'ml' | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Saves; a new article then opens its own page.
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    const payload: SaveHelpArticleRequest = {
      title,
      titleMl: titleMl || null,
      summary: summary || null,
      summaryMl: summaryMl || null,
      body,
      bodyMl: bodyMl || null,
      categoryId,
      displayOrder: Number(displayOrder) || 0,
    };
    try {
      if (article) {
        await apiRequest('PATCH', `/super-admin/help-articles/${article.id}`, { body: payload });
        notify('Article saved.');
        onSaved();
      } else {
        const created = await apiRequest<HelpArticleSummary>('POST', '/super-admin/help-articles', { body: payload });
        notify('Article added. Publish it when it is ready.');
        router.push(`/super-admin/help-articles/${created.id}`);
      }
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }

  const previewText = preview === 'ml' ? bodyMl : body;
  return (
    <form onSubmit={submit} aria-labelledby="article-details-heading" className="ui-card flex flex-col gap-4 p-5">
      <h2 id="article-details-heading" className="ui-section-title m-0">
        Article
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="article-title" label="Title (English)" required>
          <input id="article-title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
        </Field>
        <Field id="article-title-ml" label="Title (Malayalam)">
          <input id="article-title-ml" lang="ml" className={inputClass} value={titleMl} onChange={(e) => setTitleMl(e.target.value)} maxLength={400} />
        </Field>
        <Field id="article-summary" label="Summary (English)" hint="One or two lines shown in the article list.">
          <textarea id="article-summary" className={inputClass} rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={500} />
        </Field>
        <Field id="article-summary-ml" label="Summary (Malayalam)">
          <textarea id="article-summary-ml" lang="ml" className={inputClass} rows={2} value={summaryMl} onChange={(e) => setSummaryMl(e.target.value)} maxLength={1000} />
        </Field>
        <Field id="article-body" label="Text (English)" required hint={'"## " starts a heading, "- " a bullet point, and a blank line a new paragraph.'}>
          <textarea id="article-body" className={`${inputClass} font-mono`} rows={12} value={body} onChange={(e) => setBody(e.target.value)} maxLength={HELP_ARTICLE_BODY_MAX} required />
        </Field>
        <Field id="article-body-ml" label="Text (Malayalam)" hint="Leave empty to show the English text to Malayalam readers.">
          <textarea id="article-body-ml" lang="ml" className={`${inputClass} font-mono`} rows={12} value={bodyMl} onChange={(e) => setBodyMl(e.target.value)} maxLength={HELP_ARTICLE_BODY_MAX} />
        </Field>
        <Field id="article-category" label="Category" required>
          <select id="article-category" className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
            <option value="">Choose a category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="article-order" label="Display order" hint="Lower numbers are shown first within the category.">
          <input id="article-order" type="number" min={0} max={9999} className={inputClass} value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} />
        </Field>
      </div>
      <FormErrors messages={errors} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>
          {article ? 'Save article' : 'Add article'}
        </Button>
        <Button variant="secondary" aria-pressed={preview === 'en'} onClick={() => setPreview(preview === 'en' ? null : 'en')} disabled={!body.trim()}>
          Preview English
        </Button>
        <Button variant="secondary" aria-pressed={preview === 'ml'} onClick={() => setPreview(preview === 'ml' ? null : 'ml')} disabled={!bodyMl.trim()}>
          Preview Malayalam
        </Button>
      </div>
      {preview && previewText.trim() && (
        <section aria-label="Preview" className="rounded-xl border border-dashed border-slate-300 p-4 dark:border-slate-600">
          <ArticleBody body={previewText} lang={preview} />
        </section>
      )}
    </form>
  );
}

// Publish / unpublish and delete.
function ArticleActions({ article, onChanged }: { article: HelpArticleSummary; onChanged: () => void }) {
  const router = useRouter();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  // Publishes or unpublishes.
  async function toggle() {
    setBusy(true);
    setErrors([]);
    try {
      await apiRequest('PATCH', `/super-admin/help-articles/${article.id}/${article.isPublished ? 'unpublish' : 'publish'}`);
      notify(article.isPublished ? 'Article unpublished. Business users no longer see it.' : 'Article published. Business users can read it now.');
      onChanged();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="article-publish-heading" className="ui-card flex flex-col gap-3 p-5">
      <h2 id="article-publish-heading" className="ui-section-title m-0">
        Publishing
      </h2>
      <p className="m-0 text-sm text-slate-500">
        {article.isPublished ? 'Published: Admins, Managers, and Receptionists of every business can read it in the Help Center.' : 'Unpublished: only you can see it.'}
      </p>
      <FormErrors messages={errors} />
      <div className="flex flex-wrap gap-2">
        <Button variant={article.isPublished ? 'secondary' : 'primary'} onClick={() => void toggle()} busy={busy}>
          {article.isPublished ? 'Unpublish' : 'Publish'}
        </Button>
        <Button variant="danger" onClick={() => setDeleting(true)}>
          Delete article
        </Button>
      </div>
      <ConfirmDialog
        open={deleting}
        title="Delete article?"
        description={`“${article.title}” will be removed. Business users will no longer see it.`}
        confirmLabel="Delete article"
        tone="danger"
        icon="trash"
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          await apiRequest('DELETE', `/super-admin/help-articles/${article.id}`);
          notify('Article deleted.');
          router.push('/super-admin/help-articles');
        }}
      />
    </section>
  );
}
