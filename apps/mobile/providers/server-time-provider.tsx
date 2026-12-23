import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { businessDate, ServerTimeResponseSchema } from '@gla-canteen/shared';
import { mobileQueryKeys } from '@/lib/query-client';
import { getMobileSupabaseClient } from '@/lib/supabase';
import { useAuth } from './auth-provider';

export interface ServerTimeContextValue {
  serverNow: string;
  businessDate: string;
  timezone: string;
  cutoff: number;
  isSynced: boolean;
  isFetching: boolean;
  refreshServerTime: () => Promise<void>;
}

const ServerTimeContext = createContext<ServerTimeContextValue | null>(null);

export function ServerTimeProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();

  const query = useQuery({
    queryKey: mobileQueryKeys.serverTime,
    enabled: status === 'authenticated',
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('get_server_time');
      if (error) {
        throw error;
      }
      return ServerTimeResponseSchema.parse(data);
    },
  });

  const fallbackNow = new Date();
  const value: ServerTimeContextValue = query.data
    ? {
        serverNow: query.data.now,
        businessDate: query.data.business_date,
        timezone: query.data.timezone,
        cutoff: query.data.cutoff,
        isSynced: true,
        isFetching: query.isFetching,
        refreshServerTime: async () => {
          await query.refetch();
        },
      }
    : {
        serverNow: fallbackNow.toISOString(),
        businessDate: businessDate(fallbackNow, 'Asia/Kolkata', 2),
        timezone: 'Asia/Kolkata',
        cutoff: 2,
        isSynced: false,
        isFetching: query.isFetching,
        refreshServerTime: async () => {
          await query.refetch();
        },
      };

  return <ServerTimeContext.Provider value={value}>{children}</ServerTimeContext.Provider>;
}

export function useServerTime(): ServerTimeContextValue {
  const ctx = useContext(ServerTimeContext);
  if (!ctx) {
    throw new Error('useServerTime must be used inside ServerTimeProvider');
  }
  return ctx;
}
