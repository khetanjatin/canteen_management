begin;
select plan(10);

-- Fixtures: manager (assigned to Sub Canteen 1), admin, super_admin, plus a staff row & initial stock
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mgr@gla.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'adm@gla.local', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sup@gla.local', 'x', now(), now(), now());

insert into public.profiles (id, username, name, email, role, canteen_id)
values
  ('aaaaaaaa-0000-0000-0000-000000000011', 'mgr_sub1', 'Sub1 Manager', 'mgr@gla.local', 'manager', '10000000-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000012', 'adm_all',  'Admin User',   'adm@gla.local', 'admin',   null),
  ('aaaaaaaa-0000-0000-0000-000000000013', 'sup_all',  'Super Admin',  'sup@gla.local', 'super_admin', null);

insert into public.staff (id, employee_code, name, canteen_id, shift_id, joined_on)
values (
  'eeeeeeee-0000-0000-0000-000000000001',
  'EMP001',
  'Ramesh Kumar',
  '10000000-0000-0000-0000-000000000002',
  '60000000-0000-0000-0000-000000000001',
  '2026-01-01'
);

-- Seed stock on Sub Canteen 1 via system/postgres
insert into public.supplies (id, from_canteen_id, to_canteen_id, business_date, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000020',
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-18',
  'aaaaaaaa-0000-0000-0000-000000000013'
);

insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
values (
  'bbbbbbbb-0000-0000-0000-000000000020',
  '40000000-0000-0000-0000-000000000004',
  100,
  15.00,
  'aaaaaaaa-0000-0000-0000-000000000013'
);

-- 1. Switch to manager: create sale & sale_item while canteen is unlocked
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000011', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000011","role":"authenticated"}', true);

select lives_ok(
  $$
    insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
    values (
      'cccccccc-0000-0000-0000-000000000020',
      '10000000-0000-0000-0000-000000000002',
      '2026-12-18',
      150.00,
      150.00,
      'aaaaaaaa-0000-0000-0000-000000000011'
    );
    insert into public.sale_items (sale_id, item_id, quantity, unit_price)
    values ('cccccccc-0000-0000-0000-000000000020', '40000000-0000-0000-0000-000000000004', 10, 15.00);
  $$,
  'Manager can write sales and sale_items when canteen is unlocked'
);

-- 2. Admin verifies the sale -> auto-locks the canteen
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000012', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000012","role":"authenticated"}', true);

update public.sales
set verified_by = 'aaaaaaaa-0000-0000-0000-000000000012', verified_at = now()
where id = 'cccccccc-0000-0000-0000-000000000020';

select is(
  (select is_locked from public.canteens where id = '10000000-0000-0000-0000-000000000002'),
  true,
  'Verifying a sale auto-locks the canteen'
);

select is(
  (select lock_reason from public.canteens where id = '10000000-0000-0000-0000-000000000002'),
  'Sale verified',
  'Verification sets lock_reason to Sale verified'
);

-- 3. Switch back to manager: all writes on locked canteen must fail
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000011', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000011","role":"authenticated"}', true);

select throws_ok(
  $$
    insert into public.sale_items (sale_id, item_id, quantity, unit_price)
    values ('cccccccc-0000-0000-0000-000000000020', '40000000-0000-0000-0000-000000000001', 2, 10.00);
  $$,
  'P0001',
  'Canteen is locked',
  'Manager cannot insert sale_items on locked canteen'
);

select throws_ok(
  $$
    update public.sales set description = 'tamper'
    where id = 'cccccccc-0000-0000-0000-000000000020';
  $$,
  'P0001',
  'Canteen is locked',
  'Manager cannot update sales header on locked canteen'
);

select throws_ok(
  $$
    insert into public.sales (id, canteen_id, business_date, total_amount, cash_amount, created_by)
    values (
      'cccccccc-0000-0000-0000-000000000021',
      '10000000-0000-0000-0000-000000000002',
      '2026-12-19',
      15.00,
      15.00,
      'aaaaaaaa-0000-0000-0000-000000000011'
    );
  $$,
  'P0001',
  'Canteen is locked',
  'Manager cannot insert new sale on locked canteen'
);

select throws_ok(
  $$
    insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
    values (
      'bbbbbbbb-0000-0000-0000-000000000020',
      '40000000-0000-0000-0000-000000000004',
      5,
      15.00,
      'aaaaaaaa-0000-0000-0000-000000000011'
    );
  $$,
  'P0001',
  'Canteen is locked',
  'Manager cannot insert supply_items for locked canteen'
);

select throws_ok(
  $$
    insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
    values (
      'eeeeeeee-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002',
      '2026-12-20',
      'present',
      'aaaaaaaa-0000-0000-0000-000000000011'
    );
  $$,
  'P0001',
  'Canteen is locked',
  'Manager cannot mark attendance on locked canteen'
);

-- 4. Switch to super_admin: writes on locked canteen succeed
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000013', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000013","role":"authenticated"}', true);

select lives_ok(
  $$
    update public.sales set total_amount = 180.00, cash_amount = 180.00
    where id = 'cccccccc-0000-0000-0000-000000000020';
    insert into public.sale_items (sale_id, item_id, quantity, unit_price)
    values ('cccccccc-0000-0000-0000-000000000020', '40000000-0000-0000-0000-000000000010', 2, 15.00);
    insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000020', '40000000-0000-0000-0000-000000000004', 5, 15.00, 'aaaaaaaa-0000-0000-0000-000000000013');
    insert into public.attendance (staff_id, canteen_id, business_date, status, marked_by)
    values ('eeeeeeee-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '2026-12-20', 'present', 'aaaaaaaa-0000-0000-0000-000000000013');
  $$,
  'super_admin can write sales, sale_items, supply_items, and attendance on locked canteen'
);

reset role;
select is(
  (select quantity from public.stock
   where canteen_id = '10000000-0000-0000-0000-000000000002'
     and item_id = '40000000-0000-0000-0000-000000000004'),
  95.000::numeric(14,3),
  'super_admin supply_item on locked canteen updated stock (100 - 10 + 5 = 95)'
);

select * from finish();
rollback;
