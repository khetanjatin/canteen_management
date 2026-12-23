import { createCanteenSupabaseClient, type CanteenSupabaseClient } from '@gla-canteen/shared';
import { getMobileConfig } from './config';
import {
  createUnauthorizedAwareFetch,
  emitMobileUnauthorized,
  onMobileUnauthorized,
} from './http-401';
import { createMobileTokenStorage } from './secure-storage';

export { emitMobileUnauthorized, onMobileUnauthorized };

let cachedClient: CanteenSupabaseClient | null = null;

export function getMobileSupabaseClient(): CanteenSupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const config = getMobileConfig();
  const storage = createMobileTokenStorage();

  cachedClient = createCanteenSupabaseClient({
    supabaseUrl: config.supabaseUrl,
    supabaseAnonKey: config.supabaseAnonKey,
    auth: {
      storage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    global: {
      fetch: createUnauthorizedAwareFetch(fetch, emitMobileUnauthorized),
    },
  });

  return cachedClient;
}
