import { useMutation, useQuery } from '@tanstack/react-query';
import { changeOwnPassword, type Canteen, type ChangePasswordInput } from '@gla-canteen/shared';
import { getMobileApiClient, getValidMobileAccessToken } from '@/lib/api-client';
import { getMobileConfig } from '@/lib/config';
import { mobileQueryKeys } from '@/lib/query-client';
import { useAuth } from '@/providers/auth-provider';

export function useCanteensQuery(enabled = true) {
  const { status } = useAuth();
  return useQuery({
    queryKey: mobileQueryKeys.canteens,
    enabled: enabled && status === 'authenticated',
    staleTime: 2 * 60_000,
    queryFn: async (): Promise<Canteen[]> => {
      const api = getMobileApiClient();
      const { data, error } = await api
        .from('canteens')
        .select('*')
        .eq('is_active', true)
        .order('name', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCanteenByIdQuery(canteenId: string | null | undefined) {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['canteen', canteenId ?? 'none'],
    enabled: Boolean(canteenId) && status === 'authenticated',
    staleTime: 30_000,
    queryFn: async (): Promise<Canteen | null> => {
      if (!canteenId) return null;
      const api = getMobileApiClient();
      const { data, error } = await api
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
      const config = getMobileConfig();
      const accessToken = await getValidMobileAccessToken();

      if (!accessToken) {
        const err = new Error('Session expired. Sign in again.') as Error & { status?: number };
        err.status = 401;
        throw err;
      }

      return changeOwnPassword(
        {
          apiUrl: config.apiUrl,
          accessToken,
        },
        input,
      );
    },
  });
}
