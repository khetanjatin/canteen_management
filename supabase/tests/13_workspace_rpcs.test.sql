begin;
select plan(3);

do $$
declare
  v_adm_id uuid := '99999999-0000-0000-0000-000000000031';
begin
  insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, aud, role)
  values (v_adm_id, '00000000-0000-0000-0000-000000000000', 'adm_ws@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  insert into public.profiles (id, username, name, email, role, canteen_id, is_active)
  values (v_adm_id, 'adm_ws', 'Admin WS', 'adm_ws@users.glacanteen.local', 'admin', null, true)
  on conflict (id) do nothing;
end
$$;

-- Unauthenticated cannot call get_operational_thresholds
set local role anon;
select throws_ok(
  $$select public.get_operational_thresholds()$$,
  '42501',
  null,
  'anon cannot call get_operational_thresholds'
);

-- Admin can call get_operational_thresholds and receives configured threshold keys without secrets
set local role authenticated;
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000031', true);

select is(
  (public.get_operational_thresholds() ? 'low_stock_threshold')
  and (public.get_operational_thresholds() ? 'critical_stock_threshold')
  and not (public.get_operational_thresholds() ? 'smtp_password'),
  true,
  'admin reads operational thresholds without secrets'
);

select is(
  (public.get_operational_thresholds()->>'critical_stock_threshold')::numeric <= (public.get_operational_thresholds()->>'low_stock_threshold')::numeric,
  true,
  'critical_stock_threshold <= low_stock_threshold'
);

select * from finish();
rollback;
