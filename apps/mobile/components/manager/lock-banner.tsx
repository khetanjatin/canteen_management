import type { Canteen } from '@gla-canteen/shared';
import { LockBanner } from '@/components/ui';

export function CanteenLockBanner({ canteen }: { canteen: Canteen | null | undefined }) {
  if (!canteen?.is_locked) {
    return null;
  }

  return <LockBanner title={`${canteen.name} is locked`} reason={canteen.lock_reason} />;
}
