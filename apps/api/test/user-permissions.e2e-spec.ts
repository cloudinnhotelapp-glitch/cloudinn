// Integration tests for per-user permissions set by the Super Admin (owner request 2026-12-05: "Super admin can set
// permissions for each business users"): adding and taking away permissions for one user, applied by the server on the
// user's next request (same session), shown in the session details, flags worked out from permissions (guest notes),
// other users and businesses untouched, back to the role's defaults, validation (unknown and role-locked permissions),
// Staff excluded, only the Super Admin may change them, and audit entries. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, rolePermissions, withBusinessFeatures, type BusinessSessionInfo, type BusinessUserDetail, type Permission } from '@hms/shared';
import { hashPassword } from '../src/auth/password/argon2id.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, randomPassword, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Per-user permissions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  let tenant: TestTenant;
  let other: TestTenant;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    tenant = await createTenant(prisma);
    other = await createTenant(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const setPermissions = (userId: string, permissions: string[], session: SessionCookies = sa) =>
    http().put(`/api/v1/super-admin/users/${userId}/permissions`).set(sessionHeaders(session, true)).send({ permissions });

  // Signs a business user in, opens their only location, and returns the session.
  async function login(of: TestTenant, role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST'): Promise<SessionCookies> {
    const user = of.users[role];
    const response = await http().post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200);
    return session;
  }
  // What a session holds for these permissions: new features stay hidden until the Super Admin allows them for the business.
  const held = (permissions: Permission[]) => withBusinessFeatures(permissions, [], []);
  const me = async (session: SessionCookies) => ((await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200)).body as BusinessSessionInfo).user.permissions;
  const get = (session: SessionCookies, path: string) => http().get(`/api/v1${path}`).set(sessionHeaders(session));

  // Proves a permission added to one Receptionist opens the page at once, in the same session, and is audited.
  it('adds a permission to one user, applied on the next request', async () => {
    const receptionist = await login(tenant, 'RECEPTIONIST');
    const defaults = rolePermissions('RECEPTIONIST');
    expect(await me(receptionist)).toEqual(held(defaults));
    await get(receptionist, '/reports/summary').expect(403);

    const saved = await setPermissions(tenant.users.RECEPTIONIST.id, [...defaults.filter((p) => p !== 'attendance.self'), 'reports.view']).expect(200);
    expect(saved.body as BusinessUserDetail).toMatchObject({ extraPermissions: ['reports.view'], removedPermissions: [] });
    await get(receptionist, '/reports/summary').expect(200);
    expect(await me(receptionist)).toContain('reports.view');
    // The role-locked permission was not sent, and the user keeps it (attendance follows the role).
    expect(await me(receptionist)).toContain('attendance.self');

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'business_user.permissions_changed', entityId: tenant.users.RECEPTIONIST.id }, orderBy: { createdAt: 'desc' } });
    expect(audit).toMatchObject({ actorType: 'SUPER_ADMIN', businessId: tenant.businessId });
    expect(audit.metadata).toMatchObject({ granted: ['reports.view'], revoked: [] });

    // The other Receptionist-role users are untouched: the other business's Receptionist still has no reports.
    await get(await login(other, 'RECEPTIONIST'), '/reports/summary').expect(403);
  });

  // Proves a permission taken away closes the page for that user only, and flags worked out from permissions follow.
  it('takes permissions away from one user and keeps the others', async () => {
    const manager = await login(tenant, 'MANAGER');
    const admin = await login(tenant, 'ADMIN');
    const guest = (await http().post('/api/v1/guests').set(sessionHeaders(admin, true)).send({ fullName: `Notes ${uniqueSuffix()}`, phone: '+919876543210', notes: 'VIP guest.' }).expect(201)).body as { id: string };
    expect((await get(manager, `/guests/${guest.id}`).expect(200)).body).toMatchObject({ notesVisible: true, notes: 'VIP guest.' });

    const keep = rolePermissions('MANAGER').filter((p) => p !== 'attendance.self' && p !== 'reports.view' && p !== 'guests.notes.view');
    const saved = await setPermissions(tenant.users.MANAGER.id, keep).expect(200);
    expect(saved.body as BusinessUserDetail).toMatchObject({ extraPermissions: [], removedPermissions: ['guests.notes.view', 'reports.view'] });
    await get(manager, '/reports/summary').expect(403);
    expect((await get(manager, `/guests/${guest.id}`).expect(200)).body).toMatchObject({ notesVisible: false, notes: null });
    expect(await me(manager)).not.toContain('reports.view');
    // Pages the user still holds keep working, and the Admin of the same business is untouched.
    await get(manager, '/guests').expect(200);
    await get(admin, '/reports/summary').expect(200);

    // Back to the role's defaults: nothing stored, the pages open again.
    const reset = await setPermissions(tenant.users.MANAGER.id, rolePermissions('MANAGER').filter((p) => p !== 'attendance.self')).expect(200);
    expect(reset.body as BusinessUserDetail).toMatchObject({ extraPermissions: [], removedPermissions: [] });
    await get(manager, '/reports/summary').expect(200);
    expect(await me(manager)).toEqual(held(rolePermissions('MANAGER')));
    const row = await prisma.businessUser.findUniqueOrThrow({ where: { id: tenant.users.MANAGER.id } });
    expect([row.extraPermissions, row.removedPermissions]).toEqual([[], []]);
    // Saving the same list again changes nothing and writes no audit entry.
    const entries = await prisma.auditLog.count({ where: { action: 'business_user.permissions_changed', entityId: tenant.users.MANAGER.id } });
    await setPermissions(tenant.users.MANAGER.id, rolePermissions('MANAGER').filter((p) => p !== 'attendance.self')).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'business_user.permissions_changed', entityId: tenant.users.MANAGER.id } })).toBe(entries);
  });

  // Proves unknown and role-locked permissions are refused and nothing is saved.
  it('refuses unknown and role-locked permissions', async () => {
    const id = tenant.users.ADMIN.id;
    for (const bad of ['everything', 'property.delete', 'attendance.self', 'housekeeping.self', 'staffPermissions.manage']) {
      await setPermissions(id, ['dashboard.view', bad]).expect(400);
    }
    await http().put(`/api/v1/super-admin/users/${id}/permissions`).set(sessionHeaders(sa, true)).send({ permissions: 'reports.view' }).expect(400);
    await http().put(`/api/v1/super-admin/users/${id}/permissions`).set(sessionHeaders(sa, true)).send({ permissions: ['reports.view', 'reports.view'] }).expect(400);
    const row = await prisma.businessUser.findUniqueOrThrow({ where: { id } });
    expect([row.extraPermissions, row.removedPermissions]).toEqual([[], []]);
  });

  // Proves Staff keep their fixed permissions, and unknown users are 404.
  it('leaves Staff and unknown users out', async () => {
    const staff = await prisma.businessUser.create({
      data: { businessId: tenant.businessId, username: `staff.${uniqueSuffix()}`, name: 'Staff Member', role: 'STAFF', passwordHash: await hashPassword(randomPassword()), mustChangePassword: false },
    });
    await setPermissions(staff.id, ['reports.view']).expect(404);
    await setPermissions('00000000-0000-7000-8000-000000000000', ['reports.view']).expect(404);
  });

  // Proves only the Super Admin may change permissions: business users (even Admins) and visitors are refused.
  it('lets only the Super Admin change permissions', async () => {
    const admin = await login(tenant, 'ADMIN');
    const all = rolePermissions('ADMIN').filter((p): p is Permission => p !== 'property.delete');
    const refused = await http().put(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}/permissions`).set(sessionHeaders(admin, true)).send({ permissions: all });
    expect([401, 403]).toContain(refused.status);
    await http().put(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}/permissions`).send({ permissions: all }).expect(401);
    // The Super Admin's user page shows the saved changes.
    const detail = (await http().get(`/api/v1/super-admin/users/${tenant.users.RECEPTIONIST.id}`).set(sessionHeaders(sa)).expect(200)).body as BusinessUserDetail;
    expect(detail).toMatchObject({ extraPermissions: ['reports.view'], removedPermissions: [] });
  });
});
