import {
  getActiveProfileByIdPg,
  getPgPool,
  refreshSessionPg,
  verifyAuthToken,
} from '@gla-canteen/db';
import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  buildSessionCookieEntries,
} from '@/lib/auth/session';
import { getAuthJwtSecret, getDatabaseUrl } from '@/lib/env';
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
  const effectiveBasePath = request.nextUrl.basePath || getBasePath();
  const appPathname = stripBasePath(request.nextUrl.pathname, effectiveBasePath);
  const currentWithSearch = `${appPathname}${request.nextUrl.search}`;

  // Mobile API endpoints authenticate via Bearer JWT inside their own route handlers.
  if (appPathname === '/api/mobile' || appPathname.startsWith('/api/mobile/')) {
    return NextResponse.next();
  }

  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value ?? '';
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value ?? '';
  const secret = getAuthJwtSecret();

  let profile: ActiveProfileIdentity | null = null;
  const pool = getPgPool(getDatabaseUrl());

  if (accessToken) {
    const claims = verifyAuthToken(accessToken, secret, 'access');
    if (claims) {
      profile = await getActiveProfileByIdPg(pool, claims.sub);
    }
  }

  if (!profile && refreshToken) {
    const refreshed = await refreshSessionPg(pool, secret, refreshToken);
    if (refreshed) {
      for (const cookie of buildSessionCookieEntries(refreshed.session)) {
        response.cookies.set(cookie.name, cookie.value, cookie.options);
      }
      profile = {
        ...refreshed.user,
        is_active: true,
      };
    }
  }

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
