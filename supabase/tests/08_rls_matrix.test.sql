begin;
select plan(76);

-- =========================================================================
-- Fixtures: 4 users (mgr_sub1, staff_user, adm, sup_adm)
-- =========================================================================
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-mgr1@users.glacanteen.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-staff@users.glacanteen.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-adm@users.glacanteen.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-sup@users.glacanteen.local', 'x', now(), now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id)
values
  ('aaaaaaaa-0000-0000-0000-000000000101', 'rls_mgr1',  'Sub1 Manager', 'rls-mgr1@users.glacanteen.local',  'manager',     '10000000-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000102', 'rls_staff', 'Staff User',   'rls-staff@users.glacanteen.local', 'manager',     null),
  ('aaaaaaaa-0000-0000-0000-000000000103', 'rls_adm',   'Admin User',   'rls-adm@users.glacanteen.local',   'admin',       null),
  ('aaaaaaaa-0000-0000-0000-000000000104', 'rls_sup',   'Super Admin',  'rls-sup@users.glacanteen.local',   'super_admin', null);

-- Canteen-specific shift for Sub2 (Sub1 manager must not see it)
insert into public.shifts (id, name, start_time, end_time, canteen_id)
values ('60000000-0000-0000-0000-000000000099', 'Sub2 Night Shift', '20:00:00', '04:00:00', '10000000-0000-0000-0000-000000000003');

-- Staff in Sub1 (linked to rls_staff) and Sub2 (unlinked)
insert into public.staff (id, employee_code, name, canteen_id, shift_id, user_id, joined_on)
values
  ('eeeeeeee-0000-0000-0000-000000000101', 'RLS001', 'Self Staff', '10000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000102', '2026-01-01'),
  ('eeeeeeee-0000-0000-0000-000000000102', 'RLS002', 'Other Sub2', '10000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000001', null, '2026-01-01');

insert into public.leave_allocations (staff_id, leave_type_id, year, days)
values
  ('eeeeeeee-0000-0000-0000-000000000101', '50000000-0000-0000-0000-000000000001', 2026, 12),
  ('eeeeeeee-0000-0000-0000-000000000102', '50000000-0000-0000-0000-000000000001', 2026, 12);

insert into public.staff_transfers (staff_id, from_canteen_id, to_canteen_id, effective_on, created_by)
values ('eeeeeeee-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', '2026-06-01', 'aaaaaaaa-0000-0000-0000-000000000104');

-- Attendance for both staff
insert into public.attendance (id, staff_id, canteen_id, business_date, status, marked_by)
values
  ('91000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000002', public.business_date_of(), 'present', 'aaaaaaaa-0000-0000-0000-000000000104'),
  ('91000000-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000003', public.business_date_of(), 'present', 'aaaaaaaa-0000-0000-0000-000000000104');

