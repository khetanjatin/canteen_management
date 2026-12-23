begin;
select plan(18);

-- Fixtures: manager (Sub1), admin, super_admin
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sup-mgr@gla.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sup-adm@gla.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000033', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sup-sup@gla.local', 'x', now(), now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id)
values
  ('aaaaaaaa-0000-0000-0000-000000000031', 'sup_mgr', 'Supply Manager',    'sup-mgr@gla.local', 'manager',     '10000000-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000032', 'sup_adm', 'Supply Admin',      'sup-adm@gla.local', 'admin',       null),
  ('aaaaaaaa-0000-0000-0000-000000000033', 'sup_sup', 'Supply SuperAdmin', 'sup-sup@gla.local', 'super_admin', null);

-- 1. Manager tests: create_supply, remove_supply_item, get_server_time
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000031', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000031","role":"authenticated"}', true);

-- Manager gets server time safely
select is(
  (public.get_server_time() ->> 'timezone'),
  'Asia/Kolkata',
  'get_server_time returns timezone'
);
select is(
  (public.get_server_time() ->> 'cutoff')::int,
  2,
  'get_server_time returns cutoff hours'
);
select is(
  (public.get_server_time() ->> 'business_date')::date,
  public.business_date_of(),
  'get_server_time returns matching business_date'
);

-- Manager cannot create supply to another canteen
select throws_ok(
  $$
    select public.create_supply(
      '10000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000003',
      '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":10}]'::jsonb
    );
  $$,
  '42501',
  null,
  'Manager cannot create supply to a different canteen'
);

-- Manager creates supply to own canteen (Samosa +50 and Tea +20)
select is(
  jsonb_array_length(
    public.create_supply(
      '10000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002',
      '[
        {"item_id":"40000000-0000-0000-0000-000000000004","quantity":50,"unit_price":15},
        {"item_id":"40000000-0000-0000-0000-000000000001","quantity":20,"unit_price":10}
      ]'::jsonb
    ) -> 'items'
  ),
  2,
  'create_supply creates supply and appends 2 items'
);

-- Calling create_supply again same day reuses existing supply and appends negative correction (-10 Samosa)
select is(
  jsonb_array_length(
    public.create_supply(
      '10000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002',
      '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":-10,"unit_price":15}]'::jsonb
    ) -> 'items'
  ),
  3,
  'Second create_supply same day appends correction to existing supply'
);

-- REGRESSION (old bug): removing the -10 supply correction must post +10 and restore received_stock to 50 (not 30!)
select is(
  (public.remove_supply_item(
    (select id from public.supply_items where item_id = '40000000-0000-0000-0000-000000000004' and quantity = -10)
  ) ->> 'supply_deleted')::boolean,
  false,
  'Removing correction keeps parent supply when net quantities remain non-zero'
);

select is(
  (select received_stock from public.stock_history
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'
     and business_date = public.business_date_of()),
  50.000::numeric(14,3),
  'Removing -10 supply correction restores received_stock to 50 without corruption'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  50.000::numeric(14,3),
  'Removing -10 supply correction restores current stock to 50'
);

-- Remove Samosa (+50): parent supply stays because Tea (+20) is still non-zero
select is(
  (public.remove_supply_item(
    (select id from public.supply_items where item_id = '40000000-0000-0000-0000-000000000004' and quantity = 50)
  ) ->> 'supply_deleted')::boolean,
  false,
  'Removing Samosa (+50) keeps parent supply while Tea net qty is 20'
);

-- Remove Tea (+20): all item nets are now 0 -> parent supply is deleted!
select is(
  (public.remove_supply_item(
    (select id from public.supply_items where item_id = '40000000-0000-0000-0000-000000000001' and quantity = 20)
  ) ->> 'supply_deleted')::boolean,
  true,
  'Removing last remaining item deletes parent supply when all net quantities are zero'
);

select is(
  (select count(*) from public.supplies
   where from_canteen_id = '10000000-0000-0000-0000-000000000001'
     and to_canteen_id = '10000000-0000-0000-0000-000000000002'
     and business_date = public.business_date_of()),
  0::bigint,
  'Parent supply row is deleted after all items net to zero'
);

-- Manager cannot adjust_stock or lock_canteen
select throws_ok(
  $$ select public.adjust_stock('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 10, 'mgr'); $$,
  '42501',
  null,
  'Manager cannot call adjust_stock'
);
select throws_ok(
  $$ select public.lock_canteen('10000000-0000-0000-0000-000000000002', 'mgr'); $$,
  '42501',
  null,
  'Manager cannot call lock_canteen'
);

-- 2. Admin tests: adjust_stock and lock_canteen (can lock, cannot unlock)
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000032', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000032","role":"authenticated"}', true);

select is(
  (public.adjust_stock('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 25, 'Physical recount') ->> 'delta')::numeric,
  25.000::numeric,
  'Admin adjust_stock posts exact delta movement to reach target quantity'
);

select is(
  (public.lock_canteen('10000000-0000-0000-0000-000000000002', 'Audit check') ->> 'is_locked')::boolean,
  true,
  'Admin can lock_canteen'
);

select throws_ok(
  $$ select public.unlock_canteen('10000000-0000-0000-0000-000000000002'); $$,
  '42501',
  null,
  'Admin cannot call unlock_canteen (super_admin only)'
);

-- 3. Super admin can unlock_canteen
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000033', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000033","role":"authenticated"}', true);

select is(
  (public.unlock_canteen('10000000-0000-0000-0000-000000000002') ->> 'is_locked')::boolean,
  false,
  'super_admin can unlock_canteen'
);

select * from finish();
rollback;
