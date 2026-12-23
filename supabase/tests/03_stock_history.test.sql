begin;
select plan(13);

-- Fixture user
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'history-tester@gla.local',
  'not-used',
  now(),
  now(),
  now()
);

insert into public.profiles (id, username, name, email, role, canteen_id)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'history_tester',
  'History Tester',
  'history-tester@gla.local',
  'super_admin',
  null
);

-- Day 1 (2026-12-10): supply +100, sale 25, adjustment -5, supply correction -10, adjustment +2, then sale edit 25 -> 20
insert into public.supplies (id, from_canteen_id, to_canteen_id, business_date, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000010',
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-10',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000010',
  '40000000-0000-0000-0000-000000000004',
  100,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
values (
  'cccccccc-0000-0000-0000-000000000010',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-10',
  375.00,
  375.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sale_items (id, sale_id, item_id, quantity, unit_price)
values (
  'dddddddd-0000-0000-0000-000000000010',
  'cccccccc-0000-0000-0000-000000000010',
  '40000000-0000-0000-0000-000000000004',
  25,
  15.00
);

insert into public.stock_movements (canteen_id, item_id, business_date, kind, quantity, note, created_by)
values (
  '10000000-0000-0000-0000-000000000002',
  '40000000-0000-0000-0000-000000000004',
  '2026-12-10',
  'adjustment',
  -5,
  'Spoilage',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000010',
  '40000000-0000-0000-0000-000000000004',
  -10,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.stock_movements (canteen_id, item_id, business_date, kind, quantity, note, created_by)
values (
  '10000000-0000-0000-0000-000000000002',
  '40000000-0000-0000-0000-000000000004',
  '2026-12-10',
  'adjustment',
  2,
  'Recount',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

-- Reduce sale_item quantity from 25 -> 20 (and update sale total_amount)
update public.sales set total_amount = 300.00, cash_amount = 300.00
where id = 'cccccccc-0000-0000-0000-000000000010';

update public.sale_items set quantity = 20
where id = 'dddddddd-0000-0000-0000-000000000010';

-- Verify Day 1: opening=0, received=90 (100-10), sold=20, adjusted=-3 (-5+2), closing=67
select is(opening_stock, 0.000::numeric(14,3), 'Day 1 opening_stock is 0')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-10';

select is(received_stock, 90.000::numeric(14,3), 'Day 1 received_stock is 90')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-10';

select is(sold_stock, 20.000::numeric(14,3), 'Day 1 sold_stock reflects reduction 25 -> 20')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-10';

select is(adjusted_stock, (-3.000)::numeric(14,3), 'Day 1 adjusted_stock is -3')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-10';

select is(closing_stock, 67.000::numeric(14,3), 'Day 1 closing_stock is 67')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-10';

select is(adjustment_description, 'Spoilage; Recount', 'Day 1 adjustment_description accumulates notes')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-10';

-- Day 2 (2026-12-11): supply +30, sale 15 -> opening=67, received=30, sold=15, adjusted=0, closing=82
insert into public.supplies (id, from_canteen_id, to_canteen_id, business_date, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000011',
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-11',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000011',
  '40000000-0000-0000-0000-000000000004',
  30,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
values (
  'cccccccc-0000-0000-0000-000000000011',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-11',
  225.00,
  225.00,
  'aaaaaaaa-0000-0000-0000-000000000001'
);

insert into public.sale_items (sale_id, item_id, quantity, unit_price)
values (
  'cccccccc-0000-0000-0000-000000000011',
  '40000000-0000-0000-0000-000000000004',
  15,
  15.00
);

select is(opening_stock, 67.000::numeric(14,3), 'Day 2 opening_stock equals Day 1 closing_stock (67)')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-11';

select is(received_stock, 30.000::numeric(14,3), 'Day 2 received_stock is 30')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-11';

select is(sold_stock, 15.000::numeric(14,3), 'Day 2 sold_stock is 15')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-11';

select is(adjusted_stock, 0.000::numeric(14,3), 'Day 2 adjusted_stock is 0')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-11';

select is(closing_stock, 82.000::numeric(14,3), 'Day 2 closing_stock is 82')
from public.stock_history
where canteen_id = '10000000-0000-0000-0000-000000000002'
  and item_id = '40000000-0000-0000-0000-000000000004'
  and business_date = '2026-12-11';

-- Verify meter item stock_history across Day 1 & Day 2
insert into public.sale_items (sale_id, item_id, quantity, unit_price)
values
  ('cccccccc-0000-0000-0000-000000000010', '40000000-0000-0000-0000-000000000010', 12, 15.00),
  ('cccccccc-0000-0000-0000-000000000011', '40000000-0000-0000-0000-000000000010', 8, 15.00);

select is(
  (select closing_stock from public.stock_history
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000010'
     and business_date = '2026-12-10'),
  12.000::numeric(14,3),
  'Meter item Day 1 closing_stock increases to 12'
);

select is(
  (select opening_stock from public.stock_history
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000010'
     and business_date = '2026-12-11'),
  12.000::numeric(14,3),
  'Meter item Day 2 opening_stock carries forward Day 1 closing_stock (12)'
);

select * from finish();
rollback;
