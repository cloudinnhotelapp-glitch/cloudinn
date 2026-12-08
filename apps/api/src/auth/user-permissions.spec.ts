// Unit tests for per-user permissions (owner request 2026-12-05): role defaults with added and removed permissions,
// role-locked permissions and Staff following the role, the stored differences, and the Super Admin's labelled list.
import {
  PERMISSIONS,
  PERMISSION_GROUPS,
  ROLE_LOCKED_PERMISSIONS,
  delegablePermissions,
  effectivePermissions,
  isConfigurablePermission,
  mergeDelegated,
  overridesFor,
  rolePermissions,
  type Permission,
} from '@hms/shared';

const none = { extraPermissions: [], removedPermissions: [] };

describe('per-user permissions', () => {
  it('follows the role when nothing is stored', () => {
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST', 'STAFF'] as const) expect(effectivePermissions(role, none)).toEqual(rolePermissions(role));
  });

  it('adds and removes permissions for one user', () => {
    const permissions = effectivePermissions('RECEPTIONIST', { extraPermissions: ['reports.view'], removedPermissions: ['guests.manage'] });
    expect(permissions).toContain('reports.view');
    expect(permissions).not.toContain('guests.manage');
    expect(permissions).toContain('dashboard.view');
  });

  it('ignores unknown names, role-locked permissions, and changes for Staff', () => {
    expect(effectivePermissions('MANAGER', { extraPermissions: ['everything', 'property.delete'], removedPermissions: ['attendance.self', 'nonsense'] })).toEqual(rolePermissions('MANAGER'));
    expect(effectivePermissions('ADMIN', { extraPermissions: ['attendance.self', 'housekeeping.self'], removedPermissions: [] })).toEqual(rolePermissions('ADMIN'));
    expect(effectivePermissions('STAFF', { extraPermissions: ['reports.view'], removedPermissions: ['housekeeping.self'] })).toEqual(rolePermissions('STAFF'));
  });

  it('stores only the differences from the role', () => {
    const chosen: Permission[] = [...rolePermissions('MANAGER').filter((p) => p !== 'salary.manage'), 'payouts.manage'];
    const stored = overridesFor('MANAGER', chosen);
    expect(stored).toEqual({ extraPermissions: ['payouts.manage'], removedPermissions: ['salary.manage'] });
    expect(effectivePermissions('MANAGER', stored)).toEqual(PERMISSIONS.filter((p) => chosen.includes(p)));
    // The role's own list stores nothing; role-locked permissions left out of the list stay with the role.
    expect(overridesFor('MANAGER', rolePermissions('MANAGER').filter((p) => p !== 'attendance.self'))).toEqual(none);
  });

  it('labels every configurable permission exactly once', () => {
    const listed = PERMISSION_GROUPS.flatMap((group) => group.permissions.map((entry) => entry.permission));
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(PERMISSIONS.filter(isConfigurablePermission).sort());
    for (const locked of ROLE_LOCKED_PERMISSIONS) expect(isConfigurablePermission(locked)).toBe(false);
  });

  // Business Admin (owner request 2026-12-05): an Admin changes only the configurable permissions the Admin holds.
  it('limits what an Admin can give or take away to what the Admin holds', () => {
    const admin = rolePermissions('ADMIN');
    const delegable = delegablePermissions(admin);
    expect(delegable).toContain('payouts.manage');
    expect(delegable).not.toContain('staffPermissions.manage');
    expect(delegable).not.toContain('property.delete');
    expect(delegablePermissions(admin.filter((p) => p !== 'reports.view'))).not.toContain('reports.view');

    // The Receptionist has Payouts from the Super Admin; an Admin without Reports or Payouts asks to give Reports and remove Payouts.
    const current: Permission[] = [...rolePermissions('RECEPTIONIST'), 'payouts.manage'];
    const limited = delegablePermissions(admin.filter((p) => p !== 'reports.view' && p !== 'payouts.manage'));
    const merged = mergeDelegated(current, [...rolePermissions('RECEPTIONIST').filter((p) => p !== 'guests.manage'), 'reports.view'], limited);
    expect(merged).toContain('payouts.manage');
    expect(merged).not.toContain('reports.view');
    expect(merged).not.toContain('guests.manage');
    // Role-locked permissions are never in reach, so they stay as they are.
    expect(mergeDelegated(current, [], limited)).toEqual(expect.arrayContaining(['attendance.self', 'payouts.manage']));
  });
});
