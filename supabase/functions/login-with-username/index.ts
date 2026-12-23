import { z } from 'npm:zod@4';
import { UsernameSchema, corsHeaders, getClients, jsonResponse } from '../_shared/supabase.ts';

const LoginBodySchema = z.object({
  username: UsernameSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const rawBody = await req.json().catch(() => null);
    const parsed = LoginBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid username or password' }, 400);
    }

    const { username, password } = parsed.data;
    const { adminClient, anonClient } = getClients();

    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select('id, username, name, email, role, canteen_id, is_active')
      .eq('username', username)
      .single();

    if (profileError || !profile || !profile.is_active) {
      return jsonResponse({ error: 'Invalid username or password' }, 401);
    }

    const { data: authData, error: signInError } = await anonClient.auth.signInWithPassword({
      email: profile.email,
      password,
    });

    if (signInError || !authData.session) {
      return jsonResponse({ error: 'Invalid username or password' }, 401);
    }

    // Never expose the synthetic internal email to clients
    return jsonResponse({
      session: {
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
        expires_in: authData.session.expires_in,
        expires_at: authData.session.expires_at,
        token_type: authData.session.token_type,
      },
      user: {
        id: profile.id,
        username: profile.username,
        name: profile.name,
        role: profile.role,
        canteen_id: profile.canteen_id,
      },
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
