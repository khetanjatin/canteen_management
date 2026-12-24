export interface PublicSupabaseEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable',
    );
  }

  return { supabaseUrl, supabaseAnonKey };
}

export interface ServerSettingsEnv {
  workerUrl: string;
  encryptionKey: string;
}

export function getServerSettingsEnv(): ServerSettingsEnv {
  return {
    workerUrl: (process.env.WORKER_URL?.trim() || 'http://127.0.0.1:4000').replace(/\/+$/, ''),
    encryptionKey: process.env.APP_SETTINGS_ENCRYPTION_KEY?.trim() ?? '',
  };
}

export function getOptionalServiceRoleKey(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return key ? key : null;
}
