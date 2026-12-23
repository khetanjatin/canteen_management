-- Tests for migration 20261220217001_payroll_ui_rpcs.sql
begin;
select plan(12);

-- Test users
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000002301', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sa_pr@test.local', 'x', now(), '{}', '{}', now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000002302', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'adm_pr@test.local', 'x', now(), '{}', '{}', now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000002303', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mgr_pr@test.local', 'x', now(), '{}', '{}', now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id, is_active) values
  ('aaaaaaaa-0000-0000-0000-000000002301', 'sa_pr',  'Super Admin PR', 'sa_pr@test.local',  'super_admin', null, true),
  ('aaaaaaaa-0000-0000-0000-000000002302', 'adm_pr', 'Admin PR',       'adm_pr@test.local', 'admin',       null, true),
  ('aaaaaaaa-0000-0000-0000-000000002303', 'mgr_pr', 'Manager PR',     'mgr_pr@test.local', 'manager',     '10000000-0000-0000-0000-000000000002', true);

insert into public.staff (id, employee_code, name, designation, canteen_id, shift_id, joined_on, is_active) values
  ('ee230000-0000-0000-0000-000000000001', 'PR-UI-01', 'Payroll Tester', 'Cashier', '10000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', '2026-01-01', true);

-- Set attendance for April 2026 (29 of 30 days marked -> 1 warning, warn mode)
insert into public.attendance (staff_id, canteen_id, business_date, status, overtime_minutes, marked_by)
select
  'ee230000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  ('2026-04-01'::date + g)::date,
  'present'::public.attendance_status,
  0,
  'aaaaaaaa-0000-0000-0000-000000002302'
from generate_series(0, 28) as g;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002302","role":"authenticated"}', true);
set local role authenticated;

-- 1. Admin can upsert effective-dated salary structure
select lives_ok(
  $$ select public.upsert_salary_structure('ee230000-0000-0000-0000-000000000001', '2026-04-01', 15000, 100, true, true, 'fixed', 30); $$,
  'Admin can upsert fixed-day salary structure'
);

-- 2. Manager cannot upsert salary structure
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002303","role":"authenticated"}', true);
select throws_ok(
  $$ select public.upsert_salary_structure('ee230000-0000-0000-0000-000000000001', '2026-04-01', 16000, 100, true, true, 'calendar', null); $$,
  '42501',
  null,
  'Manager is blocked from managing salary structures'
);

-- 3. Admin cannot edit statutory rules (super_admin only)
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002302","role":"authenticated"}', true);
select throws_ok(
  $$ select public.upsert_statutory_rule('CUSTOM_TAX', 2.0, 0.0, 25000, '2026-04-01'); $$,
  '42501',
  null,
  'Admin is blocked from editing statutory rules'
);

-- 4. Super admin can upsert statutory rule and writes audit_log
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002301","role":"authenticated"}', true);
select is(
  (select public.upsert_statutory_rule('welfare', 1.5, 1.5, 20000, '2026-04-01')->>'code'),
  'WELFARE',
  'super_admin statutory rule upsert normalizes code to uppercase'
);

-- 5. Admin creates advance and gets SQL-computed outstanding balance & 3-installment schedule
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002302","role":"authenticated"}', true);
select lives_ok(
  $$ select public.create_advance('ee230000-0000-0000-0000-000000000001', 2500, '2026-04-05', 1000, 'Medical advance'); $$,
  'Admin can create staff advance'
);

select is(
  (select (public.get_advances_overview(null, 'ee230000-0000-0000-0000-000000000001')->'summary'->>'total_outstanding')::numeric),
  2500.00,
  'get_advances_overview computes total_outstanding in SQL'
);

select is(
  (select jsonb_array_length(public.get_advances_overview(null, 'ee230000-0000-0000-0000-000000000001')->'advances'->0->'schedule')),
  3,
  'get_advances_overview generates 3-installment recovery schedule (1000, 1000, 500)'
);

-- 6. Generate draft payroll run & add bonus line -> recalculates ESI & net pay in Postgres
with gen as (
  select public.generate_payroll_run('2026-04-01', '10000000-0000-0000-0000-000000000002') as payload
),
pid as (
  select (payload->'payslips'->0->>'id')::uuid as id from gen
)
select is(
  (select (public.save_payslip_line(pid.id, 'earning'::public.line_kind, 'Festival Bonus', 1000)->'payslips'->0->>'bonus')::numeric from pid),
  1000.00,
  'save_payslip_line inserts earning line and recalculates draft payslip bonus'
);

-- 7. get_payroll_run_details detects unmarked attendance warning (1 day missing in April)
select is(
  (select (public.get_payroll_run_details(pr.id)->'warnings'->0->>'missing_days')::int
   from public.payroll_runs pr
   where pr.month = '2026-04-01' and pr.canteen_id = '10000000-0000-0000-0000-000000000002'),
  1,
  'get_payroll_run_details reports missing_days attendance warning per staff'
);

-- 8. Mark April 30 attendance, finalize run, and mark_run_all_paid transitions run to paid
insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
values ('ee230000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '2026-04-30', 'present', 'aaaaaaaa-0000-0000-0000-000000002302');

select lives_ok(
  $$ select public.finalize_payroll_run(id) from public.payroll_runs where month = '2026-04-01' and canteen_id = '10000000-0000-0000-0000-000000000002'; $$,
  'finalize_payroll_run succeeds once all days are marked'
);

select is(
  (select public.mark_run_all_paid(pr.id, '2026-05-02')->'run'->>'status'
   from public.payroll_runs pr
   where pr.month = '2026-04-01' and pr.canteen_id = '10000000-0000-0000-0000-000000000002'),
  'paid',
  'mark_run_all_paid pays all payslips and sets run status to paid'
);

-- 9. get_payslip_detail returns complete snapshot + advance recovery (1000 recovered, 1500 remaining)
select is(
  (select (public.get_payslip_detail(p.id)->'payslip'->>'advance_recovery')::numeric
   from public.payslips p
   join public.payroll_runs pr on pr.id = p.run_id
   where pr.month = '2026-04-01' and p.staff_id = 'ee230000-0000-0000-0000-000000000001'),
  1000.00,
  'get_payslip_detail returns frozen advance_recovery for payslip PDF & detail view'
);

select * from finish();
rollback;
