'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { ActiveProfileIdentity } from '@/lib/rbac';
import { apiFetch } from '@/lib/api-client';
import { getBasePath, withBasePath } from '@/lib/paths';

interface AuthContextValue {
  profile: ActiveProfileIdentity;
  signingOut: boolean;
  setProfile: (profile: ActiveProfileIdentity) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  initialProfile,
  children,
}: {
  initialProfile: ActiveProfileIdentity;
  children: ReactNode;
}) {
  // Cached in React context from the persistent (dashboard) Server Layout:
  // client navigations across dashboard routes reuse this without refetching profiles.
  const [profile, setProfile] = useState<ActiveProfileIdentity>(initialProfile);
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      const response = await apiFetch('/api/auth/logout', { method: 'POST' });
      const data = (await response.json().catch(() => ({}))) as { loginUrl?: string };
      window.location.assign(data.loginUrl ?? withBasePath('/login', getBasePath()));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <AuthContext.Provider value={{ profile, signingOut, setProfile, signOut }}>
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