-- Stock + sales + supplies in Sub1 and Sub2
insert into public.supplies (id, from_canteen_id, to_canteen_id, business_date, created_by)
values
  ('92000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000104'),
  ('92000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000104');

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values
  ('92000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000004', 50, 15.00, 'aaaaaaaa-0000-0000-0000-000000000104'),
  ('92000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 40, 15.00, 'aaaaaaaa-0000-0000-0000-000000000104');

insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
values
  ('93000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '2026-12-01', 150.00, 150.00, 'aaaaaaaa-0000-0000-0000-000000000104'),
  ('93000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', '2026-12-01', 150.00, 150.00, 'aaaaaaaa-0000-0000-0000-000000000104');

insert into public.sale_items (sale_id, item_id, quantity, unit_price)
values
  ('93000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000004', 10, 15.00),
  ('93000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 10, 15.00);

-- Payroll fixtures for both staff
insert into public.salary_structures (staff_id, effective_from, base_salary)
values
  ('eeeeeeee-0000-0000-0000-000000000101', '2026-01-01', 12000.00),
  ('eeeeeeee-0000-0000-0000-000000000102', '2026-01-01', 15000.00);

insert into public.advances (id, staff_id, amount, given_on, recovery_per_month, created_by)
values ('94000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000101', 2000.00, '2026-11-01', 500.00, 'aaaaaaaa-0000-0000-0000-000000000104');

insert into public.payroll_runs (id, month, canteen_id, status, created_by)
values ('95000000-0000-0000-0000-000000000001', '2026-12-01', null, 'draft', 'aaaaaaaa-0000-0000-0000-000000000104');

insert into public.payslips (id, run_id, staff_id, canteen_id, month_days, present_days, base_pay, gross_pay, total_deductions, net_pay, structure_snapshot)
values
  ('96000000-0000-0000-0000-000000000001', '95000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000002', 31, 28, 12000, 12000, 500, 11500, '{}'::jsonb),
  ('96000000-0000-0000-0000-000000000002', '95000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000003', 31, 30, 15000, 15000, 0,   15000, '{}'::jsonb);

insert into public.payslip_lines (payslip_id, kind, label, amount)
values
  ('96000000-0000-0000-0000-000000000001', 'earning', 'Festival Bonus', 500),
  ('96000000-0000-0000-0000-000000000002', 'earning', 'Festival Bonus', 500);

insert into public.advance_recoveries (advance_id, payslip_id, amount)
values ('94000000-0000-0000-0000-000000000001', '96000000-0000-0000-0000-000000000001', 500.00);

-- Alert rules & alerts
insert into public.alert_rules (key, enabled, config)
values ('late_count_month', true, '{"max_late":5}'::jsonb)
on conflict (key) do nothing;

insert into public.alerts (rule_key, staff_id, canteen_id, message)
values
  ('late_count_month', 'eeeeeeee-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000002', 'Sub1 alert'),
  ('late_count_month', 'eeeeeeee-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000003', 'Sub2 alert');

-- =========================================================================
-- 1. ANON (unauthenticated): zero access across tables
-- =========================================================================
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{}', true);

select is((select count(*) from public.canteens), 0::bigint, 'anon cannot read canteens');
select is((select count(*) from public.app_settings), 0::bigint, 'anon cannot read app_settings');
select is((select count(*) from public.profiles), 0::bigint, 'anon cannot read profiles');
select is((select count(*) from public.sales), 0::bigint, 'anon cannot read sales');
select is((select count(*) from public.payslips), 0::bigint, 'anon cannot read payslips');
select is((select count(*) from public.audit_log), 0::bigint, 'anon cannot read audit_log');

-- =========================================================================
-- 2. MANAGER (Sub1 only)
-- =========================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000101', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000101","role":"authenticated"}', true);

-- Forbidden reads / restricted views
select is((select count(*) from public.app_settings), 0::bigint, 'manager cannot read app_settings');
select is((select count(*) from public.profiles), 1::bigint, 'manager sees only own profile');
select is((select count(*) from public.sales), 1::bigint, 'manager sees only Sub1 sales');
select is((select count(*) from public.sale_items), 1::bigint, 'manager sees only Sub1 sale_items');
select is((select count(*) from public.stock), 1::bigint, 'manager sees only Sub1 stock');
select is((select count(*) from public.stock_history), 1::bigint, 'manager sees only Sub1 stock_history');
select is((select count(*) from public.stock_movements), 2::bigint, 'manager sees only Sub1 stock_movements');
select is((select count(*) from public.staff), 1::bigint, 'manager sees only Sub1 staff');
select is((select count(*) from public.attendance), 1::bigint, 'manager sees only Sub1 attendance');
select is((select count(*) from public.shifts), 2::bigint, 'manager sees global shifts, not Sub2-only shift');
select is((select count(*) from public.leave_allocations), 1::bigint, 'manager sees only Sub1 leave_allocations');
select is((select count(*) from public.payslips), 0::bigint, 'manager (non-linked) sees 0 payslips');
select is((select count(*) from public.salary_structures), 0::bigint, 'manager sees 0 salary_structures');
select is((select count(*) from public.payroll_runs), 0::bigint, 'manager sees 0 payroll_runs');
select is((select count(*) from public.statutory_rules), 0::bigint, 'manager sees 0 statutory_rules');
select is((select count(*) from public.alert_rules), 0::bigint, 'manager sees 0 alert_rules');
select is((select count(*) from public.alerts), 1::bigint, 'manager sees only Sub1 alerts');
select is((select count(*) from public.audit_log), 0::bigint, 'manager sees 0 audit_log rows');

-- Allowed manager writes on Sub1
select lives_ok(
  $$
    insert into public.sales (canteen_id, business_date, total_amount, cash_amount, created_by)
    values ('10000000-0000-0000-0000-000000000002', '2026-12-02', 0, 0, 'aaaaaaaa-0000-0000-0000-000000000101');
    insert into public.supplies (from_canteen_id, to_canteen_id, business_date, created_by)
    values ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '2026-12-02', 'aaaaaaaa-0000-0000-0000-000000000101');
    insert into public.staff (employee_code, name, canteen_id, joined_on)
    values ('RLS003', 'New Sub1 Staff', '10000000-0000-0000-0000-000000000002', '2026-02-01');
    insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
    values ('eeeeeeee-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000002', public.business_date_of() - 1, 'present', 'aaaaaaaa-0000-0000-0000-000000000101');
  $$,
  'manager can write sales, supplies, staff, and attendance for own canteen'
);

-- Forbidden manager writes (other canteen, config, users, payroll, stock ledger)
select throws_ok($$ insert into public.sales (canteen_id, business_date, total_amount, cash_amount, created_by) values ('10000000-0000-0000-0000-000000000003', '2026-12-02', 0, 0, 'aaaaaaaa-0000-0000-0000-000000000101'); $$, '42501', null, 'manager cannot insert sale for Sub2');
select throws_ok($$ insert into public.supplies (from_canteen_id, to_canteen_id, business_date, created_by) values ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', '2026-12-02', 'aaaaaaaa-0000-0000-0000-000000000101'); $$, '42501', null, 'manager cannot insert supply to Sub2');
select throws_ok($$ insert into public.staff (employee_code, name, canteen_id, joined_on) values ('RLS004', 'Bad', '10000000-0000-0000-0000-000000000003', '2026-02-01'); $$, '42501', null, 'manager cannot insert staff in Sub2');
select throws_ok($$ insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by) values ('eeeeeeee-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000003', public.business_date_of() - 1, 'present', 'aaaaaaaa-0000-0000-0000-000000000101'); $$, 'P0001', 'Not your canteen', 'manager cannot mark attendance for Sub2');
select throws_ok($$ insert into public.app_settings (key, value) values ('evil', 'true'::jsonb); $$, '42501', null, 'manager cannot write app_settings');
select throws_ok($$ insert into public.profiles (id, username, name, email, role) values ('aaaaaaaa-0000-0000-0000-000000000199', 'evil', 'Evil', 'evil@users.glacanteen.local', 'super_admin'); $$, '42501', null, 'manager cannot insert profiles');
update public.profiles set role = 'super_admin' where id = 'aaaaaaaa-0000-0000-0000-000000000101';
select is((select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000101'), 'manager'::public.user_role, 'manager cannot escalate own profile role');
select throws_ok($$ insert into public.categories (name) values ('EvilCat'); $$, '42501', null, 'manager cannot write categories');
select throws_ok($$ insert into public.units (name, abbreviation) values ('EvilUnit', 'eu'); $$, '42501', null, 'manager cannot write units');
select throws_ok($$ insert into public.items (name, category_id, unit_id, mrp) values ('Evil', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 1); $$, '42501', null, 'manager cannot write items');
select throws_ok($$ insert into public.stock_movements (canteen_id, item_id, kind, quantity) values ('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 'adjustment', 10); $$, '42501', null, 'manager cannot insert stock_movements directly');
select throws_ok($$ insert into public.salary_structures (staff_id, effective_from, base_salary) values ('eeeeeeee-0000-0000-0000-000000000101', '2026-06-01', 20000); $$, '42501', null, 'manager cannot write salary_structures');
select throws_ok($$ insert into public.payroll_runs (month) values ('2026-11-01'); $$, '42501', null, 'manager cannot write payroll_runs');
select throws_ok($$ insert into public.statutory_rules (code, employee_rate, employer_rate, effective_from) values ('TAX', 1, 1, '2026-01-01'); $$, '42501', null, 'manager cannot write statutory_rules');
select throws_ok($$ insert into public.leave_types (name) values ('Sabbatical'); $$, '42501', null, 'manager cannot write leave_types');
select throws_ok($$ insert into public.shifts (name, start_time, end_time) values ('Midnight', '00:00', '08:00'); $$, '42501', null, 'manager cannot write shifts');
select throws_ok($$ insert into public.alert_rules (key, config) values ('x', '{}'::jsonb); $$, '42501', null, 'manager cannot write alert_rules');

-- =========================================================================
-- 3. STAFF WHO IS ALSO AN APP USER (staff.user_id, no canteen_id)
-- =========================================================================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000102', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000102","role":"authenticated"}', true);

select is((select count(*) from public.attendance), 2::bigint, 'staff user reads only own attendance (2 rows across days)');
select is((select count(*) from public.attendance where staff_id = 'eeeeeeee-0000-0000-0000-000000000102'), 0::bigint, 'staff user cannot read other staff attendance');
select is((select count(*) from public.payslips), 1::bigint, 'staff user reads only own payslip (1 row)');
select is((select count(*) from public.payslips where staff_id = 'eeeeeeee-0000-0000-0000-000000000102'), 0::bigint, 'staff user cannot read other staff payslips');
select is((select count(*) from public.payslip_lines), 1::bigint, 'staff user reads only own payslip_lines');
select is((select count(*) from public.advance_recoveries), 1::bigint, 'staff user reads only own advance_recoveries');
select is((select count(*) from public.salary_structures), 0::bigint, 'staff user cannot read salary_structures');
select is((select count(*) from public.sales), 0::bigint, 'staff user with null canteen_id sees 0 sales');
select throws_ok($$ insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by) values ('eeeeeeee-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000002', public.business_date_of(), 'present', 'aaaaaaaa-0000-0000-0000-000000000102'); $$, 'P0001', 'Not your canteen', 'staff user cannot write attendance');
select throws_ok($$ insert into public.payslips (run_id, staff_id, canteen_id, month_days, present_days, base_pay, gross_pay, total_deductions, net_pay, structure_snapshot) values ('95000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000002', 31, 31, 99999, 99999, 0, 99999, '{}'::jsonb); $$, '42501', null, 'staff user cannot insert payslips');
update public.payslips set net_pay = 99999 where staff_id = 'eeeeeeee-0000-0000-0000-000000000101';
select is((select net_pay from public.payslips where id = '96000000-0000-0000-0000-000000000001'), 11500.00::numeric(12,2), 'staff user cannot update own payslip');

-- =========================================================================
-- 4. ADMIN (all canteens + payroll, NO settings/users/payroll-config/catalog/audit)
-- =========================================================================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000103', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000103","role":"authenticated"}', true);

select is((select count(*) from public.sales), 3::bigint, 'admin sees all canteens sales');
select is((select count(*) from public.supplies), 3::bigint, 'admin sees all canteens supplies');
select is((select count(*) from public.stock), 2::bigint, 'admin sees all canteens stock');
select is((select count(*) from public.staff), 3::bigint, 'admin sees all canteens staff');
select is((select count(*) from public.payslips), 2::bigint, 'admin sees all payslips');
select is((select count(*) from public.salary_structures), 2::bigint, 'admin sees all salary_structures');
select is((select count(*) from public.statutory_rules), 2::bigint, 'admin can read statutory_rules');
select is((select count(*) from public.profiles), 4::bigint, 'admin can read all profiles');
select is((select count(*) from public.app_settings), 0::bigint, 'admin cannot read app_settings');
select is((select count(*) from public.audit_log), 0::bigint, 'admin cannot read audit_log');

select lives_ok(
  $$
    insert into public.sales (canteen_id, business_date, total_amount, cash_amount, created_by)
    values ('10000000-0000-0000-0000-000000000003', '2026-12-03', 0, 0, 'aaaaaaaa-0000-0000-0000-000000000103');
    insert into public.salary_structures (staff_id, effective_from, base_salary)
    values ('eeeeeeee-0000-0000-0000-000000000102', '2026-07-01', 16000);
    insert into public.payroll_runs (month) values ('2026-10-01');
    insert into public.alerts (rule_key, message) values ('late_count_month', 'Admin alert');
  $$,
  'admin can write across canteens and payroll/alerts'
);

select throws_ok($$ insert into public.app_settings (key, value) values ('x', '1'::jsonb); $$, '42501', null, 'admin cannot write app_settings');
select throws_ok($$ insert into public.profiles (id, username, name, email, role) values ('aaaaaaaa-0000-0000-0000-000000000198', 'evil_adm', 'Evil', 'eviladm@users.glacanteen.local', 'super_admin'); $$, '42501', null, 'admin cannot insert profiles');
update public.profiles set role = 'super_admin' where id = 'aaaaaaaa-0000-0000-0000-000000000103';
select is((select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000103'), 'admin'::public.user_role, 'admin cannot escalate own profile role');
select throws_ok($$ insert into public.statutory_rules (code, employee_rate, employer_rate, effective_from) values ('X', 1, 1, '2026-01-01'); $$, '42501', null, 'admin cannot write statutory_rules');
select throws_ok($$ insert into public.alert_rules (key, config) values ('x', '{}'::jsonb); $$, '42501', null, 'admin cannot write alert_rules');
select throws_ok($$ insert into public.canteens (name, type, location, contact_number) values ('C', 'sub', 'L', '1'); $$, '42501', null, 'admin cannot write canteens');
select throws_ok($$ insert into public.categories (name) values ('AdminCat'); $$, '42501', null, 'admin cannot write categories');
select throws_ok($$ insert into public.shifts (name, start_time, end_time) values ('AdminShift', '09:00', '17:00'); $$, '42501', null, 'admin cannot write shifts');
select throws_ok($$ insert into public.leave_types (name) values ('AdminLeave'); $$, '42501', null, 'admin cannot write leave_types');

-- =========================================================================
-- 5. SUPER_ADMIN: full access to settings, users, payroll config, audit_log
-- =========================================================================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000104', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000104","role":"authenticated"}', true);

select is((select count(*) from public.app_settings), 21::bigint, 'super_admin reads app_settings');
select is((select count(*) > 0 from public.audit_log), true, 'super_admin reads audit_log');

select lives_ok(
  $$
    update public.app_settings set value = '3'::jsonb where key = 'low_stock_threshold';
    update public.profiles set is_active = true where id = 'aaaaaaaa-0000-0000-0000-000000000101';
    insert into public.statutory_rules (code, employee_rate, employer_rate, effective_from) values ('PT', 1.0, 0.0, '2026-01-01');
    insert into public.alert_rules (key, config) values ('test_rls_rule', '{"days":3}'::jsonb);
    insert into public.categories (name) values ('SuperCat');
    insert into public.shifts (name, start_time, end_time) values ('SuperShift', '08:00', '16:00');
    insert into public.leave_types (name) values ('CompOff');
  $$,
  'super_admin can manage app_settings, profiles, statutory_rules, alert_rules, catalog, shifts, and leave_types'
);

select * from finish();
rollback;
