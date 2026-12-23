import { useMutation, useQuery } from '@tanstack/react-query';
import { changeOwnPassword, type Canteen, type ChangePasswordInput } from '@gla-canteen/shared';
import { getMobileConfig } from '@/lib/config';
import { mobileQueryKeys } from '@/lib/query-client';
import { getMobileSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export function useCanteensQuery() {
  const { status } = useAuth();
  return useQuery({
    queryKey: mobileQueryKeys.canteens,
    enabled: status === 'authenticated',
    staleTime: 60_000,
    queryFn: async (): Promise<Canteen[]> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('canteens')
        .select('*')
        .order('type', { ascending: true })
        .order('name', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCanteenByIdQuery(canteenId: string | null | undefined) {
  const { status } = useAuth();
  return useQuery({
    queryKey: mobileQueryKeys.canteen(canteenId ?? ''),
    enabled: status === 'authenticated' && Boolean(canteenId),
    staleTime: 30_000,
    queryFn: async (): Promise<Canteen | null> => {
      if (!canteenId) return null;
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('canteens')
        .select('*')
        .eq('id', canteenId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useChangePasswordMutation() {
  return useMutation({
    mutationFn: async (input: ChangePasswordInput) => {
      const supabase = getMobileSupabaseClient();
      const config = getMobileConfig();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        const err = new Error('Session expired. Sign in again.') as Error & { status?: number };
        err.status = 401;
        throw err;
      }

      return changeOwnPassword(
        {
          supabaseUrl: config.supabaseUrl,
          anonKey: config.supabaseAnonKey,
          accessToken: session.access_token,
        },
        input,
      );
    },
  });
}
