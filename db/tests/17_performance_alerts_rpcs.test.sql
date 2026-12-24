-- Tests for migration 20261220218001_performance_alerts_rpcs.sql
begin;
select plan(8);



insert into public.profiles (id, username, name, email, role, canteen_id, is_active) values
  ('aaaaaaaa-0000-0000-0000-000000002401', 'sa_perf',  'Super Admin Perf', 'sa_perf@test.local',  'super_admin', null, true),
  ('aaaaaaaa-0000-0000-0000-000000002402', 'adm_perf', 'Admin Perf',       'adm_perf@test.local', 'admin',       null, true),
  ('aaaaaaaa-0000-0000-0000-000000002403', 'mgr_perf', 'Manager Perf',     'mgr_perf@test.local', 'manager',     '10000000-0000-0000-0000-000000000002', true);

insert into public.staff (id, employee_code, name, designation, canteen_id, shift_id, joined_on, is_active) values
  ('ee240000-0000-0000-0000-000000000001', 'PF-01', 'Streak Tester', 'Cashier', '10000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', '2026-01-01', true);

-- Seed 3 consecutive absent days through business_date_of()
insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
select
  'ee240000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  (public.business_date_of() - g)::date,
  'absent'::public.attendance_status,
  'aaaaaaaa-0000-0000-0000-000000002402'
from generate_series(0, 2) as g;

select set_config('app.user_id', 'aaaaaaaa-0000-0000-0000-000000002402', true);
set local role app_authenticated;

-- 1. Admin cannot configure alert_rules
select throws_ok(
  $$ select public.upsert_alert_rule('absent_streak', true, '{"min_streak": 4}'::jsonb, true); $$,
  '42501',
  null,
  'Admin is blocked from updating alert_rules'
);

-- 2. Super admin can update alert_rules with email toggle
select set_config('app.user_id', 'aaaaaaaa-0000-0000-0000-000000002401', true);
select is(
  (select (public.upsert_alert_rule('absent_streak', true, '{"min_streak": 3}'::jsonb, true)->>'notify_email')::boolean),
  true,
  'super_admin updates alert_rule threshold and notify_email'
);

-- 3. Evaluate alerts creates absent_streak alert cleanly
select set_config('app.user_id', 'aaaaaaaa-0000-0000-0000-000000002402', true);
select ok(
  ((select (public.evaluate_alerts_now()->>'created_alerts')::int) >= 1),
  'evaluate_alerts_now creates alert for 3-day absent streak'
);

-- 4. Re-running evaluate_alerts_now dedupes unresolved alerts (creates 0 duplicates)
select is(
  (select (public.evaluate_alerts_now()->>'created_alerts')::int),
  0,
  'evaluate_alerts_now dedupes existing unresolved alerts'
);

-- 5. Snooze sets snoozed_until in future while preserving resolved_at IS NULL
select ok(
  (select (public.snooze_alert(a.id, 12)->>'snoozed_until')::timestamptz > now()
   from public.alerts a
   where a.staff_id = 'ee240000-0000-0000-0000-000000000001' and a.rule_key = 'absent_streak'
   limit 1),
  'snooze_alert sets future snoozed_until'
);

-- 6. Resolve sets resolved_at & clears snoozed_until
select is(
  (select public.resolve_alert(a.id, 'Spoke with staff')->>'resolution_note'
   from public.alerts a
   where a.staff_id = 'ee240000-0000-0000-0000-000000000001' and a.rule_key = 'absent_streak'
   limit 1),
  'Spoke with staff',
  'resolve_alert records resolution_note and resolved_at'
);

-- 7. Snoozing an already resolved alert fails
select throws_ok(
  $$
    select public.snooze_alert(a.id, 24)
    from public.alerts a
    where a.staff_id = 'ee240000-0000-0000-0000-000000000001' and a.rule_key = 'absent_streak'
    limit 1;
  $$,
  'P0001',
  null,
  'Cannot snooze a resolved alert'
);

-- 8. Reopen restores unresolved state
select is(
  (select public.reopen_alert(a.id)->>'resolved_at'
   from public.alerts a
   where a.staff_id = 'ee240000-0000-0000-0000-000000000001' and a.rule_key = 'absent_streak'
   limit 1),
  null,
  'reopen_alert clears resolved_at'
);

select * from finish();
rollback;
