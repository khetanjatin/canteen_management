import {
  createDescriptorDbClient,
  type AuthProfileSummary,
  type CanteenDbClient,
  type DbQueryResult,
  type UsernameLoginResult,
} from '@gla-canteen/shared';
import { getMobileConfig } from './config';
import {
  createUnauthorizedAwareFetch,
  emitMobileUnauthorized,
  onMobileUnauthorized,
} from './http-401';
import { createMobileTokenStorage } from './secure-storage';

export { emitMobileUnauthorized, onMobileUnauthorized };

const SESSION_STORAGE_KEY = 'gla:canteen:mobile:session:v1';

export interface MobileStoredSession {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  user: AuthProfileSummary;
}

const storage = createMobileTokenStorage();
const authFetch = createUnauthorizedAwareFetch(fetch, emitMobileUnauthorized);

let memorySession: MobileStoredSession | null | undefined;
let refreshPromise: Promise<MobileStoredSession | null> | null = null;
let cachedClient: CanteenDbClient | null = null;

export async function getStoredMobileSession(): Promise<MobileStoredSession | null> {
  if (memorySession !== undefined) {
    return memorySession;
  }
  const raw = await storage.getItem(SESSION_STORAGE_KEY);
  if (!raw) {
    memorySession = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MobileStoredSession>;
    if (!parsed.access_token || !parsed.refresh_token || !parsed.user?.id) {
      memorySession = null;
      return null;
    }
    memorySession = parsed as MobileStoredSession;
    return memorySession;
  } catch {
    memorySession = null;
    return null;
  }
}

export function getInMemoryRefreshToken(): string | null {
  return memorySession?.refresh_token ?? null;
}

export async function setStoredMobileSession(
  result: UsernameLoginResult,
  options?: { persistUnprotected?: boolean },
): Promise<MobileStoredSession> {
  const next: MobileStoredSession = {
    access_token: result.session.access_token,
    refresh_token: result.session.refresh_token,
    expires_at: result.session.expires_at,
    user: result.user,
  };
  memorySession = next;
  if (options?.persistUnprotected === false) {
    await storage.removeItem(SESSION_STORAGE_KEY).catch(() => undefined);
  } else {
    await storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export async function clearStoredMobileSession(): Promise<void> {
  memorySession = null;
  await storage.removeItem(SESSION_STORAGE_KEY);
}

export async function refreshWithExplicitToken(refreshToken: string): Promise<UsernameLoginResult> {
  const config = getMobileConfig();
  const res = await fetch(`${config.apiUrl}/api/mobile/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!res.ok) {
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    const err = new Error(payload.error || 'Session expired or revoked') as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  return (await res.json()) as UsernameLoginResult;
}

export async function refreshStoredMobileSession(): Promise<MobileStoredSession | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const current = await getStoredMobileSession();
    if (!current?.refresh_token) {
      return null;
    }

    const config = getMobileConfig();
    const res = await fetch(`${config.apiUrl}/api/mobile/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    });

    if (!res.ok) {
      await clearStoredMobileSession();
      if (res.status === 401) {
        emitMobileUnauthorized();
      }
      return null;
    }

    const data = (await res.json()) as UsernameLoginResult;
    // Keep same persistence mode (if unprotected storage wasn't stored, keep memory-only)
    const persistedBefore = Boolean(await storage.getItem(SESSION_STORAGE_KEY));
    return setStoredMobileSession(data, { persistUnprotected: persistedBefore });
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function getValidMobileAccessToken(): Promise<string | null> {
  const current = await getStoredMobileSession();
  if (!current) {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (current.expires_at && current.expires_at - 30 <= nowSec) {
    const refreshed = await refreshStoredMobileSession();
    return refreshed?.access_token ?? null;
  }
  return current.access_token;
}

export function getMobileApiClient(): CanteenDbClient {
  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createDescriptorDbClient(async (request) => {
    const config = getMobileConfig();
    const isPublic =
      request.kind === 'rpc' &&
      (request.fn === 'get_mobile_version_config' || request.fn === 'log_biometric_event');
    const token = isPublic ? null : await getValidMobileAccessToken();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await authFetch(`${config.apiUrl}/api/mobile/db/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify(request),
    });

    if (res.status === 401) {
      return {
        data: null,
        error: { message: 'Session expired. Please sign in again.', status: 401 },
      };
    }

    const payload = (await res.json().catch(() => null)) as DbQueryResult<unknown> | null;
    if (!payload) {
      return {
        data: null,
        error: { message: `Request failed (${res.status})`, status: res.status },
      };
    }
    return payload;
  });

  return cachedClient;
}
