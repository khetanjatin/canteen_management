begin;
select plan(15);

-- Fixtures: manager (Sub1), admin, super_admin
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rpc-mgr@gla.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rpc-adm@gla.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rpc-sup@gla.local', 'x', now(), now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id)
values
  ('aaaaaaaa-0000-0000-0000-000000000021', 'rpc_mgr', 'RPC Manager',    'rpc-mgr@gla.local', 'manager',     '10000000-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000022', 'rpc_adm', 'RPC Admin',      'rpc-adm@gla.local', 'admin',       null),
  ('aaaaaaaa-0000-0000-0000-000000000023', 'rpc_sup', 'RPC SuperAdmin', 'rpc-sup@gla.local', 'super_admin', null);

-- Seed Sub1 stock: Samosa = 50, Tea = 20
insert into public.stock_movements (canteen_id, item_id, business_date, kind, quantity, created_by)
values
  ('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', public.business_date_of() - 1, 'supply', 50, 'aaaaaaaa-0000-0000-0000-000000000023'),
  ('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', public.business_date_of() - 1, 'supply', 20, 'aaaaaaaa-0000-0000-0000-000000000023');

-- Seed yesterday's verified sale with next_day_adjustment = 25.00
insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, next_day_adjustment, next_day_reason, verified_by, verified_at, created_by)
values (
  'cccccccc-0000-0000-0000-000000000030',
  '10000000-0000-0000-0000-000000000002',
  public.business_date_of() - 1,
  100.00,
  100.00,
  25.00,
  'Yesterday carry-forward',
  'aaaaaaaa-0000-0000-0000-000000000022',
  now(),
  'aaaaaaaa-0000-0000-0000-000000000021'
);

-- Unlock Sub1 after seeding yesterday's verified sale (new business day)
update public.canteens set is_locked = false, locked_at = null, locked_by = null, lock_reason = null
where id = '10000000-0000-0000-0000-000000000002';

-- Act as manager for Sub1
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000021', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000021","role":"authenticated"}', true);

-- 1. Payment mismatch rejected
select throws_ok(
  $$
    select public.create_or_update_sale(
      '10000000-0000-0000-0000-000000000002',
      '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":10,"unit_price":15}]'::jsonb,
      100, 0, 0
    );
  $$,
  '23514',
  null,
  'create_or_update_sale rejects payment split exceeding tolerance'
);

-- 2. Manager cannot create sale for another canteen
select throws_ok(
  $$
    select public.create_or_update_sale(
      '10000000-0000-0000-0000-000000000003',
      '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":1,"unit_price":15}]'::jsonb,
      15, 0, 0
    );
  $$,
  '42501',
  null,
  'Manager cannot create sale for a different canteen'
);

-- 3. Create today's sale: 30 * 15 = 450 + yesterday adj 25 = 475
select is(
  (public.create_or_update_sale(
    '10000000-0000-0000-0000-000000000002',
    '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":30,"unit_price":15}]'::jsonb,
    300.00, 175.00, 0.00, 'Day sale'
  ) ->> 'total_amount')::numeric,
  475.00::numeric,
  'create_or_update_sale computes total = sum(qty*price) + yesterday next_day_adjustment'
);

select is(
  (select previous_day_adjustment from public.sales
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and business_date = public.business_date_of()),
  25.00::numeric(12,2),
  'Copies yesterday next_day_adjustment when p_prev_adjustment is null'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  20.000::numeric(14,3),
  'Initial sale of 30 leaves stock at 20'
);

-- 4. REGRESSION (old bug): edit existing sale item 30 -> 40 when current stock is 20 (stock + old_qty = 50 >= 40)
-- Also add Tea qty 5 (50): total = 40*15 + 5*10 + 25 = 675
select is(
  (public.create_or_update_sale(
    '10000000-0000-0000-0000-000000000002',
    '[
      {"item_id":"40000000-0000-0000-0000-000000000004","quantity":40,"unit_price":15},
      {"item_id":"40000000-0000-0000-0000-000000000001","quantity":5,"unit_price":10}
    ]'::jsonb,
    400.00, 275.00, 0.00, 'Edited sale'
  ) ->> 'total_amount')::numeric,
  675.00::numeric,
  'Editing existing sale item 30 -> 40 succeeds against (stock 20 + old 30 = 50)'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  10.000::numeric(14,3),
  'Edited sale leaves stock at 10 (50 - 40)'
);

-- Editing 40 -> 51 must fail (only 50 total available)
select throws_ok(
  $$
    select public.create_or_update_sale(
      '10000000-0000-0000-0000-000000000002',
      '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":51,"unit_price":15}]'::jsonb,
      790.00, 0, 0
    );
  $$,
  'P0001',
  null,
  'Editing existing sale item above (stock + old_qty) raises Insufficient stock'
);

-- 5. Removing Tea from sale restores Tea stock from 15 -> 20
select is(
  jsonb_array_length(
    public.create_or_update_sale(
      '10000000-0000-0000-0000-000000000002',
      '[{"item_id":"40000000-0000-0000-0000-000000000004","quantity":40,"unit_price":15}]'::jsonb,
      625.00, 0, 0
    ) -> 'items'
  ),
  1,
  'Removing an item via create_or_update_sale leaves 1 item in returned jsonb'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000001'),
  20.000::numeric(14,3),
  'Removed sale item restores stock back to 20'
);

-- 6. Manager cannot verify_sale
select throws_ok(
  $$
    select public.verify_sale(
      (select id from public.sales where canteen_id = '10000000-0000-0000-0000-000000000002' and business_date = public.business_date_of()),
      10.00, 'test'
    );
  $$,
  '42501',
  null,
  'Manager cannot call verify_sale'
);

-- 7. Switch to admin -> verify_sale succeeds and auto-locks canteen
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000022', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000022","role":"authenticated"}', true);

select is(
  (public.verify_sale(
    (select id from public.sales where canteen_id = '10000000-0000-0000-0000-000000000002' and business_date = public.business_date_of()),
    12.50, 'Verified closing cash'
  ) ->> 'next_day_adjustment')::numeric,
  12.50::numeric,
  'Admin verify_sale sets next_day_adjustment'
);

select is(
  (select is_locked from public.canteens where id = '10000000-0000-0000-0000-000000000002'),
  true,
  'verify_sale auto-locks canteen'
);

-- 8. Admin can update_verification for current business_date (even though canteen is locked)
select is(
  (public.update_verification(
    (select id from public.sales where canteen_id = '10000000-0000-0000-0000-000000000002' and business_date = public.business_date_of()),
    15.00, 'Corrected verification'
  ) ->> 'next_day_adjustment')::numeric,
  15.00::numeric,
  'Admin can update_verification on current business_date'
);

-- 9. update_verification fails for a past business_date sale
select throws_ok(
  $$
    select public.update_verification('cccccccc-0000-0000-0000-000000000030', 99.00, 'Too late');
  $$,
  'P0001',
  'Verification can only be updated for the current business_date',
  'update_verification rejects past business_date sales'
);

select * from finish();
rollback;
