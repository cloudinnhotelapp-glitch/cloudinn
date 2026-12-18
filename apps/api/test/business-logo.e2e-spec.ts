// Integration tests for the business logo printed on invoices (owner request 2026-12-18, "Add business logo on invoice to
// sett on settings"): only Admins upload or remove it, every signed-in user of the business can view it, it is stored as
// WebP and replaced in place (the old file removed), only JPG and PNG are accepted, each business sees only its own logo,
// and changes are audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessLogoInfo } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('Business logo (e2e)', () => {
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
  const upload = (s: SessionCookies, content = PNG, filename = 'logo.png', contentType = 'image/png') =>
    server().post('/api/v1/business-logo').set(sessionHeaders(s, true)).attach('image', content, { filename, contentType });
  const remove = (s: SessionCookies) => server().delete('/api/v1/business-logo').set(sessionHeaders(s, true));
  const binary = (s: SessionCookies) =>
    get(s, '/business-logo').buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });

  // Proves the whole flow: none at first, Admin uploads (stored as WebP), every role views it, Manager and Receptionist
  // cannot change it, a replacement removes the old key, other businesses see only their own, removal, and the audit.
  it('is uploaded, viewed, replaced, and removed by Admins only', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant.users.ADMIN);
    const manager = await login(tenant.users.MANAGER);
    const receptionist = await login(tenant.users.RECEPTIONIST);
    const otherAdmin = await login(other.users.ADMIN);

    expect((await get(admin, '/business-logo/info').expect(200)).body).toEqual({ updatedAt: null });
    await get(admin, '/business-logo').expect(404);
    await server().get('/api/v1/business-logo').expect(401);

    for (const session of [manager, receptionist]) {
      await upload(session).expect(403);
      await remove(session).expect(403);
    }
    await upload(admin, Buffer.from('not a picture'), 'logo.txt', 'text/plain').expect(400);

    const first = (await upload(admin).expect(201)).body as BusinessLogoInfo;
    expect(first.updatedAt).not.toBeNull();
    const key = (await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId } })).logoStorageKey;
    expect(key).toMatch(new RegExp(`^logos/${tenant.businessId}/`));
    for (const session of [admin, manager, receptionist]) {
      const response = await binary(session).expect(200);
      expect(response.headers['content-type']).toBe('image/webp');
      expect(isWebp(response.body as Buffer)).toBe(true);
    }
    expect(((await get(receptionist, '/business-logo/info').expect(200)).body as BusinessLogoInfo).updatedAt).toBe(first.updatedAt);

    // The other business has no logo and cannot reach this one.
    expect((await get(otherAdmin, '/business-logo/info').expect(200)).body).toEqual({ updatedAt: null });
    await get(otherAdmin, '/business-logo').expect(404);

    // A replacement gets a new key.
    await upload(admin).expect(201);
    const replaced = (await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId } })).logoStorageKey;
    expect(replaced).not.toBe(key);

    expect((await remove(admin).expect(200)).body).toEqual({ updatedAt: null });
    await get(admin, '/business-logo').expect(404);
    expect((await get(admin, '/business-logo/info').expect(200)).body).toEqual({ updatedAt: null });
    expect((await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId } })).logoStorageKey).toBeNull();

    const actions = (await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: { startsWith: 'business.logo' } }, select: { action: true } })).map((row) => row.action);
    expect(actions.sort()).toEqual(['business.logo_removed', 'business.logo_uploaded', 'business.logo_uploaded']);
  });
});
