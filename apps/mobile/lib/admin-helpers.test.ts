import { describe, expect, it } from 'vitest';
import type { Canteen, SaleWithItems } from '@gla-canteen/shared';
import {
  canAdminEditTodaySale,
  canLockCanteen,
  canUnlockCanteen,
  getDefaultAdminCanteenId,
  getVerificationActionState,
} from './admin-helpers';

const MAIN_CANTEEN: Canteen = {
  id: '00000000-0000-0000-0000-000000000001',
  legacy_id: null,
  name: 'Main Store',
  location: 'Campus',
  contact_number: '9999999999',
  type: 'main',
  track_stock: false,
  is_locked: false,
  locked_by: null,
  locked_at: null,
  lock_reason: null,
  is_active: true,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};

const SUB_CANTEEN: Canteen = {
  ...MAIN_CANTEEN,
  id: '00000000-0000-0000-0000-000000000002',
  name: 'Block A',
  type: 'sub',
  track_stock: true,
};

function makeSale(overrides: Partial<SaleWithItems> = {}): SaleWithItems {
  return {
    id: '00000000-0000-0000-0000-000000000010',
    canteen_id: SUB_CANTEEN.id,
    business_date: '2026-12-21',
    total_amount: 500,
    cash_amount: 500,
    online_amount: 0,
    other_amount: 0,
    previous_day_adjustment: 0,
    previous_day_reason: null,
    next_day_adjustment: 0,
    next_day_reason: null,
    description: null,
    verified_by: null,
    verified_at: null,
    created_by: '00000000-0000-0000-0000-000000000099',
    created_at: '2026-12-21T10:00:00Z',
    updated_at: '2026-12-21T10:00:00Z',
    items: [],
    ...overrides,
  };
}

describe('admin-helpers', () => {
  it('enforces super_admin-only unlock and admin+ lock permissions', () => {
    expect(canLockCanteen('manager')).toBe(false);
    expect(canLockCanteen('admin')).toBe(true);
    expect(canLockCanteen('super_admin')).toBe(true);

    expect(canUnlockCanteen('manager')).toBe(false);
    expect(canUnlockCanteen('admin')).toBe(false);
    expect(canUnlockCanteen('super_admin')).toBe(true);
  });

  it('prefers active sub canteen as default admin selection', () => {
    expect(getDefaultAdminCanteenId([MAIN_CANTEEN, SUB_CANTEEN])).toBe(SUB_CANTEEN.id);
    expect(getDefaultAdminCanteenId([MAIN_CANTEEN])).toBe(MAIN_CANTEEN.id);
    expect(getDefaultAdminCanteenId([])).toBeNull();
  });

  it('evaluates admin daily sale edit capability across lock states', () => {
    expect(canAdminEditTodaySale({ role: 'admin', isToday: true, canteenLocked: false })).toBe(
      true,
    );
    expect(canAdminEditTodaySale({ role: 'admin', isToday: true, canteenLocked: true })).toBe(
      false,
    );
    expect(canAdminEditTodaySale({ role: 'super_admin', isToday: true, canteenLocked: true })).toBe(
      true,
    );
    expect(
      canAdminEditTodaySale({ role: 'super_admin', isToday: false, canteenLocked: false }),
    ).toBe(false);
  });

  it('determines verify vs re-verify state by verified_by and business_date', () => {
    const unverifiedToday = makeSale({ business_date: '2026-12-21', verified_by: null });
    expect(
      getVerificationActionState({
        role: 'admin',
        sale: unverifiedToday,
        todayBusinessDate: '2026-12-21',
      }),
    ).toMatchObject({ mode: 'verify', allowed: true });

    const verifiedToday = makeSale({
      business_date: '2026-12-21',
      verified_by: '00000000-0000-0000-0000-000000000088',
    });
    expect(
      getVerificationActionState({
        role: 'admin',
        sale: verifiedToday,
        todayBusinessDate: '2026-12-21',
      }),
    ).toMatchObject({ mode: 'reverify', allowed: true });

    const verifiedYesterday = makeSale({
      business_date: '2026-12-20',
      verified_by: '00000000-0000-0000-0000-000000000088',
    });
    expect(
      getVerificationActionState({
        role: 'super_admin',
        sale: verifiedYesterday,
        todayBusinessDate: '2026-12-21',
      }),
    ).toMatchObject({ mode: 'locked-old', allowed: false });
  });
});
