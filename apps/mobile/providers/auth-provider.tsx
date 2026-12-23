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
} from '@gla-canteen/shared';
import { getMobileConfig } from '@/lib/config';
import type { MobileAuthStatus } from '@/lib/routing';
import { getMobileSupabaseClient, onMobileUnauthorized } from '@/lib/supabase';

interface AuthContextValue {
  status: MobileAuthStatus;
  profile: AuthProfileSummary | null;
  lastAuthError: string | null;
  signInWithUsername: (input: LoginWithUsernameInput) => Promise<AuthProfileSummary>;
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
  const resettingRef = useRef(false);

  const loadActiveProfile = useCallback(
    async (userId: string): Promise<AuthProfileSummary | null> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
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
        const supabase = getMobileSupabaseClient();
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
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

  // Restore token from expo-secure-store and subscribe to global 401 + auth state changes
  useEffect(() => {
    let mounted = true;
    const supabase = getMobileSupabaseClient();

    async function bootstrapSession() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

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

    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        queryClient.clear();
        setProfile(null);
        setStatus('unauthenticated');
      }
    });

    const unsubUnauthorized = onMobileUnauthorized(() => {
      void resetAuthGlobally('Session expired (401). Please sign in again.');
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
      unsubUnauthorized();
    };
  }, [loadActiveProfile, queryClient, resetAuthGlobally]);

  const signInWithUsername = useCallback(
    async (input: LoginWithUsernameInput): Promise<AuthProfileSummary> => {
      setLastAuthError(null);
      const config = getMobileConfig();
      const supabase = getMobileSupabaseClient();

      const result = await loginWithUsername(
        {
          supabaseUrl: config.supabaseUrl,
          anonKey: config.supabaseAnonKey,
        },
        input,
      );

      const { error: setErr } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });
      if (setErr) {
        throw new Error(setErr.message);
      }

      const freshProfile = await loadActiveProfile(result.user.id);
      if (!freshProfile) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        throw new Error('This account is inactive.');
      }

      queryClient.clear();
      setProfile(freshProfile);
      setStatus('authenticated');
      return freshProfile;
    },
    [loadActiveProfile, queryClient],
  );

  const refreshProfile = useCallback(async (): Promise<AuthProfileSummary | null> => {
    const supabase = getMobileSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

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
        signInWithUsername,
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
