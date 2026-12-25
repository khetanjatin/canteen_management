import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { useToast } from '@/components/ui';
import {
  clearStoredMobileSession,
  getInMemoryRefreshToken,
  getMobileApiClient,
  getStoredMobileSession,
  refreshWithExplicitToken,
  setStoredMobileSession,
} from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { useVersionGate } from '@/providers/version-gate-provider';
import {
  confirmBiometricAction,
  getBiometricCapabilities,
  isBiometricAllowedForRole,
  isNetworkError,
  logBiometricAuditEvent,
  shouldLockOnResume,
} from './biometric-service';
import { EnrollmentSheet } from './components/EnrollmentSheet';
import { LockScreen } from './components/LockScreen';
import { PrivacyOverlay } from './components/PrivacyCover';
import { UnlockScreen } from './components/UnlockScreen';
import {
  classifyBiometricError,
  clearBiometricMetaFlag,
  deleteProtectedRefreshToken,
  hasDontAskAgain,
  loadBiometricMetaFlag,
  readProtectedRefreshToken,
  saveBiometricMetaFlag,
  saveProtectedRefreshToken,
  setDontAskAgain,
} from './secure-session';
import type { BiometricCapability, BiometricMetaFlag, BiometricSettingsPolicy } from './types';

const EMPTY_CAPABILITY: BiometricCapability = {
  supported: false,
  enrolled: false,
  available: false,
  label: 'Biometrics',
  authTypes: [],
};

interface BiometricContextValue {
  hydrated: boolean;
  capability: BiometricCapability;
  meta: BiometricMetaFlag | null;
  policy: BiometricSettingsPolicy;
  isAllowedForUser: boolean;
  isEnabledForCurrentUser: boolean;
  canQuickUnlockOnLogin: boolean;
  toggling: boolean;
  unlocking: boolean;
  enableFromAccount: () => Promise<boolean>;
  disableFromAccount: () => Promise<boolean>;
  invalidateBiometricsOnPasswordChange: () => Promise<void>;
  signOutWithChoice: (keepBiometrics: boolean) => Promise<void>;
  requestColdStartUnlock: () => void;
}

const BiometricContext = createContext<BiometricContextValue | null>(null);

