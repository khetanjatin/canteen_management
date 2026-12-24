import type { UserRole } from '@gla-canteen/shared';

export interface ActiveProfileIdentity {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  canteen_id: string | null;
  is_active: boolean;
}

export type NavIconKey =
  | 'overview'
  | 'canteens'
  | 'catalog'
  | 'users'
  | 'sales'
  | 'supplies'
  | 'stock'
  | 'staff'
  | 'payroll'
  | 'performance'
  | 'alerts'
  | 'audit'
  | 'backups'
  | 'settings'
  | 'account';

export type NavGroup = 'Overview' | 'Operations' | 'People' | 'Finance' | 'System';

export interface NavRouteItem {
  href: string;
  label: string;
  icon: NavIconKey;
  group: NavGroup;
  allowedRoles: readonly UserRole[];
  summary: string;
}

export const NAV_GROUP_ORDER: readonly NavGroup[] = [
  'Overview',
  'Operations',
  'People',
  'Finance',
  'System',
];

export const WEB_PORTAL_ROLES: readonly UserRole[] = ['super_admin'];

export const NAV_ROUTES: readonly NavRouteItem[] = [
  {
    href: '/',
    label: 'Overview',
    icon: 'overview',
    group: 'Overview',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Cross-canteen operational snapshot and role workspace.',
  },
  {
    href: '/canteens',
    label: 'Canteens',
    icon: 'canteens',
    group: 'Operations',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Main & sub canteens, stock tracking mode, lock controls, and lock history.',
  },
  {
    href: '/catalog',
    label: 'Catalog',
    icon: 'catalog',
    group: 'Operations',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Items (with Hindi names), standard/meter categories, and units.',
  },
  {
    href: '/users',
    label: 'Users',
    icon: 'users',
    group: 'System',
    allowedRoles: ['super_admin'],
    summary: 'Create accounts, assign roles/canteens, activate/deactivate, and reset passwords.',
  },
  {
    href: '/sales',
    label: 'Sales & Verification',
    icon: 'sales',
    group: 'Finance',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Daily canteen sales, split payments, and lock verification.',
  },
  {
    href: '/supplies',
    label: 'Supplies',
    icon: 'supplies',
    group: 'Operations',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Inbound/outbound canteen supplies, corrections, and monthly item drill-down.',
  },
  {
    href: '/stock',
    label: 'Stock Ledger',
    icon: 'stock',
    group: 'Operations',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Current stock balances, daily history, and manual adjustments.',
  },
  {
    href: '/staff',
    label: 'Staff & Attendance',
    icon: 'staff',
    group: 'People',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Rosters, shifts, leave balances, and attendance logs.',
  },
  {
    href: '/payroll',
    label: 'Payroll & Statutory',
    icon: 'payroll',
    group: 'Finance',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Monthly runs, payslips, advances, and PF/ESI rules.',
  },
  {
    href: '/performance',
    label: 'Performance',
    icon: 'performance',
    group: 'People',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Staff scorecards, rankings, absence heatmaps, cost vs sales, and productivity.',
  },
  {
    href: '/alerts',
    label: 'Alerts & Rules',
    icon: 'alerts',
    group: 'People',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Operational alert center, snooze/resolution workflow, and threshold rules.',
  },
  {
    href: '/audit',
    label: 'Audit Log',
    icon: 'audit',
    group: 'System',
    allowedRoles: ['super_admin'],
    summary: 'Inspect table, actor, and date-filtered audit history with old/new diffs.',
  },
  {
    href: '/backups',
    label: 'Backups & Data',
    icon: 'backups',
    group: 'System',
    allowedRoles: ['super_admin'],
    summary: 'Backup runs, storage downloads, 3-step restore, purge, stats, and recipients.',
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: 'settings',
    group: 'System',
    allowedRoles: ['super_admin'],
    summary: 'System configuration, SMTP secrets, thresholds, and settings audit.',
  },
  {
    href: '/account',
    label: 'Account',
    icon: 'account',
    group: 'System',
    allowedRoles: WEB_PORTAL_ROLES,
    summary: 'Profile details and password management.',
  },
];

const PUBLIC_PATHS = [
  '/login',
  '/design-preview',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/mobile',
];

const SUPER_ADMIN_ONLY_PREFIXES = [
  '/settings',
  '/api/settings',
  '/users',
  '/api/users',
  '/backups',
  '/api/backups',
  '/api/alerts/rules',
  '/audit',
  '/api/audit',
];

export function getAllowedRolesForPath(
  appPathname: string,
): readonly UserRole[] | 'public' | 'any_auth' {
  if (PUBLIC_PATHS.some((p) => appPathname === p || appPathname.startsWith(`${p}/`))) {
    return 'public';
  }

  if (appPathname === '/unauthorized' || appPathname.startsWith('/api/auth/')) {
    return 'any_auth';
  }

  if (
    SUPER_ADMIN_ONLY_PREFIXES.some(
      (prefix) => appPathname === prefix || appPathname.startsWith(`${prefix}/`),
    )
  ) {
    return ['super_admin'];
  }

  return WEB_PORTAL_ROLES;
}

export function canAccessPath(role: UserRole | null | undefined, appPathname: string): boolean {
  const requirement = getAllowedRolesForPath(appPathname);
  if (requirement === 'public') {
    return true;
  }
  if (!role) {
    return false;
  }
  if (requirement === 'any_auth') {
    return true;
  }
  return requirement.includes(role);
}

export type RouteAccessDecision =
  | { action: 'allow' }
  | { action: 'redirect_home' }
  | { action: 'redirect_login' }
  | { action: 'unauthorized'; status: 401 }
  | { action: 'forbidden'; status: 403 }
  | { action: 'redirect_unauthorized' };

export function evaluateRouteAccess(
  appPathname: string,
  profile: ActiveProfileIdentity | null,
): RouteAccessDecision {
  const isApi = appPathname.startsWith('/api/');
  const isActiveUser = Boolean(profile && profile.is_active);
  const requirement = getAllowedRolesForPath(appPathname);

  if (appPathname === '/login') {
    if (isActiveUser && profile) {
      return WEB_PORTAL_ROLES.includes(profile.role)
        ? { action: 'redirect_home' }
        : { action: 'redirect_unauthorized' };
    }
    return { action: 'allow' };
  }

  if (requirement === 'public') {
    return { action: 'allow' };
  }

  if (!isActiveUser || !profile) {
    return isApi ? { action: 'unauthorized', status: 401 } : { action: 'redirect_login' };
  }

  if (requirement === 'any_auth' || requirement.includes(profile.role)) {
    return { action: 'allow' };
  }

  return isApi ? { action: 'forbidden', status: 403 } : { action: 'redirect_unauthorized' };
}

export function getVisibleNavRoutes(role: UserRole): readonly NavRouteItem[] {
  return NAV_ROUTES.filter((item) => item.allowedRoles.includes(role));
}
