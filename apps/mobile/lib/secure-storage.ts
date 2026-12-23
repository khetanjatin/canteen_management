import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  createChunkedSecureStoreAdapter,
  type AuthTokenStorageAdapter,
} from './secure-store-adapter';

export { createChunkedSecureStoreAdapter, type AuthTokenStorageAdapter };

interface WebLocalStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function getWebStorage(): WebLocalStorageLike | null {
  const g = globalThis as { localStorage?: WebLocalStorageLike };
  return g.localStorage ?? null;
}

function createWebFallbackStorage(): AuthTokenStorageAdapter {
  return {
    async getItem(key) {
      return getWebStorage()?.getItem(key) ?? null;
    },
    async setItem(key, value) {
      getWebStorage()?.setItem(key, value);
    },
    async removeItem(key) {
      getWebStorage()?.removeItem(key);
    },
  };
}

export function createMobileTokenStorage(): AuthTokenStorageAdapter {
  if (Platform.OS === 'web') {
    return createWebFallbackStorage();
  }
  return createChunkedSecureStoreAdapter(SecureStore);
}
