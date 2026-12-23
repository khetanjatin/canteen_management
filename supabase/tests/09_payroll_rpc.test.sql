begin;
select plan(22);

-- Fixtures: manager, admin, super_admin
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pay-mgr@users.glacanteen.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pay-adm@users.glacanteen.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pay-sup@users.glacanteen.local', 'x', now(), now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id)
values
  ('aaaaaaaa-0000-0000-0000-000000000201', 'pay_mgr', 'Payroll Manager',    'pay-mgr@users.glacanteen.local', 'manager',     '10000000-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000202', 'pay_adm', 'Payroll Admin',      'pay-adm@users.glacanteen.local', 'admin',       null),
  ('aaaaaaaa-0000-0000-0000-000000000203', 'pay_sup', 'Payroll SuperAdmin', 'pay-sup@users.glacanteen.local', 'super_admin', null);

-- Staff in Sub1 (joined mid-month 2026-11-28, so 3 days in Nov: 28, 29, 30)
insert into public.staff (id, employee_code, name, canteen_id, joined_on)
values (
  'eeeeeeee-0000-0000-0000-000000000201',
  'PAY001',
  'Anita Verma',
  '10000000-0000-0000-0000-000000000002',
  '2026-11-28'
);

-- Effective-dated structures: older 12000, newer 15000 (effective 2026-11-01)
insert into public.salary_structures (staff_id, effective_from, base_salary, overtime_rate_hour, pf_applicable, esi_applicable, day_basis)
values
  ('eeeeeeee-0000-0000-0000-000000000201', '2026-01-01', 12000.00, 50.00, false, false, 'calendar'),
  ('eeeeeeee-0000-0000-0000-000000000201', '2026-11-01', 15000.00, 100.00, true, true, 'calendar');

-- Advance of 2000, recovery 600/month
insert into public.advances (id, staff_id, amount, given_on, recovery_per_month, created_by)
values ('94000000-0000-0000-0000-000000000201', 'eeeeeeee-0000-0000-0000-000000000201', 2000.00, '2026-11-05', 600.00, 'aaaaaaaa-0000-0000-0000-000000000203');

-- Mark 2 of 3 active days (Nov 28, Nov 29) leaving Nov 30 unmarked initially
insert into public.attendance (staff_id, canteen_id, business_date, status, overtime_minutes, marked_by)
values
  ('eeeeeeee-0000-0000-0000-000000000201', '10000000-0000-0000-0000-000000000002', '2026-11-28', 'present',  60, 'aaaaaaaa-0000-0000-0000-000000000203'),
  ('eeeeeeee-0000-0000-0000-000000000201', '10000000-0000-0000-0000-000000000002', '2026-11-29', 'half_day',  0, 'aaaaaaaa-0000-0000-0000-000000000203');

-- 1. Manager cannot call generate_payroll_run
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000201', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000201","role":"authenticated"}', true);

select throws_ok(
  $$ select public.generate_payroll_run('2026-11-01', '10000000-0000-0000-0000-000000000002'); $$,
  '42501',
  null,
  'Manager cannot generate payroll run'
);

-- 2. Admin generates draft run -> uses 15000 structure, 1.5 payable days, 1h OT
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000202', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000202","role":"authenticated"}', true);

select is(
  (public.generate_payroll_run('2026-11-01', '10000000-0000-0000-0000-000000000002') -> 'payslips' -> 0 ->> 'base_pay')::numeric,
  750.00::numeric,
  'Draft run picks latest effective salary structure (15000 / 30 * 1.5 = 750)'
);

