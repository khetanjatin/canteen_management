import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type {
  BiometricFailureKind,
  BiometricMetaFlag,
  BiometricProtectedReadResult,
} from './types';

const META_FLAG_KEY = 'gla:canteen:biometric:meta:v1';
const DONT_ASK_MAP_KEY = 'gla:canteen:biometric:dont_ask:v1';
const PROTECTED_REFRESH_PREFIX = 'gla_canteen_bio_refresh_';

export interface ProtectedSecureStoreBackend {
  getItemAsync: (key: string, options?: SecureStore.SecureStoreOptions) => Promise<string | null>;
  setItemAsync: (
    key: string,
    value: string,
    options?: SecureStore.SecureStoreOptions,
  ) => Promise<void>;
  deleteItemAsync: (key: string, options?: SecureStore.SecureStoreOptions) => Promise<void>;
}

export interface KeyValueMetaStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

function getDefaultMetaStorage(): KeyValueMetaStorage {
  return AsyncStorage;
}

function getDefaultProtectedStore(): ProtectedSecureStoreBackend {
  if (Platform.OS === 'web') {
    const g = globalThis as { localStorage?: Storage };
    return {
      async getItemAsync(key) {
        return g.localStorage?.getItem(key) ?? null;
      },
      async setItemAsync(key, value) {
        g.localStorage?.setItem(key, value);
      },
      async deleteItemAsync(key) {
        g.localStorage?.removeItem(key);
      },
    };
  }
  return SecureStore;
}

export function getBiometricSessionKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeId) {
    throw new Error('userId is required to scope biometric session key');
  }
  return `${PROTECTED_REFRESH_PREFIX}${safeId}`;
}

export function classifyBiometricError(err: unknown): {
  kind: BiometricFailureKind;
  message: string;
} {
  const raw =
    err instanceof Error
      ? `${(err as { code?: string }).code ?? ''} ${err.message}`
      : typeof err === 'string'
        ? err
        : 'Biometric authentication failed';
  const msg = raw.toLowerCase();

  if (
    msg.includes('user_cancel') ||
    msg.includes('usercancel') ||
    msg.includes('systemcancel') ||
    msg.includes('canceled') ||
    msg.includes('cancelled') ||
    msg.includes('negative button')
  ) {
    return { kind: 'user_cancel', message: 'Authentication cancelled' };
  }

  if (
    msg.includes('lockout') ||
    msg.includes('too many attempts') ||
    msg.includes('try again later')
  ) {
    return {
      kind: 'lockout',
      message: 'Biometrics temporarily locked. Sign in with your password instead.',
    };
  }

  if (
    msg.includes('invalidated') ||
    msg.includes('keypermanentlyinvalidated') ||
    msg.includes('not_enrolled') ||
    msg.includes('not enrolled') ||
    msg.includes('passcode') ||
    msg.includes('biometric changed') ||
    msg.includes('secitem') ||
    msg.includes('no biometrics')
  ) {
    return {
      kind: 'invalidated',
      message:
        'Your biometric settings changed, please sign in with your password and re-enable it.',
    };
  }

  if (msg.includes('unavailable') || msg.includes('not_available')) {
    return {
      kind: 'unavailable',
      message: 'Biometric authentication is not available on this device.',
    };
  }

  return {
    kind: 'unknown',
    message: err instanceof Error ? err.message : 'Unable to verify biometrics.',
  };
}

export async function saveProtectedRefreshToken(
  userId: string,
  refreshToken: string,
  promptMessage: string,
  backend: ProtectedSecureStoreBackend = getDefaultProtectedStore(),
): Promise<void> {
  if (!refreshToken.trim()) {
    throw new Error('Cannot store empty refresh token for biometric login');
  }
  const key = getBiometricSessionKey(userId);
  await backend.setItemAsync(key, refreshToken, {
    requireAuthentication: true,
    authenticationPrompt: promptMessage,
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

/**
 * The OS prompt reading the protected SecureStore entry IS the source of truth.
 * Never store or trust any boolean flag in AsyncStorage as proof of unlock.
 */
export async function readProtectedRefreshToken(
  userId: string,
  promptMessage: string,
  backend: ProtectedSecureStoreBackend = getDefaultProtectedStore(),
): Promise<BiometricProtectedReadResult> {
  const key = getBiometricSessionKey(userId);
  try {
    const token = await backend.getItemAsync(key, {
      requireAuthentication: true,
      authenticationPrompt: promptMessage,
    });
    if (!token) {
      return {
        ok: false,
        kind: 'invalidated',
        message:
          'Your biometric settings changed, please sign in with your password and re-enable it.',
      };
    }
    return { ok: true, refreshToken: token };
  } catch (err) {
    const classified = classifyBiometricError(err);
    return { ok: false, kind: classified.kind, message: classified.message };
  }
}

export async function deleteProtectedRefreshToken(
  userId: string,
  backend: ProtectedSecureStoreBackend = getDefaultProtectedStore(),
): Promise<void> {
  const key = getBiometricSessionKey(userId);
  await backend.deleteItemAsync(key).catch(() => undefined);
}

/**
 * Non-secret metadata flag only: never contains tokens, username, or passwords.
 */
export async function loadBiometricMetaFlag(
  metaStorage: KeyValueMetaStorage = getDefaultMetaStorage(),
): Promise<BiometricMetaFlag | null> {
  try {
    const raw = await metaStorage.getItem(META_FLAG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BiometricMetaFlag>;
    if (
      parsed.enabled !== true ||
      typeof parsed.userId !== 'string' ||
      !parsed.userId ||
      typeof parsed.userName !== 'string'
    ) {
      return null;
    }
    return {
      enabled: true,
      userId: parsed.userId,
      userName: parsed.userName,
      role: parsed.role ?? 'manager',
      label: parsed.label ?? 'Biometrics',
    };
  } catch {
    return null;
  }
}

export async function saveBiometricMetaFlag(
  meta: BiometricMetaFlag,
  metaStorage: KeyValueMetaStorage = getDefaultMetaStorage(),
): Promise<void> {
  const sanitized: BiometricMetaFlag = {
    enabled: true,
    userId: meta.userId,
    userName: meta.userName,
    role: meta.role,
    label: meta.label,
  };
  await metaStorage.setItem(META_FLAG_KEY, JSON.stringify(sanitized));
}

export async function clearBiometricMetaFlag(
  metaStorage: KeyValueMetaStorage = getDefaultMetaStorage(),
): Promise<void> {
  await metaStorage.removeItem(META_FLAG_KEY).catch(() => undefined);
}

export async function hasDontAskAgain(
  userId: string,
  metaStorage: KeyValueMetaStorage = getDefaultMetaStorage(),
): Promise<boolean> {
  try {
    const raw = await metaStorage.getItem(DONT_ASK_MAP_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return map[userId] === true;
  } catch {
    return false;
  }
}

export async function setDontAskAgain(
  userId: string,
  value = true,
  metaStorage: KeyValueMetaStorage = getDefaultMetaStorage(),
): Promise<void> {
  let map: Record<string, boolean> = {};
  try {
    const raw = await metaStorage.getItem(DONT_ASK_MAP_KEY);
    if (raw) {
      map = JSON.parse(raw) as Record<string, boolean>;
    }
  } catch {
    map = {};
  }
  if (value) {
    map[userId] = true;
  } else {
    delete map[userId];
  }
  await metaStorage.setItem(DONT_ASK_MAP_KEY, JSON.stringify(map));
}
