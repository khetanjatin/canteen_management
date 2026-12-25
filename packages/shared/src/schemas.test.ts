import { describe, expect, it } from 'vitest';
import {
  AdjustStockRpcSchema,
  CreateOrUpdateSaleRpcSchema,
  CreateSupplyRpcSchema,
  FinalizePayrollRunRpcSchema,
  GeneratePayrollRunRpcSchema,
  GetServerTimeRpcSchema,
  LockCanteenRpcSchema,
  MarkPayslipPaidRpcSchema,
  RemoveSupplyItemRpcSchema,
  ReopenPayrollRunRpcSchema,
  UnlockCanteenRpcSchema,
  UpdateUserProfileSchema,
  UpdateVerificationRpcSchema,
  UpsertCanteenSchema,
  UpsertCategorySchema,
  UpsertItemSchema,
  UpsertUnitSchema,
  VerifySaleRpcSchema,
} from './schemas.js';
import {
  APP_SETTING_KEYS,
  DEFAULT_SETTINGS,
  parseSettingValue,
  parseSettingsRows,
} from './settings.js';

const CANTEEN_MAIN = '10000000-0000-0000-0000-000000000001';
const CANTEEN_SUB1 = '10000000-0000-0000-0000-000000000002';
const ITEM_1 = '40000000-0000-0000-0000-000000000001';
const SALE_1 = 'cccccccc-0000-0000-0000-000000000001';

describe('RPC Zod schemas', () => {
  it('validates create_or_update_sale inputs and rejects duplicate item_id', () => {
    const valid = CreateOrUpdateSaleRpcSchema.parse({
      p_canteen_id: CANTEEN_SUB1,
      p_items: [{ item_id: ITEM_1, quantity: 3, unit_price: 15 }],
      p_cash: 45,
    });
    expect(valid.p_online).toBe(0);
    expect(valid.p_other).toBe(0);

    expect(() =>
      CreateOrUpdateSaleRpcSchema.parse({
        p_canteen_id: CANTEEN_SUB1,
        p_items: [
          { item_id: ITEM_1, quantity: 1 },
          { item_id: ITEM_1, quantity: 2 },
        ],
      }),
    ).toThrow(/Duplicate item_id/);
  });

  it('validates verify_sale and update_verification inputs', () => {
    expect(VerifySaleRpcSchema.parse({ p_sale_id: SALE_1 }).p_adjustment).toBe(0);
    expect(
      UpdateVerificationRpcSchema.parse({ p_sale_id: SALE_1, p_adjustment: -10, p_reason: 'Fix' }),
    ).toEqual({ p_sale_id: SALE_1, p_adjustment: -10, p_reason: 'Fix' });
  });

  it('validates create_supply and remove_supply_item inputs', () => {
    expect(
      CreateSupplyRpcSchema.parse({
        p_from: CANTEEN_MAIN,
        p_to: CANTEEN_SUB1,
        p_items: [{ item_id: ITEM_1, quantity: -5 }],
      }),
    ).toBeDefined();

    expect(() =>
      CreateSupplyRpcSchema.parse({
        p_from: CANTEEN_SUB1,
        p_to: CANTEEN_SUB1,
        p_items: [{ item_id: ITEM_1, quantity: 5 }],
      }),
    ).toThrow();

    expect(() =>
      CreateSupplyRpcSchema.parse({
        p_from: CANTEEN_MAIN,
        p_to: CANTEEN_SUB1,
        p_items: [{ item_id: ITEM_1, quantity: 0 }],
      }),
    ).toThrow();

    expect(RemoveSupplyItemRpcSchema.parse({ p_supply_item_id: ITEM_1 })).toBeDefined();
  });

  it('validates adjust_stock, lock_canteen, unlock_canteen, and get_server_time', () => {
    expect(
      AdjustStockRpcSchema.parse({
        p_canteen_id: CANTEEN_SUB1,
        p_item_id: ITEM_1,
        p_new_quantity: 25,
        p_description: 'Physical recount',
      }),
    ).toBeDefined();
    expect(() =>
      AdjustStockRpcSchema.parse({
        p_canteen_id: CANTEEN_SUB1,
        p_item_id: ITEM_1,
        p_new_quantity: 25,
        p_description: '   ',
      }),
    ).toThrow();

    expect(LockCanteenRpcSchema.parse({ p_id: CANTEEN_SUB1 })).toBeDefined();
    expect(UnlockCanteenRpcSchema.parse({ p_id: CANTEEN_SUB1 })).toBeDefined();
    expect(GetServerTimeRpcSchema.parse({})).toEqual({});

    expect(GeneratePayrollRunRpcSchema.parse({ p_month: '2026-12-01' })).toBeDefined();
    expect(() => GeneratePayrollRunRpcSchema.parse({ p_month: '2026-12-02' })).toThrow();
    expect(FinalizePayrollRunRpcSchema.parse({ p_run_id: SALE_1 })).toBeDefined();
    expect(
      MarkPayslipPaidRpcSchema.parse({ p_payslip_id: SALE_1, p_paid_on: '2026-12-31' }),
    ).toBeDefined();
    expect(
      ReopenPayrollRunRpcSchema.parse({ p_run_id: SALE_1, p_reason: 'Fix overtime' }),
    ).toBeDefined();
  });
});

