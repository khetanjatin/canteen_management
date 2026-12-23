import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@4';

export type UserRole = 'manager' | 'admin' | 'super_admin';

export interface CallerProfile {
  id: string;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  canteen_id: string | null;
  is_active: boolean;
}

export const INTERNAL_EMAIL_DOMAIN = 'users.glacanteen.local';

export const UsernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be at most 32 characters')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, ., _, and -')
  .transform((value) => value.toLowerCase());

export const PasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

export const UserRoleSchema = z.enum(['manager', 'admin', 'super_admin']);

export const UuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Invalid UUID');

export const ALLOWED_ROLE_GRANTS: Record<UserRole, readonly UserRole[]> = {
  manager: [],
  admin: [],
  super_admin: ['manager', 'admin', 'super_admin'],
};

export function toInternalEmail(username: string): string {
  return `${username}@${INTERNAL_EMAIL_DOMAIN}`;
}

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function getClients(): { adminClient: SupabaseClient; anonClient: SupabaseClient } {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    throw new Error('Missing Supabase environment configuration');
  }

  return {
    adminClient: createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
    anonClient: createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  };
}

export async function requireCaller(
  req: Request,
  adminClient: SupabaseClient,
  allowedRoles?: readonly UserRole[],
): Promise<{ profile: CallerProfile } | { response: Response }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { response: jsonResponse({ error: 'Authentication required' }, 401) };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { response: jsonResponse({ error: 'Authentication required' }, 401) };
  }

  const {
    data: { user },
    error: userError,
  } = await adminClient.auth.getUser(token);

  if (userError || !user) {
    return { response: jsonResponse({ error: 'Invalid or expired session' }, 401) };
  }

  // Always resolve role & active status from public.profiles, never from JWT user_metadata
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('id, username, name, email, role, canteen_id, is_active')
    .eq('id', user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    return { response: jsonResponse({ error: 'Account inactive or missing profile' }, 403) };
  }

  if (allowedRoles && !allowedRoles.includes(profile.role as UserRole)) {
    return { response: jsonResponse({ error: 'Insufficient permissions' }, 403) };
  }

  return { profile: profile as CallerProfile };
}
