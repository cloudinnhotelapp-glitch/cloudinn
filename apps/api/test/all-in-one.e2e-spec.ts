// Integration tests for the All-in-One QR page (owner requests 2026-12-10: "all in one Qr … abc.cloudinn.com/go", built
// "like we did on create website adding links and preview after publishing link generate"): Admin-only builder, content
// filled in from the business and its website before the first save, save → publish (the link at <address>/go starts
// working) → edits stay private → unpublish, the logo (public only while the published page uses it), the contact card,
// validation, addresses shared with the website but never with another hotel, and isolation between businesses.
// Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, slugifyHotelName, type AllInOneContent, type AllInOneView, type PublicAllInOne, type WebsiteView } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';

describe('All-in-One QR page (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(user: TestUser): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const server = () => request(app.getHttpServer());
  const get = (s: SessionCookies, path: string) => server().get(`/api/v1${path}`).set(sessionHeaders(s));
  const post = (s: SessionCookies, path: string) => server().post(`/api/v1${path}`).set(sessionHeaders(s, true)).send({});
  const put = (s: SessionCookies, path: string, body: object) => server().put(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const uploadLogo = (s: SessionCookies) => server().post('/api/v1/all-in-one/files').set(sessionHeaders(s, true)).attach('image', PNG, { filename: 'logo.png', contentType: 'image/png' });
  const publicGet = (path: string) => server().get(`/api/v1/public/all-in-one${path}`);

  async function setup(name?: string) {
    const tenant = await createTenant(prisma);
    // All-in-One QR is its own feature, allowed per business by the Super Admin (owner request 2026-12-13).
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['allInOne'] } });
    if (name) await prisma.business.update({ where: { id: tenant.businessId }, data: { name } });
    const admin = await login(tenant.users.ADMIN);
    const view = (await get(admin, '/all-in-one').expect(200)).body as AllInOneView;
    return { tenant, admin, view };
  }

  const filled = (content: AllInOneContent, patch: Partial<AllInOneContent> = {}): AllInOneContent => ({
    ...content,
    tagline: 'Stay by the hills',
    city: 'Munnar',
    phone: '+91 98470 12345',
    whatsapp: '+91 98470 54321',
    email: 'stay@example.com',
    mapsUrl: 'https://maps.app.goo.gl/example',
    googleReview: 'https://g.page/r/example/review',
    websiteUrl: 'https://example.com',
    social: { instagram: 'https://instagram.com/example', facebook: '', youtube: 'https://youtube.com/@example', x: '', tripadvisor: '' },
    customLinks: [{ label: 'Food Menu', url: 'https://example.com/menu' }],
    upiId: 'grandhotel@okaxis',
    ...patch,
  });

  it('is for business Admins only', async () => {
    const { tenant, view } = await setup();
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      const session = await login(tenant.users[role]);
      await get(session, '/all-in-one').expect(403);
      await put(session, '/all-in-one', { content: view.content }).expect(403);
      await post(session, '/all-in-one/publish').expect(403);
      await post(session, '/all-in-one/unpublish').expect(403);
      await uploadLogo(session).expect(403);
    }
    await server().get('/api/v1/all-in-one').expect(401);
  });

  it('is hidden until the Super Admin allows it for the business, apart from Create Website', async () => {
    const tenant = await createTenant(prisma);
    const admin = await login(tenant.users.ADMIN);
    await get(admin, '/all-in-one').expect(403);
    await get(admin, '/website').expect(200);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['allInOne'], disabledFeatures: ['website'] } });
    await get(admin, '/all-in-one').expect(200);
    await get(admin, '/website').expect(403);
  });

  it('fills in from the business, then saves, publishes at <address>/go, keeps edits private, and unpublishes', async () => {
    const name = `Grand Hills ${uniqueSuffix()}`;
    const { tenant, admin, view } = await setup(name);
    expect(view.exists).toBe(false);
    expect(view.content.hotelName).toBe(name);
    expect(view.content.saveContact).toBe(true);
    expect(view.slug).toBe(slugifyHotelName(name));
    expect(view.url).toBe(`http://localhost:3000/${view.slug}/go`);
    expect(await prisma.allInOnePage.count({ where: { businessId: tenant.businessId } })).toBe(0);
    // Nothing is public before it is published.
    await publicGet(`/${view.slug}`).expect(404);

    const saved = (await put(admin, '/all-in-one', { content: filled(view.content) }).expect(200)).body as AllInOneView;
    expect(saved).toMatchObject({ exists: true, status: 'DRAFT', slug: view.slug });
    await publicGet(`/${view.slug}`).expect(404);

    const published = (await post(admin, '/all-in-one/publish').expect(201)).body as AllInOneView;
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).not.toBeNull();
    const page = (await publicGet(`/${view.slug}`).expect(200)).body as PublicAllInOne;
    expect(page).toMatchObject({ slug: view.slug, url: view.url, hotelName: name, tagline: 'Stay by the hills', place: 'Munnar' });
    expect(page.actions.map((action) => [action.key, action.href])).toEqual([
      ['call', 'tel:+919847012345'],
      ['whatsapp', `https://wa.me/919847054321?text=${encodeURIComponent(`Hello ${name}, `)}`],
      ['directions', 'https://maps.app.goo.gl/example'],
      ['review', 'https://g.page/r/example/review'],
      ['website', 'https://example.com'],
      ['email', 'mailto:stay@example.com'],
    ]);
    expect(page.social.map((link) => link.key)).toEqual(['instagram', 'youtube']);
    expect(page.customLinks).toEqual([{ label: 'Food Menu', url: 'https://example.com/menu' }]);
    expect(page.upi).toEqual({ id: 'grandhotel@okaxis', url: `upi://pay?pa=grandhotel%40okaxis&pn=${encodeURIComponent(name)}&cu=INR` });
    expect(page.contactCardUrl).toBe(`/api/v1/public/all-in-one/${view.slug}/contact.vcf`);

    // The contact card ("Save contact").
    const card = await publicGet(`/${view.slug}/contact.vcf`).expect(200);
    expect(card.headers['content-type']).toMatch(/^text\/vcard/);
    expect(card.headers['content-disposition']).toBe(`attachment; filename="${view.slug}.vcf"`);
    expect(card.text).toContain(`FN:${name}`);
    expect(card.text).toContain('TEL;TYPE=WORK,VOICE:+919847012345');
    expect(card.text).toContain('TEL;TYPE=CELL:+919847054321');
    expect(card.text).toContain('EMAIL;TYPE=WORK:stay@example.com');
    expect(card.text).toContain('URL:https://example.com');

    // Edits stay private until published again; empty fields drop their buttons.
    const edited = (await put(admin, '/all-in-one', { content: filled(saved.content, { tagline: 'New line', email: '', upiId: '', saveContact: false, customLinks: [] }) }).expect(200)).body as AllInOneView;
    expect(edited.hasUnpublishedChanges).toBe(true);
    expect(((await publicGet(`/${view.slug}`).expect(200)).body as PublicAllInOne).tagline).toBe('Stay by the hills');
    await post(admin, '/all-in-one/publish').expect(201);
    const republished = (await publicGet(`/${view.slug}`).expect(200)).body as PublicAllInOne;
    expect(republished.tagline).toBe('New line');
    expect(republished.actions.map((action) => action.key)).not.toContain('email');
    expect(republished).toMatchObject({ upi: null, contactCardUrl: null, customLinks: [] });
    await publicGet(`/${view.slug}/contact.vcf`).expect(404);

    // Unpublishing takes the page offline; the draft stays.
    const offline = (await post(admin, '/all-in-one/unpublish').expect(201)).body as AllInOneView;
    expect(offline.status).toBe('DRAFT');
    expect(offline.content.tagline).toBe('New line');
    await publicGet(`/${view.slug}`).expect(404);

    const actions = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: { startsWith: 'all_in_one.' } }, orderBy: { createdAt: 'asc' }, select: { action: true } });
    expect(actions.map((row) => row.action)).toEqual(['all_in_one.created', 'all_in_one.published', 'all_in_one.saved', 'all_in_one.published', 'all_in_one.unpublished']);
  });

  it('shows the logo publicly only while the published page uses it, and refuses another business’s logo', async () => {
    const { admin, view } = await setup();
    await uploadLogo(admin).expect(400);
    const saved = (await put(admin, '/all-in-one', { content: view.content }).expect(200)).body as AllInOneView;
    const logo = (await uploadLogo(admin).expect(201)).body as AllInOneView['files'][number];
    expect(logo.url).toBe(`/api/v1/all-in-one/files/${logo.id}`);
    const own = await server().get(logo.url).set(sessionHeaders(admin)).buffer(true).expect(200);
    expect(isWebp(own.body as Buffer)).toBe(true);

    await put(admin, '/all-in-one', { content: { ...saved.content, logoFileId: logo.id } }).expect(200);
    await post(admin, '/all-in-one/publish').expect(201);
    const page = (await publicGet(`/${view.slug}`).expect(200)).body as PublicAllInOne;
    expect(page.logoUrl).toBe(`/api/v1/public/all-in-one/${view.slug}/files/${logo.id}`);
    await server().get(page.logoUrl!).expect(200);

    // Removed from the page and published: the logo is no longer public.
    await put(admin, '/all-in-one', { content: { ...saved.content, logoFileId: null } }).expect(200);
    await post(admin, '/all-in-one/publish').expect(201);
    await server().get(page.logoUrl!).expect(404);

    // Another business can neither use nor see this logo.
    const other = await setup();
    await put(other.admin, '/all-in-one', { content: other.view.content }).expect(200);
    await put(other.admin, '/all-in-one', { content: { ...other.view.content, logoFileId: logo.id } }).expect(400);
    await server().get(logo.url).set(sessionHeaders(other.admin)).expect(404);
  });

  it('refuses invalid links, phone numbers, UPI IDs, and too many extra links', async () => {
    const { admin, view } = await setup();
    const refuse = async (patch: Partial<AllInOneContent>, message: RegExp) => {
      const response = await put(admin, '/all-in-one', { content: { ...view.content, ...patch } }).expect(400);
      expect(JSON.stringify(response.body)).toMatch(message);
    };
    await refuse({ hotelName: 'A' }, /hotel name/);
    await refuse({ mapsUrl: 'http://maps.example.com' }, /Google Maps link must be a full https link/);
    await refuse({ websiteUrl: 'example.com' }, /Website link must be a full link/);
    await refuse({ social: { ...view.content.social, instagram: 'instagram.com/x' } }, /Instagram must be a full https link/);
    await refuse({ phone: 'call me' }, /valid phone number/);
    await refuse({ upiId: 'not a upi' }, /UPI ID as name@bank/);
    await refuse({ themeColor: 'green' }, /Page colour/);
    await refuse({ customLinks: [{ label: '', url: 'https://example.com' }] }, /Give each extra link a name/);
    await refuse({ customLinks: [{ label: 'Menu', url: 'javascript:alert(1)' }] }, /full https link/);
    await refuse({ customLinks: Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, url: 'https://example.com' })) }, /at most 8 extra links/);
  });

  it('uses the website address and links when there is a website, and never another hotel’s address', async () => {
    const name = `Lake View ${uniqueSuffix()}`;
    const { admin } = await setup(name);
    const website = (await get(admin, '/website').expect(200)).body as WebsiteView;
    await put(admin, '/website', { content: { ...website.content, tagline: 'By the lake', social: { ...website.content.social, instagram: 'https://instagram.com/lakeview' } } }).expect(200);
    await post(admin, '/website/publish').expect(201);
    const view = (await get(admin, '/all-in-one').expect(200)).body as AllInOneView;
    // The website at /<address>, the All-in-One page at /<address>/go (the owner's example).
    expect(view.slug).toBe(website.slug);
    expect(view.content).toMatchObject({ tagline: 'By the lake', websiteUrl: website.url, social: expect.objectContaining({ instagram: 'https://instagram.com/lakeview' }) });

    // Another hotel cannot take this address for its page, nor take another hotel's page address for its website.
    const other = await setup();
    await put(other.admin, '/all-in-one', { content: other.view.content, slug: website.slug }).expect(409);
    await put(admin, '/all-in-one', { content: view.content }).expect(200);
    const third = await setup();
    const thirdSite = (await get(third.admin, '/website').expect(200)).body as WebsiteView;
    await put(third.admin, '/website', { content: thirdSite.content, slug: website.slug }).expect(409);
    // Reserved addresses are refused.
    await put(other.admin, '/all-in-one', { content: other.view.content, slug: 'login' }).expect(400);
  });
});
