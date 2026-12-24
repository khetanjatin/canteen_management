import { cache } from 'react';
import { getActiveProfileByIdPg, getPgPool } from '@gla-canteen/db';
import type { UserRole } from '@gla-canteen/shared';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import {
  createServerDbClient,
  getServerSessionIdentity,
  type ServerDbClient,
} from '@/lib/db/server';
import { getDatabaseUrl } from '@/lib/env';
import { buildLoginRedirectPath, getBasePath, withBasePath } from '@/lib/paths';
import { WEB_PORTAL_ROLES, type ActiveProfileIdentity } from '@/lib/rbac';

export async function fetchActiveProfileForUserId(
  userId: string,
): Promise<ActiveProfileIdentity | null> {
  const pool = getPgPool(getDatabaseUrl());
  return getActiveProfileByIdPg(pool, userId);
}

/**
 * Deduplicated per-request server profile lookup using React cache().
 * Paired with AuthProvider in (dashboard)/layout.tsx so client navigations
 * do not refetch profiles.
 */
export const getCachedSessionProfile = cache(async (): Promise<ActiveProfileIdentity | null> => {
  const identity = await getServerSessionIdentity();
  if (!identity) {
    return null;
  }
  return fetchActiveProfileForUserId(identity.userId);
});

export async function requireSessionProfile(
  allowedRoles: readonly UserRole[] = WEB_PORTAL_ROLES,
  currentPath: string = '/',
): Promise<ActiveProfileIdentity> {
  const profile = await getCachedSessionProfile();
  if (!profile) {
    redirect(buildLoginRedirectPath(currentPath, getBasePath(), false));
  }
  if (!allowedRoles.includes(profile.role)) {
    redirect('/unauthorized');
  }
  return profile;
}

export type ApiRoleResult =
  | {
      ok: true;
      db: ServerDbClient;
      profile: ActiveProfileIdentity;
      accessToken: string;
    }
  | {
      ok: false;
      response: NextResponse;
    };

export async function requireApiRole(
  allowedRoles: readonly UserRole[] = WEB_PORTAL_ROLES,
  returnToPath: string = '/',
): Promise<ApiRoleResult> {
  const identity = await getServerSessionIdentity();
  const profile = identity ? await fetchActiveProfileForUserId(identity.userId) : null;
  const loginUrl = buildLoginRedirectPath(returnToPath, getBasePath(), true);

  if (!identity || !profile) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: 'Unauthorized',
          loginUrl,
        },
        { status: 401 },
      ),
    };
  }

  if (!allowedRoles.includes(profile.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: 'Forbidden: insufficient role permissions',
          unauthorizedUrl: withBasePath('/unauthorized', getBasePath()),
        },
        { status: 403 },
      ),
    };
  }

  const db = await createServerDbClient(profile.id);
  return {
    ok: true,
    db,
    profile,
    accessToken: identity.accessToken,
  };
}
