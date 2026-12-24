import { getPgPool, loginWithUsernamePg } from '@gla-canteen/db';
import { LoginWithUsernameSchema } from '@gla-canteen/shared';
import { NextResponse } from 'next/server';
import { buildSessionCookieEntries } from '@/lib/auth/session';
import { getAuthJwtSecret, getDatabaseUrl } from '@/lib/env';
import { getBasePath, sanitizeRedirectTarget, withBasePath } from '@/lib/paths';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const rawBody = await request.json().catch(() => null);
  const parsed = LoginWithUsernameSchema.safeParse(rawBody);

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Please enter a valid username and password.' },
      { status: 400 },
    );
  }

  try {
    const pool = getPgPool(getDatabaseUrl());
    const secret = getAuthJwtSecret();
    const result = await loginWithUsernamePg(pool, secret, parsed.data);

    if (!WEB_PORTAL_ROLES.includes(result.user.role)) {
      return NextResponse.json(
        { error: 'Only super_admin accounts can sign in to the web portal.' },
        { status: 403 },
      );
    }

    const rawNext =
      rawBody &&
      typeof rawBody === 'object' &&
      'next' in rawBody &&
      typeof rawBody.next === 'string'
        ? rawBody.next
        : '/';
    const safeNext = sanitizeRedirectTarget(rawNext, getBasePath());

    const response = NextResponse.json({
      user: result.user,
      redirectTo: withBasePath(safeNext, getBasePath()),
    });

    for (const cookie of buildSessionCookieEntries(result.session)) {
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid username or password';
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
