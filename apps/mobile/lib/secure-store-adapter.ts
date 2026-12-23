export interface AuthTokenStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface SecureStoreBackend {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
}

const CHUNK_SIZE = 1800; // Stays safely beneath Android/iOS SecureStore 2048-byte limit per key
const CHUNK_META_PREFIX = '__chunked__:';

function sanitizeStoreKey(rawKey: string): string {
  // SecureStore keys may only contain alphanumeric characters, ., -, and _
  return rawKey.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function createChunkedSecureStoreAdapter(
  backend: SecureStoreBackend,
): AuthTokenStorageAdapter {
  async function clearPreviousChunks(safeKey: string): Promise<void> {
    const existing = await backend.getItemAsync(safeKey);
    if (existing && existing.startsWith(CHUNK_META_PREFIX)) {
      const count = Number.parseInt(existing.slice(CHUNK_META_PREFIX.length), 10);
      if (Number.isFinite(count) && count > 0) {
        await Promise.all(
          Array.from({ length: count }, (_, idx) => backend.deleteItemAsync(`${safeKey}.c${idx}`)),
        );
      }
    }
  }

  return {
    async getItem(key) {
      const safeKey = sanitizeStoreKey(key);
      const raw = await backend.getItemAsync(safeKey);
      if (!raw) return null;

      if (!raw.startsWith(CHUNK_META_PREFIX)) {
        return raw;
      }

      const count = Number.parseInt(raw.slice(CHUNK_META_PREFIX.length), 10);
      if (!Number.isFinite(count) || count <= 0) {
        return null;
      }

      const parts = await Promise.all(
        Array.from({ length: count }, (_, idx) => backend.getItemAsync(`${safeKey}.c${idx}`)),
      );
      if (parts.some((p) => p === null)) {
        return null;
      }
      return parts.join('');
    },

    async setItem(key, value) {
      const safeKey = sanitizeStoreKey(key);
      await clearPreviousChunks(safeKey);

      if (value.length <= CHUNK_SIZE) {
        await backend.setItemAsync(safeKey, value);
        return;
      }

      const chunks: string[] = [];
      for (let i = 0; i < value.length; i += CHUNK_SIZE) {
        chunks.push(value.slice(i, i + CHUNK_SIZE));
      }

      await Promise.all(
        chunks.map((chunk, idx) => backend.setItemAsync(`${safeKey}.c${idx}`, chunk)),
      );
      await backend.setItemAsync(safeKey, `${CHUNK_META_PREFIX}${chunks.length}`);
    },

    async removeItem(key) {
      const safeKey = sanitizeStoreKey(key);
      await clearPreviousChunks(safeKey);
      await backend.deleteItemAsync(safeKey);
    },
  };
}
