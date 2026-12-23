import { z } from 'npm:zod@4';
import {
  PasswordSchema,
  corsHeaders,
  getClients,
  jsonResponse,
  requireCaller,
} from '../_shared/supabase.ts';

const ChangePasswordBodySchema = z
  .object({
    current_password: z.string().min(1, 'Current password is required').max(128),
    new_password: PasswordSchema,
  })
  .refine((data) => data.current_password !== data.new_password, {
    message: 'New password must differ from current password',
    path: ['new_password'],
  });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const { adminClient, anonClient } = getClients();
    const callerResult = await requireCaller(req, adminClient);
    if ('response' in callerResult) {
      return callerResult.response;
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = ChangePasswordBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const { current_password, new_password } = parsed.data;
    const { profile } = callerResult;

    const { error: verifyError } = await anonClient.auth.signInWithPassword({
      email: profile.email,
      password: current_password,
    });

    if (verifyError) {
      return jsonResponse({ error: 'Current password is incorrect' }, 401);
    }

    const { error: updateError } = await adminClient.auth.admin.updateUserById(profile.id, {
      password: new_password,
    });

    if (updateError) {
      return jsonResponse({ error: updateError.message }, 400);
    }

    await adminClient.from('audit_log').insert({
      table_name: 'profiles',
      row_id: profile.id,
      action: 'PASSWORD_CHANGE',
      actor: profile.id,
    });

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
