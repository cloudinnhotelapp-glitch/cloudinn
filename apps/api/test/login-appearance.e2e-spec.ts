// Integration tests for the background of the /login role-selection page (owner request 2026-12-23: "add super admin to
// control styles change background color or background image to this page"): anyone can read it (the page is shown
// before sign-in), only the Super Admin changes it, a colour must be #rrggbb, a picture must be uploaded before it is
// chosen, pictures are stored as WebP and replaced in place, removing the picture falls back to the colour, and every
// change is audited. The test puts the page back to the default look at the end. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type LoginAppearance } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('Login page background (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => request(app.getHttpServer());
  const readPublic = async () => (await server().get('/api/v1/login-appearance').expect(200)).body as LoginAppearance;
  const picture = () =>
    server()
      .get('/api/v1/login-appearance/image')
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });

  it('is read by anyone and changed only by the Super Admin', async () => {
    const sa = await createSuperAdmin(prisma, false);
    const superAdmin: SessionCookies = captureSession(await server().post('/api/v1/super-admin/auth/login').send({ email: sa.email, password: sa.password }).expect(200), SESSION_COOKIES.superAdmin);
    const tenant = await createTenant(prisma);
    const admin = captureSession(await server().post('/api/v1/auth/login').send({ role: 'ADMIN', email: tenant.users.ADMIN.email, password: tenant.users.ADMIN.password }).expect(200), SESSION_COOKIES.businessUser);
    const as = sessionHeaders;
    const url = '/api/v1/super-admin/login-appearance';

    // Start from the default look with no picture (another run may have left a colour).
    await server().delete(`${url}/image`).set(as(superAdmin, true)).expect(200);
    await server().put(url).set(as(superAdmin, true)).send({ mode: 'DEFAULT', color: null, titleTone: 'DARK' }).expect(200);
    expect(await readPublic()).toMatchObject({ mode: 'DEFAULT', titleTone: 'DARK', imageUpdatedAt: null });
    await picture().expect(404);
    const style = () => server().get('/api/v1/login-appearance/style.css').expect(200);
    const defaultStyle = await style();
    expect(defaultStyle.headers['content-type']).toContain('text/css');
    expect(defaultStyle.headers['cache-control']).toBe('no-cache');
    expect(defaultStyle.text).toBe('');

    // Not signed in, or a business Admin: no changes.
    await server().put(url).send({ mode: 'COLOR', color: '#123456', titleTone: 'LIGHT' }).expect(401);
    await server().put(url).set(as(admin, true)).send({ mode: 'COLOR', color: '#123456', titleTone: 'LIGHT' }).expect(401);
    await server().post(`${url}/image`).set(as(admin, true)).attach('image', PNG, { filename: 'bg.png', contentType: 'image/png' }).expect(401);

    // A colour: #rrggbb only, required for the colour look.
    for (const color of ['red', '#12345', 'url(x)', '#1234567']) {
      await server().put(url).set(as(superAdmin, true)).send({ mode: 'COLOR', color, titleTone: 'LIGHT' }).expect(400);
    }
    await server().put(url).set(as(superAdmin, true)).send({ mode: 'COLOR', color: null, titleTone: 'LIGHT' }).expect(400);
    await server().put(url).set(as(superAdmin, true)).send({ mode: 'SPARKLES', color: '#123456' }).expect(400);
    const colour = (await server().put(url).set(as(superAdmin, true)).send({ mode: 'COLOR', color: '#0E7490', titleTone: 'LIGHT' }).expect(200)).body as LoginAppearance;
    expect(colour).toEqual({ mode: 'COLOR', color: '#0e7490', titleTone: 'LIGHT', imageUpdatedAt: null });
    expect(await readPublic()).toEqual(colour);
    expect((await style()).text).toBe('.role-popup::backdrop,.role-popup-backdrop{background:#0e7490}.role-popup-title{color:#fff;text-shadow:0 1px 3px rgb(0 0 0 / 0.35)}');

    // A picture must be uploaded before it is chosen; only JPG and PNG.
    expect((await server().put(url).set(as(superAdmin, true)).send({ mode: 'IMAGE', color: null, titleTone: 'LIGHT' }).expect(400)).body.message).toEqual(['Upload a picture first.']);
    await server().post(`${url}/image`).set(as(superAdmin, true)).attach('image', Buffer.from('not a picture'), { filename: 'bg.txt', contentType: 'text/plain' }).expect(400);
    const uploaded = (await server().post(`${url}/image`).set(as(superAdmin, true)).attach('image', PNG, { filename: 'bg.png', contentType: 'image/png' }).expect(201)).body as LoginAppearance;
    expect(uploaded).toMatchObject({ mode: 'IMAGE', color: '#0e7490', titleTone: 'LIGHT' });
    expect(uploaded.imageUpdatedAt).not.toBeNull();
    const shown = await picture().expect(200);
    expect(shown.headers['content-type']).toBe('image/webp');
    expect(shown.headers['cache-control']).toContain('public');
    expect(isWebp(shown.body as Buffer)).toBe(true);
    expect((await style()).text).toContain(`url("/api/v1/login-appearance/image?v=${encodeURIComponent(uploaded.imageUpdatedAt!)}")`);
    const firstKey = ((await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'login.appearance' } })).value as { imageKey: string }).imageKey;
    expect(firstKey).toMatch(/^platform\/login-background\//);

    // A replacement gets a new key; the storage key is never sent out.
    await server().post(`${url}/image`).set(as(superAdmin, true)).attach('image', PNG, { filename: 'bg.png', contentType: 'image/png' }).expect(201);
    const secondKey = ((await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'login.appearance' } })).value as { imageKey: string }).imageKey;
    expect(secondKey).not.toBe(firstKey);
    expect(JSON.stringify(await readPublic())).not.toContain('platform/login-background');

    // Removing the picture goes back to the colour.
    expect((await server().delete(`${url}/image`).set(as(superAdmin, true)).expect(200)).body).toEqual({ mode: 'COLOR', color: '#0e7490', titleTone: 'LIGHT', imageUpdatedAt: null });
    await picture().expect(404);

    const actions = (await prisma.auditLog.findMany({ where: { superAdminId: sa.id, entityId: 'login.appearance' }, select: { action: true } })).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['platform.login_appearance_updated', 'platform.login_background_uploaded', 'platform.login_background_removed']));

    // Back to the default look for everyone else.
    await server().put(url).set(as(superAdmin, true)).send({ mode: 'DEFAULT', color: null, titleTone: 'DARK' }).expect(200);
  });
});
