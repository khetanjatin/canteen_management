import type { CanteenSupabaseClient } from '@gla-canteen/shared';
import type { Logger } from '../logger.js';

export interface AutoUnlockResult {
  unlocked_count: number;
  canteen_ids: string[];
}

export async function runAutoUnlockJob(params: {
  supabase: CanteenSupabaseClient;
  logger: Logger;
  reason?: string;
}): Promise<AutoUnlockResult> {
  const { supabase, logger, reason = 'Auto-unlock scheduled job' } = params;

  const { data, error } = await supabase.rpc('unlock_all_locked_canteens', {
    p_reason: reason,
  });

  if (error) {
    throw new Error(`unlock_all_locked_canteens failed: ${error.message}`);
  }

  const result = (data ?? { unlocked_count: 0, canteen_ids: [] }) as unknown as AutoUnlockResult;
  logger.info('auto_unlock.completed', {
    unlocked_count: result.unlocked_count,
    canteen_ids: result.canteen_ids,
  });
  return result;
}
