import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculatePayslip,
  type PayrollAdvanceInput,
  type PayrollAttendanceCounts,
  type PayrollLineInput,
  type PayrollSalaryStructureInput,
  type PayrollStatutoryRuleInput,
} from './payroll.js';
import { createCanteenServiceClient } from './supabase.js';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const SICK_LEAVE_ID = '50000000-0000-0000-0000-000000000002';
const UNPAID_LEAVE_ID = '50000000-0000-0000-0000-000000000003';
const TARGET_MONTH = '2026-09-01'; // 30-day month cleanly isolated from seed/other tests

interface ParityFixture {
  employeeCode: string;
  name: string;
  joinedOn: string;
  leftOn: string | null;
  structure: PayrollSalaryStructureInput;
  attendance: PayrollAttendanceCounts;
  overtimeMinutes: number;
  lines: PayrollLineInput[];
  advances: Array<PayrollAdvanceInput & { given_on: string; amount: number }>;
}

const FIXTURES: ParityFixture[] = [
  {
    employeeCode: 'PAR001',
    name: 'Parity Full PF/ESI Ceiling',
    joinedOn: '2026-01-01',
    leftOn: null,
    structure: {
      base_salary: 24000,
      overtime_rate_hour: 150,
      pf_applicable: true,
      esi_applicable: true,
      day_basis: 'calendar',
    },
    attendance: {
      present: 24,
      half_days: 2,
      paid_leave: 1,
      week_off: 2,
      holiday: 1,
      absent: 0,
      unpaid_leave: 0,
    },
    overtimeMinutes: 150, // 2.50 hours
    lines: [
      { kind: 'earning', label: 'Perf Bonus', amount: 1200 },
      { kind: 'deduction', label: 'Fine', amount: 150 },
    ],
    advances: [
      {
        advance_id: '99000000-0000-0000-0000-000000000001',
        amount: 2000,
        recovery_per_month: 800,
        outstanding: 2000,
        given_on: '2026-08-15',
      },
      {
        advance_id: '99000000-0000-0000-0000-000000000002',
        amount: 350,
        recovery_per_month: 500,
        outstanding: 350,
        given_on: '2026-09-05',
      },
    ],
  },
  {
    employeeCode: 'PAR002',
    name: 'Parity Fixed 26d Mid Join',
    joinedOn: '2026-09-16',
    leftOn: null,
    structure: {
      base_salary: 13000,
      overtime_rate_hour: 80,
      pf_applicable: true,
      esi_applicable: true,
      day_basis: 'fixed',
      fixed_days: 26,
    },
    attendance: {
      present: 10,
      half_days: 1,
      paid_leave: 1,
      week_off: 1,
      holiday: 0,
      absent: 1,
      unpaid_leave: 1,
    },
    overtimeMinutes: 45, // 0.75 hours
    lines: [],
    advances: [],
  },
  {
    employeeCode: 'PAR003',
    name: 'Parity Zero Attendance',
    joinedOn: '2026-01-01',
    leftOn: null,
    structure: {
      base_salary: 18000,
      overtime_rate_hour: 100,
      pf_applicable: true,
      esi_applicable: true,
      day_basis: 'calendar',
    },
    attendance: {
      present: 0,
      half_days: 0,
      paid_leave: 0,
      week_off: 0,
      holiday: 0,
      absent: 30,
      unpaid_leave: 0,
    },
    overtimeMinutes: 0,
    lines: [],
    advances: [],
  },
];

