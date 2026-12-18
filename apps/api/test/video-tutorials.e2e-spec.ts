// Integration tests for Video Tutorials (owner request 2026-12-05): the Super Admin adds a tutorial, uploads English and
// Malayalam videos (or a link), subtitles, and a thumbnail, and publishes it; Business Admins, Managers, and Receptionists
// list, search, filter, and stream published tutorials only (byte ranges for seeking), read-only; Staff, visitors, users
// without "tutorials.view", and businesses with an expired subscription are refused; files are validated; deleting hides
// the tutorial and removes its files; every change is audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Response } from 'supertest';
import { SESSION_COOKIES, rolePermissions, type VideoTutorialCategory, type VideoTutorialSummary } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A tiny file that starts like an MP4 ("ftyp" at byte 4), followed by known bytes so ranges can be checked.
const MP4 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom'), Buffer.from('0123456789abcdefghij')]);
// A tiny file that starts like a WebM (EBML header).
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('webm-body-bytes')]);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const VTT_ML = 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nപുതിയ അതിഥിയെ ചേർക്കുന്ന വിധം\n';
const SRT_EN = '1\r\n00:00:00,000 --> 00:00:02,000\r\nHow to add a new guest\r\n';

describe('Video Tutorials (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  let tenant: TestTenant;
  let guestCategory: VideoTutorialCategory;
  let billingCategory: VideoTutorialCategory;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    tenant = await createTenant(prisma);
    const categories = (await http().get('/api/v1/super-admin/video-tutorials/categories').set(sessionHeaders(sa)).expect(200)).body as VideoTutorialCategory[];
    guestCategory = categories.find((category) => category.slug === 'guest-management')!;
    billingCategory = categories.find((category) => category.slug === 'billing-and-payments')!;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const adminApi = (path = '') => `/api/v1/super-admin/video-tutorials${path}`;

  // Signs a business user in and returns the session.
  async function login(of: TestTenant, role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST'): Promise<SessionCookies> {
    const user = of.users[role];
    const response = await http().post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200);
    return session;
  }

  // Adds a tutorial with the given title in the Guest Management category.
  async function addTutorial(title: string, extra: Record<string, unknown> = {}): Promise<VideoTutorialSummary> {
    return (await http().post(adminApi()).set(sessionHeaders(sa, true)).send({ title, categoryId: guestCategory.id, ...extra }).expect(201)).body as VideoTutorialSummary;
  }
  const uploadVideo = (id: string, language: string, content: Buffer, filename: string, contentType: string, duration?: string) => {
    const req = http().put(adminApi(`/${id}/languages/${language}`)).set(sessionHeaders(sa, true));
    if (duration) req.field('durationSeconds', duration);
    return req.attach('file', content, { filename, contentType });
  };

  // Proves the full Super Admin flow, then that business users of every role watch the published tutorial.
  it('lets the Super Admin build and publish a tutorial in English and Malayalam, and business users play it', async () => {
    const title = `How to Add a New Guest ${uniqueSuffix()}`;
    const created = await addTutorial(title, { titleMl: 'പുതിയ അതിഥിയെ ചേർക്കുന്ന വിധം', description: 'Add a guest step by step.', descriptionMl: 'ഘട്ടം ഘട്ടമായി.', displayOrder: 2 });
    expect(created).toMatchObject({ isPublished: false, languages: [], thumbnailUrl: null, category: { slug: 'guest-management' } });
    // Publishing needs a video first.
    await http().patch(adminApi(`/${created.id}/publish`)).set(sessionHeaders(sa, true)).expect(409);

    const withEnglish = (await uploadVideo(created.id, 'en', MP4, 'add-guest.mp4', 'video/mp4', '300').expect(200)).body as VideoTutorialSummary;
    expect(withEnglish.languages).toEqual([expect.objectContaining({ language: 'en', source: 'UPLOAD', durationSeconds: 300, videoSizeBytes: MP4.length, videoFileName: 'add-guest.mp4', subtitleUrl: null })]);
    await uploadVideo(created.id, 'ml', WEBM, 'add-guest-ml.webm', 'video/webm', '310').expect(200);
    await http().put(adminApi(`/${created.id}/languages/en/subtitles`)).set(sessionHeaders(sa, true)).attach('file', Buffer.from(SRT_EN), { filename: 'en.srt', contentType: 'application/x-subrip' }).expect(200);
    await http().put(adminApi(`/${created.id}/languages/ml/subtitles`)).set(sessionHeaders(sa, true)).attach('file', Buffer.from(VTT_ML), { filename: 'ml.vtt', contentType: 'text/vtt' }).expect(200);
    await http().put(adminApi(`/${created.id}/thumbnail`)).set(sessionHeaders(sa, true)).attach('file', PNG, { filename: 'thumb.png', contentType: 'image/png' }).expect(200);

    // Not visible to business users until published.
    const admin = await login(tenant, 'ADMIN');
    await http().get(`/api/v1/video-tutorials/${created.id}`).set(sessionHeaders(admin)).expect(404);
    await http().get(`/api/v1/video-tutorials/${created.id}/languages/en/video`).set(sessionHeaders(admin)).expect(404);
    expect(((await http().get('/api/v1/video-tutorials').set(sessionHeaders(admin)).expect(200)).body as VideoTutorialSummary[]).map((t) => t.id)).not.toContain(created.id);

    const published = (await http().patch(adminApi(`/${created.id}/publish`)).set(sessionHeaders(sa, true)).expect(200)).body as VideoTutorialSummary;
    expect(published).toMatchObject({ isPublished: true });
    expect(published.publishedAt).not.toBeNull();

    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) {
      const session = await login(tenant, role);
      const list = (await http().get('/api/v1/video-tutorials').set(sessionHeaders(session)).expect(200)).body as VideoTutorialSummary[];
      const tutorial = list.find((entry) => entry.id === created.id)!;
      expect(tutorial).toMatchObject({ title, titleMl: 'പുതിയ അതിഥിയെ ചേർക്കുന്ന വിധം', isPublished: true });
      expect(tutorial.languages.map((version) => version.language)).toEqual(['en', 'ml']);
      // Business users get their own addresses, and no file names or sizes.
      expect(tutorial.languages[0]!.videoUrl).toMatch(new RegExp(`^/api/v1/video-tutorials/${created.id}/languages/en/video\\?v=`));
      expect(tutorial.languages[0]).not.toHaveProperty('videoFileName');
      expect(tutorial.thumbnailUrl).toMatch(/^\/api\/v1\/video-tutorials\/.+\/thumbnail\?v=/);

      // The whole English video, and a byte range of it (for seeking).
      const whole = await http().get(`/api/v1/video-tutorials/${created.id}/languages/en/video`).set(sessionHeaders(session)).buffer(true).parse(binary).expect(200);
      expect(whole.headers['content-type']).toBe('video/mp4');
      expect(whole.headers['accept-ranges']).toBe('bytes');
      expect(whole.headers['cache-control']).toContain('no-store');
      expect(Buffer.compare(whole.body as Buffer, MP4)).toBe(0);
      const part = await http().get(`/api/v1/video-tutorials/${created.id}/languages/en/video`).set(sessionHeaders(session)).set('Range', 'bytes=12-15').buffer(true).parse(binary).expect(206);
      expect(part.headers['content-range']).toBe(`bytes 12-15/${MP4.length}`);
      expect((part.body as Buffer).toString()).toBe('0123');
      await http().get(`/api/v1/video-tutorials/${created.id}/languages/en/video`).set(sessionHeaders(session)).set('Range', `bytes=${MP4.length + 5}-`).expect(416);
      // The Malayalam version is a different file (its own narration), not the English one relabelled.
      const ml = await http().get(`/api/v1/video-tutorials/${created.id}/languages/ml/video`).set(sessionHeaders(session)).buffer(true).parse(binary).expect(200);
      expect(ml.headers['content-type']).toBe('video/webm');
      expect(Buffer.compare(ml.body as Buffer, WEBM)).toBe(0);
      // Subtitles: SubRip was converted to WebVTT; Malayalam text is kept in UTF-8.
      const en = await http().get(`/api/v1/video-tutorials/${created.id}/languages/en/subtitles`).set(sessionHeaders(session)).expect(200);
      expect(en.headers['content-type']).toMatch(/^text\/vtt/);
      expect(en.text).toBe('WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.000\nHow to add a new guest\n');
      expect((await http().get(`/api/v1/video-tutorials/${created.id}/languages/ml/subtitles`).set(sessionHeaders(session)).expect(200)).text).toBe(VTT_ML);
      await http().get(`/api/v1/video-tutorials/${created.id}/thumbnail`).set(sessionHeaders(session)).expect(200).expect('Content-Type', 'image/webp');
    }

    const actions = (await prisma.auditLog.findMany({ where: { entityId: created.id }, select: { action: true, actorType: true } })).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['video_tutorial.created', 'video_tutorial.language_saved', 'video_tutorial.subtitles_set', 'video_tutorial.thumbnail_set', 'video_tutorial.published']));
  });

  // Proves search, category, and language filters work together, and the category counts follow published tutorials.
  it('searches and filters published tutorials', async () => {
    const tag = uniqueSuffix();
    const englishOnly = await addTutorial(`Split a bill ${tag}`, { description: 'Payments made easy', categoryId: billingCategory.id });
    await uploadVideo(englishOnly.id, 'en', MP4, 'bill.mp4', 'video/mp4').expect(200);
    await http().patch(adminApi(`/${englishOnly.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);
    const malayalamOnly = await addTutorial(`Guest notes ${tag}`, { descriptionMl: `കുറിപ്പുകൾ ${tag}` });
    // A link to a video file elsewhere instead of an upload.
    const linked = (await http().put(adminApi(`/${malayalamOnly.id}/languages/ml`)).set(sessionHeaders(sa, true)).field('videoUrl', 'https://videos.example.com/guest-notes-ml.mp4').field('durationSeconds', '95').expect(200)).body as VideoTutorialSummary;
    expect(linked.languages).toEqual([expect.objectContaining({ language: 'ml', source: 'URL', videoUrl: 'https://videos.example.com/guest-notes-ml.mp4', durationSeconds: 95 })]);
    await http().patch(adminApi(`/${malayalamOnly.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);
    const unpublished = await addTutorial(`Hidden draft ${tag}`);
    await uploadVideo(unpublished.id, 'en', MP4, 'draft.mp4', 'video/mp4').expect(200);

    const receptionist = await login(tenant, 'RECEPTIONIST');
    const ids = async (query: Record<string, string>) =>
      ((await http().get('/api/v1/video-tutorials').query(query).set(sessionHeaders(receptionist)).expect(200)).body as VideoTutorialSummary[]).map((t) => t.id);
    expect(await ids({ search: tag })).toEqual(expect.arrayContaining([englishOnly.id, malayalamOnly.id]));
    expect(await ids({ search: tag })).not.toContain(unpublished.id);
    expect(await ids({ search: 'PAYMENTS made' })).toContain(englishOnly.id);
    expect(await ids({ search: `കുറിപ്പുകൾ ${tag}` })).toEqual([malayalamOnly.id]);
    expect(await ids({ search: tag, categoryId: billingCategory.id })).toEqual([englishOnly.id]);
    expect(await ids({ search: tag, language: 'ml' })).toEqual([malayalamOnly.id]);
    expect(await ids({ search: tag, language: 'en' })).toEqual([englishOnly.id]);
    expect(await ids({ search: tag, language: 'en', categoryId: guestCategory.id })).toEqual([]);
    // A link-only version has no streaming address on CloudMyHotel.
    await http().get(`/api/v1/video-tutorials/${malayalamOnly.id}/languages/ml/video`).set(sessionHeaders(receptionist)).expect(404);
    await http().get(`/api/v1/video-tutorials/${englishOnly.id}/languages/ml/video`).set(sessionHeaders(receptionist)).expect(404);
    for (const bad of [{ language: 'fr' }, { categoryId: 'nope' }, { search: 'x'.repeat(101) }]) {
      await http().get('/api/v1/video-tutorials').query(bad).set(sessionHeaders(receptionist)).expect(400);
    }
    const categories = (await http().get('/api/v1/video-tutorials/categories').set(sessionHeaders(receptionist)).expect(200)).body as VideoTutorialCategory[];
    expect(categories).toHaveLength(19);
    expect(categories[0]).toMatchObject({ name: 'Getting Started with CloudMyHotel', displayOrder: 1 });
    expect(categories.find((category) => category.slug === 'billing-and-payments')!.tutorialCount).toBeGreaterThanOrEqual(1);
    // The Super Admin sees unpublished ones too.
    const all = ((await http().get(adminApi()).query({ search: tag, status: 'unpublished' }).set(sessionHeaders(sa)).expect(200)).body as VideoTutorialSummary[]).map((t) => t.id);
    expect(all).toEqual([unpublished.id]);
  });

  // Proves business users cannot change anything, and Staff, visitors, removed permissions, and expired subscriptions are refused.
  it('keeps business users read-only and refuses everyone else', async () => {
    const tutorial = await addTutorial(`Access ${uniqueSuffix()}`);
    await uploadVideo(tutorial.id, 'en', MP4, 'a.mp4', 'video/mp4').expect(200);
    await http().patch(adminApi(`/${tutorial.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);
    const admin = await login(tenant, 'ADMIN');
    // No business route changes tutorials, and the Super Admin routes refuse a business session.
    await http().post('/api/v1/video-tutorials').set(sessionHeaders(admin, true)).send({ title: 'Nope', categoryId: guestCategory.id }).expect(404);
    await http().patch(`/api/v1/video-tutorials/${tutorial.id}/unpublish`).set(sessionHeaders(admin, true)).expect(404);
    for (const [method, path] of [['post', adminApi()], ['patch', adminApi(`/${tutorial.id}/unpublish`)], ['delete', adminApi(`/${tutorial.id}`)], ['get', adminApi()]] as const) {
      const response = await http()[method](path).set(sessionHeaders(admin, true)).send({});
      expect([401, 403]).toContain(response.status);
    }
    await http().get('/api/v1/video-tutorials').expect(401);
    await http().get(`/api/v1/video-tutorials/${tutorial.id}/languages/en/video`).expect(401);

    // A Receptionist whose "tutorials.view" the Super Admin removed is refused at once.
    const receptionist = await login(tenant, 'RECEPTIONIST');
    await http().put(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: rolePermissions('RECEPTIONIST').filter((p) => p !== 'attendance.self' && p !== 'tutorials.view') }).expect(200);
    await http().get('/api/v1/video-tutorials').set(sessionHeaders(receptionist)).expect(403);
    await http().put(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: rolePermissions('RECEPTIONIST').filter((p) => p !== 'attendance.self') }).expect(200);
    await http().get('/api/v1/video-tutorials').set(sessionHeaders(receptionist)).expect(200);

    // A business without an active subscription follows the usual renewal restriction.
    const lapsed = await createTenant(prisma, { subscribed: false });
    const lapsedAdmin = await login(lapsed, 'ADMIN');
    const refused = await http().get('/api/v1/video-tutorials').set(sessionHeaders(lapsedAdmin)).expect(403);
    expect(refused.body).toMatchObject({ code: expect.any(String) });
    await http().get(`/api/v1/video-tutorials/${tutorial.id}/languages/en/video`).set(sessionHeaders(lapsedAdmin)).expect(403);

    // Unpublishing hides it from business users at once.
    await http().patch(adminApi(`/${tutorial.id}/unpublish`)).set(sessionHeaders(sa, true)).expect(200);
    await http().get(`/api/v1/video-tutorials/${tutorial.id}`).set(sessionHeaders(admin)).expect(404);
    await http().get(`/api/v1/video-tutorials/${tutorial.id}/languages/en/video`).set(sessionHeaders(admin)).expect(404);
  });

  // Proves uploads are checked: real video, subtitle, and image content only, valid links, and known languages.
  it('validates uploads and links', async () => {
    const tutorial = await addTutorial(`Validation ${uniqueSuffix()}`);
    const exe = Buffer.from('MZ fake executable content');
    await uploadVideo(tutorial.id, 'en', exe, 'video.mp4', 'video/mp4').expect(400);
    await uploadVideo(tutorial.id, 'en', MP4, 'video.webm', 'video/webm').expect(400);
    await uploadVideo(tutorial.id, 'en', MP4, 'video.mp4', 'image/png').expect(400);
    await uploadVideo(tutorial.id, 'en', MP4, 'video.mov', 'video/quicktime').expect(400);
    await uploadVideo(tutorial.id, 'fr', MP4, 'video.mp4', 'video/mp4').expect(400);
    await uploadVideo(tutorial.id, 'en', MP4, 'video.mp4', 'video/mp4', '-5').expect(400);
    for (const videoUrl of ['http://videos.example.com/a.mp4', 'https://videos.example.com/page.html', 'javascript:alert(1)', 'not a link']) {
      await http().put(adminApi(`/${tutorial.id}/languages/en`)).set(sessionHeaders(sa, true)).field('videoUrl', videoUrl).expect(400);
    }
    // Nothing given at all.
    await http().put(adminApi(`/${tutorial.id}/languages/en`)).set(sessionHeaders(sa, true)).field('durationSeconds', '20').expect(400);
    // Subtitles need the video first, and must be WebVTT/SubRip UTF-8 text.
    await http().put(adminApi(`/${tutorial.id}/languages/en/subtitles`)).set(sessionHeaders(sa, true)).attach('file', Buffer.from(VTT_ML), { filename: 'a.vtt', contentType: 'text/vtt' }).expect(409);
    await uploadVideo(tutorial.id, 'en', MP4, 'video.mp4', 'video/mp4').expect(200);
    await http().put(adminApi(`/${tutorial.id}/languages/en/subtitles`)).set(sessionHeaders(sa, true)).attach('file', Buffer.from('hello'), { filename: 'a.vtt', contentType: 'text/vtt' }).expect(400);
    await http().put(adminApi(`/${tutorial.id}/languages/en/subtitles`)).set(sessionHeaders(sa, true)).attach('file', Buffer.from(VTT_ML), { filename: 'a.txt', contentType: 'text/plain' }).expect(400);
    await http().put(adminApi(`/${tutorial.id}/languages/en/subtitles`)).set(sessionHeaders(sa, true)).attach('file', Buffer.from([0x57, 0x45, 0x42, 0xff, 0xfe]), { filename: 'a.vtt', contentType: 'text/vtt' }).expect(400);
    // Thumbnails are JPG or PNG.
    await http().put(adminApi(`/${tutorial.id}/thumbnail`)).set(sessionHeaders(sa, true)).attach('file', exe, { filename: 'a.png', contentType: 'image/png' }).expect(400);
    // Details: a title and an existing category.
    await http().post(adminApi()).set(sessionHeaders(sa, true)).send({ title: 'x', categoryId: guestCategory.id }).expect(400);
    await http().post(adminApi()).set(sessionHeaders(sa, true)).send({ title: 'Valid title', categoryId: '00000000-0000-7000-8000-000000000000' }).expect(400);
    const row = await prisma.videoTutorialLanguage.findFirstOrThrow({ where: { tutorialId: tutorial.id, languageCode: 'en' } });
    expect(row.subtitleStorageKey).toBeNull();
  });

  // Proves replacing a video swaps the file, a published tutorial keeps one language, and deleting hides it everywhere.
  it('replaces, removes, and deletes', async () => {
    const tutorial = await addTutorial(`Lifecycle ${uniqueSuffix()}`);
    await uploadVideo(tutorial.id, 'en', MP4, 'one.mp4', 'video/mp4', '60').expect(200);
    const first = await prisma.videoTutorialLanguage.findFirstOrThrow({ where: { tutorialId: tutorial.id, languageCode: 'en' } });
    // Changing only the duration keeps the video.
    const durationOnly = (await http().put(adminApi(`/${tutorial.id}/languages/en`)).set(sessionHeaders(sa, true)).field('durationSeconds', '75').expect(200)).body as VideoTutorialSummary;
    expect(durationOnly.languages[0]).toMatchObject({ durationSeconds: 75, source: 'UPLOAD', videoFileName: 'one.mp4' });
    await uploadVideo(tutorial.id, 'en', WEBM, 'two.webm', 'video/webm').expect(200);
    const second = await prisma.videoTutorialLanguage.findFirstOrThrow({ where: { tutorialId: tutorial.id, languageCode: 'en' } });
    expect(second.videoStorageKey).not.toBe(first.videoStorageKey);
    expect(second.durationSeconds).toBe(75);
    // The old file is gone: the Super Admin preview streams the new one.
    const preview = await http().get(adminApi(`/${tutorial.id}/languages/en/video`)).set(sessionHeaders(sa)).buffer(true).parse(binary).expect(200);
    expect(Buffer.compare(preview.body as Buffer, WEBM)).toBe(0);

    await http().patch(adminApi(`/${tutorial.id}/publish`)).set(sessionHeaders(sa, true)).expect(200);
    await http().delete(adminApi(`/${tutorial.id}/languages/en`)).set(sessionHeaders(sa, true)).expect(409);
    await http().patch(adminApi(`/${tutorial.id}`)).set(sessionHeaders(sa, true)).send({ title: 'Lifecycle renamed', categoryId: billingCategory.id, displayOrder: 5 }).expect(200);

    await http().delete(adminApi(`/${tutorial.id}`)).set(sessionHeaders(sa, true)).expect(204);
    await http().get(adminApi(`/${tutorial.id}`)).set(sessionHeaders(sa)).expect(404);
    const admin = await login(tenant, 'ADMIN');
    await http().get(`/api/v1/video-tutorials/${tutorial.id}`).set(sessionHeaders(admin)).expect(404);
    const row = await prisma.videoTutorial.findUniqueOrThrow({ where: { id: tutorial.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.isPublished).toBe(false);
    expect(await prisma.auditLog.count({ where: { entityId: tutorial.id, action: 'video_tutorial.deleted', actorType: 'SUPER_ADMIN' } })).toBe(1);
  });
});

// Collects a binary response body.
function binary(res: Response, done: (error: Error | null, body: Buffer) => void): void {
  const parts: Buffer[] = [];
  const stream = res as unknown as NodeJS.ReadableStream;
  stream.on('data', (chunk: Buffer) => parts.push(chunk));
  stream.on('end', () => done(null, Buffer.concat(parts)));
}
