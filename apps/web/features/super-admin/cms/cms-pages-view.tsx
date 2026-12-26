// CMS Pages of the Super Admin console (/super-admin/cms-pages, owner request 2026-12-24 "add cms pages menu in super admin
// leftsidebar to edit /home and /reseller pages like page builder and add option to add new pages"): the standard Home and
// Reseller pages and the pages the Super Admin added, with their address and whether they are published; Add page, Edit in
// the page builder, and Delete (added pages only).
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CMS_SLUG_PATTERN, type CmsPageDetail, type CmsPageSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { cmsTemplate } from '@/features/cms/cms-templates';

const URL = '/super-admin/cms/pages';

export function CmsStatusBadge({ status }: { status: CmsPageSummary['status'] }) {
  return status === 'PUBLISHED' ? <StatusBadge status="ACTIVE" label="Published" /> : status === 'CHANGED' ? <StatusBadge status="PENDING" label="Unpublished changes" /> : <StatusBadge status="INACTIVE" label="Not published" />;
}

// "About us!" → "about-us".
const toSlug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

export function CmsPagesView() {
  const router = useRouter();
  const notify = useNotify();
  const pages = useApiQuery<CmsPageSummary[]>(URL);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [start, setStart] = useState<'blank' | 'home' | 'reseller'>('blank');
  const [deleting, setDeleting] = useState<CmsPageSummary | null>(null);

  function openAdd() {
    setTitle('');
    setSlug('');
    setSlugEdited(false);
    setStart('blank');
    setAdding(true);
  }

  async function add() {
    const problems: string[] = [];
    if (title.trim().length < 2) problems.push('Enter the page title (at least 2 characters).');
    if (!CMS_SLUG_PATTERN.test(slug)) problems.push('Page address: use small letters, digits and dashes (for example about-us).');
    if (problems.length > 0) throw new FormValidationError(problems);
    const created = await apiRequest<CmsPageDetail>('POST', URL, { body: { title: title.trim(), slug, metaDescription: '', blocks: start === 'blank' ? [] : cmsTemplate(start) } });
    notify('Page added. Build it, then publish.', 'success');
    router.push(`/super-admin/cms-pages/${created.id}`);
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">CMS Pages</h1>
        <Button onClick={openAdd}>
          <Icon name="plus" className="h-5 w-5" />
          Add page
        </Button>
      </div>
      <div className="ui-card">
        {pages.error ? (
          <ErrorState error={pages.error} onRetry={pages.reload} />
        ) : !pages.data ? (
          <LoadingState />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="CMS pages">
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Address</th>
                  <th>Status</th>
                  <th>Last saved</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pages.data.map((page) => (
                  <tr key={page.id}>
                    <td>
                      <Link href={`/super-admin/cms-pages/${page.id}`} className="font-medium underline-offset-2 hover:underline">
                        {page.title}
                      </Link>
                      {page.isSystem && <p className="m-0 text-xs text-slate-500">Standard page</p>}
                    </td>
                    <td>
                      <a href={page.path} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-brand-700 underline-offset-2 hover:underline">
                        {page.path}
                      </a>
                    </td>
                    <td>
                      <CmsStatusBadge status={page.status} />
                    </td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{new Date(page.updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td className="text-right">
                      <RowActions
                        label={`Actions for page ${page.title}`}
                        actions={[
                          { label: 'Edit in page builder', icon: 'edit', tone: 'blue', href: `/super-admin/cms-pages/${page.id}` },
                          ...(page.status !== 'DRAFT' ? [{ label: 'View on site', icon: 'eye' as const, tone: 'slate' as const, onSelect: () => window.open(page.path, '_blank', 'noopener') }] : []),
                          ...(page.isSystem ? [] : [{ label: 'Delete', icon: 'trash' as const, tone: 'red' as const, onSelect: () => setDeleting(page) }]),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="m-0 text-xs text-slate-500">Until the Home or Reseller page is published here, /home and /reseller show the standard pages. New pages are shown at /pages/&lt;address&gt; once published.</p>

      <ConfirmDialog open={adding} title="Add page" confirmLabel="Add and open builder" icon="plus" onClose={() => setAdding(false)} onConfirm={add}>
        <div className="flex flex-col gap-4">
          <Field id="cms-new-title" label="Page title" required>
            <input
              id="cms-new-title"
              className={inputClass}
              value={title}
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
                if (!slugEdited) setSlug(toSlug(event.target.value));
              }}
            />
          </Field>
          <Field id="cms-new-slug" label="Page address" required hint={`Shown at /pages/${slug || 'address'}`}>
            <input
              id="cms-new-slug"
              className={inputClass}
              value={slug}
              maxLength={80}
              onChange={(event) => {
                setSlugEdited(true);
                setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
              }}
            />
          </Field>
          <Field id="cms-new-start" label="Start with">
            <select id="cms-new-start" className={inputClass} value={start} onChange={(event) => setStart(event.target.value as typeof start)}>
              <option value="blank">An empty page</option>
              <option value="home">A copy of the Home page layout</option>
              <option value="reseller">A copy of the Reseller page layout</option>
            </select>
          </Field>
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title="Delete this page?"
        description={deleting ? `${deleting.title} (${deleting.path}) will be removed from the site and from this list.` : ''}
        confirmLabel="Delete"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await apiRequest('DELETE', `${URL}/${deleting.id}`);
          notify('Page deleted.', 'success');
          pages.reload();
        }}
      />
    </section>
  );
}
