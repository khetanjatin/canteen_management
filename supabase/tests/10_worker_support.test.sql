begin;
select plan(12);

-- 1. Advisory lock + slot coordination: first instance acquires, second instance rejected
select is(
  public.acquire_worker_job_lock('auto_unlock', '2026-12-20:02:00', 'worker-a', 300),
  true,
  'First worker instance acquires advisory-backed slot lock'
);
select is(
  public.acquire_worker_job_lock('auto_unlock', '2026-12-20:02:00', 'worker-b', 300),
  false,
  'Second worker instance is blocked for the same slot'
);
select lives_ok(
  $$ select public.complete_worker_job_lock('auto_unlock', '2026-12-20:02:00', 'completed'); $$,
  'Completing worker job lock succeeds'
);
select is(
  public.acquire_worker_job_lock('auto_unlock', '2026-12-20:02:00', 'worker-b', 300),
  false,
  'Completed slot cannot be re-run by another instance'
);

-- 2. Encrypted SMTP password setting via pgcrypto
select lives_ok(
  $$ select public.set_encrypted_setting('smtp_password', 'my-smtp-secret', 'test-enc-key'); $$,
  'set_encrypted_setting encrypts SMTP password into app_settings'
);
select isnt(
  (select value #>> '{}' from public.app_settings where key = 'smtp_password'),
  'my-smtp-secret',
  'app_settings does not store SMTP password in plaintext'
);
select is(
  public.get_decrypted_secret_setting('smtp_password', 'test-enc-key'),
  'my-smtp-secret',
  'service_role can decrypt SMTP password via get_decrypted_secret_setting'
);

-- 3. Auto-unlock unlocks all locked canteens and logs AUTO_UNLOCK to audit_log
update public.canteens set is_locked = true, lock_reason = 'Sale verified'
where id in ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003');

select is(
  (public.unlock_all_locked_canteens('Scheduled 02:00 unlock') ->> 'unlocked_count')::int,
  2,
  'unlock_all_locked_canteens unlocks both locked canteens'
);
select is(
  (select count(*) from public.audit_log where table_name = 'canteens' and action = 'AUTO_UNLOCK'),
  2::bigint,
  'unlock_all_locked_canteens writes AUTO_UNLOCK audit_log entries'
);

-- 4. Unresolved alert dedupe index rejects duplicate dedupe_key
insert into public.alerts (rule_key, message, dedupe_key)
values ('late_count_month', 'Alert 1', 'late_count_month:test:2026-12');

select throws_ok(
  $$
    insert into public.alerts (rule_key, message, dedupe_key)
    values ('late_count_month', 'Alert 1 duplicate', 'late_count_month:test:2026-12');
  $$,
  '23505',
  null,
  'Unresolved alerts reject duplicate dedupe_key'
);

-- 5. Non-service-role (authenticated super_admin) cannot call get_decrypted_secret_setting or acquire_worker_job_lock
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values ('aaaaaaaa-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wtest@users.glacanteen.local', 'x', now(), now(), now());
insert into public.profiles (id, username, name, email, role)
values ('aaaaaaaa-0000-0000-0000-000000000301', 'wtest_sup', 'Worker Test Super', 'wtest@users.glacanteen.local', 'super_admin');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000301', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000301","role":"authenticated"}', true);

select throws_ok(
  $$ select public.get_decrypted_secret_setting('smtp_password', 'test-enc-key'); $$,
  '42501',
  null,
  'Client session cannot decrypt secret settings'
);
select throws_ok(
  $$ select public.unlock_all_locked_canteens('tamper'); $$,
  '42501',
  null,
  'Client session cannot call service-only unlock_all_locked_canteens'
);

select * from finish();
rollback;
