import { NextResponse } from 'next/server';
import { LoginWithUsernameSchema, loginWithUsername } from '@gla-canteen/shared';
import { getPublicSupabaseEnv } from '@/lib/env';
import { getBasePath, sanitizeRedirectTarget, withBasePath } from '@/lib/paths';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';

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
    const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseEnv();
    const result = await loginWithUsername(
      {
        supabaseUrl,
        anonKey: supabaseAnonKey,
      },
      parsed.data,
    );

    if (!WEB_PORTAL_ROLES.includes(result.user.role)) {
      return NextResponse.json(
        { error: 'Only super_admin accounts can sign in to the web portal.' },
        { status: 403 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const { error: sessionError } = await supabase.auth.setSession({
      access_token: result.session.access_token,
      refresh_token: result.session.refresh_token,
    });

    if (sessionError) {
      return NextResponse.json(
        { error: 'Unable to persist authenticated session.' },
        { status: 500 },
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

    return NextResponse.json({
      user: result.user,
      redirectTo: withBasePath(safeNext, getBasePath()),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid username or password';
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
