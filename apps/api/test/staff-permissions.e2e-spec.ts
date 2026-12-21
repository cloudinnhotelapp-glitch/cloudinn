// Integration tests for the business Admin's Staff Permissions (owner request 2026-12-05: "Business admin also set
// permissions for their each staffs"): the Admin lists the active location's Managers and Receptionists and sets one user's
// permissions; the change applies at the user's next request; the Admin can give or take away only permissions the Admin
// holds (others stay as the Super Admin left them); Admins, Staff, the Admin's own account, other locations and other
// businesses are out of reach; only the Admin role may use it; changes are audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, rolePermissions, withBusinessFeatures, type BusinessSessionInfo, type StaffPermissionsList, type StaffPermissionsUser } from '@hms/shared';
import { hashPassword } from '../src/auth/password/argon2id.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, createTenant, randomPassword, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Staff Permissions for the business Admin (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;
  let tenant: TestTenant;
  let other: TestTenant;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const superAdmin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: superAdmin.email, password: superAdmin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
    tenant = await createTenant(prisma);
    other = await createTenant(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  // Signs a business user in, opens their only location, and returns the session.
  async function login(of: TestTenant, role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST'): Promise<SessionCookies> {
    const user = of.users[role];
    const response = await http().post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200);
    return session;
  }
  const me = async (session: SessionCookies) => ((await http().get('/api/v1/auth/me').set(sessionHeaders(session)).expect(200)).body as BusinessSessionInfo).user.permissions;
  const list = async (session: SessionCookies) => (await http().get('/api/v1/staff-permissions').set(sessionHeaders(session)).expect(200)).body as StaffPermissionsList;
  const put = (session: SessionCookies, userId: string, permissions: string[]) => http().put(`/api/v1/staff-permissions/${userId}`).set(sessionHeaders(session, true)).send({ permissions });
  const configurableDefaults = (role: 'MANAGER' | 'RECEPTIONIST') => rolePermissions(role).filter((p) => p !== 'attendance.self');

  // Proves the list holds the location's Managers and Receptionists only, and the Admin may change what the Admin holds.
  it('lists the Managers and Receptionists, not the Admin or Staff', async () => {
    await prisma.businessUser.create({
      data: { businessId: tenant.businessId, username: `staff.${uniqueSuffix()}`, name: 'Staff Member', role: 'STAFF', passwordHash: await hashPassword(randomPassword()), mustChangePassword: false },
    });
    const admin = await login(tenant, 'ADMIN');
    const body = await list(admin);
    expect(body.users.map((user) => user.id).sort()).toEqual([tenant.users.MANAGER.id, tenant.users.RECEPTIONIST.id].sort());
    expect(body.users.find((user) => user.id === tenant.users.RECEPTIONIST.id)).toMatchObject({ role: 'RECEPTIONIST', status: 'ACTIVE', extraPermissions: [], removedPermissions: [] });
    expect(body.editable).toContain('reports.view');
    // Role-locked permissions are never editable, even though the Admin holds some of them.
    for (const locked of ['property.delete', 'attendance.self', 'housekeeping.self', 'staffPermissions.manage']) expect(body.editable).not.toContain(locked);
  });

  // Proves the Admin's change applies to the Receptionist's next request, is audited, and can be undone.
  it('sets a Receptionist’s permissions, applied at once', async () => {
    const admin = await login(tenant, 'ADMIN');
    const receptionist = await login(tenant, 'RECEPTIONIST');
    await http().get('/api/v1/reports/summary').set(sessionHeaders(receptionist)).expect(403);

    const chosen = [...configurableDefaults('RECEPTIONIST').filter((p) => p !== 'guests.manage'), 'reports.view'];
    const saved = (await put(admin, tenant.users.RECEPTIONIST.id, chosen).expect(200)).body as StaffPermissionsUser;
    expect(saved).toMatchObject({ extraPermissions: ['reports.view'], removedPermissions: ['guests.manage'] });
    await http().get('/api/v1/reports/summary').set(sessionHeaders(receptionist)).expect(200);
    await http().get('/api/v1/guests').set(sessionHeaders(receptionist)).expect(403);
    expect(await me(receptionist)).toContain('attendance.self');

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'business_user.permissions_changed', entityId: tenant.users.RECEPTIONIST.id }, orderBy: { createdAt: 'desc' } });
    expect(audit).toMatchObject({ actorType: 'BUSINESS_USER', businessUserId: tenant.users.ADMIN.id, businessId: tenant.businessId, locationId: tenant.locations[0]!.id });
    expect(audit.metadata).toMatchObject({ granted: ['reports.view'], revoked: ['guests.manage'] });

    // Back to the role's defaults.
    const reset = (await put(admin, tenant.users.RECEPTIONIST.id, configurableDefaults('RECEPTIONIST')).expect(200)).body as StaffPermissionsUser;
    expect(reset).toMatchObject({ extraPermissions: [], removedPermissions: [] });
    // The defaults, less the new features the Super Admin has not allowed for this business (the AI Assistant).
    const defaults = withBusinessFeatures(rolePermissions('RECEPTIONIST'), [], []);
    expect(defaults).not.toContain('assistant.use');
    expect(await me(receptionist)).toEqual(defaults);
  });

  // Proves the Admin cannot hand out a permission the Admin lacks, nor undo one the Super Admin gave beyond the Admin's own.
  it('limits the Admin to permissions the Admin holds', async () => {
    const admin = await login(tenant, 'ADMIN');
    const managerId = tenant.users.MANAGER.id;
    // The Super Admin takes Reports away from the Admin and gives the Manager Payouts.
    await http().put(`/api/v1/super-admin/users/${tenant.users.ADMIN.id}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: rolePermissions('ADMIN').filter((p) => p !== 'property.delete' && p !== 'staffPermissions.manage' && p !== 'reports.view') }).expect(200);
    await http().put(`/api/v1/super-admin/users/${managerId}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: [...configurableDefaults('MANAGER'), 'payouts.manage'] }).expect(200);
    expect((await list(admin)).editable).not.toContain('reports.view');

    // The Admin sends a list without Reports and without Payouts, and without Cleaners: only Cleaners and Payouts are in the
    // Admin's reach, so Reports stays as the role gives it.
    const sent = configurableDefaults('MANAGER').filter((p) => p !== 'reports.view' && p !== 'cleaners.manage');
    const saved = (await put(admin, managerId, sent).expect(200)).body as StaffPermissionsUser;
    expect(saved).toMatchObject({ extraPermissions: [], removedPermissions: ['cleaners.manage'] });
    const manager = await login(tenant, 'MANAGER');
    expect(await me(manager)).toContain('reports.view');
    expect(await me(manager)).not.toContain('payouts.manage');

    // Giving Reports to the Receptionist does nothing while the Admin lacks it.
    const receptionist = (await put(admin, tenant.users.RECEPTIONIST.id, [...configurableDefaults('RECEPTIONIST'), 'reports.view']).expect(200)).body as StaffPermissionsUser;
    expect(receptionist.extraPermissions).not.toContain('reports.view');

    // Restore the Admin and the Manager.
    await http().put(`/api/v1/super-admin/users/${tenant.users.ADMIN.id}/permissions`).set(sessionHeaders(sa, true))
      .send({ permissions: rolePermissions('ADMIN').filter((p) => p !== 'property.delete' && p !== 'staffPermissions.manage') }).expect(200);
    await http().put(`/api/v1/super-admin/users/${managerId}/permissions`).set(sessionHeaders(sa, true)).send({ permissions: configurableDefaults('MANAGER') }).expect(200);
  });

  // Proves Admins (including the Admin's own account), Staff, other businesses, and other locations are out of reach.
  it('refuses users outside the Admin’s reach', async () => {
    const admin = await login(tenant, 'ADMIN');
    const staff = await prisma.businessUser.create({
      data: { businessId: tenant.businessId, username: `staff.${uniqueSuffix()}`, name: 'Staff Two', role: 'STAFF', passwordHash: await hashPassword(randomPassword()), mustChangePassword: false },
    });
    const secondAdmin = await prisma.businessUser.create({
      data: { businessId: tenant.businessId, email: `admin2.${uniqueSuffix()}@example.test`, name: 'Second Admin', role: 'ADMIN', passwordHash: await hashPassword(randomPassword()), mustChangePassword: false, locationAssignments: { create: { locationId: tenant.locations[0]!.id } } },
    });
    for (const id of [tenant.users.ADMIN.id, secondAdmin.id, staff.id, other.users.RECEPTIONIST.id, '00000000-0000-7000-8000-000000000000']) {
      await put(admin, id, ['reports.view']).expect(404);
    }
    // A Manager at another location of the business is not listed or changeable from this location.
    const twoSites = await createTenant(prisma, { locationCount: 2, assignments: { ADMIN: [0], RECEPTIONIST: [0], MANAGER: [1] } });
    const siteAdmin = await login(twoSites, 'ADMIN');
    expect((await list(siteAdmin)).users.map((user) => user.id)).toEqual([twoSites.users.RECEPTIONIST.id]);
    await put(siteAdmin, twoSites.users.MANAGER.id, ['reports.view']).expect(404);
    for (const id of [secondAdmin.id, staff.id]) {
      const row = await prisma.businessUser.findUniqueOrThrow({ where: { id } });
      expect([row.extraPermissions, row.removedPermissions]).toEqual([[], []]);
    }
  });

  // Proves only Admins may use Staff Permissions, and unknown permissions are refused.
  it('lets only the Admin use it, with known permissions', async () => {
    const manager = await login(tenant, 'MANAGER');
    const receptionist = await login(tenant, 'RECEPTIONIST');
    await http().get('/api/v1/staff-permissions').set(sessionHeaders(manager)).expect(403);
    await put(manager, tenant.users.RECEPTIONIST.id, ['reports.view']).expect(403);
    await put(receptionist, tenant.users.RECEPTIONIST.id, ['reports.view']).expect(403);
    await http().get('/api/v1/staff-permissions').expect(401);
    const admin = await login(tenant, 'ADMIN');
    for (const bad of ['everything', 'staffPermissions.manage', 'attendance.self']) await put(admin, tenant.users.RECEPTIONIST.id, [bad]).expect(400);
    // The Super Admin cannot give "staffPermissions.manage" to a Manager either (it stays with the Admin role).
    await http().put(`/api/v1/super-admin/users/${tenant.users.MANAGER.id}/permissions`).set(sessionHeaders(sa, true)).send({ permissions: ['staffPermissions.manage'] }).expect(400);
  });
});