async function isSupabaseReachable(): Promise<boolean> {
  try {
    const res = await Promise.race([
      fetch(`${SUPABASE_URL}/rest/v1/`, {
        headers: { apikey: SUPABASE_ANON_KEY },
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    return res !== null && (res.ok || res.status === 401);
  } catch {
    return false;
  }
}

const supabaseUp = await isSupabaseReachable();

describe.runIf(supabaseUp)('TS vs SQL payroll parity (single source of truth)', () => {
  const service = createCanteenServiceClient({
    supabaseUrl: SUPABASE_URL,
    serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
  });

  let actorUserId: string | null = null;
  let actorJwt = '';
  let testCanteenId: string | null = null;
  let runId: string | null = null;
  const createdStaffIds: string[] = [];
  let statutoryRules: PayrollStatutoryRuleInput[] = [];

  beforeAll(async () => {
    const email = `parity_${Date.now()}@users.glacanteen.local`;
    const password = 'ParityPassword123!';
    const username = `parity_${Date.now()}`;

    const { data: canteenRow, error: canteenErr } = await service
      .from('canteens')
      .insert({
        name: `Parity Test Canteen ${Date.now()}`,
        type: 'sub',
        location: 'Test Block',
        contact_number: '0000000000',
        track_stock: true,
        is_active: true,
      })
      .select('id')
      .single();
    if (canteenErr || !canteenRow) {
      throw new Error(`Failed to create parity canteen: ${canteenErr?.message}`);
    }
    testCanteenId = canteenRow.id;

    const { data: authCreated, error: authErr } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (authErr || !authCreated.user) {
      throw new Error(`Failed to create parity user: ${authErr?.message}`);
    }
    actorUserId = authCreated.user.id;

    const { error: profErr } = await service.from('profiles').insert({
      id: actorUserId,
      username,
      name: 'Parity Tester',
      email,
      role: 'super_admin',
      is_active: true,
    });
    if (profErr) throw profErr;

    const { data: signInData, error: signInErr } = await service.auth.signInWithPassword({
      email,
      password,
    });
    if (signInErr || !signInData.session) {
      throw new Error(`Failed to sign in parity user: ${signInErr?.message}`);
    }
    actorJwt = signInData.session.access_token;

    const { data: rulesData, error: rulesErr } = await service
      .from('statutory_rules')
      .select('code, employee_rate, employer_rate, wage_ceiling, effective_from');
    if (rulesErr) throw rulesErr;
    statutoryRules = rulesData ?? [];

    // Seed staff, structures, attendance, advances
    for (const fx of FIXTURES) {
      const { data: staffRow, error: staffErr } = await service
        .from('staff')
        .insert({
          employee_code: fx.employeeCode,
          name: fx.name,
          canteen_id: testCanteenId!,
          joined_on: fx.joinedOn,
          left_on: fx.leftOn,
        })
        .select('id')
        .single();
      if (staffErr || !staffRow) throw staffErr;
      createdStaffIds.push(staffRow.id);

      const { error: structErr } = await service.from('salary_structures').insert({
        staff_id: staffRow.id,
        effective_from: '2026-01-01',
        base_salary: fx.structure.base_salary,
        overtime_rate_hour: fx.structure.overtime_rate_hour,
        pf_applicable: fx.structure.pf_applicable,
        esi_applicable: fx.structure.esi_applicable,
        day_basis: fx.structure.day_basis,
        fixed_days: fx.structure.fixed_days ?? null,
      });
      if (structErr) throw structErr;

      for (const adv of fx.advances) {
        const { error: advErr } = await service.from('advances').insert({
          id: adv.advance_id,
          staff_id: staffRow.id,
          amount: adv.amount,
          given_on: adv.given_on,
          recovery_per_month: adv.recovery_per_month,
          created_by: actorUserId,
        });
        if (advErr) throw advErr;
      }

      // Build daily attendance records for 2026-09
      const attRows: Array<{
        staff_id: string;
        canteen_id: string;
        business_date: string;
        status: 'present' | 'half_day' | 'leave' | 'week_off' | 'holiday' | 'absent';
        leave_type_id?: string;
        overtime_minutes: number;
        marked_by: string;
      }> = [];

      const startDay = fx.joinedOn.startsWith('2026-09-') ? Number(fx.joinedOn.slice(8, 10)) : 1;
      let dayCursor = startDay;
      const pushDays = (
        count: number,
        status: 'present' | 'half_day' | 'leave' | 'week_off' | 'holiday' | 'absent',
        leaveTypeId?: string,
      ) => {
        for (let i = 0; i < count; i++) {
          const dd = String(dayCursor++).padStart(2, '0');
          attRows.push({
            staff_id: staffRow.id,
            canteen_id: testCanteenId!,
            business_date: `2026-09-${dd}`,
            status,
            leave_type_id: leaveTypeId,
            overtime_minutes: 0,
            marked_by: actorUserId!,
          });
        }
      };

      pushDays(fx.attendance.present, 'present');
      pushDays(fx.attendance.half_days, 'half_day');
      pushDays(fx.attendance.paid_leave, 'leave', SICK_LEAVE_ID);
      pushDays(fx.attendance.unpaid_leave, 'leave', UNPAID_LEAVE_ID);
      pushDays(fx.attendance.week_off, 'week_off');
      pushDays(fx.attendance.holiday, 'holiday');
      pushDays(fx.attendance.absent, 'absent');

      if (attRows.length > 0 && fx.overtimeMinutes > 0) {
        attRows[0]!.overtime_minutes = fx.overtimeMinutes;
      }

      if (attRows.length > 0) {
        const { error: attErr } = await service.from('attendance').insert(attRows);
        if (attErr) throw attErr;
      }
    }
  });

  afterAll(async () => {
    if (runId) {
      await service.from('payroll_runs').delete().eq('id', runId);
    }
    if (createdStaffIds.length > 0) {
      await service.from('attendance').delete().in('staff_id', createdStaffIds);
      await service.from('advances').delete().in('staff_id', createdStaffIds);
      await service.from('salary_structures').delete().in('staff_id', createdStaffIds);
      await service.from('staff').delete().in('id', createdStaffIds);
    }
    if (testCanteenId) {
      await service.from('canteens').delete().eq('id', testCanteenId);
    }
    if (actorUserId) {
      await service.auth.admin.deleteUser(actorUserId);
    }
  });

  it('produces identical payslip numbers in TypeScript and PostgreSQL generate_payroll_run()', async () => {
    // 1. Initial generate_payroll_run as authenticated super_admin
    const rpcCall = async () => {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/generate_payroll_run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${actorJwt}`,
        },
        body: JSON.stringify({
          p_month: TARGET_MONTH,
          p_canteen_id: testCanteenId,
        }),
      });
      if (!res.ok) {
        throw new Error(`generate_payroll_run failed (${res.status}): ${await res.text()}`);
      }
      return (await res.json()) as {
        id: string;
        payslips: Array<Record<string, unknown>>;
      };
    };

    const initialRun = await rpcCall();
    runId = initialRun.id;

    // 2. Attach custom payslip_lines for PAR001 and regenerate so SQL picks up bonus & deductions
    const par001Id = createdStaffIds[0]!;
    const par001Payslip = initialRun.payslips.find((p) => p.staff_id === par001Id);
    expect(par001Payslip).toBeDefined();

    for (const line of FIXTURES[0]!.lines) {
      const { error: lineErr } = await service.from('payslip_lines').insert({
        payslip_id: par001Payslip!.id as string,
        kind: line.kind,
        label: line.label,
        amount: line.amount,
      });
      if (lineErr) throw lineErr;
    }

    const regeneratedRun = await rpcCall();

    // 3. Compare every fixture's TS calculatePayslip() output against SQL payslip row
    for (let idx = 0; idx < FIXTURES.length; idx++) {
      const fx = FIXTURES[idx]!;
      const staffId = createdStaffIds[idx]!;
      const sqlRow = regeneratedRun.payslips.find((p) => p.staff_id === staffId);
      expect(sqlRow).toBeDefined();

      const tsResult = calculatePayslip({
        month: TARGET_MONTH,
        structure: fx.structure,
        attendance: fx.attendance,
        overtime_hours: Number((fx.overtimeMinutes / 60).toFixed(2)),
        lines: fx.lines,
        statutory_rules: statutoryRules,
        advances: fx.advances,
      });

      expect(Number(sqlRow!.month_days)).toBe(tsResult.month_days);
      expect(Number(sqlRow!.present_days)).toBe(tsResult.present_days);
      expect(Number(sqlRow!.paid_leave_days)).toBe(tsResult.paid_leave_days);
      expect(Number(sqlRow!.unpaid_days)).toBe(tsResult.unpaid_days);
      expect(Number(sqlRow!.overtime_hours)).toBe(tsResult.overtime_hours);
      expect(Number(sqlRow!.base_pay)).toBe(tsResult.base_pay);
      expect(Number(sqlRow!.overtime_pay)).toBe(tsResult.overtime_pay);
      expect(Number(sqlRow!.bonus)).toBe(tsResult.bonus);
      expect(Number(sqlRow!.other_deductions)).toBe(tsResult.other_deductions);
      expect(Number(sqlRow!.advance_recovery)).toBe(tsResult.advance_recovery);
      expect(Number(sqlRow!.pf_employee)).toBe(tsResult.pf_employee);
      expect(Number(sqlRow!.esi_employee)).toBe(tsResult.esi_employee);
      expect(Number(sqlRow!.pf_employer)).toBe(tsResult.pf_employer);
      expect(Number(sqlRow!.esi_employer)).toBe(tsResult.esi_employer);
      expect(Number(sqlRow!.gross_pay)).toBe(tsResult.gross_pay);
      expect(Number(sqlRow!.total_deductions)).toBe(tsResult.total_deductions);
      expect(Number(sqlRow!.net_pay)).toBe(tsResult.net_pay);
    }
  });
});
