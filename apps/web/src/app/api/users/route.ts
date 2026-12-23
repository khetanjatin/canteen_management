import { NextResponse } from 'next/server';
import { CreateUserSchema, createUserAccount } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { getPublicSupabaseEnv } from '@/lib/env';
import { parseUserFilters, queryUsers } from '@/lib/master-data/users';

export async function GET(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/users');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const data = await queryUsers(auth.supabase, parseUserFilters(url.searchParams));
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load users' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/users');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = CreateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid user input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  try {
    const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseEnv();
    const created = await createUserAccount(
      {
        supabaseUrl,
        anonKey: supabaseAnonKey,
        accessToken: auth.accessToken,
      },
      parsed.data,
    );

    return NextResponse.json({ user: created.user }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create user' },
      { status: 400 },
    );
  }
}
