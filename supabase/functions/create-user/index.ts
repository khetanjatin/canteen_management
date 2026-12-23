import { z } from 'npm:zod@4';
import {
  ALLOWED_ROLE_GRANTS,
  PasswordSchema,
  UserRoleSchema,
  UsernameSchema,
  UuidSchema,
  corsHeaders,
  getClients,
  jsonResponse,
  requireCaller,
  toInternalEmail,
} from '../_shared/supabase.ts';

const CreateUserBodySchema = z.object({
  username: UsernameSchema,
  name: z.string().trim().min(1, 'Name is required').max(120),
  password: PasswordSchema,
  role: UserRoleSchema,
  canteen_id: UuidSchema.nullable().optional(),
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const { adminClient } = getClients();
    const callerResult = await requireCaller(req, adminClient, ['super_admin']);
    if ('response' in callerResult) {
      return callerResult.response;
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = CreateUserBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const { username, name, password, role, canteen_id } = parsed.data;

    // Never trust client-supplied role beyond what the authenticated caller's DB role permits
    if (!ALLOWED_ROLE_GRANTS[callerResult.profile.role].includes(role)) {
      return jsonResponse({ error: 'Caller is not allowed to grant this role' }, 403);
    }

    const internalEmail = toInternalEmail(username);

    const { data: authData, error: authError } = await adminClient.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      user_metadata: { username, name },
    });

    if (authError || !authData.user) {
      const status = authError?.message?.toLowerCase().includes('already') ? 409 : 400;
      return jsonResponse({ error: authError?.message ?? 'Failed to create auth user' }, status);
    }

    const createdUserId = authData.user.id;
    const { data: profileData, error: profileError } = await adminClient
      .from('profiles')
      .insert({
        id: createdUserId,
        username,
        name,
        email: internalEmail,
        role,
        canteen_id: canteen_id ?? null,
        is_active: true,
      })
      .select('id, username, name, role, canteen_id, is_active')
      .single();

    if (profileError || !profileData) {
      // Compensating rollback so auth.users and public.profiles stay atomic
      await adminClient.auth.admin.deleteUser(createdUserId);
      const status = profileError?.code === '23505' ? 409 : 400;
      return jsonResponse({ error: profileError?.message ?? 'Failed to create profile' }, status);
    }

    return jsonResponse({ user: profileData }, 201);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
