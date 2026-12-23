import { z } from 'npm:zod@4';
import {
  PasswordSchema,
  UuidSchema,
  corsHeaders,
  getClients,
  jsonResponse,
  requireCaller,
} from '../_shared/supabase.ts';

const AdminResetPasswordBodySchema = z.object({
  target_user_id: UuidSchema,
  new_password: PasswordSchema,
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
    const parsed = AdminResetPasswordBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const { target_user_id, new_password } = parsed.data;

    const { data: targetProfile, error: targetError } = await adminClient
      .from('profiles')
      .select('id')
      .eq('id', target_user_id)
      .single();

    if (targetError || !targetProfile) {
      return jsonResponse({ error: 'Target user not found' }, 404);
    }

    const { error: updateError } = await adminClient.auth.admin.updateUserById(target_user_id, {
      password: new_password,
    });

    if (updateError) {
      return jsonResponse({ error: updateError.message }, 400);
    }

    await adminClient.from('audit_log').insert({
      table_name: 'profiles',
      row_id: target_user_id,
      action: 'ADMIN_PASSWORD_RESET',
      actor: callerResult.profile.id,
    });

    return jsonResponse({ ok: true, user_id: target_user_id });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
