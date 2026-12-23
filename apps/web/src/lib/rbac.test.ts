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

  it('rejects manager accounts on web dashboard and API routes', () => {
    expect(evaluateRouteAccess('/', MANAGER)).toEqual({ action: 'redirect_unauthorized' });
    expect(evaluateRouteAccess('/settings', MANAGER)).toEqual({
      action: 'redirect_unauthorized',
    });
    expect(evaluateRouteAccess('/api/settings', MANAGER)).toEqual({
      action: 'forbidden',
      status: 403,
    });
  });

  it('allows admin on dashboard views and canteens/catalog, but forbids Settings and Users routes', () => {
    expect(evaluateRouteAccess('/', ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/canteens', ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/catalog', ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/sales', ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/settings', ADMIN)).toEqual({ action: 'redirect_unauthorized' });
    expect(evaluateRouteAccess('/users', ADMIN)).toEqual({ action: 'redirect_unauthorized' });
    expect(evaluateRouteAccess('/backups', ADMIN)).toEqual({ action: 'redirect_unauthorized' });
    expect(evaluateRouteAccess('/audit', ADMIN)).toEqual({ action: 'redirect_unauthorized' });
    expect(evaluateRouteAccess('/api/audit', ADMIN)).toEqual({
      action: 'forbidden',
      status: 403,
    });
    expect(evaluateRouteAccess('/api/settings', ADMIN)).toEqual({
      action: 'forbidden',
      status: 403,
    });
    expect(evaluateRouteAccess('/api/users', ADMIN)).toEqual({
      action: 'forbidden',
      status: 403,
    });
    expect(evaluateRouteAccess('/api/backups', ADMIN)).toEqual({
      action: 'forbidden',
      status: 403,
    });
    expect(evaluateRouteAccess('/api/backups/clear-all', ADMIN)).toEqual({
      action: 'forbidden',
      status: 403,
    });
    expect(evaluateRouteAccess('/api/settings/test-email', ADMIN)).toEqual({
      action: 'forbidden',
      status: 403,
    });
  });

  it('allows super_admin everywhere and hides Settings/Users/Backups from admin sidebar nav', () => {
    expect(evaluateRouteAccess('/settings', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/users', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/backups', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/api/settings', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/api/users', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/api/backups', SUPER_ADMIN)).toEqual({ action: 'allow' });
    expect(evaluateRouteAccess('/login', SUPER_ADMIN)).toEqual({ action: 'redirect_home' });

    const adminHrefs = getVisibleNavRoutes('admin').map((r) => r.href);
    const superAdminHrefs = getVisibleNavRoutes('super_admin').map((r) => r.href);
    expect(adminHrefs).not.toContain('/settings');
    expect(adminHrefs).not.toContain('/users');
    expect(adminHrefs).not.toContain('/backups');
    expect(adminHrefs).not.toContain('/audit');
    expect(adminHrefs).toContain('/canteens');
    expect(adminHrefs).toContain('/catalog');
    expect(superAdminHrefs).toContain('/settings');
    expect(superAdminHrefs).toContain('/users');
    expect(superAdminHrefs).toContain('/backups');
    expect(superAdminHrefs).toContain('/audit');
  });
});
