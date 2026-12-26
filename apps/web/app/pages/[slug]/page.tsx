// Pages added by the Super Admin in the CMS page builder (owner request 2026-12-24 "add option to add new pages"), shown at
// /pages/<slug> once published. Unpublished or unknown addresses show the not-found page.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { CmsPageView } from '@/features/cms/cms-blocks';
import { loadCmsPage } from '@/features/cms/load-cms-page';

export async function generateMetadata({ params }: PageProps<'/pages/[slug]'>): Promise<Metadata> {
  const page = await loadCmsPage((await params).slug);
  if (!page) return { title: 'Page not found', robots: { index: false, follow: false } };
  return {
    title: `${page.title} · ${PRODUCT_NAME}`,
    description: page.metaDescription || undefined,
    openGraph: { title: page.title, description: page.metaDescription || undefined, type: 'website' },
  };
}

async function Page({ params }: { params: PageProps<'/pages/[slug]'>['params'] }) {
  const page = await loadCmsPage((await params).slug);
  if (!page || ['home', 'reseller'].includes(page.slug)) notFound();
  return <CmsPageView slug={page.slug} blocks={page.blocks} />;
}

export default function CmsPublicPage({ params }: PageProps<'/pages/[slug]'>) {
  return (
    <Suspense fallback={null}>
      <Page params={params} />
    </Suspense>
  );
}
