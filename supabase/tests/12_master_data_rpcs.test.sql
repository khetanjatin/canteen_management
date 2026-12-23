begin;
select plan(13);

do $$
declare
  v_sa_id uuid := '99999999-0000-0000-0000-000000000021';
  v_adm_id uuid := '99999999-0000-0000-0000-000000000022';
  v_mgr_id uuid := '99999999-0000-0000-0000-000000000023';
begin
  insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, aud, role)
  values
    (v_sa_id,  '00000000-0000-0000-0000-000000000000', 'sa_md@users.glacanteen.local',  'hash', now(), 'authenticated', 'authenticated'),
    (v_adm_id, '00000000-0000-0000-0000-000000000000', 'adm_md@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated'),
    (v_mgr_id, '00000000-0000-0000-0000-000000000000', 'mgr_md@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  insert into public.profiles (id, username, name, email, role, canteen_id, is_active)
  values
    (v_sa_id,  'sa_md',  'Super Admin MD', 'sa_md@users.glacanteen.local',  'super_admin', null, true),
    (v_adm_id, 'adm_md', 'Admin MD',       'adm_md@users.glacanteen.local', 'admin',       null, true),
    (v_mgr_id, 'mgr_md', 'Manager MD',     'mgr_md@users.glacanteen.local', 'manager',     '10000000-0000-0000-0000-000000000002', true)
  on conflict (id) do nothing;
end
$$;

-- 1. Admin cannot upsert canteens, update users, or write catalog, but CAN lock canteen and read lock history
set local role authenticated;
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000022', true);

select throws_ok(
  $$select public.upsert_canteen('New Sub', 'sub', 'Block Z', '9999999999', true, true)$$,
  '42501',
  null,
  'admin cannot call upsert_canteen'
);

select throws_ok(
  $$select public.update_user_profile('99999999-0000-0000-0000-000000000023', 'Mgr Renamed', 'manager', '10000000-0000-0000-0000-000000000002', true)$$,
  '42501',
  null,
  'admin cannot call update_user_profile'
);

select throws_ok(
  $$select public.upsert_category('NewCat', null, 'meter', true)$$,
  '42501',
  null,
  'admin cannot call upsert_category'
);

-- Admin locks a canteen -> recorded in lock history
select is(
  (public.lock_canteen('10000000-0000-0000-0000-000000000002', 'Spot audit')->>'is_locked')::boolean,
  true,
  'admin can lock canteen'
);

select is(
  (public.get_canteen_lock_history('10000000-0000-0000-0000-000000000002')->0->>'action'),
  'LOCK',
  'admin can read lock history showing LOCK event'
);

-- 2. Manager cannot read lock history
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000023', true);
select throws_ok(
  $$select public.get_canteen_lock_history('10000000-0000-0000-0000-000000000002')$$,
  '42501',
  null,
  'manager cannot read canteen lock history'
);

-- 3. Super admin unlocks canteen -> UNLOCK event logged; manages canteens, users, catalog
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000021', true);

select is(
  (public.unlock_canteen('10000000-0000-0000-0000-000000000002')->>'is_locked')::boolean,
  false,
  'super_admin unlocks canteen'
);

select is(
  (public.get_canteen_lock_history('10000000-0000-0000-0000-000000000002')->0->>'action'),
  'UNLOCK',
  'unlock_canteen records UNLOCK event in lock history'
);

select is(
  (public.upsert_canteen('Block B Canteen', 'sub', 'Block B', '9000000099', true, true)->>'name'),
  'Block B Canteen',
  'super_admin creates canteen via upsert_canteen'
);

select throws_ok(
  $$select public.update_user_profile('99999999-0000-0000-0000-000000000021', 'Self', 'super_admin', null, false)$$,
  '22023',
  null,
  'super_admin cannot deactivate own account'
);

select is(
  (public.update_user_profile('99999999-0000-0000-0000-000000000023', 'Manager Updated', 'manager', '10000000-0000-0000-0000-000000000002', false)->>'is_active')::boolean,
  false,
  'super_admin can deactivate another user'
);

select is(
  (public.upsert_category('Dispensers', 'Coffee dispensers', 'meter', true)->>'stock_mode'),
  'meter',
  'super_admin can create meter category'
);

select is(
  (public.upsert_item(
    'Hot Chocolate',
    (select id from public.categories where name = 'Dispensers'),
    '30000000-0000-0000-0000-000000000003',
    25.00,
    'हॉट चॉकलेट',
    'Meter dispensed hot chocolate',
    true
  )->>'name_hindi'),
  'हॉट चॉकलेट',
  'super_admin can create catalog item with Hindi name'
);

select * from finish();
rollback;
