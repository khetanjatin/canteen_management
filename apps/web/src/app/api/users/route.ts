import { NextResponse } from 'next/server';
import {
  CreateUserSchema,
  assertCanGrantRole,
  createCanteenServiceClient,
  createUserAccount,
  toInternalEmail,
} from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { getOptionalServiceRoleKey, getPublicSupabaseEnv } from '@/lib/env';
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
    const serviceRoleKey = getOptionalServiceRoleKey();

    if (serviceRoleKey) {
      assertCanGrantRole(auth.profile.role, parsed.data.role);
      const adminClient = createCanteenServiceClient({ supabaseUrl, serviceRoleKey });
      const internalEmail = toInternalEmail(parsed.data.username);

      const { data: authData, error: authError } = await adminClient.auth.admin.createUser({
        email: internalEmail,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: { username: parsed.data.username, name: parsed.data.name },
      });

      if (authError || !authData.user) {
        const status = authError?.message?.toLowerCase().includes('already') ? 409 : 400;
        return NextResponse.json(
          { error: authError?.message ?? 'Failed to create auth user' },
          { status },
        );
      }

      const createdUserId = authData.user.id;
      const { data: profileData, error: profileError } = await adminClient
        .from('profiles')
        .insert({
          id: createdUserId,
          username: parsed.data.username,
          name: parsed.data.name,
          email: internalEmail,
          role: parsed.data.role,
          canteen_id: parsed.data.canteen_id ?? null,
          is_active: true,
        })
        .select('id, username, name, role, canteen_id, is_active')
        .single();

      if (profileError || !profileData) {
        await adminClient.auth.admin.deleteUser(createdUserId);
        const status = profileError?.code === '23505' ? 409 : 400;
        return NextResponse.json(
          { error: profileError?.message ?? 'Failed to create profile' },
          { status },
        );
      }

      return NextResponse.json({ user: profileData }, { status: 201 });
    }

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