export function BiometricProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const { status, profile, pendingEnrollment, dismissPendingEnrollment } = auth;
  const { biometricPolicy } = useVersionGate();
  const toast = useToast();

  const [hydrated, setHydrated] = useState(false);
  const [capability, setCapability] = useState<BiometricCapability>(EMPTY_CAPABILITY);
  const [meta, setMeta] = useState<BiometricMetaFlag | null>(null);
  const [toggling, setToggling] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [coldStartDismissed, setColdStartDismissed] = useState(false);
  const [offlinePendingRetry, setOfflinePendingRetry] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lockoutMessage, setLockoutMessage] = useState<string | null>(null);
  const [enrollmentOpen, setEnrollmentOpen] = useState(false);
  const [enrollmentSaving, setEnrollmentSaving] = useState(false);

  const backgroundedAtRef = useRef<number | null>(null);
  const lastAppStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus) || 'active',
  );
  const promptInFlightRef = useRef(false);
  const autoPromptedLaunchRef = useRef(false);
  const pendingOfflineTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getBiometricCapabilities(), loadBiometricMetaFlag()]).then(
      ([cap, storedMeta]) => {
        if (cancelled) return;
        setCapability(cap);
        setMeta(storedMeta);
        setHydrated(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const isAllowedForUser = useMemo(() => {
    const role = profile?.role ?? meta?.role ?? null;
    return isBiometricAllowedForRole(biometricPolicy, role);
  }, [biometricPolicy, meta?.role, profile?.role]);

  const isEnabledForCurrentUser = useMemo(() => {
    return Boolean(
      profile &&
      meta?.enabled &&
      meta.userId === profile.id &&
      capability.available &&
      isBiometricAllowedForRole(biometricPolicy, profile.role),
    );
  }, [biometricPolicy, capability.available, meta, profile]);

  const clearStoredBiometrics = useCallback(async (userId: string) => {
    await Promise.all([
      deleteProtectedRefreshToken(userId).catch(() => undefined),
      clearBiometricMetaFlag().catch(() => undefined),
    ]);
    pendingOfflineTokenRef.current = null;
    setOfflinePendingRetry(false);
    setMeta(null);
  }, []);

  // Detect removed device enrolment on launch when biometric meta flag was active.
  useEffect(() => {
    if (!hydrated || !meta?.enabled) return;
    if (capability.supported && !capability.enrolled) {
      const targetUserId = meta.userId;
      void (async () => {
        await clearStoredBiometrics(targetUserId);
        await logBiometricAuditEvent(getMobileApiClient(), {
          event: 'BIOMETRIC_UNLOCK_FAILED_FALLBACK',
          userId: targetUserId,
          label: meta.label,
          reason: 'Device biometrics removed from OS settings',
        });
        setColdStartDismissed(true);
        setIsAppLocked(false);
        await auth.resetAuthGlobally(
          'Your biometric settings changed, please sign in with your password and re-enable it.',
        );
      })();
    }
  }, [auth, capability.enrolled, capability.supported, clearStoredBiometrics, hydrated, meta]);

  // Decide whether to show opt-in EnrollmentSheet after a fresh password sign-in.
  useEffect(() => {
    if (!pendingEnrollment || !hydrated) return;
    if (
      !capability.available ||
      !biometricPolicy.enabled ||
      !isBiometricAllowedForRole(biometricPolicy, pendingEnrollment.user.role)
    ) {
      dismissPendingEnrollment();
      return;
    }

    let cancelled = false;
    void (async () => {
      const currentMeta = await loadBiometricMetaFlag();
      if (cancelled) return;
      if (currentMeta?.enabled && currentMeta.userId === pendingEnrollment.user.id) {
        dismissPendingEnrollment();
        return;
      }
      if (currentMeta?.enabled && currentMeta.userId !== pendingEnrollment.user.id) {
        await clearStoredBiometrics(currentMeta.userId);
      }
      const skipPrompt = await hasDontAskAgain(pendingEnrollment.user.id);
      if (cancelled) return;
      if (skipPrompt) {
        dismissPendingEnrollment();
        return;
      }
      setEnrollmentOpen(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    biometricPolicy,
    capability.available,
    clearStoredBiometrics,
    dismissPendingEnrollment,
    hydrated,
    pendingEnrollment,
  ]);

  const finishRefreshUnlock = useCallback(
    async (userId: string, label: string, refreshToken: string, mode: 'cold_start' | 'resume') => {
      try {
        const loginResult = await refreshWithExplicitToken(refreshToken);
        await auth.completeBiometricUnlock(loginResult);
        pendingOfflineTokenRef.current = null;
        setOfflinePendingRetry(false);
        setErrorMessage(null);
        setLockoutMessage(null);
        setIsAppLocked(false);
        setColdStartDismissed(false);
      } catch (err) {
        if (isNetworkError(err)) {
          pendingOfflineTokenRef.current = refreshToken;
          setOfflinePendingRetry(true);
          setErrorMessage(
            'Unable to reach server while offline. Check your connection and tap Retry.',
          );
          return;
        }

        await clearStoredBiometrics(userId);
        await logBiometricAuditEvent(getMobileApiClient(), {
          event: 'BIOMETRIC_UNLOCK_FAILED_FALLBACK',
          userId,
          label,
          reason: err instanceof Error ? err.message : 'Session expired or revoked',
        });
        setIsAppLocked(false);
        setColdStartDismissed(true);
        const msg =
          mode === 'resume'
            ? 'Your session is no longer valid. Please sign in with your password.'
            : 'Session expired or revoked. Please sign in with your password.';
        await auth.resetAuthGlobally(msg);
      }
    },
    [auth, clearStoredBiometrics],
  );

  const performUnlock = useCallback(
    async (mode: 'cold_start' | 'resume') => {
      if (unlocking || promptInFlightRef.current) return;
      const targetUserId = mode === 'resume' ? (profile?.id ?? meta?.userId) : meta?.userId;
      if (!targetUserId) return;
      const label = capability.label;

      setUnlocking(true);
      setErrorMessage(null);
      setLockoutMessage(null);
      promptInFlightRef.current = true;

      try {
        const readRes = await readProtectedRefreshToken(
          targetUserId,
          `Unlock GLA Canteen with ${label}`,
        );

        if (!readRes.ok) {
          if (readRes.kind === 'user_cancel') {
            return;
          }
          if (readRes.kind === 'lockout') {
            setLockoutMessage(readRes.message);
            await logBiometricAuditEvent(getMobileApiClient(), {
              event: 'BIOMETRIC_UNLOCK_FAILED_FALLBACK',
              userId: targetUserId,
              label,
              reason: 'Biometric lockout',
            });
            return;
          }
          if (readRes.kind === 'invalidated') {
            await clearStoredBiometrics(targetUserId);
            await logBiometricAuditEvent(getMobileApiClient(), {
              event: 'BIOMETRIC_UNLOCK_FAILED_FALLBACK',
              userId: targetUserId,
              label,
              reason: 'Biometric enrollment invalidated',
            });
            setIsAppLocked(false);
            setColdStartDismissed(true);
            await auth.resetAuthGlobally(readRes.message);
            return;
          }

          setErrorMessage(readRes.message);
          return;
        }

        await finishRefreshUnlock(targetUserId, label, readRes.refreshToken, mode);
      } finally {
        promptInFlightRef.current = false;
        setUnlocking(false);
      }
    },
    [
      auth,
      capability.label,
      clearStoredBiometrics,
      finishRefreshUnlock,
      meta?.userId,
      profile?.id,
      unlocking,
    ],
  );

  const retryOfflineUnlock = useCallback(
    async (mode: 'cold_start' | 'resume') => {
      const targetUserId = mode === 'resume' ? (profile?.id ?? meta?.userId) : meta?.userId;
      const pendingToken = pendingOfflineTokenRef.current;
      if (!targetUserId || !pendingToken || unlocking) {
        await performUnlock(mode);
        return;
      }
      setUnlocking(true);
      setErrorMessage(null);
      try {
        await finishRefreshUnlock(targetUserId, capability.label, pendingToken, mode);
      } finally {
        setUnlocking(false);
      }
    },
    [capability.label, finishRefreshUnlock, meta?.userId, performUnlock, profile?.id, unlocking],
  );

  const handleUsePasswordInstead = useCallback(async () => {
    setIsAppLocked(false);
    setColdStartDismissed(true);
    pendingOfflineTokenRef.current = null;
    setOfflinePendingRetry(false);
    setErrorMessage(null);
    setLockoutMessage(null);
    if (status === 'authenticated') {
      await clearStoredMobileSession().catch(() => undefined);
      await auth.resetAuthGlobally();
    }
  }, [auth, status]);

  const canColdStartUnlock = Boolean(
    hydrated &&
    status === 'unauthenticated' &&
    !coldStartDismissed &&
    meta?.enabled &&
    capability.available &&
    biometricPolicy.enabled &&
    isBiometricAllowedForRole(biometricPolicy, meta.role),
  );

  useEffect(() => {
    if (canColdStartUnlock && !autoPromptedLaunchRef.current) {
      autoPromptedLaunchRef.current = true;
      void performUnlock('cold_start');
    }
  }, [canColdStartUnlock, performUnlock]);

  // App background privacy overlay + lock-on-resume timer.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = lastAppStateRef.current;
      lastAppStateRef.current = nextState;

      if (nextState === 'inactive' || nextState === 'background') {
        if (isEnabledForCurrentUser && status === 'authenticated' && !promptInFlightRef.current) {
          setPrivacyVisible(true);
        }
        if (nextState === 'background' && isEnabledForCurrentUser && !promptInFlightRef.current) {
          backgroundedAtRef.current = Date.now();
        }
        return;
      }

      if (nextState === 'active') {
        setPrivacyVisible(false);
        if (prevState === 'background' && isEnabledForCurrentUser && status === 'authenticated') {
          const lockNow = shouldLockOnResume({
            enabled: isEnabledForCurrentUser,
            backgroundedAtMs: backgroundedAtRef.current,
            nowMs: Date.now(),
            timeoutMinutes: biometricPolicy.lockTimeoutMinutes,
          });
          backgroundedAtRef.current = null;
          if (lockNow) {
            setIsAppLocked(true);
          }
        }
      }
    });

    return () => sub.remove();
  }, [biometricPolicy.lockTimeoutMinutes, isEnabledForCurrentUser, status]);

  const enableWithRefreshToken = useCallback(
    async (userId: string, userName: string, role: BiometricMetaFlag['role'], token: string) => {
      promptInFlightRef.current = true;
      try {
        const confirm = await confirmBiometricAction(
          `Confirm ${capability.label} to enable faster sign-in`,
          { allowDeviceCredential: true },
        );
        if (!confirm.ok) {
          if (confirm.kind !== 'user_cancel') {
            toast.error(confirm.message);
          }
          return false;
        }

        try {
          await saveProtectedRefreshToken(
            userId,
            token,
            `Protect GLA Canteen session with ${capability.label}`,
          );
        } catch (err) {
          const classified = classifyBiometricError(err);
          if (classified.kind !== 'user_cancel') {
            toast.error(classified.message);
          }
          return false;
        }

        const nextMeta: BiometricMetaFlag = {
          enabled: true,
          userId,
          userName,
          role,
          label: capability.label,
        };
        await saveBiometricMetaFlag(nextMeta);
        await setDontAskAgain(userId, false);
        const liveSession = await getStoredMobileSession();
        if (liveSession) {
          const nowSec = Math.floor(Date.now() / 1000);
          const expiresAt = liveSession.expires_at ?? nowSec + 900;
          await setStoredMobileSession(
            {
              user: liveSession.user,
              session: {
                access_token: liveSession.access_token,
                refresh_token: liveSession.refresh_token,
                expires_in: Math.max(60, expiresAt - nowSec),
                expires_at: expiresAt,
                token_type: 'bearer',
              },
            },
            { persistUnprotected: false },
          );
        } else {
          await clearStoredMobileSession().catch(() => undefined);
        }
        setMeta(nextMeta);

        await logBiometricAuditEvent(getMobileApiClient(), {
          event: 'BIOMETRIC_ENABLED',
          userId,
          label: capability.label,
        });
        toast.success(`${capability.label} login enabled`);
        return true;
      } finally {
        promptInFlightRef.current = false;
      }
    },
    [capability.label, toast],
  );

  const enableFromAccount = useCallback(async () => {
    if (!profile || !capability.available || toggling) return false;
    setToggling(true);
    try {
      const token =
        getInMemoryRefreshToken() ?? (await getStoredMobileSession())?.refresh_token ?? null;
      if (!token) {
        toast.error('Active session unavailable. Please sign in again.');
        return false;
      }
      return await enableWithRefreshToken(profile.id, profile.name, profile.role, token);
    } finally {
      setToggling(false);
    }
  }, [capability.available, enableWithRefreshToken, profile, toast, toggling]);

  const disableFromAccount = useCallback(async () => {
    if (!profile || toggling) return false;
    setToggling(true);
    promptInFlightRef.current = true;
    try {
      const confirm = await confirmBiometricAction(
        `Confirm ${capability.label} to turn off biometric login`,
        { allowDeviceCredential: true },
      );
      if (!confirm.ok) {
        if (confirm.kind !== 'user_cancel') {
          toast.error(confirm.message);
        }
        return false;
      }

      await clearStoredBiometrics(profile.id);
      const liveSession = await getStoredMobileSession();
      if (liveSession) {
        const nowSec = Math.floor(Date.now() / 1000);
        const expiresAt = liveSession.expires_at ?? nowSec + 900;
        await setStoredMobileSession(
          {
            user: liveSession.user,
            session: {
              access_token: liveSession.access_token,
              refresh_token: liveSession.refresh_token,
              expires_in: Math.max(60, expiresAt - nowSec),
              expires_at: expiresAt,
              token_type: 'bearer',
            },
          },
          { persistUnprotected: true },
        );
      }

      await logBiometricAuditEvent(getMobileApiClient(), {
        event: 'BIOMETRIC_DISABLED',
        userId: profile.id,
        label: capability.label,
      });
      toast.info(`${capability.label} login turned off`);
      return true;
    } finally {
      promptInFlightRef.current = false;
      setToggling(false);
    }
  }, [capability.label, clearStoredBiometrics, profile, toast, toggling]);

  const invalidateBiometricsOnPasswordChange = useCallback(async () => {
    const targetId = profile?.id ?? meta?.userId;
    if (targetId) {
      await clearStoredBiometrics(targetId);
    }
  }, [clearStoredBiometrics, meta?.userId, profile?.id]);

  const signOutWithChoice = useCallback(
    async (keepBiometrics: boolean) => {
      setIsAppLocked(false);
      setColdStartDismissed(true);
      const userId = profile?.id;
      if (!keepBiometrics && userId) {
        await clearStoredBiometrics(userId);
      } else {
        await clearStoredMobileSession().catch(() => undefined);
      }
      await auth.signOut();
    },
    [auth, clearStoredBiometrics, profile],
  );

  const requestColdStartUnlock = useCallback(() => {
    setColdStartDismissed(false);
    autoPromptedLaunchRef.current = true;
    void performUnlock('cold_start');
  }, [performUnlock]);

  const value = useMemo<BiometricContextValue>(
    () => ({
      hydrated,
      capability,
      meta,
      policy: biometricPolicy,
      isAllowedForUser,
      isEnabledForCurrentUser,
      canQuickUnlockOnLogin: Boolean(
        hydrated &&
        status === 'unauthenticated' &&
        meta?.enabled &&
        capability.available &&
        biometricPolicy.enabled &&
        isBiometricAllowedForRole(biometricPolicy, meta.role),
      ),
      toggling,
      unlocking,
      enableFromAccount,
      disableFromAccount,
      invalidateBiometricsOnPasswordChange,
      signOutWithChoice,
      requestColdStartUnlock,
    }),
    [
      biometricPolicy,
      capability,
      disableFromAccount,
      enableFromAccount,
      hydrated,
      invalidateBiometricsOnPasswordChange,
      isAllowedForUser,
      isEnabledForCurrentUser,
      meta,
      requestColdStartUnlock,
      signOutWithChoice,
      status,
      toggling,
      unlocking,
    ],
  );

  const showUnlockGate = canColdStartUnlock;
  const showLockGate = status === 'authenticated' && isAppLocked;

  return (
    <BiometricContext.Provider value={value}>
      {children}

      {showUnlockGate ? (
        <ViewGateOverlay>
          <UnlockScreen
            userName={meta?.userName ?? 'Signed-in User'}
            label={capability.label}
            unlocking={unlocking}
            offlinePendingRetry={offlinePendingRetry}
            errorMessage={errorMessage}
            lockoutMessage={lockoutMessage}
            onUnlock={() => void performUnlock('cold_start')}
            onRetryNetwork={() => void retryOfflineUnlock('cold_start')}
            onUsePassword={() => void handleUsePasswordInstead()}
          />
        </ViewGateOverlay>
      ) : null}

      {showLockGate ? (
        <ViewGateOverlay>
          <LockScreen
            userName={profile?.name ?? meta?.userName ?? 'Signed-in User'}
            label={capability.label}
            unlocking={unlocking}
            offlinePendingRetry={offlinePendingRetry}
            errorMessage={errorMessage}
            lockoutMessage={lockoutMessage}
            onUnlock={() => void performUnlock('resume')}
            onRetryNetwork={() => void retryOfflineUnlock('resume')}
            onUsePassword={() => void handleUsePasswordInstead()}
          />
        </ViewGateOverlay>
      ) : null}

      <EnrollmentSheet
        open={enrollmentOpen && Boolean(pendingEnrollment)}
        label={capability.label}
        loading={enrollmentSaving}
        onEnable={() => {
          if (!pendingEnrollment) return;
          setEnrollmentSaving(true);
          void enableWithRefreshToken(
            pendingEnrollment.user.id,
            pendingEnrollment.user.name,
            pendingEnrollment.user.role,
            pendingEnrollment.refreshToken,
          ).finally(() => {
            setEnrollmentSaving(false);
            setEnrollmentOpen(false);
            dismissPendingEnrollment();
          });
        }}
        onNotNow={() => {
          setEnrollmentOpen(false);
          dismissPendingEnrollment();
        }}
        onDontAskAgain={() => {
          if (pendingEnrollment) {
            void setDontAskAgain(pendingEnrollment.user.id, true);
          }
          setEnrollmentOpen(false);
          dismissPendingEnrollment();
        }}
      />

      <PrivacyOverlay visible={privacyVisible} />
    </BiometricContext.Provider>
  );
}

function ViewGateOverlay({ children }: { children: ReactNode }) {
  return <View style={gateStyles.overlay}>{children}</View>;
}

const gateStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9000,
  },
});

export function useBiometrics(): BiometricContextValue {
  const ctx = useContext(BiometricContext);
  if (!ctx) {
    throw new Error('useBiometrics must be used inside BiometricProvider');
  }
  return ctx;
}
