import type { Canteen, SaleWithItems, UserRole } from '@gla-canteen/shared';

export function isAdminOrSuperAdmin(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isSuperAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'super_admin';
}

export function canLockCanteen(role: UserRole | null | undefined): boolean {
  return isAdminOrSuperAdmin(role);
}

export function canUnlockCanteen(role: UserRole | null | undefined): boolean {
  return isSuperAdminRole(role);
}

export function getDefaultAdminCanteenId(canteens: readonly Canteen[]): string | null {
  const activeSub = canteens.find((c) => c.is_active && c.type === 'sub');
  if (activeSub) return activeSub.id;
  const activeAny = canteens.find((c) => c.is_active);
  if (activeAny) return activeAny.id;
  return canteens[0]?.id ?? null;
}

export function canAdminEditTodaySale(params: {
  role: UserRole | null | undefined;
  isToday: boolean;
  canteenLocked: boolean;
}): boolean {
  if (!params.isToday || !isAdminOrSuperAdmin(params.role)) return false;
  if (params.role === 'super_admin') return true;
  // Admin cannot mutate a locked canteen until a super_admin unlocks it
  return !params.canteenLocked;
}

export interface VerificationActionState {
  mode: 'none' | 'verify' | 'reverify' | 'locked-old';
  allowed: boolean;
  label: string;
  hint: string;
}

export function getVerificationActionState(params: {
  role: UserRole | null | undefined;
  sale: SaleWithItems | null;
  todayBusinessDate: string;
}): VerificationActionState {
  const { role, sale, todayBusinessDate } = params;
  if (!sale) {
    return {
      mode: 'none',
      allowed: false,
      label: 'No Sale to Verify',
      hint: 'Create a sale first before verifying.',
    };
  }

  if (!isAdminOrSuperAdmin(role)) {
    return {
      mode: 'none',
      allowed: false,
      label: 'Restricted',
      hint: 'Only admin or super_admin can verify sales.',
    };
  }

  if (!sale.verified_by) {
    return {
      mode: 'verify',
      allowed: true,
      label: 'Verify & Lock Canteen',
      hint: 'Verifying records the next-day adjustment and automatically locks the canteen.',
    };
  }

  if (sale.business_date === todayBusinessDate) {
    return {
      mode: 'reverify',
      allowed: true,
      label: 'Re-verify (Update Adj)',
      hint: 'Re-verification updates next-day adjustment on today’s sale even while locked.',
    };
  }

  return {
    mode: 'locked-old',
    allowed: false,
    label: 'Verified (Past Date)',
    hint: 'Verification can only be updated on the current business date.',
  };
}
