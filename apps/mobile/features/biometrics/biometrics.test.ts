import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanteenDbClient } from '@gla-canteen/shared';

const asyncStoreMap = new Map<string, string>();
const secureStoreMap = new Map<string, { value: string; options?: Record<string, unknown> }>();

const mockLocalAuth = {
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
    IRIS: 3,
  },
  hasHardwareAsync: vi.fn(async () => true),
  isEnrolledAsync: vi.fn(async () => true),
  supportedAuthenticationTypesAsync: vi.fn(async () => [1]),
  authenticateAsync: vi.fn(async () => ({ success: true as const })),
};

const mockSecureStore = {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: vi.fn(async (key: string) => secureStoreMap.get(key)?.value ?? null),
  setItemAsync: vi.fn(async (key: string, value: string, options?: Record<string, unknown>) => {
    secureStoreMap.set(key, { value, options });
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureStoreMap.delete(key);
  }),
};

const mockAsyncStorage = {
  getItem: vi.fn(async (key: string) => asyncStoreMap.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => {
    asyncStoreMap.set(key, value);
  }),
  removeItem: vi.fn(async (key: string) => {
    asyncStoreMap.delete(key);
  }),
};

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));
vi.mock('expo-local-authentication', () => mockLocalAuth);
vi.mock('expo-secure-store', () => mockSecureStore);
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: mockAsyncStorage,
}));

const {
  getBiometricCapabilities,
  confirmBiometricAction,
  shouldLockOnResume,
  isBiometricAllowedForRole,
  isNetworkError,
  logBiometricAuditEvent,
} = await import('./biometric-service');

const {
  getBiometricSessionKey,
  saveProtectedRefreshToken,
  readProtectedRefreshToken,
  deleteProtectedRefreshToken,
  saveBiometricMetaFlag,
  loadBiometricMetaFlag,
  clearBiometricMetaFlag,
  hasDontAskAgain,
  setDontAskAgain,
} = await import('./secure-session');

