begin;
select plan(11);

do $$
declare
  v_sa1 uuid := '99999999-0000-0000-0000-000000000041';
  v_sa2 uuid := '99999999-0000-0000-0000-000000000042';
  v_adm uuid := '99999999-0000-0000-0000-000000000043';
begin
  insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, aud, role)
  values
    (v_sa1, '00000000-0000-0000-0000-000000000000', 'sa1_clr@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated'),
    (v_sa2, '00000000-0000-0000-0000-000000000000', 'sa2_clr@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated'),
    (v_adm, '00000000-0000-0000-0000-000000000000', 'adm_clr@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  insert into public.profiles (id, username, name, email, role, canteen_id, is_active)
  values
    (v_sa1, 'sa1_clr', 'Super Admin 1', 'sa1_clr@users.glacanteen.local', 'super_admin', null, true),
    (v_sa2, 'sa2_clr', 'Super Admin 2', 'sa2_clr@users.glacanteen.local', 'super_admin', null, true),
    (v_adm, 'adm_clr', 'Admin 1',       'adm_clr@users.glacanteen.local', 'admin',       null, true)
  on conflict (id) do nothing;
end
$$;

-- 1. Non-super_admin cannot read collection stats or clear_data_requests
set local role authenticated;
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000043', true);
select throws_ok(
  $$select public.get_collection_stats()$$,
  '42501',
  null,
  'admin cannot call get_collection_stats'
);
select is(
  (select count(*) from public.clear_data_requests),
  0::bigint,
  'admin sees 0 clear_data_requests'
);

-- 2. super_admin reads collection stats cleanly
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000041', true);
select is(
  jsonb_array_length(public.get_collection_stats()) >= 30,
  true,
  'super_admin reads table row counts from get_collection_stats'
);

-- 3. Cannot directly execute clear_all_data as authenticated user
select throws_ok(
  $$select public.execute_clear_all_data('11111111-1111-1111-1111-111111111111', '99999999-0000-0000-0000-000000000041')$$,
  '42501',
  null,
  'authenticated super_admin cannot call execute_clear_all_data directly'
);

-- 4. Test service_role checks: pending / self-approval blocked; second super_admin approval succeeds
reset role;
select set_config('request.jwt.claim.sub', '', true);

insert into public.staff (id, employee_code, name, canteen_id, joined_on)
values ('e2000000-0000-0000-0000-000000000001', 'CLR001', 'Clear Staff', '10000000-0000-0000-0000-000000000002', '2026-01-01');

insert into public.alerts (rule_key, staff_id, message)
values ('late_count_month', 'e2000000-0000-0000-0000-000000000001', 'To be cleared');

insert into public.clear_data_requests (id, requested_by, status, require_second_admin, reason, dry_run_counts, expires_at)
values (
  '22222222-2222-2222-2222-222222222221',
  '99999999-0000-0000-0000-000000000041',
  'pending_approval',
  true,
  'Pre-launch reset',
  public.preview_clear_all_data(),
  now() + interval '1 hour'
);

-- Pending request blocked
select throws_ok(
  $$select public.execute_clear_all_data('22222222-2222-2222-2222-222222222221', '99999999-0000-0000-0000-000000000041')$$,
  '42501',
  null,
  'execute_clear_all_data rejects pending_approval request'
);

-- Self-approval rejected by table CHECK constraint
select throws_ok(
  $$update public.clear_data_requests set approved_by = '99999999-0000-0000-0000-000000000041', status = 'approved' where id = '22222222-2222-2222-2222-222222222221'$$,
  '23514',
  null,
  'self-approval rejected by check constraint on clear_data_requests'
);

-- Force-approved without second admin still blocked by RPC when setting is true
update public.clear_data_requests
set status = 'approved'
where id = '22222222-2222-2222-2222-222222222221';

select throws_ok(
  $$select public.execute_clear_all_data('22222222-2222-2222-2222-222222222221', '99999999-0000-0000-0000-000000000041')$$,
  '42501',
  null,
  'execute_clear_all_data enforces second super_admin approval'
);

-- Second super_admin approves -> execution succeeds and writes audit log
update public.clear_data_requests
set approved_by = '99999999-0000-0000-0000-000000000042',
    approved_at = now()
where id = '22222222-2222-2222-2222-222222222221';

select is(
  (public.execute_clear_all_data('22222222-2222-2222-2222-222222222221', '99999999-0000-0000-0000-000000000041')->>'request_id'),
  '22222222-2222-2222-2222-222222222221',
  'execute_clear_all_data succeeds after second super_admin approval'
);

select is(
  (select count(*) from public.alerts),
  0::bigint,
  'alerts table is cleared after execute_clear_all_data'
);

select is(
  (select status from public.clear_data_requests where id = '22222222-2222-2222-2222-222222222221'),
  'executed',
  'request marked executed'
);

-- When setting require_second_super_admin_for_clear = false, single super_admin flow works
update public.app_settings
set value = 'false'::jsonb
where key = 'require_second_super_admin_for_clear';

insert into public.clear_data_requests (id, requested_by, status, require_second_admin, reason, dry_run_counts, expires_at)
values (
  '22222222-2222-2222-2222-222222222222',
  '99999999-0000-0000-0000-000000000041',
  'approved',
  false,
  'Single admin dev reset',
  public.preview_clear_all_data(),
  now() + interval '1 hour'
);

select is(
  (public.execute_clear_all_data('22222222-2222-2222-2222-222222222222', '99999999-0000-0000-0000-000000000041')->>'request_id'),
  '22222222-2222-2222-2222-222222222222',
  'execute_clear_all_data succeeds with single super_admin when setting disabled'
);

select * from finish();
rollback;
