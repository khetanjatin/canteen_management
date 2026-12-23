import type { Database, Enums, Tables } from './database.types.js';

// Enum domain aliases
export type UserRole = Enums<'user_role'>;
export type CanteenType = Enums<'canteen_type'>;
export type StockMode = Enums<'stock_mode'>;
export type MovementKind = Enums<'movement_kind'>;
export type AttendanceStatus = Enums<'attendance_status'>;
export type PayrollStatus = Enums<'payroll_status'>;
export type LineKind = Enums<'line_kind'>;

// Core & inventory domain rows
export type AppSettingRow = Tables<'app_settings'>;
export type Canteen = Tables<'canteens'>;
export type Profile = Tables<'profiles'>;
export type Category = Tables<'categories'>;
export type Unit = Tables<'units'>;
export type Item = Tables<'items'>;
export type StockMovement = Tables<'stock_movements'>;
export type Stock = Tables<'stock'>;
export type StockHistory = Tables<'stock_history'>;
export type Supply = Tables<'supplies'>;
export type SupplyItem = Tables<'supply_items'>;
export type Sale = Tables<'sales'>;
export type SaleItem = Tables<'sale_items'>;

// Staff, attendance, leave & payroll domain rows
export type Shift = Tables<'shifts'>;
export type Holiday = Tables<'holidays'>;
export type Staff = Tables<'staff'>;
export type StaffTransfer = Tables<'staff_transfers'>;
export type LeaveType = Tables<'leave_types'>;
export type LeaveAllocation = Tables<'leave_allocations'>;
export type Attendance = Tables<'attendance'>;
export type SalaryStructure = Tables<'salary_structures'>;
export type StatutoryRule = Tables<'statutory_rules'>;
export type Advance = Tables<'advances'>;
export type PayrollRun = Tables<'payroll_runs'>;
export type Payslip = Tables<'payslips'>;
export type PayslipLine = Tables<'payslip_lines'>;
export type AdvanceRecovery = Tables<'advance_recoveries'>;
export type AlertRule = Tables<'alert_rules'>;
export type Alert = Tables<'alerts'>;
export type AuditLogEntry = Tables<'audit_log'>;
export type BackupRun = Tables<'backup_runs'>;
export type ClearDataRequest = Tables<'clear_data_requests'>;

// Views
export type StaffMonthStats = Database['public']['Views']['staff_month_stats']['Row'];
export type CanteenDayProductivity = Database['public']['Views']['canteen_day_productivity']['Row'];

// Composite RPC response shapes
export interface SaleWithItems extends Sale {
  items: SaleItem[];
}

export interface SupplyWithItems extends Supply {
  items: SupplyItem[];
}

export interface RemoveSupplyItemResult {
  supply_id: string;
  removed_item_id: string;
  compensating_item: SupplyItem;
  supply_deleted: boolean;
}

export interface AdjustStockResult {
  canteen_id: string;
  item_id: string;
  business_date: string;
  previous_quantity: number;
  new_quantity: number;
  delta: number;
}

export interface ServerTimeInfo {
  now: string;
  business_date: string;
  cutoff: number;
  timezone: string;
}

export type DayBasis = 'calendar' | 'fixed';
