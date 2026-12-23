-- Tests for 20261220220001_attendance_mobile_rpc.sql
begin;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000002601', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'self_a@test.local', 'x', now(), '{}', '{}', now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000002602', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'self_b@test.local', 'x', now(), '{}', '{}', now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id, is_active) values
  ('aaaaaaaa-0000-0000-0000-000000002601', 'self_a', 'Staff Self A', 'self_a@test.local', 'manager', '10000000-0000-0000-0000-000000000002', true),
  ('aaaaaaaa-0000-0000-0000-000000002602', 'self_b', 'Other User B', 'self_b@test.local', 'manager', '10000000-0000-0000-0000-000000000003', true);

insert into public.staff (id, employee_code, name, canteen_id, user_id, joined_on, is_active) values
  ('bbbbbbbb-0000-0000-0000-000000002601', 'EMP-SELF-A', 'Staff Self A', '10000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000002601', '2026-01-01', true),
  ('bbbbbbbb-0000-0000-0000-000000002602', 'EMP-SELF-B', 'Staff Self B', '10000000-0000-0000-0000-000000000003', null, '2026-01-01', true);

insert into public.payroll_runs (id, month, canteen_id, status) values
  ('cccccccc-0000-0000-0000-000000002601', '2026-11-01', '10000000-0000-0000-0000-000000000002', 'draft'),
  ('cccccccc-0000-0000-0000-000000002602', '2026-12-01', '10000000-0000-0000-0000-000000000002', 'draft');

insert into public.payslips (
  id, run_id, staff_id, canteen_id, month_days, present_days, paid_leave_days, unpaid_days,
  overtime_hours, base_pay, overtime_pay, bonus, other_deductions, advance_recovery,
  pf_employee, esi_employee, pf_employer, esi_employer,
  gross_pay, total_deductions, net_pay, structure_snapshot
) values
  (
    'dddddddd-0000-0000-0000-000000002601', 'cccccccc-0000-0000-0000-000000002601',
    'bbbbbbbb-0000-0000-0000-000000002601', '10000000-0000-0000-0000-000000000002',
    30, 28, 2, 0, 4, 15000, 400, 500, 0, 0, 0, 0, 0, 0, 15900, 0, 15900, '{}'::jsonb
  ),
  (
    'dddddddd-0000-0000-0000-000000002602', 'cccccccc-0000-0000-0000-000000002602',
    'bbbbbbbb-0000-0000-0000-000000002601', '10000000-0000-0000-0000-000000000002',
    31, 20, 0, 0, 0, 10000, 0, 0, 0, 0, 0, 0, 0, 0, 10000, 0, 10000, '{}'::jsonb
  ),
  (
    'dddddddd-0000-0000-0000-000000002603', 'cccccccc-0000-0000-0000-000000002601',
    'bbbbbbbb-0000-0000-0000-000000002602', '10000000-0000-0000-0000-000000000003',
    30, 25, 0, 5, 0, 12000, 0, 0, 0, 0, 0, 0, 0, 0, 12000, 0, 12000, '{}'::jsonb
  );

update public.payroll_runs
set status = 'finalized', finalized_at = now()
where id = 'cccccccc-0000-0000-0000-000000002601';

-- Switch to Staff Self A
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002601","role":"authenticated"}', true);
set local role authenticated;

select is(
  (public.get_operational_thresholds()->>'attendance_edit_window_days')::int,
  2,
  'get_operational_thresholds exposes attendance_edit_window_days'
);

select is(
  (public.get_operational_thresholds()->>'late_grace_minutes')::int,
  10,
  'get_operational_thresholds exposes late_grace_minutes'
);

select is(
  jsonb_array_length(public.get_my_payslips()),
  1,
  'get_my_payslips returns only own finalized/paid payslips (excludes drafts and other staff)'
);

select is(
  public.get_my_payslips()->0->>'month',
  '2026-11-01',
  'get_my_payslips attaches month from payroll_runs'
);

-- Switch to unlinked User B
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002602","role":"authenticated"}', true);
select is(
  jsonb_array_length(public.get_my_payslips()),
  0,
  'unlinked app user sees 0 payslips'
);

select * from finish();
rollback;
