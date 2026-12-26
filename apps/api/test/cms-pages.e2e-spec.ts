// Integration tests for CMS pages and the page builder (owner requests 2026-12-24 "add cms pages menu in super admin
// leftsidebar to edit /home and /reseller pages like page builder and add option to add new pages", "cms page builder like
// wordpress elementor"): only the Super Admin edits pages; the system pages home and reseller always exist and cannot be
// deleted or moved; Save keeps a draft and only Publish changes the public page; blocks with unsafe links or pictures are
// refused; pictures are stored as WebP and served publicly; every change is audited. The home page's draft is put back at
// the end and it is never published here. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { newCmsBlock, SESSION_COOKIES, type CmsMediaItem, type CmsPageDetail, type CmsPageSummary } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';

describe('CMS pages (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let superAdmin: SessionCookies;
  let admin: SessionCookies;
  const as = sessionHeaders;
  const url = '/api/v1/super-admin/cms';

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const sa = await createSuperAdmin(prisma, false);
    superAdmin = captureSession(await server().post('/api/v1/super-admin/auth/login').send({ email: sa.email, password: sa.password }).expect(200), SESSION_COOKIES.superAdmin);
    const tenant = await createTenant(prisma);
    admin = captureSession(await server().post('/api/v1/auth/login').send({ role: 'ADMIN', email: tenant.users.ADMIN.email, password: tenant.users.ADMIN.password }).expect(200), SESSION_COOKIES.businessUser);
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => request(app.getHttpServer());
  const slug = () => `test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  it('lists the system pages and keeps them from being deleted or moved', async () => {
    await server().get(`${url}/pages`).expect(401);
    await server().get(`${url}/pages`).set(as(admin)).expect(401);

    const pages = (await server().get(`${url}/pages`).set(as(superAdmin)).expect(200)).body as CmsPageSummary[];
    const home = pages.find((page) => page.slug === 'home')!;
    const reseller = pages.find((page) => page.slug === 'reseller')!;
    expect(home).toMatchObject({ isSystem: true, path: '/home' });
    expect(reseller).toMatchObject({ isSystem: true, path: '/reseller' });

    const before = (await server().get(`${url}/pages/${home.id}`).set(as(superAdmin)).expect(200)).body as CmsPageDetail;
    const body = { title: before.title, slug: before.slug, metaDescription: before.metaDescription, blocks: before.blocks };
    try {
      // A draft can be saved; the address cannot change; the page cannot be deleted.
      const saved = (await server().put(`${url}/pages/${home.id}`).set(as(superAdmin, true)).send({ ...body, blocks: [newCmsBlock('heading', 'h1')] }).expect(200)).body as CmsPageDetail;
      expect(saved.blocks).toHaveLength(1);
      const moved = await server().put(`${url}/pages/${home.id}`).set(as(superAdmin, true)).send({ ...body, slug: 'start' }).expect(400);
      expect(moved.body.message).toContain('The address of the Home page cannot be changed.');
      await server().delete(`${url}/pages/${home.id}`).set(as(superAdmin, true)).expect(400);
      // A new page cannot take a system address.
      await server().post(`${url}/pages`).set(as(superAdmin, true)).send({ title: 'Clash', slug: 'reseller', metaDescription: '', blocks: [] }).expect(409);
    } finally {
      await server().put(`${url}/pages/${home.id}`).set(as(superAdmin, true)).send(body).expect(200);
    }
  });

  it('publishes a new page only when asked and refuses unsafe blocks', async () => {
    const address = slug();
    const hero = newCmsBlock('hero', 'hero1');
    const created = (await server().post(`${url}/pages`).set(as(superAdmin, true)).send({ title: 'About us', slug: address.toUpperCase(), metaDescription: 'Who we are', blocks: [hero] }).expect(201)).body as CmsPageDetail;
    expect(created).toMatchObject({ slug: address, path: `/pages/${address}`, status: 'DRAFT', isSystem: false });
    await server().post(`${url}/pages`).set(as(superAdmin, true)).send({ title: 'Again', slug: address, metaDescription: '', blocks: [] }).expect(409);

    // Not public until published; an empty draft cannot be published.
    await server().get(`/api/v1/public/cms-pages/${address}`).expect(404);
    const empty = slug();
    const emptyPage = (await server().post(`${url}/pages`).set(as(superAdmin, true)).send({ title: 'Empty', slug: empty, metaDescription: '', blocks: [] }).expect(201)).body as CmsPageDetail;
    const refused = await server().post(`${url}/pages/${emptyPage.id}/publish`).set(as(superAdmin, true)).expect(400);
    expect(refused.body.message).toContain('Add at least one block before publishing.');

    // Unsafe links and pictures are refused with a message naming the block.
    const bad = { ...hero, props: { ...hero.props, buttons: [{ label: 'Go', href: 'javascript:alert(1)', style: 'brand', icon: '' }], imageUrl: 'http://example.com/a.png' } };
    const unsafe = await server().put(`${url}/pages/${created.id}`).set(as(superAdmin, true)).send({ title: 'About us', slug: address, metaDescription: '', blocks: [bad] }).expect(400);
    expect(unsafe.body.message.join(' ')).toContain('Block 1 (Hero banner): button link "javascript:alert(1)" is not an allowed link.');
    expect(unsafe.body.message.join(' ')).toContain('Block 1 (Hero banner): picture must be an uploaded picture or an https:// address.');
    await server().put(`${url}/pages/${created.id}`).set(as(superAdmin, true)).send({ title: 'About', slug: address, metaDescription: '', blocks: [{ id: 'x', type: 'script', props: {} }] }).expect(400);

    // Publish: the public page shows the published copy; a later draft does not change it until published again.
    const published = (await server().post(`${url}/pages/${created.id}/publish`).set(as(superAdmin, true)).expect(200)).body as CmsPageDetail;
    expect(published.status).toBe('PUBLISHED');
    const live = (await server().get(`/api/v1/public/cms-pages/${address}`).expect(200)).body;
    expect(live).toMatchObject({ slug: address, title: 'About us', metaDescription: 'Who we are' });
    expect(live.blocks[0]).toMatchObject({ id: 'hero1', type: 'hero', props: { title: 'Your big headline' } });

    const text = newCmsBlock('text', 't1');
    const draft = (await server().put(`${url}/pages/${created.id}`).set(as(superAdmin, true)).send({ title: 'About us', slug: address, metaDescription: 'Who we are', blocks: [hero, text] }).expect(200)).body as CmsPageDetail;
    expect(draft.status).toBe('CHANGED');
    expect((await server().get(`/api/v1/public/cms-pages/${address}`).expect(200)).body.blocks).toHaveLength(1);

    // Unpublish hides it again; then delete.
    await server().post(`${url}/pages/${created.id}/unpublish`).set(as(superAdmin, true)).expect(200);
    await server().get(`/api/v1/public/cms-pages/${address}`).expect(404);
    await server().delete(`${url}/pages/${created.id}`).set(as(superAdmin, true)).expect(204);
    await server().delete(`${url}/pages/${emptyPage.id}`).set(as(superAdmin, true)).expect(204);
    await server().get(`${url}/pages/${created.id}`).set(as(superAdmin)).expect(404);

    const actions = (await prisma.auditLog.findMany({ where: { entityId: created.id }, select: { action: true } })).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['cms_page.created', 'cms_page.saved', 'cms_page.published', 'cms_page.unpublished', 'cms_page.deleted']));
  });

  it('stores uploaded pictures as WebP and serves them publicly', async () => {
    await server().post(`${url}/media`).set(as(admin, true)).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' }).expect(401);
    await server().post(`${url}/media`).set(as(superAdmin, true)).attach('image', Buffer.from('not a picture'), { filename: 'a.txt', contentType: 'text/plain' }).expect(400);
    const item = (await server().post(`${url}/media`).set(as(superAdmin, true)).attach('image', PNG, { filename: 'room.png', contentType: 'image/png' }).expect(201)).body as CmsMediaItem;
    expect(item).toMatchObject({ fileName: 'room.png', url: `/api/v1/public/cms-media/${item.id}` });
    const list = (await server().get(`${url}/media`).set(as(superAdmin)).expect(200)).body as CmsMediaItem[];
    expect(list.map((m) => m.id)).toContain(item.id);

    const picture = await server()
      .get(item.url)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(picture.headers['content-type']).toBe('image/webp');
    expect(isWebp(picture.body as Buffer)).toBe(true);

    await server().delete(`${url}/media/${item.id}`).set(as(superAdmin, true)).expect(204);
    await server().get(item.url).expect(404);
    const actions = (await prisma.auditLog.findMany({ where: { entityId: item.id }, select: { action: true } })).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['cms_media.uploaded', 'cms_media.deleted']));
  });
});
