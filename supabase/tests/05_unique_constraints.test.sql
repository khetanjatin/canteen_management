begin;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'uniq-tester@gla.local',
  'x',
  now(),
  now(),
  now()
);

insert into public.profiles (id, username, name, email, role, canteen_id)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'uniq_tester',
  'Unique Tester',
  'uniq-tester@gla.local',
  'super_admin',
  null
);

-- 1. First sale for canteen/date succeeds; second for same canteen/date fails
insert into public.sales (canteen_id, business_date, total_amount, cash_amount, created_by)
values ('10000000-0000-0000-0000-000000000002', '2026-12-12', 100.00, 100.00, 'aaaaaaaa-0000-0000-0000-000000000001');

select throws_ok(
  $$
    insert into public.sales (canteen_id, business_date, total_amount, cash_amount, created_by)
    values ('10000000-0000-0000-0000-000000000002', '2026-12-12', 50.00, 50.00, 'aaaaaaaa-0000-0000-0000-000000000001');
  $$,
  '23505',
  null,
  'Second sale for same canteen_id and business_date fails with unique_violation'
);

-- Different date succeeds
select lives_ok(
  $$
    insert into public.sales (canteen_id, business_date, total_amount, cash_amount, created_by)
    values ('10000000-0000-0000-0000-000000000002', '2026-12-13', 50.00, 50.00, 'aaaaaaaa-0000-0000-0000-000000000001');
  $$,
  'Sale for same canteen on a different business_date succeeds'
);

-- 2. First supply for (from, to, date) succeeds; second fails
insert into public.supplies (from_canteen_id, to_canteen_id, business_date, created_by)
values (
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '2026-12-12',
  'aaaaaaaa-0000-0000-0000-000000000001'
);

select throws_ok(
  $$
    insert into public.supplies (from_canteen_id, to_canteen_id, business_date, created_by)
    values (
      '10000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002',
      '2026-12-12',
      'aaaaaaaa-0000-0000-0000-000000000001'
    );
  $$,
  '23505',
  null,
  'Second supply for same from_canteen_id, to_canteen_id, and business_date fails with unique_violation'
);

-- Different destination canteen on same date succeeds
select lives_ok(
  $$
    insert into public.supplies (from_canteen_id, to_canteen_id, business_date, created_by)
    values (
      '10000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000003',
      '2026-12-12',
      'aaaaaaaa-0000-0000-0000-000000000001'
    );
  $$,
  'Supply to a different destination canteen on the same business_date succeeds'
);

select * from finish();
rollback;
