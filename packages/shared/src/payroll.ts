import { round2, sumMoney } from './money.js';
import type { DayBasis, LineKind } from './types.js';

export interface PayrollAttendanceCounts {
  present: number;
  half_days: number;
  paid_leave: number;
  week_off: number;
  holiday: number;
  absent: number;
  unpaid_leave: number;
}

export interface PayrollSalaryStructureInput {
  base_salary: number;
  overtime_rate_hour: number;
  pf_applicable: boolean;
  esi_applicable: boolean;
  day_basis: DayBasis;
  fixed_days?: number | null;
}

export interface PayrollStatutoryRuleInput {
  code: string;
  employee_rate: number;
  employer_rate: number;
  wage_ceiling: number | null;
  effective_from: string;
}

export interface PayrollAdvanceInput {
  advance_id: string;
  recovery_per_month: number;
  outstanding: number;
}

export interface PayrollLineInput {
  kind: LineKind;
  label: string;
  amount: number;
}

export interface CalculatePayslipInput {
  month: string; // 'YYYY-MM-01'
  structure: PayrollSalaryStructureInput;
  attendance: PayrollAttendanceCounts;
  overtime_hours?: number;
  lines?: readonly PayrollLineInput[];
  extra_bonus?: number;
  extra_deductions?: number;
  statutory_rules?: readonly PayrollStatutoryRuleInput[];
  advances?: readonly PayrollAdvanceInput[];
}

export interface AdvanceRecoveryBreakdown {
  advance_id: string;
  amount: number;
}

export interface CalculatePayslipResult {
  month_days: number;
  denominator_days: number;
  present_days: number;
  paid_leave_days: number;
  payable_days: number;
  unpaid_days: number;
  overtime_hours: number;
  base_pay: number;
  overtime_pay: number;
  bonus: number;
  other_deductions: number;
  advance_recovery: number;
  advance_recoveries: AdvanceRecoveryBreakdown[];
  pf_employee: number;
  esi_employee: number;
  pf_employer: number;
  esi_employer: number;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
}

const ISO_MONTH_FIRST_DAY_RE = /^(\d{4})-(\d{2})-01$/;

export function getMonthCalendarDays(month: string): number {
  const match = ISO_MONTH_FIRST_DAY_RE.exec(month);
  if (!match) {
    throw new RangeError(`month must be formatted as YYYY-MM-01, got "${month}"`);
  }
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  if (monthNum < 1 || monthNum > 12) {
    throw new RangeError(`Invalid month number in "${month}"`);
  }
  return new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
}

export function selectStatutoryRule(
  rules: readonly PayrollStatutoryRuleInput[],
  code: string,
  month: string,
): PayrollStatutoryRuleInput | null {
  let selected: PayrollStatutoryRuleInput | null = null;
  for (const rule of rules) {
    if (rule.code !== code || rule.effective_from > month) {
      continue;
    }
    if (!selected || rule.effective_from > selected.effective_from) {
      selected = rule;
    }
  }
  return selected;
}

export function calculateStatutoryContribution(
  wage: number,
  rule: Pick<PayrollStatutoryRuleInput, 'employee_rate' | 'employer_rate' | 'wage_ceiling'> | null,
): { employee: number; employer: number; cappedWage: number } {
  if (!rule || wage <= 0) {
    return { employee: 0, employer: 0, cappedWage: 0 };
  }
  const cappedWage =
    rule.wage_ceiling !== null && rule.wage_ceiling !== undefined
      ? Math.min(wage, rule.wage_ceiling)
      : wage;

  return {
    employee: round2((rule.employee_rate / 100) * cappedWage),
    employer: round2((rule.employer_rate / 100) * cappedWage),
    cappedWage: round2(cappedWage),
  };
}

export function calculateAdvanceRecoveries(advances: readonly PayrollAdvanceInput[]): {
  totalRecovery: number;
  recoveries: AdvanceRecoveryBreakdown[];
} {
  const recoveries: AdvanceRecoveryBreakdown[] = [];
  for (const adv of advances) {
    if (adv.outstanding <= 0 || adv.recovery_per_month <= 0) {
      continue;
    }
    const amount = round2(Math.min(adv.recovery_per_month, adv.outstanding));
    if (amount > 0) {
      recoveries.push({ advance_id: adv.advance_id, amount });
    }
  }
  return {
    totalRecovery: sumMoney(recoveries.map((r) => r.amount)),
    recoveries,
  };
}

export function calculatePayslip(input: CalculatePayslipInput): CalculatePayslipResult {
  const monthDays = getMonthCalendarDays(input.month);
  const { structure, attendance } = input;

  let denominatorDays: number;
  if (structure.day_basis === 'fixed') {
    if (!structure.fixed_days || structure.fixed_days <= 0) {
      throw new RangeError('fixed_days must be a positive integer when day_basis is "fixed"');
    }
    denominatorDays = structure.fixed_days;
  } else {
    denominatorDays = monthDays;
  }

  const payableDays = round2(
    attendance.present +
      0.5 * attendance.half_days +
      attendance.paid_leave +
      attendance.week_off +
      attendance.holiday,
  );
  const unpaidDays = round2(attendance.absent + attendance.unpaid_leave);
  const presentDays = round2(attendance.present + 0.5 * attendance.half_days);
  const paidLeaveDays = round2(attendance.paid_leave);

  const overtimeHours = round2(input.overtime_hours ?? 0);
  const basePay = round2((structure.base_salary / denominatorDays) * payableDays);
  const overtimePay = round2(overtimeHours * structure.overtime_rate_hour);

  const lines = input.lines ?? [];
  const lineBonus = sumMoney(lines.filter((l) => l.kind === 'earning').map((l) => l.amount));
  const lineDeductions = sumMoney(lines.filter((l) => l.kind === 'deduction').map((l) => l.amount));

  const bonus = round2(lineBonus + (input.extra_bonus ?? 0));
  const otherDeductions = round2(lineDeductions + (input.extra_deductions ?? 0));

  const grossPay = round2(basePay + overtimePay + bonus);

  const rules = input.statutory_rules ?? [];
  const pf = structure.pf_applicable
    ? calculateStatutoryContribution(basePay, selectStatutoryRule(rules, 'PF', input.month))
    : { employee: 0, employer: 0, cappedWage: 0 };
  const esi = structure.esi_applicable
    ? calculateStatutoryContribution(grossPay, selectStatutoryRule(rules, 'ESI', input.month))
    : { employee: 0, employer: 0, cappedWage: 0 };

  const advanceResult = calculateAdvanceRecoveries(input.advances ?? []);

  const totalDeductions = round2(
    otherDeductions + advanceResult.totalRecovery + pf.employee + esi.employee,
  );
  const netPay = round2(grossPay - totalDeductions);

  return {
    month_days: monthDays,
    denominator_days: denominatorDays,
    present_days: presentDays,
    paid_leave_days: paidLeaveDays,
    payable_days: payableDays,
    unpaid_days: unpaidDays,
    overtime_hours: overtimeHours,
    base_pay: basePay,
    overtime_pay: overtimePay,
    bonus,
    other_deductions: otherDeductions,
    advance_recovery: advanceResult.totalRecovery,
    advance_recoveries: advanceResult.recoveries,
    pf_employee: pf.employee,
    esi_employee: esi.employee,
    pf_employer: pf.employer,
    esi_employer: esi.employer,
    gross_pay: grossPay,
    total_deductions: totalDeductions,
    net_pay: netPay,
  };
}
