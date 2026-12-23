begin;
select plan(8);

-- Fixture user in auth.users & profiles (rolled back at end)
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'test-admin@gla.local',
  'not-used',
  now(),
  now(),
  now()
);

insert into public.profiles (id, username, name, email, role, canteen_id)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'test_admin',
  'Test Admin',
  'test-admin@gla.local',
  'super_admin',
  null
);

-- Canteens from seed:
--   Main: 10000000-0000-0000-0000-000000000001 (track_stock = false)
--   Sub1: 10000000-0000-0000-0000-000000000002 (track_stock = true)
-- Items from seed:
--   Samosa (standard):         40000000-0000-0000-0000-000000000004
--   Vending Coffee Cup (meter):40000000-0000-0000-0000-000000000010

-- 1. Supply adds stock to destination sub canteen
insert into public.supplies (id, from_canteen_id, to_canteen_id, business_date, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-15',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000004',
  50,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  50.000::numeric(14,3),
  'Supply adds 50 to sub canteen stock'
);

-- Main canteen (track_stock = false) must NOT get any stock rows from supplying out
select is(
  (select count(*) from public.stock where canteen_id = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'Untracked main canteen creates no stock rows when supplying out'
);

-- 2. Sale subtracts stock for standard items & adds count for meter items
insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
values (
  'cccccccc-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-15',
  405.00,
  405.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sale_items (sale_id, item_id, quantity, unit_price)
values
  ('cccccccc-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000004', 12, 15.00),
  ('cccccccc-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000010', 15, 15.00);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  38.000::numeric(14,3),
  'Sale subtracts 12 from standard item stock (50 -> 38)'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000010'),
  15.000::numeric(14,3),
  'Meter item sale increases running meter count from 0 to 15 without insufficient-stock error'
);

-- 3. Insufficient stock raises on standard item sale
select throws_ok(
  $$
    insert into public.sale_items (sale_id, item_id, quantity, unit_price)
    values ('cccccccc-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 1, 10.00);
  $$,
  'P0001',
  null,
  'Selling standard item with 0 stock raises insufficient stock exception'
);

-- 4. Negative supply correction: valid reduction works, taking stock below zero raises
insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000004',
  -8,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  30.000::numeric(14,3),
  'Negative supply correction reduces stock from 38 to 30'
);

select throws_ok(
  $$
    insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
    values (
      'bbbbbbbb-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000004',
      -31,
      15.00,
      'aaaaaaaa-0000-0000-0000-000000000001'
    );
  $$,
  'P0001',
  null,
  'Negative supply correction cannot take destination stock below zero'
);

-- 5. Untracked main canteen sale/supply creates no stock or stock_history rows
insert into public.supplies (id, from_canteen_id, to_canteen_id, business_date, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000001',
  '2026-12-15',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000002',
  '40000000-0000-0000-0000-000000000004',
  10,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
values (
  'cccccccc-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000001',
  '2026-12-15',
  30.00,
  30.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sale_items (sale_id, item_id, quantity, unit_price)
values ('cccccccc-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 2, 15.00);

select is(
  (select count(*) from public.stock where canteen_id = '10000000-0000-0000-0000-000000000001')
  + (select count(*) from public.stock_history where canteen_id = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'Untracked main canteen creates zero stock and zero stock_history rows'
);

select * from finish();
rollback;
