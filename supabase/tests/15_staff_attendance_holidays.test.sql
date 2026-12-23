begin;
select plan(12);

do $$
declare
  v_sa_id  uuid := '99999999-0000-0000-0000-000000000051';
  v_adm_id uuid := '99999999-0000-0000-0000-000000000052';
  v_mgr_id uuid := '99999999-0000-0000-0000-000000000053';
begin
  insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, aud, role)
  values
    (v_sa_id,  '00000000-0000-0000-0000-000000000000', 'sa_stf@users.glacanteen.local',  'hash', now(), 'authenticated', 'authenticated'),
    (v_adm_id, '00000000-0000-0000-0000-000000000000', 'adm_stf@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated'),
    (v_mgr_id, '00000000-0000-0000-0000-000000000000', 'mgr_stf@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  insert into public.profiles (id, username, name, email, role, canteen_id, is_active)
  values
    (v_sa_id,  'sa_stf',  'Super Admin STF', 'sa_stf@users.glacanteen.local',  'super_admin', null, true),
    (v_adm_id, 'adm_stf', 'Admin STF',       'adm_stf@users.glacanteen.local', 'admin',       null, true),
    (v_mgr_id, 'mgr_stf', 'Manager STF',     'mgr_stf@users.glacanteen.local', 'manager',     '10000000-0000-0000-0000-000000000002', true)
  on conflict (id) do nothing;
end
$$;

-- 1. Manager cannot manage shifts, leave types, holidays, bulk-allocate, or view attendance audit
set local role authenticated;
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000053', true);

select throws_ok(
  $$select public.upsert_shift('Night', '22:00', '06:00', 10, null, true)$$,
  '42501',
  null,
  'manager cannot create shifts'
);

select throws_ok(
  $$select public.upsert_holiday('2026-12-28', 'Founder Day', null)$$,
  '42501',
  null,
  'manager cannot manage holidays'
);

-- 2. Super admin creates shift + leave type; Admin creates staff, transfers, bulk-allocates leaves, and generates holiday-aware attendance
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000051', true);

select is(
  (public.upsert_shift('Midday Shift', '11:00', '19:00', 15, null, true)->>'name'),
  'Midday Shift',
  'super_admin creates shift'
);

select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000052', true);

select is(
  (public.upsert_staff(
    'EMP-900',
    'Test Employee',
    '10000000-0000-0000-0000-000000000002',
    '2026-12-01',
    '9999999999',
    'Cook',
    '60000000-0000-0000-0000-000000000001',
    null,
    null,
    true
  )->>'employee_code'),
  'EMP-900',
  'admin creates staff record'
);

-- Transfer staff to Hostel Sub Canteen
select is(
  (public.transfer_staff(
    (select id from public.staff where employee_code = 'EMP-900'),
    '10000000-0000-0000-0000-000000000003',
    '2026-12-10',
    null
  )->'staff'->>'canteen_id'),
  '10000000-0000-0000-0000-000000000003',
  'transfer_staff moves staff to Hostel Sub Canteen'
);

-- Leave bulk allocation for 2027
select is(
  ((public.bulk_allocate_leave_for_year(2027, '10000000-0000-0000-0000-000000000003', false))->>'affected_rows')::int >= 3,
  true,
  'bulk_allocate_leave_for_year creates allocations from annual quotas'
);

-- Upsert canteen-specific holiday and generate December 2026 attendance
select is(
  (public.upsert_holiday('2026-12-31', 'Year End Audit Holiday', '10000000-0000-0000-0000-000000000003')->>'name'),
  'Year End Audit Holiday',
  'admin can create canteen-specific holiday'
);

-- Generate month attendance for Hostel Sub Canteen (Dec 2026): respects both 2026-12-25 (seed) and 2026-12-31 + Sundays
select is(
  ((public.generate_month_attendance(
    '10000000-0000-0000-0000-000000000003',
    '2026-12-01',
    array[0],
    'holidays_and_weekoffs',
    false
  ))->>'holiday_rows')::int >= 2,
  true,
  'generate_month_attendance creates holiday rows for public.holidays'
);

select is(
  (select status::text from public.attendance
   where staff_id = (select id from public.staff where employee_code = 'EMP-900')
     and business_date = '2026-12-25'),
  'holiday',
  'December 25 marked as holiday from holidays table'
);

select is(
  (select status::text from public.attendance
   where staff_id = (select id from public.staff where employee_code = 'EMP-900')
     and business_date = '2026-12-31'),
  'holiday',
  'December 31 marked as holiday from canteen holiday'
);

-- Edit attendance cell and check audit trail + late_minutes computation (Morning Shift 07:00 + 10m grace -> 07:35 check-in = 25m late)
select is(
  (public.admin_upsert_attendance(
    (select id from public.staff where employee_code = 'EMP-900'),
    '10000000-0000-0000-0000-000000000003',
    '2026-12-25',
    'present',
    null,
    '07:35',
    '15:30',
    0,
    'Holiday duty override'
  )->>'late_minutes')::int,
  25,
  'admin_upsert_attendance computes late_minutes from shift + grace'
);

select is(
  (select jsonb_array_length(
    public.get_attendance_audit_history('10000000-0000-0000-0000-000000000003', '2026-12-01', (select id from public.staff where employee_code = 'EMP-900'), 20)
  ) >= 2),
  true,
  'attendance audit history records generated and edited entries'
);

select * from finish();
rollback;
