import {
  createClient,
  type SupabaseClient,
  type SupabaseClientOptions,
} from '@supabase/supabase-js';
import type { Database } from './database.types.js';

export type CanteenSupabaseClient = SupabaseClient<Database>;

export interface CanteenSupabaseClientOptions {
  supabaseUrl: string;
  supabaseAnonKey: string;
  auth?: SupabaseClientOptions<'public'>['auth'];
  global?: SupabaseClientOptions<'public'>['global'];
}

export interface CanteenServiceClientOptions {
  supabaseUrl: string;
  serviceRoleKey: string;
}

/**
 * Typed Supabase client factory for web (Next.js) and mobile (Expo).
 * Mobile callers can pass an AsyncStorage/SecureStore adapter and `detectSessionInUrl: false` via `auth`.
 */
export function createCanteenSupabaseClient(
  options: CanteenSupabaseClientOptions,
): CanteenSupabaseClient {
  const url = options.supabaseUrl.trim();
  const key = options.supabaseAnonKey.trim();

  if (!url) {
    throw new Error('supabaseUrl is required to create Supabase client');
  }
  if (!key) {
    throw new Error('supabaseAnonKey is required to create Supabase client');
  }

  return createClient<Database>(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      ...options.auth,
    },
    ...(options.global ? { global: options.global } : {}),
  });
}

/**
 * Typed Supabase service-role client factory for trusted server/worker jobs.
 */
export function createCanteenServiceClient(
  options: CanteenServiceClientOptions,
): CanteenSupabaseClient {
  const url = options.supabaseUrl.trim();
  const key = options.serviceRoleKey.trim();

  if (!url) {
    throw new Error('supabaseUrl is required to create Supabase service client');
  }
  if (!key) {
    throw new Error('serviceRoleKey is required to create Supabase service client');
  }

  return createClient<Database>(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
