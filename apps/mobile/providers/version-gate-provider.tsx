import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ForceUpdateScreen } from '@/components/force-update-screen';
import { getMobileConfig } from '@/lib/config';
import { mobileQueryKeys } from '@/lib/query-client';
import { getMobileSupabaseClient } from '@/lib/supabase';
import { evaluateVersionGate, type VersionGateState } from '@/lib/version-gate';

interface VersionGateContextValue {
  gate: VersionGateState;
  isChecking: boolean;
  recheck: () => Promise<void>;
}

const VersionGateContext = createContext<VersionGateContextValue | null>(null);

export function VersionGateProvider({ children }: { children: ReactNode }) {
  const config = getMobileConfig();

  const query = useQuery({
    queryKey: mobileQueryKeys.versionGate,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('get_mobile_version_config');
      if (error) {
        throw error;
      }
      const raw = (data ?? {}) as { min_version?: string; current_version?: string };
      return {
        minVersion: typeof raw.min_version === 'string' ? raw.min_version : null,
        currentVersion: typeof raw.current_version === 'string' ? raw.current_version : null,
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

  const recheck = async () => {
    await query.refetch();
  };

  if (gate.blocked) {
    return (
      <VersionGateContext.Provider value={{ gate, isChecking: query.isFetching, recheck }}>
        <ForceUpdateScreen gate={gate} checking={query.isFetching} onRetry={() => void recheck()} />
      </VersionGateContext.Provider>
    );
  }

  return (
    <VersionGateContext.Provider value={{ gate, isChecking: query.isFetching, recheck }}>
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
