-- Tests for migration 20261220219001_mobile_version_gate_rpc.sql
begin;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mgr_ver@test.local', 'x', now(), '{}', '{}', now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id, is_active) values
  ('aaaaaaaa-0000-0000-0000-000000002501', 'mgr_ver', 'Manager Ver', 'mgr_ver@test.local', 'manager', '10000000-0000-0000-0000-000000000002', true);

-- 1. Anon role can call get_mobile_version_config cleanly
set local role anon;
select is(
  public.get_mobile_version_config()->>'min_version',
  '5.0.0',
  'anon role can read mobile_min_version from get_mobile_version_config'
);

-- 2. Manager role can call get_mobile_version_config
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000002501","role":"authenticated"}', true);
set local role authenticated;

select is(
  public.get_mobile_version_config()->>'current_version',
  '5.0.3',
  'manager role can read mobile_current_version from get_mobile_version_config'
);

-- 3. Raw app_settings remains unreadable to managers
select is(
  (select count(*)::int from public.app_settings),
  0,
  'manager cannot directly query app_settings table'
);

-- 4. Reflects dynamic update when super_admin changes mobile_min_version
reset role;
update public.app_settings set value = '"5.1.0"'::jsonb where key = 'mobile_min_version';

set local role authenticated;
select is(
  public.get_mobile_version_config()->>'min_version',
  '5.1.0',
  'get_mobile_version_config reflects updated mobile_min_version from settings'
);

select * from finish();
rollback;