describe('app_settings schemas & defaults', () => {
  it('defines defaults for all 24 settings keys', () => {
    expect(APP_SETTING_KEYS).toHaveLength(24);
    for (const key of APP_SETTING_KEYS) {
      expect(parseSettingValue(key, DEFAULT_SETTINGS[key])).toEqual(DEFAULT_SETTINGS[key]);
    }
    expect(DEFAULT_SETTINGS.biometric_login_enabled).toBe(true);
    expect(DEFAULT_SETTINGS.biometric_lock_timeout_minutes).toBe(5);
    expect(DEFAULT_SETTINGS.biometric_allowed_roles).toEqual(['manager', 'admin', 'super_admin']);
  });

  it('parses settings rows over defaults and rejects invalid values', () => {
    const parsed = parseSettingsRows([
      { key: 'timezone', value: 'UTC' },
      { key: 'business_day_cutoff_hours', value: 4 },
      { key: 'backup_recipients', value: ['ops@gla.ac.in'] },
      { key: 'unknown_future_key', value: 123 },
    ]);

    expect(parsed.timezone).toBe('UTC');
    expect(parsed.business_day_cutoff_hours).toBe(4);
    expect(parsed.backup_recipients).toEqual(['ops@gla.ac.in']);
    expect(parsed.smtp_port).toBe(587);
    expect(parsed.require_second_super_admin_for_clear).toBe(true);

    expect(() => parseSettingValue('business_day_cutoff_hours', 24)).toThrow();
    expect(() => parseSettingValue('auto_unlock_time', '25:00')).toThrow();
    expect(() => parseSettingValue('backup_recipients', ['not-an-email'])).toThrow();
  });

  it('validates master-data canteen, user update, category, unit, and item schemas', () => {
    expect(
      UpsertCanteenSchema.parse({
        name: 'North Gate Canteen',
        type: 'sub',
        location: 'Gate 2',
        contact_number: '+91-9876543210',
        track_stock: true,
        is_active: true,
      }).track_stock,
    ).toBe(true);

    expect(
      UpdateUserProfileSchema.parse({
        name: 'Suresh',
        role: 'manager',
        canteen_id: CANTEEN_SUB1,
        is_active: false,
      }).is_active,
    ).toBe(false);

    expect(
      UpsertCategorySchema.parse({
        name: 'Coffee Machines',
        stock_mode: 'meter',
      }).stock_mode,
    ).toBe('meter');

    expect(
      UpsertUnitSchema.parse({
        name: 'Glass',
        abbreviation: 'gls',
      }).abbreviation,
    ).toBe('gls');

    expect(() =>
      UpsertItemSchema.parse({
        name: 'Chai',
        name_hindi: 'चाय',
        category_id: CANTEEN_MAIN,
        unit_id: CANTEEN_SUB1,
        mrp: -5,
      }),
    ).toThrow();
  });
});
