import { describe, expect, it } from 'vitest';
import { evaluateRouteAccess, getVisibleNavRoutes, type ActiveProfileIdentity } from './rbac';

const SUPER_ADMIN: ActiveProfileIdentity = {
  id: '00000000-0000-0000-0000-000000000001',
  username: 'owner',
  name: 'Owner',
  role: 'super_admin',
  canteen_id: null,
  is_active: true,
};

const ADMIN: ActiveProfileIdentity = {
  id: '00000000-0000-0000-0000-000000000002',
  username: 'reviewer',
  name: 'Reviewer',
  role: 'admin',
  canteen_id: null,
  is_active: true,
};

const MANAGER: ActiveProfileIdentity = {
  id: '00000000-0000-0000-0000-000000000003',
  username: 'mgr',
  name: 'Manager',
  role: 'manager',
  canteen_id: '10000000-0000-0000-0000-000000000002',
  is_active: true,
};

const INACTIVE_SUPER_ADMIN: ActiveProfileIdentity = {
  ...SUPER_ADMIN,
  is_active: false,
};

describe('RBAC profile-based route gating', () => {
  it('blocks unauthenticated and inactive profiles even when auth token might exist', () => {
    expect(evaluateRouteAccess('/', null)).toEqual({ action: 'redirect_login' });
    expect(evaluateRouteAccess('/settings', INACTIVE_SUPER_ADMIN)).toEqual({
      action: 'redirect_login',
    });
    expect(evaluateRouteAccess('/api/settings', null)).toEqual({
      action: 'unauthorized',
      status: 401,
    });
    expect(evaluateRouteAccess('/api/settings', INACTIVE_SUPER_ADMIN)).toEqual({
      action: 'unauthorized',
      status: 401,
    });
  });

  it('rejects manager and admin accounts on web dashboard and API routes', () => {
    for (const nonSuperAdmin of [MANAGER, ADMIN]) {
      expect(evaluateRouteAccess('/', nonSuperAdmin)).toEqual({
        action: 'redirect_unauthorized',
      });
      expect(evaluateRouteAccess('/canteens', nonSuperAdmin)).toEqual({
        action: 'redirect_unauthorized',
      });
      expect(evaluateRouteAccess('/sales', nonSuperAdmin)).toEqual({
        action: 'redirect_unauthorized',
      });
      expect(evaluateRouteAccess('/settings', nonSuperAdmin)).toEqual({
        action: 'redirect_unauthorized',
      });
      expect(evaluateRouteAccess('/users', nonSuperAdmin)).toEqual({
        action: 'redirect_unauthorized',
      });
      expect(evaluateRouteAccess('/login', nonSuperAdmin)).toEqual({
        action: 'redirect_unauthorized',
      });
      expect(evaluateRouteAccess('/api/sales', nonSuperAdmin)).toEqual({
        action: 'forbidden',
        status: 403,
      });
      expect(evaluateRouteAccess('/api/settings', nonSuperAdmin)).toEqual({
        action: 'forbidden',
        status: 403,
      });
      expect(evaluateRouteAccess('/api/users', nonSuperAdmin)).toEqual({
        action: 'forbidden',
        status: 403,
      });
      expect(evaluateRouteAccess('/api/backups', nonSuperAdmin)).toEqual({
        action: 'forbidden',
        status: 403,
      });
      expect(getVisibleNavRoutes(nonSuperAdmin.role)).toEqual([]);
    }
  });

  it('allows super_admin everywhere and shows full web nav routes', () => {
    expect(evaluateRouteAccess('/', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/settings', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/users', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/backups', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/api/settings', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/api/users', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/api/backups', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/login', SUPER_ADMIN)).toEqual({ action: 'redirect_home' });

    const superAdminHrefs = getVisibleNavRoutes('super_admin').map((r) => r.href);
    expect(superAdminHrefs).toContain('/canteens');
    expect(superAdminHrefs).toContain('/catalog');
    expect(superAdminHrefs).toContain('/settings');
    expect(superAdminHrefs).toContain('/users');
    expect(superAdminHrefs).toContain('/backups');
    expect(superAdminHrefs).toContain('/audit');
  });
});
