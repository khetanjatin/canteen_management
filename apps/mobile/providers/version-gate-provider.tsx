import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { UserRole } from '@gla-canteen/shared';
import { ForceUpdateScreen } from '@/components/force-update-screen';
import {
  DEFAULT_BIOMETRIC_POLICY,
  type BiometricSettingsPolicy,
} from '@/features/biometrics/types';
import { getMobileApiClient } from '@/lib/api-client';
import { getMobileConfig } from '@/lib/config';
import { mobileQueryKeys } from '@/lib/query-client';
import { evaluateVersionGate, type VersionGateState } from '@/lib/version-gate';

interface VersionGateContextValue {
  gate: VersionGateState;
  biometricPolicy: BiometricSettingsPolicy;
  isChecking: boolean;
  recheck: () => Promise<void>;
}

const VersionGateContext = createContext<VersionGateContextValue | null>(null);

function parseAllowedRoles(raw: unknown): UserRole[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_BIOMETRIC_POLICY.allowedRoles;
  }
  return raw.filter(
    (item): item is UserRole => item === 'manager' || item === 'admin' || item === 'super_admin',
  );
}

export function VersionGateProvider({ children }: { children: ReactNode }) {
  const config = getMobileConfig();

  const query = useQuery({
    queryKey: mobileQueryKeys.versionGate,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const api = getMobileApiClient();
      const { data, error } = await api.rpc('get_mobile_version_config');
      if (error) {
        throw error;
      }
      const raw = (data ?? {}) as {
        min_version?: string;
        current_version?: string;
        biometric_login_enabled?: boolean;
        biometric_lock_timeout_minutes?: number;
        biometric_allowed_roles?: unknown;
      };
      return {
        minVersion: typeof raw.min_version === 'string' ? raw.min_version : null,
        currentVersion: typeof raw.current_version === 'string' ? raw.current_version : null,
        biometricPolicy: {
          enabled:
            typeof raw.biometric_login_enabled === 'boolean'
              ? raw.biometric_login_enabled
              : DEFAULT_BIOMETRIC_POLICY.enabled,
          lockTimeoutMinutes:
            typeof raw.biometric_lock_timeout_minutes === 'number' &&
            Number.isFinite(raw.biometric_lock_timeout_minutes)
              ? Math.max(0, Math.floor(raw.biometric_lock_timeout_minutes))
              : DEFAULT_BIOMETRIC_POLICY.lockTimeoutMinutes,
          allowedRoles: parseAllowedRoles(raw.biometric_allowed_roles),
        },
      };
    },
  });

  // Network / RPC failure intentionally fails open so offline/flaky networks do not lock users out
  const gate = evaluateVersionGate({
    installedVersion: config.appVersion,
    minVersion: query.data?.minVersion,
    currentVersion: query.data?.currentVersion,
    fetchFailed: query.isError,
  });

  const biometricPolicy = query.data?.biometricPolicy ?? DEFAULT_BIOMETRIC_POLICY;

  const recheck = async () => {
    await query.refetch();
  };

  if (gate.blocked) {
    return (
      <VersionGateContext.Provider
        value={{ gate, biometricPolicy, isChecking: query.isFetching, recheck }}
      >
        <ForceUpdateScreen gate={gate} checking={query.isFetching} onRetry={() => void recheck()} />
      </VersionGateContext.Provider>
    );
  }

  return (
    <VersionGateContext.Provider
      value={{ gate, biometricPolicy, isChecking: query.isFetching, recheck }}
    >
      {children}
    </VersionGateContext.Provider>
  );
}

export function useVersionGate(): VersionGateContextValue {
  const ctx = useContext(VersionGateContext);
  if (!ctx) {
    throw new Error('useVersionGate must be used inside VersionGateProvider');
  }
  return ctx;
}
