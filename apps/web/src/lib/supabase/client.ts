import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@gla-canteen/shared';
import { getPublicSupabaseEnv } from '@/lib/env';

export function createSupabaseBrowserClient() {
  const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseEnv();
  return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
}
