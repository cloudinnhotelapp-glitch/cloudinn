// Integration tests for the Help Center Knowledge Base (owner request 2026-12-05): the Super Admin writes, edits,
// publishes, unpublishes, and deletes help articles in English and Malayalam; Admins, Managers, and Receptionists read
// published articles only, with search and category filters, read-only; visitors, business sessions on Super Admin
// routes, removed "tutorials.view", and inactive subscriptions are refused; input is validated; changes are audited.
// Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, rolePermissions, type HelpArticleCategory, type HelpArticleSummary } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Help Center Knowledge Base (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  let tenant: TestTenant;
  let guestCategory: HelpArticleCategory;
  let billingCategory: HelpArticleCategory;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    tenant = await createTenant(prisma);
    const categories = (await http().get('/api/v1/super-admin/help-articles/categories').set(sessionHeaders(sa)).expect(200)).body as HelpArticleCategory[];
    guestCategory = categories.find((category) => category.slug === 'guest-management')!;
    billingCategory = categories.find((category) => category.slug === 'billing-and-payments')!;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const adminApi = (path = '') => `/api/v1/super-admin/help-articles${path}`;

  // Signs a business user in and returns the session.
  async function login(of: TestTenant, role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST'): Promise<SessionCookies> {
    const user = of.users[role];
    const response = await http().post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200);
    return session;
  }

  // Adds an article.
  async function addArticle(title: string, extra: Record<string, unknown> = {}): Promise<HelpArticleSummary> {
    return (await http().post(adminApi()).set(sessionHeaders(sa, true)).send({ title, body: 'Open Guests and choose Add Guest.', categoryId: guestCategory.id, ...extra }).expect(201)).body as HelpArticleSummary;
  }

  // Proves the Super Admin writes and publishes an article, and every business role reads it.
  it('lets the Super Admin publish an article that business users read', async () => {
    const title = `Adding a guest ${uniqueSuffix()}`;
    const body = '## Before you start\nKeep the guest’s ID ready.\n\n- Open Guests\n- Choose Add Guest';
    const created = await addArticle(title, { titleMl: 'അതിഥിയെ ചേർക്കൽ', summary: 'Add a guest in a minute.', summaryMl: 'ഒരു മിനിറ്റിൽ.', body, bodyMl: 'അതിഥികൾ തുറക്കുക.', displayOrder: 3 });
    expect(created).toMatchObject({ title, body, isPublished: false, displayOrder: 3, category: { slug: 'guest-management' } });

    const admin = await login(tenant, 'ADMIN');
    await http().get(`/api/v1/help-articles/${created.id}`).set(sessionHeaders(admin)).expect(404);
    await http().patch(adminApi(`/${created.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);

    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) {
      const session = await login(tenant, role);
      const list = (await http().get('/api/v1/help-articles').query({ search: title }).set(sessionHeaders(session)).expect(200)).body as HelpArticleSummary[];
      expect(list.map((article) => article.id)).toEqual([created.id]);
      const read = (await http().get(`/api/v1/help-articles/${created.id}`).set(sessionHeaders(session)).expect(200)).body as HelpArticleSummary;
      expect(read).toMatchObject({ title, titleMl: 'അതിഥിയെ ചേർക്കൽ', body, bodyMl: 'അതിഥികൾ തുറക്കുക.', isPublished: true });
    }
    const counts = (await http().get('/api/v1/help-articles/categories').set(sessionHeaders(admin)).expect(200)).body as HelpArticleCategory[];
    expect(counts).toHaveLength(19);
    expect(counts.find((category) => category.slug === 'guest-management')!.articleCount).toBeGreaterThanOrEqual(1);
    const actions = (await prisma.auditLog.findMany({ where: { entityId: created.id } })).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['help_article.created', 'help_article.published']));
  });

  // Proves search (any language, any field) and the category filter work together; unpublished articles stay hidden.
  it('searches and filters published articles', async () => {
    const tag = uniqueSuffix();
    const billing = await addArticle(`Split a bill ${tag}`, { categoryId: billingCategory.id, body: `Use the payments screen to split ${tag}.` });
    const guests = await addArticle(`Guest notes ${tag}`, { bodyMl: `കുറിപ്പുകൾ ${tag}` });
    const draft = await addArticle(`Draft ${tag}`);
    for (const article of [billing, guests]) await http().patch(adminApi(`/${article.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);

    const receptionist = await login(tenant, 'RECEPTIONIST');
    const ids = async (query: Record<string, string>) => ((await http().get('/api/v1/help-articles').query(query).set(sessionHeaders(receptionist)).expect(200)).body as HelpArticleSummary[]).map((a) => a.id);
    expect((await ids({ search: tag })).sort()).toEqual([billing.id, guests.id].sort());
    expect(await ids({ search: `PAYMENTS screen to split ${tag}` })).toEqual([billing.id]);
    expect(await ids({ search: `കുറിപ്പുകൾ ${tag}` })).toEqual([guests.id]);
    expect(await ids({ search: tag, categoryId: guestCategory.id })).toEqual([guests.id]);
    // The status filter is the Super Admin's: business users never get unpublished articles.
    expect(await ids({ search: tag, status: 'unpublished' })).not.toContain(draft.id);
    await http().get(`/api/v1/help-articles/${draft.id}`).set(sessionHeaders(receptionist)).expect(404);
    expect(((await http().get(adminApi()).query({ search: tag, status: 'unpublished' }).set(sessionHeaders(sa)).expect(200)).body as HelpArticleSummary[]).map((a) => a.id)).toEqual([draft.id]);
    for (const bad of [{ categoryId: 'nope' }, { search: 'x'.repeat(101) }]) await http().get('/api/v1/help-articles').query(bad).set(sessionHeaders(receptionist)).expect(400);
  });

  // Proves business users cannot write, and visitors, removed permissions, and inactive subscriptions are refused.
  it('keeps business users read-only and refuses everyone else', async () => {
    const article = await addArticle(`Access ${uniqueSuffix()}`);
    await http().patch(adminApi(`/${article.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);
    const admin = await login(tenant, 'ADMIN');
    await http().post('/api/v1/help-articles').set(sessionHeaders(admin, true)).send({ title: 'Nope', body: 'Nope nope nope', categoryId: guestCategory.id }).expect(404);
    for (const [method, path] of [['post', adminApi()], ['patch', adminApi(`/${article.id}`)], ['delete', adminApi(`/${article.id}`)], ['get', adminApi()]] as const) {
      expect([401, 403]).toContain((await http()[method](path).set(sessionHeaders(admin, true)).send({})).status);
    }
    await http().get('/api/v1/help-articles').expect(401);

    const receptionist = await login(tenant, 'RECEPTIONIST');
    await http().put(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: rolePermissions('RECEPTIONIST').filter((p) => p !== 'attendance.self' && p !== 'tutorials.view') }).expect(200);
    await http().get(`/api/v1/help-articles/${article.id}`).set(sessionHeaders(receptionist)).expect(403);
    await http().put(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: rolePermissions('RECEPTIONIST').filter((p) => p !== 'attendance.self') }).expect(200);

    const lapsed = await createTenant(prisma, { subscribed: false });
    const lapsedAdmin = await login(lapsed, 'ADMIN');
    await http().get('/api/v1/help-articles').set(sessionHeaders(lapsedAdmin)).expect(403);

    await http().patch(adminApi(`/${article.id}/unpublish`)).set(sessionHeaders(sa, true)).expect(200);
    await http().get(`/api/v1/help-articles/${article.id}`).set(sessionHeaders(admin)).expect(404);
  });

  // Proves validation, editing (line breaks kept), and deleting.
  it('validates, edits, and deletes', async () => {
    for (const bad of [
      { title: 'x', body: 'Long enough body text.', categoryId: guestCategory.id },
      { title: 'Valid title', body: 'short', categoryId: guestCategory.id },
      { title: 'Valid title', body: 'x'.repeat(20_001), categoryId: guestCategory.id },
      { title: 'Valid title', body: 'Long enough body text.', categoryId: '00000000-0000-7000-8000-000000000000' },
      { title: 'Valid title', body: 'Long enough body text.' },
    ]) {
      await http().post(adminApi()).set(sessionHeaders(sa, true)).send(bad).expect(400);
    }
    const article = await addArticle(`Lifecycle ${uniqueSuffix()}`);
    const edited = (await http().patch(adminApi(`/${article.id}`)).set(sessionHeaders(sa, true)).send({ title: 'Lifecycle renamed', body: '  First line\r\n\r\n- point  ', categoryId: billingCategory.id }).expect(200)).body as HelpArticleSummary;
    expect(edited).toMatchObject({ title: 'Lifecycle renamed', body: 'First line\n\n- point', category: { slug: 'billing-and-payments' } });
    await http().patch(adminApi(`/${article.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);
    await http().delete(adminApi(`/${article.id}`)).set(sessionHeaders(sa, true)).expect(204);
    await http().get(adminApi(`/${article.id}`)).set(sessionHeaders(sa)).expect(404);
    const admin = await login(tenant, 'ADMIN');
    await http().get(`/api/v1/help-articles/${article.id}`).set(sessionHeaders(admin)).expect(404);
    const row = await prisma.helpArticle.findUniqueOrThrow({ where: { id: article.id } });
    expect([row.deletedAt !== null, row.isPublished]).toEqual([true, false]);
    expect(await prisma.auditLog.count({ where: { entityId: article.id, action: { in: ['help_article.updated', 'help_article.deleted'] } } })).toBe(2);
  });
});
