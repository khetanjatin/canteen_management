begin;
select plan(8);

do $$
declare
  v_sa_id uuid := '99999999-0000-0000-0000-000000000011';
  v_adm_id uuid := '99999999-0000-0000-0000-000000000012';
begin
  insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, aud, role)
  values
    (v_sa_id, '00000000-0000-0000-0000-000000000000', 'sa_settings@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated'),
    (v_adm_id, '00000000-0000-0000-0000-000000000000', 'adm_settings@users.glacanteen.local', 'hash', now(), 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  insert into public.profiles (id, username, name, email, role, canteen_id, is_active)
  values
    (v_sa_id, 'sa_settings', 'Super Admin Settings', 'sa_settings@users.glacanteen.local', 'super_admin', null, true),
    (v_adm_id, 'adm_settings', 'Admin Settings', 'adm_settings@users.glacanteen.local', 'admin', null, true)
  on conflict (id) do nothing;
end
$$;

-- 1. Non-super_admin cannot call save_app_settings
set local role authenticated;
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000012', true);
select throws_ok(
  $$select public.save_app_settings('{"late_grace_minutes": 15}'::jsonb)$$,
  '42501',
  null,
  'admin cannot call save_app_settings'
);

-- 2. super_admin can save changed settings + encrypted smtp_password in one transaction
select set_config('request.jwt.claim.sub', '99999999-0000-0000-0000-000000000011', true);

select is(
  (public.save_app_settings(
    '{"late_grace_minutes": 15, "timezone": "Asia/Kolkata"}'::jsonb,
    'my-top-secret-smtp-pass',
    'test-encryption-key-32chars'
  ))->>'secret_updated',
  'true',
  'save_app_settings reports secret_updated=true'
);

-- Only late_grace_minutes (changed) + smtp_password (secret) were updated; unchanged timezone skipped
select is(
  (select value from public.app_settings where key = 'late_grace_minutes'),
  '15'::jsonb,
  'late_grace_minutes updated to 15'
);

-- 3. Cannot overwrite secret key via p_settings JSON
select throws_ok(
  $$select public.save_app_settings('{"smtp_password": "plain"}'::jsonb)$$,
  '42501',
  null,
  'smtp_password cannot be written as non-secret json'
);

-- 4. Verify audit_log captured who/what/when and did NOT audit unchanged key
select is(
  (select count(*) from public.audit_log where table_name = 'app_settings' and row_id = 'late_grace_minutes' and actor = '99999999-0000-0000-0000-000000000011'::uuid),
  1::bigint,
  'audit_log recorded actor and key for changed setting'
);

select is(
  (select count(*) from public.audit_log where table_name = 'app_settings' and row_id = 'timezone' and actor = '99999999-0000-0000-0000-000000000011'::uuid),
  0::bigint,
  'audit_log skipped unchanged setting'
);

-- 5. Secret value is redacted in audit_log
select is(
  (select new_data->>'value' from public.audit_log where table_name = 'app_settings' and row_id = 'smtp_password' order by id desc limit 1),
  '[REDACTED]',
  'audit_log redacts secret setting value'
);

-- 6. service_role can decrypt the saved smtp_password cleanly
reset role;
select set_config('request.jwt.claim.sub', '', true);
select is(
  public.get_decrypted_secret_setting('smtp_password', 'test-encryption-key-32chars'),
  'my-top-secret-smtp-pass',
  'service_role decrypts smtp_password saved via save_app_settings'
);

select * from finish();
rollback;
