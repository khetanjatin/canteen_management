import { z } from 'zod';
import { UuidSchema } from './auth.js';

export const SaleItemInputSchema = z.object({
  item_id: UuidSchema,
  quantity: z.number().positive('Quantity must be greater than 0'),
  unit_price: z.number().min(0, 'Unit price cannot be negative').optional(),
});
export type SaleItemInput = z.infer<typeof SaleItemInputSchema>;

export const CreateOrUpdateSaleRpcSchema = z.object({
  p_canteen_id: UuidSchema,
  p_items: z.array(SaleItemInputSchema).superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.item_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate item_id "${item.item_id}"`,
          path: [index, 'item_id'],
        });
      }
      seen.add(item.item_id);
    });
  }),
  p_cash: z.number().min(0).default(0),
  p_online: z.number().min(0).default(0),
  p_other: z.number().min(0).default(0),
  p_description: z.string().max(500).nullable().optional(),
  p_prev_adjustment: z.number().nullable().optional(),
  p_prev_reason: z.string().nullable().optional(),
});
export type CreateOrUpdateSaleRpcInput = z.infer<typeof CreateOrUpdateSaleRpcSchema>;

export const VerifySaleRpcSchema = z.object({
  p_sale_id: UuidSchema,
  p_adjustment: z.number().default(0),
  p_reason: z.string().nullable().optional(),
});
export type VerifySaleRpcInput = z.infer<typeof VerifySaleRpcSchema>;

export const UpdateVerificationRpcSchema = z.object({
  p_sale_id: UuidSchema,
  p_adjustment: z.number().default(0),
  p_reason: z.string().nullable().optional(),
});
export type UpdateVerificationRpcInput = z.infer<typeof UpdateVerificationRpcSchema>;

export const SupplyItemInputSchema = z.object({
  item_id: UuidSchema,
  quantity: z.number().refine((qty) => qty !== 0, 'Supply quantity must be non-zero'),
  unit_price: z.number().min(0, 'Unit price cannot be negative').optional(),
});
export type SupplyItemInput = z.infer<typeof SupplyItemInputSchema>;

export const CreateSupplyRpcSchema = z
  .object({
    p_from: UuidSchema,
    p_to: UuidSchema,
    p_items: z.array(SupplyItemInputSchema).min(1, 'At least one supply item is required'),
  })
  .refine((data) => data.p_from !== data.p_to, {
    message: 'Source and destination canteens must be different',
    path: ['p_to'],
  });
export type CreateSupplyRpcInput = z.infer<typeof CreateSupplyRpcSchema>;

export const RemoveSupplyItemRpcSchema = z.object({
  p_supply_item_id: UuidSchema,
});
export type RemoveSupplyItemRpcInput = z.infer<typeof RemoveSupplyItemRpcSchema>;

export const AdjustStockRpcSchema = z.object({
  p_canteen_id: UuidSchema,
  p_item_id: UuidSchema,
  p_new_quantity: z.number(),
  p_description: z.string().trim().min(1, 'Adjustment description is required'),
});
export type AdjustStockRpcInput = z.infer<typeof AdjustStockRpcSchema>;

export const LockCanteenRpcSchema = z.object({
  p_id: UuidSchema,
  p_reason: z.string().nullable().optional(),
});
export type LockCanteenRpcInput = z.infer<typeof LockCanteenRpcSchema>;

export const UnlockCanteenRpcSchema = z.object({
  p_id: UuidSchema,
});
export type UnlockCanteenRpcInput = z.infer<typeof UnlockCanteenRpcSchema>;

export const GetServerTimeRpcSchema = z.object({}).strict();
export type GetServerTimeRpcInput = z.infer<typeof GetServerTimeRpcSchema>;

export const ServerTimeResponseSchema = z.object({
  now: z.string(),
  business_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cutoff: z.number().int().min(0).max(23),
  timezone: z.string().min(1),
});
export type ServerTimeResponse = z.infer<typeof ServerTimeResponseSchema>;

export const GeneratePayrollRunRpcSchema = z.object({
  p_month: z.string().regex(/^\d{4}-\d{2}-01$/, 'p_month must be YYYY-MM-01'),
  p_canteen_id: UuidSchema.nullable().optional(),
});
export type GeneratePayrollRunRpcInput = z.infer<typeof GeneratePayrollRunRpcSchema>;

export const FinalizePayrollRunRpcSchema = z.object({
  p_run_id: UuidSchema,
});
export type FinalizePayrollRunRpcInput = z.infer<typeof FinalizePayrollRunRpcSchema>;

export const MarkPayslipPaidRpcSchema = z.object({
  p_payslip_id: UuidSchema,
  p_paid_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});
export type MarkPayslipPaidRpcInput = z.infer<typeof MarkPayslipPaidRpcSchema>;

export const ReopenPayrollRunRpcSchema = z.object({
  p_run_id: UuidSchema,
  p_reason: z.string().trim().min(1).nullable().optional(),
});
export type ReopenPayrollRunRpcInput = z.infer<typeof ReopenPayrollRunRpcSchema>;

export const CanteenTypeSchema = z.enum(['main', 'sub']);
export const StockModeSchema = z.enum(['standard', 'meter']);

export const UpsertCanteenSchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1, 'Canteen name is required').max(120),
  type: CanteenTypeSchema,
  location: z.string().trim().min(1, 'Location is required').max(200),
  contact_number: z.string().trim().min(3, 'Contact number is required').max(30),
  track_stock: z.boolean(),
  is_active: z.boolean().default(true),
});
export type UpsertCanteenInput = z.infer<typeof UpsertCanteenSchema>;

export const UpdateUserProfileSchema = z.object({
  name: z.string().trim().min(1, 'Full name is required').max(120),
  role: z.enum(['manager', 'admin', 'super_admin']),
  canteen_id: UuidSchema.nullable().optional(),
  is_active: z.boolean(),
});
export type UpdateUserProfileInput = z.infer<typeof UpdateUserProfileSchema>;

export const UpsertCategorySchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1, 'Category name is required').max(120),
  description: z.string().trim().max(500).nullable().optional(),
  stock_mode: StockModeSchema,
  is_active: z.boolean().default(true),
});
export type UpsertCategoryInput = z.infer<typeof UpsertCategorySchema>;

export const UpsertUnitSchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1, 'Unit name is required').max(80),
  abbreviation: z.string().trim().min(1, 'Abbreviation is required').max(20),
  description: z.string().trim().max(300).nullable().optional(),
  is_active: z.boolean().default(true),
});
export type UpsertUnitInput = z.infer<typeof UpsertUnitSchema>;

export const UpsertItemSchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1, 'Item name is required').max(140),
  name_hindi: z.string().trim().max(140).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  category_id: UuidSchema,
  unit_id: UuidSchema,
  mrp: z.number().min(0, 'MRP must be zero or positive'),
  is_active: z.boolean().default(true),
});
export type UpsertItemInput = z.infer<typeof UpsertItemSchema>;

const IsoDateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const TimeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Time must be HH:MM or HH:MM:SS');

export const UpsertStaffSchema = z
  .object({
    id: UuidSchema.optional(),
    employee_code: z.string().trim().min(1, 'Employee code is required').max(40),
    name: z.string().trim().min(1, 'Staff name is required').max(120),
    phone: z.string().trim().max(30).nullable().optional(),
    designation: z.string().trim().max(80).nullable().optional(),
    canteen_id: UuidSchema,
    shift_id: UuidSchema.nullable().optional(),
    user_id: UuidSchema.nullable().optional(),
    joined_on: IsoDateStringSchema,
    left_on: IsoDateStringSchema.nullable().optional(),
    is_active: z.boolean().default(true),
  })
  .refine((d) => !d.left_on || d.left_on >= d.joined_on, {
    message: 'Left date cannot be earlier than joined date',
    path: ['left_on'],
  });
export type UpsertStaffInput = z.infer<typeof UpsertStaffSchema>;

export const TransferStaffSchema = z.object({
  staff_id: UuidSchema,
  to_canteen_id: UuidSchema,
  effective_on: IsoDateStringSchema,
  new_shift_id: UuidSchema.nullable().optional(),
});
export type TransferStaffInput = z.infer<typeof TransferStaffSchema>;

export const UpsertShiftSchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1, 'Shift name is required').max(80),
  start_time: TimeStringSchema,
  end_time: TimeStringSchema,
  grace_minutes: z.number().int().min(0).max(180).nullable().optional(),
  canteen_id: UuidSchema.nullable().optional(),
  is_active: z.boolean().default(true),
});
export type UpsertShiftInput = z.infer<typeof UpsertShiftSchema>;

export const UpsertLeaveTypeSchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1, 'Leave type name is required').max(80),
  is_paid: z.boolean().default(true),
  annual_quota: z.number().min(0).max(366),
  is_active: z.boolean().default(true),
});
export type UpsertLeaveTypeInput = z.infer<typeof UpsertLeaveTypeSchema>;

export const UpsertLeaveAllocationSchema = z.object({
  staff_id: UuidSchema,
  leave_type_id: UuidSchema,
  year: z.number().int().min(2000).max(2100),
  days: z.number().min(0).max(366),
});
export type UpsertLeaveAllocationInput = z.infer<typeof UpsertLeaveAllocationSchema>;

export const BulkAllocateLeaveSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  canteen_id: UuidSchema.nullable().optional(),
  overwrite: z.boolean().default(false),
});
export type BulkAllocateLeaveInput = z.infer<typeof BulkAllocateLeaveSchema>;

export const AttendanceStatusSchema = z.enum([
  'present',
  'absent',
  'half_day',
  'leave',
  'week_off',
  'holiday',
]);

export const AdminUpsertAttendanceSchema = z
  .object({
    staff_id: UuidSchema,
    canteen_id: UuidSchema,
    business_date: IsoDateStringSchema,
    status: AttendanceStatusSchema,
    leave_type_id: UuidSchema.nullable().optional(),
    check_in: TimeStringSchema.nullable().optional(),
    check_out: TimeStringSchema.nullable().optional(),
    overtime_minutes: z.number().int().min(0).max(1440).default(0),
    note: z.string().trim().max(300).nullable().optional(),
  })
  .refine((d) => d.status !== 'leave' || Boolean(d.leave_type_id), {
    message: 'Select a leave type when status is leave',
    path: ['leave_type_id'],
  });
export type AdminUpsertAttendanceInput = z.infer<typeof AdminUpsertAttendanceSchema>;

export const BulkMarkAttendanceSchema = z
  .object({
    canteen_id: UuidSchema,
    dates: z.array(IsoDateStringSchema).min(1, 'Select at least one date'),
    status: AttendanceStatusSchema,
    staff_ids: z.array(UuidSchema).nullable().optional(),
    leave_type_id: UuidSchema.nullable().optional(),
    note: z.string().trim().max(300).nullable().optional(),
    overwrite: z.boolean().default(true),
  })
  .refine((d) => d.status !== 'leave' || Boolean(d.leave_type_id), {
    message: 'Select a leave type when status is leave',
    path: ['leave_type_id'],
  });
export type BulkMarkAttendanceInput = z.infer<typeof BulkMarkAttendanceSchema>;

export const GenerateMonthAttendanceSchema = z.object({
  canteen_id: UuidSchema,
  month: z.string().regex(/^\d{4}-\d{2}-01$/, 'Month must be YYYY-MM-01'),
  week_off_days: z.array(z.number().int().min(0).max(6)).default([0]),
  mode: z.enum(['holidays_and_weekoffs', 'full_month_default']).default('holidays_and_weekoffs'),
  overwrite: z.boolean().default(false),
});
export type GenerateMonthAttendanceInput = z.infer<typeof GenerateMonthAttendanceSchema>;

export const UpsertHolidaySchema = z.object({
  id: UuidSchema.optional(),
  holiday_date: IsoDateStringSchema,
  name: z.string().trim().min(1, 'Holiday name is required').max(120),
  canteen_id: UuidSchema.nullable().optional(),
});
export type UpsertHolidayInput = z.infer<typeof UpsertHolidaySchema>;

export const DayBasisSchema = z.enum(['calendar', 'fixed']);

export const UpsertSalaryStructureSchema = z
  .object({
    id: UuidSchema.optional(),
    staff_id: UuidSchema,
    effective_from: IsoDateStringSchema,
    base_salary: z.number().min(0, 'Base salary must be zero or positive'),
    overtime_rate_hour: z.number().min(0, 'Overtime rate must be zero or positive').default(0),
    pf_applicable: z.boolean().default(false),
    esi_applicable: z.boolean().default(false),
    day_basis: DayBasisSchema.default('calendar'),
    fixed_days: z.number().int().min(1).max(31).nullable().optional(),
  })
  .refine(
    (d) => d.day_basis !== 'fixed' || (typeof d.fixed_days === 'number' && d.fixed_days >= 1),
    {
      message: 'Fixed days (1–31) is required when day basis is fixed',
      path: ['fixed_days'],
    },
  );
export type UpsertSalaryStructureInput = z.infer<typeof UpsertSalaryStructureSchema>;

export const UpsertStatutoryRuleSchema = z.object({
  id: UuidSchema.optional(),
  code: z.string().trim().min(1, 'Rule code is required').max(30),
  employee_rate: z.number().min(0, 'Employee rate >= 0').max(100, 'Rate cannot exceed 100%'),
  employer_rate: z.number().min(0, 'Employer rate >= 0').max(100, 'Rate cannot exceed 100%'),
  wage_ceiling: z.number().min(0, 'Wage ceiling >= 0').nullable().optional(),
  effective_from: IsoDateStringSchema,
});
export type UpsertStatutoryRuleInput = z.infer<typeof UpsertStatutoryRuleSchema>;

export const CreateAdvanceSchema = z.object({
  staff_id: UuidSchema,
  amount: z.number().positive('Advance amount must be positive'),
  given_on: IsoDateStringSchema,
  recovery_per_month: z.number().positive('Monthly recovery must be positive'),
  note: z.string().trim().max(300).nullable().optional(),
});
export type CreateAdvanceInput = z.infer<typeof CreateAdvanceSchema>;

export const LineKindSchema = z.enum(['earning', 'deduction']);

export const SavePayslipLineSchema = z.object({
  line_id: UuidSchema.optional(),
  kind: LineKindSchema,
  label: z.string().trim().min(1, 'Label is required').max(100),
  amount: z.number().min(0, 'Amount must be zero or positive'),
});
export type SavePayslipLineInput = z.infer<typeof SavePayslipLineSchema>;

export const MarkRunAllPaidSchema = z.object({
  paid_on: IsoDateStringSchema.nullable().optional(),
});
export type MarkRunAllPaidInput = z.infer<typeof MarkRunAllPaidSchema>;

export const AlertRuleKeySchema = z.enum([
  'late_count_month',
  'absent_streak',
  'overtime_spike',
  'advance_ratio',
]);
export type AlertRuleKey = z.infer<typeof AlertRuleKeySchema>;

export const ResolveAlertSchema = z.object({
  note: z.string().trim().max(300).nullable().optional(),
});
export type ResolveAlertInput = z.infer<typeof ResolveAlertSchema>;

export const SnoozeAlertSchema = z.object({
  hours: z.number().int().min(1, 'Snooze at least 1 hour').max(720, 'Max snooze is 720 hours'),
});
export type SnoozeAlertInput = z.infer<typeof SnoozeAlertSchema>;

export const UpsertAlertRuleSchema = z.discriminatedUnion('key', [
  z.object({
    key: z.literal('late_count_month'),
    enabled: z.boolean(),
    notify_email: z.boolean(),
    config: z.object({
      max_late: z.number().int().min(1, 'Max late count must be at least 1').max(31),
    }),
  }),
  z.object({
    key: z.literal('absent_streak'),
    enabled: z.boolean(),
    notify_email: z.boolean(),
    config: z.object({
      min_streak: z.number().int().min(1, 'Streak threshold must be at least 1').max(31),
    }),
  }),
  z.object({
    key: z.literal('overtime_spike'),
    enabled: z.boolean(),
    notify_email: z.boolean(),
    config: z.object({
      max_overtime_minutes: z.number().int().min(0).max(20000),
    }),
  }),
  z.object({
    key: z.literal('advance_ratio'),
    enabled: z.boolean(),
    notify_email: z.boolean(),
    config: z.object({
      max_ratio: z.number().positive('Ratio must be positive').max(10),
    }),
  }),
]);
export type UpsertAlertRuleInput = z.infer<typeof UpsertAlertRuleSchema>;
