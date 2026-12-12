// Integration tests for the feature videos of the reseller landing page (owner request 2026-12-10, "based on these add
// videos for that"): each of the six main features plays one published Help Center tutorial chosen by the Super Admin,
// or by default the published tutorial with the feature's default title; visitors list and stream only those, without
// signing in; other tutorials stay private, an unpublished one drops off its feature, and the choice is audited. The
// earlier stored choice is put back after the tests. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Response } from 'supertest';
import { LANDING_FEATURE_KEYS, LANDING_FEATURES, SESSION_COOKIES, type FeatureVideoSelection, type LandingFeatureVideo, type VideoTutorialCategory, type VideoTutorialSummary } from '@hms/shared';
import type { Prisma } from '../src/generated/prisma/client.js';
import { FEATURE_VIDEOS_KEY } from '../src/video-tutorials/feature-videos.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, uniqueSuffix } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const MP4 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom'), Buffer.from('0123456789abcdefghij')]);

function binary(res: Response, callback: (error: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

describe('Feature videos of the reseller landing page (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  let category: VideoTutorialCategory;
  let stored: Prisma.JsonValue | undefined;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    category = ((await http().get('/api/v1/super-admin/video-tutorials/categories').set(sessionHeaders(sa)).expect(200)).body as VideoTutorialCategory[])[0]!;
    stored = (await prisma.platformSetting.findUnique({ where: { key: FEATURE_VIDEOS_KEY } }))?.value;
  });

  afterAll(async () => {
    // Put the earlier stored choice back ("nothing saved" when there was none).
    const value = (stored ?? {}) as Prisma.InputJsonValue;
    await prisma.platformSetting.upsert({ where: { key: FEATURE_VIDEOS_KEY }, create: { key: FEATURE_VIDEOS_KEY, value }, update: { value } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const adminApi = (path = '') => `/api/v1/super-admin/video-tutorials${path}`;
  const choose = (features: { feature: string; tutorialId?: string | null }[]) => http().put('/api/v1/super-admin/feature-videos').set(sessionHeaders(sa, true)).send({ features });

  async function publishedTutorial(title: string, description: string | null = null): Promise<VideoTutorialSummary> {
    const created = (await http().post(adminApi()).set(sessionHeaders(sa, true)).send({ title, description, categoryId: category.id }).expect(201)).body as VideoTutorialSummary;
    await http().put(adminApi(`/${created.id}/languages/en`)).set(sessionHeaders(sa, true)).field('durationSeconds', '278').attach('file', MP4, { filename: 'feature.mp4', contentType: 'video/mp4' }).expect(200);
    return (await http().patch(adminApi(`/${created.id}/publish`)).set(sessionHeaders(sa, true)).expect(200)).body as VideoTutorialSummary;
  }

  it('lists and streams only the tutorials chosen for the main features, in page order, without signing in', async () => {
    const tag = uniqueSuffix();
    const frontDesk = await publishedTutorial(`Front desk ${tag}`, 'Reservations and walk-ins');
    const reports = await publishedTutorial(`Reports ${tag}`);
    const notChosen = await publishedTutorial(`Not chosen ${tag}`);
    const draft = (await http().post(adminApi()).set(sessionHeaders(sa, true)).send({ title: `Draft ${tag}`, categoryId: category.id }).expect(201)).body as VideoTutorialSummary;

    // Only the Super Admin chooses; only published tutorials, only the six features, each at most once.
    await http().put('/api/v1/super-admin/feature-videos').send({ features: [{ feature: 'front-desk', tutorialId: frontDesk.id }] }).expect(401);
    await choose([{ feature: 'front-desk', tutorialId: draft.id }]).expect(400);
    await choose([{ feature: 'front-desk', tutorialId: 'not-an-id' }]).expect(400);
    await choose([{ feature: 'spa', tutorialId: frontDesk.id }]).expect(400);
    await choose([
      { feature: 'front-desk', tutorialId: frontDesk.id },
      { feature: 'front-desk', tutorialId: reports.id },
    ]).expect(400);
    await http().put('/api/v1/super-admin/feature-videos').set(sessionHeaders(sa, true)).send({ tutorialIds: [frontDesk.id] }).expect(400);

    // Saved in any order; always all six features in page order, the ones left out without a video.
    const saved = await choose([
      { feature: 'reports', tutorialId: reports.id },
      { feature: 'front-desk', tutorialId: frontDesk.id },
      { feature: 'billing', tutorialId: null },
    ]).expect(200);
    const expected: FeatureVideoSelection = {
      features: LANDING_FEATURE_KEYS.map((feature) => ({ feature, tutorialId: feature === 'front-desk' ? frontDesk.id : feature === 'reports' ? reports.id : null })),
    };
    expect(saved.body).toEqual(expected);
    expect((await http().get('/api/v1/super-admin/feature-videos').set(sessionHeaders(sa)).expect(200)).body).toEqual(expected);

    // Visitors: the features with a video in page order, with public playing addresses and no file names.
    const listed = (await http().get('/api/v1/public/feature-videos').expect(200)).body as LandingFeatureVideo[];
    expect(listed.map((entry) => [entry.feature, entry.tutorial.id])).toEqual([
      ['front-desk', frontDesk.id],
      ['reports', reports.id],
    ]);
    const version = listed[0]!.tutorial.languages[0]!;
    expect(version).toMatchObject({ language: 'en', durationSeconds: 278 });
    expect(version.videoUrl).toMatch(new RegExp(`^/api/v1/public/feature-videos/${frontDesk.id}/languages/en/video\\?v=`));
    expect(version).not.toHaveProperty('videoFileName');

    const whole = await http().get(`/api/v1/public/feature-videos/${frontDesk.id}/languages/en/video`).buffer(true).parse(binary).expect(200);
    expect(Buffer.compare(whole.body as Buffer, MP4)).toBe(0);
    const part = await http().get(`/api/v1/public/feature-videos/${frontDesk.id}/languages/en/video`).set('Range', 'bytes=12-15').buffer(true).parse(binary).expect(206);
    expect((part.body as Buffer).toString()).toBe('0123');

    // Tutorials that were not chosen stay private, also through the public routes.
    await http().get(`/api/v1/public/feature-videos/${notChosen.id}/languages/en/video`).expect(404);
    await http().get(`/api/v1/video-tutorials/${notChosen.id}/languages/en/video`).expect(401);

    // Unpublishing a chosen tutorial takes it off its feature.
    await http().patch(adminApi(`/${reports.id}/unpublish`)).set(sessionHeaders(sa, true)).expect(200);
    const after = (await http().get('/api/v1/public/feature-videos').expect(200)).body as LandingFeatureVideo[];
    expect(after.map((entry) => entry.feature)).toEqual(['front-desk']);
    await http().get(`/api/v1/public/feature-videos/${reports.id}/languages/en/video`).expect(404);

    const audit = await prisma.auditLog.findMany({ where: { action: 'feature_videos.updated' }, orderBy: { createdAt: 'desc' }, take: 1 });
    expect(audit[0]?.metadata).toMatchObject({ after: expected.features });
  });

  it('until a choice is saved, each feature plays the published tutorial with its default title', async () => {
    // "Nothing saved yet" (an empty value; the earlier one is put back after the tests).
    await prisma.platformSetting.upsert({ where: { key: FEATURE_VIDEOS_KEY }, create: { key: FEATURE_VIDEOS_KEY, value: {} }, update: { value: {} } });
    const reports = LANDING_FEATURES.find((feature) => feature.key === 'reports')!;
    await publishedTutorial(reports.defaultTutorial);

    // The first published tutorial with each default title (by order), and none for a feature without one.
    const defaults = await prisma.videoTutorial.findMany({
      where: { deletedAt: null, isPublished: true, title: { in: LANDING_FEATURES.map((feature) => feature.defaultTutorial) } },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const expected = LANDING_FEATURES.map((feature) => ({ feature: feature.key, tutorialId: defaults.find((row) => row.title === feature.defaultTutorial)?.id ?? null }));
    expect(expected.find((choice) => choice.feature === 'reports')!.tutorialId).not.toBeNull();
    const selection = (await http().get('/api/v1/super-admin/feature-videos').set(sessionHeaders(sa)).expect(200)).body as FeatureVideoSelection;
    expect(selection.features).toEqual(expected);

    const listed = (await http().get('/api/v1/public/feature-videos').expect(200)).body as LandingFeatureVideo[];
    const reportVideo = listed.find((entry) => entry.feature === 'reports')!;
    expect(reportVideo.tutorial.title).toBe(reports.defaultTutorial);
    await http().get(`/api/v1/public/feature-videos/${reportVideo.tutorial.id}/languages/en/video`).expect(200);

    // Once saved, the choice replaces the defaults: "No video" for every feature means points only.
    await choose([]).expect(200);
    expect((await http().get('/api/v1/public/feature-videos').expect(200)).body).toEqual([]);
  });
});
