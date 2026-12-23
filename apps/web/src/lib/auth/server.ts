import { cache } from 'react';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import type { UserRole } from '@gla-canteen/shared';
import type { ActiveProfileIdentity } from '@/lib/rbac';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { buildLoginRedirectPath, getBasePath, withBasePath } from '@/lib/paths';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function fetchActiveProfile(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
): Promise<ActiveProfileIdentity | null> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, username, name, role, canteen_id, is_active')
    .eq('id', user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    return null;
  }

  return {
    id: profile.id,
    username: profile.username,
    name: profile.name,
    role: profile.role,
    canteen_id: profile.canteen_id,
    is_active: profile.is_active,
  };
}

/**
 * Deduplicated per-request server profile lookup using React cache().
 * Paired with AuthProvider in (dashboard)/layout.tsx so client navigations
 * do not refetch profiles.
 */
export const getCachedSessionProfile = cache(async (): Promise<ActiveProfileIdentity | null> => {
  const supabase = await createSupabaseServerClient();
  return fetchActiveProfile(supabase);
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
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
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
  const supabase = await createSupabaseServerClient();
  const profile = await fetchActiveProfile(supabase);
  const loginUrl = buildLoginRedirectPath(returnToPath, getBasePath(), true);

  if (!profile) {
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

  const {
    data: { session },
  } = await supabase.auth.getSession();

  return {
    ok: true,
    supabase,
    profile,
    accessToken: session?.access_token ?? '',
  };
}
