// Integration tests for the hotel website builder (owner request 2026-11-29 "Create Website"): Admin-only access, content
// filled in from the business before the first save, save → publish → public site → unpublish, drafts staying private
// until published, images (upload, public only while the published website uses them), website addresses (generated
// from the name, duplicates get -2, reserved and taken addresses refused), validation, and isolation between
// businesses (the business always comes from the session; another business's images and rooms are refused).
// Runs only against hotel_management_test.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, slugifyHotelName, type PublicWebsite, type WebsiteFileView, type WebsiteView } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A small valid PNG header, enough for the upload's content check.
// Website pictures are stored as compressed WebP (owner request 2026-12-08).
const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('Hotel website builder (e2e)', () => {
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
  const post = (s: SessionCookies, path: string, body: object = {}) => server().post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const put = (s: SessionCookies, path: string, body: object) => server().put(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const upload = (s: SessionCookies, kind: string, content = PNG) => server().post('/api/v1/website/files').set(sessionHeaders(s, true)).field('kind', kind).attach('image', content, { filename: 'photo.png', contentType: 'image/png' });
  const publicGet = (path: string) => server().get(`/api/v1/public/websites${path}`);

  // A business with a known name and an Admin session, and its builder view.
  async function setup(name?: string) {
    const tenant = await createTenant(prisma);
    if (name) await prisma.business.update({ where: { id: tenant.businessId }, data: { name } });
    const admin = await login(tenant.users.ADMIN);
    const view = (await get(admin, '/website').expect(200)).body as WebsiteView;
    return { tenant, admin, view };
  }

  // Proves only Admins reach the builder; other roles get 403 and visitors without a session 401.
  it('is for business Admins only', async () => {
    const { tenant, view } = await setup();
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      const session = await login(tenant.users[role]);
      await get(session, '/website').expect(403);
      await put(session, '/website', { content: view.content }).expect(403);
      await post(session, '/website/publish').expect(403);
      await post(session, '/website/unpublish').expect(403);
      await get(session, '/website/preview').expect(403);
      await upload(session, 'LOGO').expect(403);
    }
    await server().get('/api/v1/website').expect(401);
  });

  // Proves the first view is filled in from CloudMyHotel (name, rooms, address) without saving anything, and the full flow:
  // save → publish → public site → edit stays private → publish again → unpublish.
  it('fills in from the business, then saves, publishes, and unpublishes', async () => {
    const name = `Grand Palace ${uniqueSuffix()}`;
    const { tenant, admin, view } = await setup(name);
    expect(view.exists).toBe(false);
    expect(view.content.hotelName).toBe(name);
    expect(view.slug).toBe(slugifyHotelName(name));
    // The address is <CloudMyHotel address>/<website address> (owner request 2026-11-29).
    expect(view.url).toBe(`http://localhost:3000/${view.slug}`);
    expect(view.roomTypes.map((room) => room.name)).toEqual(['Deluxe']);
    expect(view.content.roomTypeIds).toEqual(view.roomTypes.map((room) => room.id));
    expect(await prisma.website.count({ where: { businessId: tenant.businessId } })).toBe(0);
    await publicGet(`/${view.slug}`).expect(404);

    const content = { ...view.content, tagline: 'Luxury stay in the city', whatsapp: '+91 98450 12345', aboutText: 'Family-run since 1990.' };
    const saved = (await put(admin, '/website', { content }).expect(200)).body as WebsiteView;
    expect(saved.exists).toBe(true);
    expect(saved.status).toBe('DRAFT');
    // A draft is not public.
    await publicGet(`/${saved.slug}`).expect(404);

    const published = (await post(admin, '/website/publish').expect(201)).body as WebsiteView;
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).not.toBeNull();
    const site = (await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite;
    expect(site.hotelName).toBe(name);
    expect(site.tagline).toBe('Luxury stay in the city');
    expect(site.rooms).toEqual([expect.objectContaining({ name: 'Deluxe', rate: '3000.00', currencyCode: 'INR' })]);
    expect(site.bookUrl).toMatch(/^https:\/\/wa\.me\/919845012345\?text=/);
    // Upper-case addresses work too.
    await publicGet(`/${saved.slug.toUpperCase()}`).expect(200);

    // Edits stay private until published again.
    const edited = (await put(admin, '/website', { content: { ...content, tagline: 'Now with a pool' } }).expect(200)).body as WebsiteView;
    expect(edited.hasUnpublishedChanges).toBe(true);
    expect(((await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite).tagline).toBe('Luxury stay in the city');
    expect(((await get(admin, '/website/preview').expect(200)).body as PublicWebsite).tagline).toBe('Now with a pool');
    await post(admin, '/website/publish').expect(201);
    expect(((await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite).tagline).toBe('Now with a pool');

    // Unpublish takes it offline and keeps the draft.
    const offline = (await post(admin, '/website/unpublish').expect(201)).body as WebsiteView;
    expect(offline.status).toBe('DRAFT');
    expect(offline.content.tagline).toBe('Now with a pool');
    await publicGet(`/${saved.slug}`).expect(404);

    // Audit trail.
    const actions = (await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, entityType: 'Website' }, select: { action: true } })).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['website.created', 'website.saved', 'website.published', 'website.unpublished']));
  });

  // Proves images are public only while the published website uses them, and stay private otherwise.
  it('serves images publicly only when the published website uses them', async () => {
    const { admin, view } = await setup();
    // Images need a saved website (its address is fixed by the first save).
    await upload(admin, 'LOGO').expect(400);
    await put(admin, '/website', { content: view.content }).expect(200);
    const logo = (await upload(admin, 'LOGO').expect(201)).body as WebsiteFileView;
    const unused = (await upload(admin, 'GALLERY').expect(201)).body as WebsiteFileView;
    // The Admin sees both.
    await get(admin, `/website/files/${logo.id}`).expect(200);
    await get(admin, `/website/files/${unused.id}`).expect(200);
    // Not an image: refused.
    await upload(admin, 'LOGO', Buffer.from('not an image at all')).expect(400);
    await server().post('/api/v1/website/files').set(sessionHeaders(admin, true)).field('kind', 'BANNER').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' }).expect(400);

    const roomPhoto = (await upload(admin, 'GALLERY').expect(201)).body as WebsiteFileView;
    await put(admin, '/website', { content: { ...view.content, logoFileId: logo.id, roomPhotos: [{ roomTypeId: view.content.roomTypeIds[0], fileId: roomPhoto.id }] } }).expect(200);
    const slug = ((await get(admin, '/website').expect(200)).body as WebsiteView).slug;
    // Before publishing, no image is public.
    await publicGet(`/${slug}/files/${logo.id}`).expect(404);
    await post(admin, '/website/publish').expect(201);
    const site = (await publicGet(`/${slug}`).expect(200)).body as PublicWebsite;
    expect(site.logoUrl).toBe(`/api/v1/public/websites/${slug}/files/${logo.id}`);
    // A room's photo is shown with the room, and is public too.
    expect(site.rooms[0]!.imageUrl).toBe(`/api/v1/public/websites/${slug}/files/${roomPhoto.id}`);
    await publicGet(`/${slug}/files/${roomPhoto.id}`).expect(200);
    const image = await publicGet(`/${slug}/files/${logo.id}`).expect(200);
    expect(image.headers['content-type']).toBe('image/webp');
    expect(isWebp(image.body as Buffer)).toBe(true);
    // An image the published website does not use stays private.
    await publicGet(`/${slug}/files/${unused.id}`).expect(404);
  });

  // Proves the builder keeps each image's own file name (cleaned), and a gallery photo with Active unticked stays saved but
  // is not on the published website nor public (owner request 2026-12-01).
  it('keeps file names and hides inactive gallery photos', async () => {
    const { admin, view } = await setup();
    await put(admin, '/website', { content: view.content }).expect(200);
    const named = (name: string) => server().post('/api/v1/website/files').set(sessionHeaders(admin, true)).field('kind', 'GALLERY').attach('image', PNG, { filename: name, contentType: 'image/png' });
    const pool = (await named('Pool <view>.png').expect(201)).body as WebsiteFileView;
    const lobby = (await named('lobby.png').expect(201)).body as WebsiteFileView;
    expect(pool.name).toBe('Pool view.webp');
    expect(lobby.name).toBe('lobby.webp');
    const files = ((await get(admin, '/website').expect(200)).body as WebsiteView).files;
    expect(files.map((file) => [file.id, file.name])).toEqual(expect.arrayContaining([[pool.id, 'Pool view.webp'], [lobby.id, 'lobby.webp']]));

    // Lobby hidden; an id that is not in the gallery is dropped.
    await put(admin, '/website', { content: { ...view.content, galleryFileIds: [pool.id, lobby.id], hiddenGalleryFileIds: [lobby.id, randomUUID()] } }).expect(200);
    const saved = (await get(admin, '/website').expect(200)).body as WebsiteView;
    expect(saved.content.galleryFileIds).toEqual([pool.id, lobby.id]);
    expect(saved.content.hiddenGalleryFileIds).toEqual([lobby.id]);
    await put(admin, '/website', { content: { ...saved.content, hiddenGalleryFileIds: ['not-a-uuid'] } }).expect(400);
    await post(admin, '/website/publish').expect(201);
    const site = (await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite;
    expect(site.gallery).toEqual([`/api/v1/public/websites/${saved.slug}/files/${pool.id}`]);
    await publicGet(`/${saved.slug}/files/${pool.id}`).expect(200);
    await publicGet(`/${saved.slug}/files/${lobby.id}`).expect(404);
    // Ticked again: shown again.
    await put(admin, '/website', { content: { ...saved.content, hiddenGalleryFileIds: [] } }).expect(200);
    await post(admin, '/website/publish').expect(201);
    expect(((await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite).gallery).toHaveLength(2);
    await publicGet(`/${saved.slug}/files/${lobby.id}`).expect(200);
  });

  // Proves the homepage takes several banners in order (owner request 2026-12-01): the first active one is the cover, a
  // banner with Active unticked is saved but not shown nor public, and an older page's single cover photo becomes the only
  // banner.
  it('keeps several homepage banners', async () => {
    const { admin, view } = await setup();
    await put(admin, '/website', { content: view.content }).expect(200);
    const banner = async () => ((await upload(admin, 'HERO').expect(201)).body as WebsiteFileView).id;
    const [first, second, third] = [await banner(), await banner(), await banner()];
    await put(admin, '/website', { content: { ...view.content, bannerFileIds: [first, second, third, first], hiddenBannerFileIds: [first, randomUUID()] } }).expect(200);
    const saved = (await get(admin, '/website').expect(200)).body as WebsiteView;
    expect(saved.content).toMatchObject({ bannerFileIds: [first, second, third], hiddenBannerFileIds: [first], heroFileId: second });
    await post(admin, '/website/publish').expect(201);
    const fileUrl = (id: string) => `/api/v1/public/websites/${saved.slug}/files/${id}`;
    const site = (await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite;
    expect(site.banners).toEqual([fileUrl(second), fileUrl(third)]);
    expect(site.heroUrl).toBe(fileUrl(second));
    await publicGet(`/${saved.slug}/files/${second}`).expect(200);
    await publicGet(`/${saved.slug}/files/${first}`).expect(404);
    // Too many banners, or a bad id: refused.
    await put(admin, '/website', { content: { ...saved.content, bannerFileIds: Array.from({ length: 11 }, () => randomUUID()) } }).expect(400);
    await put(admin, '/website', { content: { ...saved.content, bannerFileIds: ['nope'] } }).expect(400);
    // A page from before banners sends only the cover photo: it becomes the only banner.
    const { bannerFileIds: _banners, hiddenBannerFileIds: _hidden, ...older } = saved.content;
    await put(admin, '/website', { content: { ...older, heroFileId: third } }).expect(200);
    expect(((await get(admin, '/website').expect(200)).body as WebsiteView).content).toMatchObject({ bannerFileIds: [third], hiddenBannerFileIds: [], heroFileId: third });
  });

  // Proves the website colours and the section (tab) order (owner request 2026-12-01).
  it('keeps the website colours and section order', async () => {
    const { admin, view } = await setup();
    // A new website: no colours picked (the defaults apply) and the default order.
    expect(view.content).toMatchObject({ colors: {}, tabOrder: ['rooms', 'contact', 'facilities', 'gallery', 'about', 'social'] });
    const colors = { theme: '#2F5BEA', icon: '#ffffff', iconBackground: '#2a9d8f', title: '#3fa34d', text: '#1b2233' };
    await put(admin, '/website', { content: { ...view.content, colors, tabOrder: ['gallery', 'rooms', 'gallery', 'about'] } }).expect(200);
    const saved = (await get(admin, '/website').expect(200)).body as WebsiteView;
    // Stored in lower case; each tab once, the missing ones after in the default order.
    expect(saved.content.colors).toEqual({ ...colors, theme: '#2f5bea' });
    expect(saved.content.tabOrder).toEqual(['gallery', 'rooms', 'about', 'contact', 'facilities', 'social']);
    const preview = (await get(admin, '/website/preview').expect(200)).body as PublicWebsite;
    expect(preview.accentColor).toBe('#2f5bea');
    expect(preview.colors).toEqual({ ...colors, theme: '#2f5bea' });
    expect(preview.tabOrder[0]).toBe('gallery');
    // Only plain colours and known sections are accepted.
    await put(admin, '/website', { content: { ...saved.content, colors: { theme: 'red; background:url(x)' } } }).expect(400);
    await put(admin, '/website', { content: { ...saved.content, colors: { text: '#12345' } } }).expect(400);
    await put(admin, '/website', { content: { ...saved.content, tabOrder: ['rooms', 'pricing'] } }).expect(400);
    // Reset: no colours picked, so the icon background follows the theme (the chosen accent).
    await put(admin, '/website', { content: { ...saved.content, colors: {} } }).expect(200);
    const reset = (await get(admin, '/website/preview').expect(200)).body as PublicWebsite;
    expect(reset.colors.iconBackground).toBe(reset.accentColor);
    expect(reset.colors).toMatchObject({ icon: '#ffffff', title: '#f7941d', text: '#333333' });
    expect(reset.accentColor).toBe('#2c9390');
  });

  // Proves several photos per room and room details changed for the website only (owner request 2026-12-01).
  it('keeps several room photos and website-only room details', async () => {
    const { admin, view } = await setup();
    await put(admin, '/website', { content: view.content }).expect(200);
    const photo = async () => ((await upload(admin, 'GALLERY').expect(201)).body as WebsiteFileView).id;
    const [one, two] = [await photo(), await photo()];
    const roomTypeId = view.content.roomTypeIds[0]!;
    const cloudinn = view.roomTypes.find((room) => room.id === roomTypeId)!;
    const roomDetails = [{ roomTypeId, fileIds: [two, one, two], name: ' Deluxe Sea View ', description: 'Sea-facing', rate: '3500', capacity: 3, oldRate: '4000' }];
    await put(admin, '/website', { content: { ...view.content, roomDetails } }).expect(200);
    const saved = (await get(admin, '/website').expect(200)).body as WebsiteView;
    expect(saved.content.roomDetails).toEqual([{ roomTypeId, fileIds: [two, one], name: 'Deluxe Sea View', description: 'Sea-facing', rate: '3500.00', capacity: 3, oldRate: '4000.00' }]);
    await post(admin, '/website/publish').expect(201);
    const site = (await publicGet(`/${saved.slug}`).expect(200)).body as PublicWebsite;
    const fileUrl = (id: string) => `/api/v1/public/websites/${saved.slug}/files/${id}`;
    expect(site.rooms[0]).toMatchObject({ name: 'Deluxe Sea View', description: 'Sea-facing', rate: '3500.00', oldRate: '4000.00', roomNumbers: cloudinn.roomNumbers, capacity: 3, images: [fileUrl(two), fileUrl(one)], imageUrl: fileUrl(two) });
    expect(cloudinn.roomNumbers.length).toBeGreaterThan(0);
    await publicGet(`/${saved.slug}/files/${one}`).expect(200);
    // CloudMyHotel's own room type is unchanged.
    const again = (await get(admin, '/website').expect(200)).body as WebsiteView;
    expect(again.roomTypes.find((room) => room.id === roomTypeId)).toEqual(cloudinn);
    // Empty details keep the CloudMyHotel values.
    await put(admin, '/website', { content: { ...saved.content, roomDetails: [{ roomTypeId, fileIds: [], name: '', description: '', rate: '', capacity: null }] } }).expect(200);
    const preview = (await get(admin, '/website/preview').expect(200)).body as PublicWebsite;
    expect(preview.rooms[0]).toMatchObject({ name: cloudinn.name, rate: cloudinn.rate, capacity: cloudinn.capacity, images: [] });
    // Checks: a bad rate, too many guests, too many photos, an image that is not this website's, a room that is not the business's.
    const bad = (details: object) => put(admin, '/website', { content: { ...saved.content, roomDetails: [{ roomTypeId, fileIds: [], name: '', description: '', rate: '', capacity: null, ...details }] } }).expect(400);
    await bad({ rate: '35.555' });
    await bad({ oldRate: 'cheap' });
    await bad({ capacity: 51 });
    await bad({ fileIds: Array.from({ length: 11 }, () => randomUUID()) });
    await bad({ fileIds: [randomUUID()] });
    await bad({ roomTypeId: randomUUID() });
  });

  // Proves one business can never reach or use another business's website, images, or rooms.
  it('keeps every business to its own website', async () => {
    const a = await setup();
    const b = await setup();
    await put(a.admin, '/website', { content: a.view.content }).expect(200);
    const aLogo = (await upload(a.admin, 'LOGO').expect(201)).body as WebsiteFileView;
    await put(a.admin, '/website', { content: { ...a.view.content, logoFileId: aLogo.id } }).expect(200);
    // B cannot read A's image, use it, or show A's rooms.
    await get(b.admin, `/website/files/${aLogo.id}`).expect(404);
    await put(b.admin, '/website', { content: { ...b.view.content, logoFileId: aLogo.id } }).expect(400);
    await put(b.admin, '/website', { content: { ...b.view.content, roomTypeIds: a.view.content.roomTypeIds } }).expect(400);
    await put(b.admin, '/website', { content: { ...b.view.content, roomPhotos: [{ roomTypeId: a.view.content.roomTypeIds[0], fileId: aLogo.id }] } }).expect(400);
    // A business id in the body is refused (the business always comes from the session).
    await put(b.admin, '/website', { content: b.view.content, businessId: a.tenant.businessId }).expect(400);
    // B's view is B's own.
    const bView = (await get(b.admin, '/website').expect(200)).body as WebsiteView;
    expect(bView.content.hotelName).not.toBe(a.view.content.hotelName);
    expect(bView.files).toEqual([]);
    // Each business has one website row, its own.
    expect(await prisma.website.count({ where: { businessId: a.tenant.businessId } })).toBe(1);
    expect(await prisma.website.count({ where: { businessId: b.tenant.businessId, draft: { path: ['logoFileId'], equals: aLogo.id } } })).toBe(0);
  });

  // Proves addresses are generated from the name, duplicates get -2, and reserved or taken addresses are refused.
  it('generates unique website addresses', async () => {
    const name = `Sea View ${uniqueSuffix()}`;
    const first = await setup(name);
    await put(first.admin, '/website', { content: first.view.content }).expect(200);
    const second = await setup(name);
    expect(second.view.slug).toBe(`${first.view.slug}-2`);
    await put(second.admin, '/website', { content: second.view.content }).expect(200);
    expect(((await get(second.admin, '/website').expect(200)).body as WebsiteView).slug).toBe(`${first.view.slug}-2`);
    // Taking another hotel's address is refused; reserved and malformed addresses too.
    await put(second.admin, '/website', { content: second.view.content, slug: first.view.slug }).expect(409);
    await put(second.admin, '/website', { content: second.view.content, slug: 'admin' }).expect(400);
    // CloudMyHotel page names are reserved, since websites share the CloudMyHotel address.
    await put(second.admin, '/website', { content: second.view.content, slug: 'guests' }).expect(400);
    await put(second.admin, '/website', { content: second.view.content, slug: 'dashboard' }).expect(400);
    await put(second.admin, '/website', { content: second.view.content, slug: 'Bad Address!' }).expect(400);
    // A free address of the Admin's choice is accepted.
    const own = `my-hotel-${uniqueSuffix().toLowerCase()}`.replace(/[^a-z0-9-]/g, '');
    expect(((await put(second.admin, '/website', { content: second.view.content, slug: own }).expect(200)).body as WebsiteView).slug).toBe(own);
  });

  // Proves invalid content is refused with readable messages.
  it('validates the content', async () => {
    const { admin, view } = await setup();
    const bad = async (patch: object) => (await put(admin, '/website', { content: { ...view.content, ...patch } }).expect(400)).body as { message: string[] };
    expect((await bad({ hotelName: ' ' })).message.join(' ')).toMatch(/hotel name/);
    expect((await bad({ email: 'not-an-email' })).message.join(' ')).toMatch(/email/);
    expect((await bad({ mapsUrl: 'http://maps.example.com' })).message.join(' ')).toMatch(/Google Maps link/);
    expect((await bad({ social: { ...view.content.social, facebook: 'javascript:alert(1)' } })).message.join(' ')).toMatch(/Facebook/);
    await bad({ accent: 'NEON' });
    await bad({ amenities: ['WIFI', 'HELIPAD'] });
    await bad({ phone: 'call me' });
    await bad({ galleryFileIds: ['not-a-uuid'] });
    await bad({ extra: 'field' });
  });

  // Proves a suspended business's website is offline.
  it('hides the website of a suspended business', async () => {
    const { tenant, admin, view } = await setup();
    await put(admin, '/website', { content: view.content }).expect(200);
    await post(admin, '/website/publish').expect(201);
    await publicGet(`/${view.slug}`).expect(200);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { status: 'SUSPENDED' } });
    await publicGet(`/${view.slug}`).expect(404);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { status: 'ACTIVE' } });
    await publicGet(`/${view.slug}`).expect(200);
  });
});
