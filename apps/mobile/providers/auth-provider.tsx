import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  loginWithUsername,
  type AuthProfileSummary,
  type LoginWithUsernameInput,
  type UsernameLoginResult,
} from '@gla-canteen/shared';
import { loadBiometricMetaFlag } from '@/features/biometrics/secure-session';
import {
  clearStoredMobileSession,
  getMobileApiClient,
  getStoredMobileSession,
  onMobileUnauthorized,
  setStoredMobileSession,
} from '@/lib/api-client';
import { getMobileConfig } from '@/lib/config';
import type { MobileAuthStatus } from '@/lib/routing';

interface PendingBiometricEnrollment {
  user: AuthProfileSummary;
  refreshToken: string;
}

interface AuthContextValue {
  status: MobileAuthStatus;
  profile: AuthProfileSummary | null;
  lastAuthError: string | null;
  pendingEnrollment: PendingBiometricEnrollment | null;
  dismissPendingEnrollment: () => void;
  signInWithUsername: (input: LoginWithUsernameInput) => Promise<AuthProfileSummary>;
  completeBiometricUnlock: (result: UsernameLoginResult) => Promise<AuthProfileSummary>;
  refreshProfile: () => Promise<AuthProfileSummary | null>;
  signOut: () => Promise<void>;
  resetAuthGlobally: (reason?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<MobileAuthStatus>('loading');
  const [profile, setProfile] = useState<AuthProfileSummary | null>(null);
  const [lastAuthError, setLastAuthError] = useState<string | null>(null);
  const [pendingEnrollment, setPendingEnrollment] = useState<PendingBiometricEnrollment | null>(
    null,
  );
  const resettingRef = useRef(false);

  const dismissPendingEnrollment = useCallback(() => {
    setPendingEnrollment(null);
  }, []);

  const loadActiveProfile = useCallback(
    async (userId: string): Promise<AuthProfileSummary | null> => {
      const api = getMobileApiClient();
      const { data, error } = await api
        .from('profiles')
        .select('id, username, name, role, canteen_id, is_active')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data || !data.is_active) {
        return null;
      }

      return {
        id: data.id,
        username: data.username,
        name: data.name,
        role: data.role,
        canteen_id: data.canteen_id,
      };
    },
    [],
  );

  const resetAuthGlobally = useCallback(
    async (reason?: string) => {
      if (resettingRef.current) {
        return;
      }
      resettingRef.current = true;
      try {
        await clearStoredMobileSession().catch(() => undefined);
        queryClient.clear();
        setProfile(null);
        setStatus('unauthenticated');
        if (reason) {
          setLastAuthError(reason);
        }
      } finally {
        resettingRef.current = false;
      }
    },
    [queryClient],
  );

  useEffect(() => {
    let mounted = true;

    async function bootstrapSession() {
      try {
        const bioMeta = await loadBiometricMetaFlag();
        if (bioMeta?.enabled) {
          await clearStoredMobileSession().catch(() => undefined);
          if (!mounted) return;
          setProfile(null);
          setStatus('unauthenticated');
          return;
        }

        const session = await getStoredMobileSession();

        if (!mounted) return;
        if (!session?.user) {
          setProfile(null);
          setStatus('unauthenticated');
          return;
        }

        const loaded = await loadActiveProfile(session.user.id);
        if (!mounted) return;
        if (!loaded) {
          await resetAuthGlobally('Your session or account is no longer active.');
          return;
        }

        setProfile(loaded);
        setStatus('authenticated');
      } catch {
        if (!mounted) return;
        await resetAuthGlobally();
      }
    }

    void bootstrapSession();

    const unsubUnauthorized = onMobileUnauthorized(() => {
      void resetAuthGlobally('Session expired (401). Please sign in again.');
    });

    return () => {
      mounted = false;
      unsubUnauthorized();
    };
  }, [loadActiveProfile, resetAuthGlobally]);

  const signInWithUsername = useCallback(
    async (input: LoginWithUsernameInput): Promise<AuthProfileSummary> => {
      setLastAuthError(null);
      const config = getMobileConfig();

      const result = await loginWithUsername(
        {
          apiUrl: config.apiUrl,
        },
        input,
      );

      const bioMeta = await loadBiometricMetaFlag();
      const keepProtectedOnly = Boolean(bioMeta?.enabled && bioMeta.userId === result.user.id);
      await setStoredMobileSession(result, { persistUnprotected: !keepProtectedOnly });

      const freshProfile = await loadActiveProfile(result.user.id);
      if (!freshProfile) {
        await clearStoredMobileSession().catch(() => undefined);
        throw new Error('This account is inactive.');
      }

      queryClient.clear();
      setProfile(freshProfile);
      setStatus('authenticated');
      setPendingEnrollment({
        user: freshProfile,
        refreshToken: result.session.refresh_token,
      });
      return freshProfile;
    },
    [loadActiveProfile, queryClient],
  );

  const completeBiometricUnlock = useCallback(
    async (result: UsernameLoginResult): Promise<AuthProfileSummary> => {
      setLastAuthError(null);
      await setStoredMobileSession(result, { persistUnprotected: false });

      const freshProfile = await loadActiveProfile(result.user.id);
      if (!freshProfile) {
        await clearStoredMobileSession().catch(() => undefined);
        throw new Error('This account is inactive.');
      }

      queryClient.clear();
      setPendingEnrollment(null);
      setProfile(freshProfile);
      setStatus('authenticated');
      return freshProfile;
    },
    [loadActiveProfile, queryClient],
  );

  const refreshProfile = useCallback(async (): Promise<AuthProfileSummary | null> => {
    const session = await getStoredMobileSession();
    if (!session?.user) {
      return null;
    }

    const fresh = await loadActiveProfile(session.user.id);
    if (!fresh) {
      await resetAuthGlobally('Your session or account is no longer active.');
      return null;
    }

    setProfile((prev) => {
      if (
        prev &&
        prev.id === fresh.id &&
        prev.role === fresh.role &&
        prev.canteen_id === fresh.canteen_id &&
        prev.name === fresh.name &&
        prev.username === fresh.username
      ) {
        return prev;
      }
      void queryClient.invalidateQueries();
      return fresh;
    });
    return fresh;
  }, [loadActiveProfile, queryClient, resetAuthGlobally]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && status === 'authenticated') {
        void refreshProfile();
      }
    });
    return () => {
      sub.remove();
    };
  }, [refreshProfile, status]);

  const signOut = useCallback(async () => {
    setLastAuthError(null);
    await resetAuthGlobally();
  }, [resetAuthGlobally]);

  return (
    <AuthContext.Provider
      value={{
        status,
        profile,
        lastAuthError,
        pendingEnrollment,
        dismissPendingEnrollment,
        signInWithUsername,
        completeBiometricUnlock,
        refreshProfile,
        signOut,
        resetAuthGlobally,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
