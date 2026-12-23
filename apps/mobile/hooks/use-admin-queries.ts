import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AdjustStockRpcSchema,
  LockCanteenRpcSchema,
  UnlockCanteenRpcSchema,
  UpdateVerificationRpcSchema,
  VerifySaleRpcSchema,
  type AdjustStockRpcInput,
  type LockCanteenRpcInput,
  type SaleWithItems,
  type UnlockCanteenRpcInput,
  type UpdateVerificationRpcInput,
  type VerifySaleRpcInput,
} from '@gla-canteen/shared';
import { managerQueryKeys } from '@/hooks/use-manager-queries';
import { mobileQueryKeys } from '@/lib/query-client';
import { getMobileSupabaseClient } from '@/lib/supabase';

export function useLockCanteenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LockCanteenRpcInput) => {
      const parsed = LockCanteenRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('lock_canteen', {
        p_id: parsed.p_id,
        p_reason: parsed.p_reason ?? undefined,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.canteens });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.canteen(vars.p_id) });
    },
  });
}

export function useUnlockCanteenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UnlockCanteenRpcInput) => {
      const parsed = UnlockCanteenRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('unlock_canteen', {
        p_id: parsed.p_id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.canteens });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.canteen(vars.p_id) });
    },
  });
}

export function useAdjustStockMutation(canteenId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AdjustStockRpcInput) => {
      const parsed = AdjustStockRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('adjust_stock', {
        p_canteen_id: parsed.p_canteen_id,
        p_item_id: parsed.p_item_id,
        p_new_quantity: parsed.p_new_quantity,
        p_description: parsed.p_description,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: managerQueryKeys.stock(canteenId) });
      void queryClient.invalidateQueries({
        queryKey: ['manager', 'stock-history', canteenId],
      });
    },
  });
}

export function useVerifySaleMutation(canteenId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: VerifySaleRpcInput): Promise<SaleWithItems> => {
      const parsed = VerifySaleRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('verify_sale', {
        p_sale_id: parsed.p_sale_id,
        p_adjustment: parsed.p_adjustment,
        p_reason: parsed.p_reason ?? undefined,
      });
      if (error) throw error;
      return data as unknown as SaleWithItems;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['manager', 'sales', canteenId] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.canteens });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.canteen(canteenId) });
    },
  });
}

export function useUpdateVerificationMutation(canteenId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateVerificationRpcInput): Promise<SaleWithItems> => {
      const parsed = UpdateVerificationRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('update_verification', {
        p_sale_id: parsed.p_sale_id,
        p_adjustment: parsed.p_adjustment,
        p_reason: parsed.p_reason ?? undefined,
      });
      if (error) throw error;
      return data as unknown as SaleWithItems;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['manager', 'sales', canteenId] });
    },
  });
}