-- Add custom bonus & deduction payslip_lines, then regenerate -> lines preserved and included
insert into public.payslip_lines (payslip_id, kind, label, amount)
values
  ((select id from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'), 'earning',   'Spot Bonus', 200.00),
  ((select id from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'), 'deduction', 'Uniform',     50.00);

select is(
  (public.generate_payroll_run('2026-11-01', '10000000-0000-0000-0000-000000000002') -> 'payslips' -> 0 ->> 'bonus')::numeric,
  200.00::numeric,
  'Regenerating draft preserves and sums earning payslip_lines into bonus'
);

select is(
  (public.generate_payroll_run('2026-11-01', '10000000-0000-0000-0000-000000000002') -> 'payslips' -> 0 ->> 'other_deductions')::numeric,
  50.00::numeric,
  'Regenerating draft preserves and sums deduction payslip_lines into other_deductions'
);

-- 3. Cannot mark draft payslip as paid
select throws_ok(
  $$
    select public.mark_payslip_paid(
      (select id from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
      '2026-12-01'
    );
  $$,
  'P0001',
  null,
  'Cannot mark a draft payslip paid'
);

-- 4. Finalize blocked because Nov 30 is unmarked and default mode is 'block'
select throws_ok(
  $$
    select public.finalize_payroll_run(
      (select id from public.payroll_runs where month = '2026-11-01' and canteen_id = '10000000-0000-0000-0000-000000000002')
    );
  $$,
  'P0001',
  null,
  'finalize_payroll_run blocks when unmarked attendance days exist under block mode'
);

-- 5. Switch setting to 'warn' -> finalize succeeds with warning; OR mark Nov 30 and test block mode too
reset role;
update public.app_settings set value = '"warn"'::jsonb where key = 'payroll_unmarked_attendance_mode';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000202', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000202","role":"authenticated"}', true);

select is(
  jsonb_array_length(
    public.finalize_payroll_run(
      (select id from public.payroll_runs where month = '2026-11-01' and canteen_id = '10000000-0000-0000-0000-000000000002')
    ) -> 'warnings'
  ),
  1,
  'finalize_payroll_run succeeds with 1 warning when mode is warn'
);

select is(
  (select status from public.payroll_runs where month = '2026-11-01' and canteen_id = '10000000-0000-0000-0000-000000000002'),
  'finalized'::public.payroll_status,
  'Payroll run status becomes finalized'
);

select is(
  (select count(*) from public.advance_recoveries ar
   join public.payslips p on p.id = ar.payslip_id
   where p.staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
  1::bigint,
  'finalize_payroll_run writes advance_recoveries'
);

select is(
  (select structure_snapshot ? 'frozen_at' from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
  true,
  'finalize_payroll_run freezes structure_snapshot'
);

-- 6. Attendance edits for finalized month are locked (even for admin/super_admin), and frozen payslips reject edits
select throws_ok(
  $$
    insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
    values ('eeeeeeee-0000-0000-0000-000000000201', '10000000-0000-0000-0000-000000000002', '2026-11-30', 'present', 'aaaaaaaa-0000-0000-0000-000000000202');
  $$,
  'P0001',
  null,
  'Attendance edits are locked once month payroll is finalized'
);

select throws_ok(
  $$
    insert into public.payslip_lines (payslip_id, kind, label, amount)
    values ((select id from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'), 'earning', 'Tamper', 500);
  $$,
  'P0001',
  null,
  'Frozen payslip rejects new payslip_lines'
);

select throws_ok(
  $$ select public.generate_payroll_run('2026-11-01', '10000000-0000-0000-0000-000000000002'); $$,
  'P0001',
  null,
  'Cannot regenerate a finalized payroll run'
);

-- 7. mark_payslip_paid sets paid_on and advances run status to paid
select is(
  (public.mark_payslip_paid(
    (select id from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
    '2026-12-02'
  ) ->> 'run_status'),
  'paid',
  'mark_payslip_paid marks payslip paid and transitions run to paid when all payslips are paid'
);

select is(
  (select paid_on from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
  '2026-12-02'::date,
  'paid_on is recorded on payslip'
);

-- 8. Admin cannot reopen_payroll_run (super_admin only)
select throws_ok(
  $$
    select public.reopen_payroll_run(
      (select id from public.payroll_runs where month = '2026-11-01' and canteen_id = '10000000-0000-0000-0000-000000000002'),
      'Attempt by admin'
    );
  $$,
  '42501',
  null,
  'Admin cannot reopen payroll run'
);

-- 9. Super admin reopens run -> reverts to draft, clears advance_recoveries/paid_on, unlocks attendance, audit-logs reason
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000203', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000203","role":"authenticated"}', true);

select is(
  (public.reopen_payroll_run(
    (select id from public.payroll_runs where month = '2026-11-01' and canteen_id = '10000000-0000-0000-0000-000000000002'),
    'Mark missing Nov 30 attendance'
  ) ->> 'status'),
  'draft',
  'super_admin reopen_payroll_run reverts status to draft'
);

select is(
  (select count(*) from public.advance_recoveries ar
   join public.payslips p on p.id = ar.payslip_id
   where p.staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
  0::bigint,
  'reopen_payroll_run clears advance_recoveries'
);

select is(
  (select paid_on from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000201'),
  null::date,
  'reopen_payroll_run clears paid_on'
);

select is(
  (select new_data ->> 'reason' from public.audit_log
   where table_name = 'payroll_runs' and action = 'REOPEN_PAYROLL_RUN'
   order by id desc limit 1),
  'Mark missing Nov 30 attendance',
  'reopen_payroll_run writes audit_log with reason'
);

-- Attendance can now be marked for Nov 30, and finalizing under 'block' mode now succeeds!
reset role;
update public.app_settings set value = '"block"'::jsonb where key = 'payroll_unmarked_attendance_mode';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000203', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000203","role":"authenticated"}', true);

select lives_ok(
  $$
    insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
    values ('eeeeeeee-0000-0000-0000-000000000201', '10000000-0000-0000-0000-000000000002', '2026-11-30', 'present', 'aaaaaaaa-0000-0000-0000-000000000203');
    select public.generate_payroll_run('2026-11-01', '10000000-0000-0000-0000-000000000002');
  $$,
  'Reopened run unlocks attendance and allows regeneration'
);

select is(
  (public.finalize_payroll_run(
    (select id from public.payroll_runs where month = '2026-11-01' and canteen_id = '10000000-0000-0000-0000-000000000002')
  ) ->> 'status'),
  'finalized',
  'Finalizing succeeds under block mode once all active days are marked'
);

select * from finish();
rollback;
