import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import type { Database } from '@gla-canteen/shared';
import { getPublicSupabaseEnv } from '@/lib/env';
import {
  buildLoginRedirectPath,
  getBasePath,
  sanitizeRedirectTarget,
  stripBasePath,
  withBasePath,
} from '@/lib/paths';
import { evaluateRouteAccess, type ActiveProfileIdentity } from '@/lib/rbac';

function copyCookies(source: NextResponse, target: NextResponse): void {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseEnv();
  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Always verify user and check actual role + active flag from public.profiles (never trust token presence alone)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: ActiveProfileIdentity | null = null;
  if (user) {
    const { data } = await supabase
      .from('profiles')
      .select('id, username, name, role, canteen_id, is_active')
      .eq('id', user.id)
      .single();

    if (data && data.is_active) {
      profile = {
        id: data.id,
        username: data.username,
        name: data.name,
        role: data.role,
        canteen_id: data.canteen_id,
        is_active: data.is_active,
      };
    }
  }

  const effectiveBasePath = request.nextUrl.basePath || getBasePath();
  const appPathname = stripBasePath(request.nextUrl.pathname, effectiveBasePath);
  const currentWithSearch = `${appPathname}${request.nextUrl.search}`;

  const decision = evaluateRouteAccess(appPathname, profile);

  switch (decision.action) {
    case 'allow':
      return response;

    case 'unauthorized': {
      const loginUrl = buildLoginRedirectPath(currentWithSearch, effectiveBasePath, true);
      const res = NextResponse.json({ error: 'Unauthorized', loginUrl }, { status: 401 });
      copyCookies(response, res);
      return res;
    }

    case 'forbidden': {
      const res = NextResponse.json(
        { error: 'Forbidden: insufficient role permissions' },
        { status: 403 },
      );
      copyCookies(response, res);
      return res;
    }

    case 'redirect_login': {
      const targetPath = buildLoginRedirectPath(currentWithSearch, effectiveBasePath, true);
      const res = NextResponse.redirect(new URL(targetPath, request.url));
      copyCookies(response, res);
      return res;
    }

    case 'redirect_home': {
      const nextTarget = sanitizeRedirectTarget(
        request.nextUrl.searchParams.get('next'),
        effectiveBasePath,
      );
      const res = NextResponse.redirect(
        new URL(withBasePath(nextTarget, effectiveBasePath), request.url),
      );
      copyCookies(response, res);
      return res;
    }

    case 'redirect_unauthorized': {
      const res = NextResponse.redirect(
        new URL(withBasePath('/unauthorized', effectiveBasePath), request.url),
      );
      copyCookies(response, res);
      return res;
    }
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