describe('mobile biometric authentication & secure session storage', () => {
  beforeEach(() => {
    asyncStoreMap.clear();
    secureStoreMap.clear();
    vi.clearAllMocks();
    mockLocalAuth.hasHardwareAsync.mockResolvedValue(true);
    mockLocalAuth.isEnrolledAsync.mockResolvedValue(true);
    mockLocalAuth.supportedAuthenticationTypesAsync.mockResolvedValue([1]);
    mockLocalAuth.authenticateAsync.mockResolvedValue({ success: true });
    mockSecureStore.getItemAsync.mockImplementation(
      async (key: string) => secureStoreMap.get(key)?.value ?? null,
    );
    mockSecureStore.setItemAsync.mockImplementation(
      async (key: string, value: string, options?: Record<string, unknown>) => {
        secureStoreMap.set(key, { value, options });
      },
    );
    mockSecureStore.deleteItemAsync.mockImplementation(async (key: string) => {
      secureStoreMap.delete(key);
    });
  });

  it('reports unsupported device when hardware is absent', async () => {
    mockLocalAuth.hasHardwareAsync.mockResolvedValue(false);
    mockLocalAuth.isEnrolledAsync.mockResolvedValue(false);
    mockLocalAuth.supportedAuthenticationTypesAsync.mockResolvedValue([]);

    const cap = await getBiometricCapabilities();
    expect(cap).toEqual({
      supported: false,
      enrolled: false,
      available: false,
      label: 'Biometrics',
      authTypes: [],
    });
  });

  it('reports supported but not enrolled and resolves Face ID / Fingerprint labels', async () => {
    mockLocalAuth.hasHardwareAsync.mockResolvedValue(true);
    mockLocalAuth.isEnrolledAsync.mockResolvedValue(false);
    mockLocalAuth.supportedAuthenticationTypesAsync.mockResolvedValue([2]);

    const cap = await getBiometricCapabilities();
    expect(cap.supported).toBe(true);
    expect(cap.enrolled).toBe(false);
    expect(cap.available).toBe(false);
    expect(cap.label).toBe('Face ID');

    mockLocalAuth.isEnrolledAsync.mockResolvedValue(true);
    mockLocalAuth.supportedAuthenticationTypesAsync.mockResolvedValue([1]);
    const fpCap = await getBiometricCapabilities();
    expect(fpCap.available).toBe(true);
    expect(fpCap.label).toBe('Fingerprint');
  });

  it('enables biometrics by confirming prompt, scoping SecureStore key per user with requireAuthentication, and storing only non-secret AsyncStorage meta', async () => {
    const userId = '10000000-0000-0000-0000-000000000010';
    const refreshToken = 'rt.secret.jwt.token';

    const confirm = await confirmBiometricAction('Confirm Fingerprint');
    expect(confirm).toEqual({ ok: true });
    expect(mockLocalAuth.authenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        promptMessage: 'Confirm Fingerprint',
        disableDeviceFallback: false,
      }),
    );

    await saveProtectedRefreshToken(userId, refreshToken, 'Protect session');
    const key = getBiometricSessionKey(userId);
    expect(key).toBe(`gla_canteen_bio_refresh_${userId}`);
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(
      key,
      refreshToken,
      expect.objectContaining({
        requireAuthentication: true,
        authenticationPrompt: 'Protect session',
        keychainAccessible: mockSecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      }),
    );

    await saveBiometricMetaFlag({
      enabled: true,
      userId,
      userName: 'Rajesh Sharma',
      role: 'manager',
      label: 'Fingerprint',
    });

    const rawAsyncValues = [...asyncStoreMap.values()].join('\n');
    expect(rawAsyncValues).not.toContain(refreshToken);
    expect(rawAsyncValues).not.toContain('password');

    const loaded = await loadBiometricMetaFlag();
    expect(loaded).toEqual({
      enabled: true,
      userId,
      userName: 'Rajesh Sharma',
      role: 'manager',
      label: 'Fingerprint',
    });
  });

  it('unlocks strictly by reading the protected SecureStore item (not LocalAuthentication boolean)', async () => {
    const userId = 'u-unlock';
    await saveProtectedRefreshToken(userId, 'refresh-abc', 'Unlock');

    const unlocked = await readProtectedRefreshToken(userId, 'Unlock GLA Canteen');
    expect(unlocked).toEqual({ ok: true, refreshToken: 'refresh-abc' });
    expect(mockSecureStore.getItemAsync).toHaveBeenCalledWith(
      getBiometricSessionKey(userId),
      expect.objectContaining({
        requireAuthentication: true,
        authenticationPrompt: 'Unlock GLA Canteen',
      }),
    );
    expect(mockLocalAuth.authenticateAsync).not.toHaveBeenCalled();
  });

  it('handles user cancellation without wiping stored session', async () => {
    const userId = 'u-cancel';
    await saveProtectedRefreshToken(userId, 'refresh-keep', 'Protect');
    mockSecureStore.getItemAsync.mockRejectedValueOnce(new Error('ERR_USER_CANCELED'));

    const res = await readProtectedRefreshToken(userId, 'Unlock');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('user_cancel');
    }
    expect(secureStoreMap.has(getBiometricSessionKey(userId))).toBe(true);
  });

  it('detects lockout and suggests password fallback', async () => {
    mockSecureStore.getItemAsync.mockRejectedValueOnce(
      new Error('Too many attempts: biometric lockout'),
    );

    const res = await readProtectedRefreshToken('u-lock', 'Unlock');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('lockout');
      expect(res.message).toMatch(/temporarily locked/i);
    }
  });

  it('detects invalidated or removed biometrics so caller wipes flag and requires password', async () => {
    const userId = 'u-inv';
    await saveBiometricMetaFlag({
      enabled: true,
      userId,
      userName: 'Test User',
      role: 'admin',
      label: 'Fingerprint',
    });

    mockSecureStore.getItemAsync.mockRejectedValueOnce(
      new Error('android.security.keystore.KeyPermanentlyInvalidatedException'),
    );

    const res = await readProtectedRefreshToken(userId, 'Unlock');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('invalidated');
      expect(res.message).toMatch(/biometric settings changed/i);
    }

    // Missing protected entry also reports invalidated
    mockSecureStore.getItemAsync.mockResolvedValueOnce(null);
    const missingRes = await readProtectedRefreshToken(userId, 'Unlock');
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) {
      expect(missingRes.kind).toBe('invalidated');
    }
  });

  it('distinguishes offline network errors (retry without data access) from 401/revoked refresh failures', () => {
    expect(isNetworkError(new TypeError('Network request failed'))).toBe(true);
    expect(isNetworkError(new Error('fetch failed: ECONNREFUSED'))).toBe(true);

    const auth401 = Object.assign(new Error('Session expired or revoked'), { status: 401 });
    expect(isNetworkError(auth401)).toBe(false);
  });

  it('evaluates lock-on-resume timing for 0 (always) and N minutes accurately', () => {
    const base = 1_700_000_000_000;
    expect(
      shouldLockOnResume({
        enabled: false,
        backgroundedAtMs: base,
        nowMs: base + 600_000,
        timeoutMinutes: 5,
      }),
    ).toBe(false);

    expect(
      shouldLockOnResume({
        enabled: true,
        backgroundedAtMs: base,
        nowMs: base + 100,
        timeoutMinutes: 0,
      }),
    ).toBe(true);

    expect(
      shouldLockOnResume({
        enabled: true,
        backgroundedAtMs: base,
        nowMs: base + 4 * 60_000 + 59_000,
        timeoutMinutes: 5,
      }),
    ).toBe(false);

    expect(
      shouldLockOnResume({
        enabled: true,
        backgroundedAtMs: base,
        nowMs: base + 5 * 60_000,
        timeoutMinutes: 5,
      }),
    ).toBe(true);
  });

  it('supports disable, sign-out clear vs keep, dont-ask-again per user, role policy, and non-secret audit RPC', async () => {
    const userId = 'u-disable';
    await saveProtectedRefreshToken(userId, 'tok-1', 'Protect');
    await saveBiometricMetaFlag({
      enabled: true,
      userId,
      userName: 'Alice',
      role: 'super_admin',
      label: 'Face ID',
    });

    // Sign out with Keep = false (default clear)
    await deleteProtectedRefreshToken(userId);
    await clearBiometricMetaFlag();
    expect(secureStoreMap.size).toBe(0);
    expect(await loadBiometricMetaFlag()).toBeNull();

    // Sign out with Keep = true retains only protected token + meta
    await saveProtectedRefreshToken(userId, 'tok-2', 'Protect');
    await saveBiometricMetaFlag({
      enabled: true,
      userId,
      userName: 'Alice',
      role: 'super_admin',
      label: 'Face ID',
    });
    expect(secureStoreMap.get(getBiometricSessionKey(userId))?.value).toBe('tok-2');
    expect((await loadBiometricMetaFlag())?.enabled).toBe(true);

    // Don't ask again scoped per user
    await setDontAskAgain(userId, true);
    expect(await hasDontAskAgain(userId)).toBe(true);
    expect(await hasDontAskAgain('other-user')).toBe(false);

    // Policy gating
    expect(
      isBiometricAllowedForRole(
        {
          enabled: false,
          lockTimeoutMinutes: 5,
          allowedRoles: ['manager', 'admin', 'super_admin'],
        },
        'manager',
      ),
    ).toBe(false);
    expect(
      isBiometricAllowedForRole(
        { enabled: true, lockTimeoutMinutes: 5, allowedRoles: ['admin', 'super_admin'] },
        'manager',
      ),
    ).toBe(false);
    expect(
      isBiometricAllowedForRole(
        { enabled: true, lockTimeoutMinutes: 5, allowedRoles: ['admin', 'super_admin'] },
        'super_admin',
      ),
    ).toBe(true);

    // Audit RPC logging sends metadata without sensitive tokens
    const rpcSpy = vi.fn(async () => ({ data: null, error: null }));
    const fakeApi = { rpc: rpcSpy } as unknown as CanteenDbClient;
    await logBiometricAuditEvent(fakeApi, {
      event: 'BIOMETRIC_ENABLED',
      userId,
      label: 'Face ID',
    });
    expect(rpcSpy).toHaveBeenCalledWith('log_biometric_event', {
      p_event: 'BIOMETRIC_ENABLED',
      p_user_id: userId,
      p_label: 'Face ID',
    });
  });
});
