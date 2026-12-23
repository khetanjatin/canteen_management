import type { UserRole } from '@gla-canteen/shared';

export type MobileAuthStatus = 'loading' | 'unauthenticated' | 'authenticated';

export type MobileTargetHref =
  '/(auth)/login' | '/(manager)' | '/(admin)' | '/unauthorized' | '/design-preview';

export function getHomeHrefForRole(role: UserRole): '/(manager)' | '/(admin)' {
  return role === 'manager' ? '/(manager)' : '/(admin)';
}

/**
 * Pure Expo Router segment guard resolving whether a redirect is required
 * based on authentication state, user role, and current URL segments.
 */
export function resolveMobileRedirect(params: {
  status: MobileAuthStatus;
  role: UserRole | null;
  segments: readonly string[];
}): MobileTargetHref | null {
  const { status, role, segments } = params;
  if (status === 'loading') {
    return null;
  }

  const topSegment = segments[0] ?? '';
  if (topSegment === 'design-preview') {
    return null;
  }
  const inAuthGroup = topSegment === '(auth)';
  const inManagerGroup = topSegment === '(manager)';
  const inAdminGroup = topSegment === '(admin)';
  const inSelfService = topSegment === 'my-attendance' || topSegment === 'my-payslips';
  const inUnauthorized = topSegment === 'unauthorized';

  if (status === 'unauthenticated' || !role) {
    return inAuthGroup ? null : '/(auth)/login';
  }

  if (inSelfService) {
    return null;
  }

  if (role === 'manager') {
    if (inManagerGroup) return null;
    return '/(manager)';
  }

  if (role === 'admin' || role === 'super_admin') {
    if (inAdminGroup) return null;
    return '/(admin)';
  }

  return inUnauthorized ? null : '/unauthorized';
}
