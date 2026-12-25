-- 31: Biometric authentication settings, server-side session revocation, and biometric audit logging

-- 1. Track per-user session version on isolated user_credentials so password resets,
--    password changes, and account deactivations revoke stored biometric refresh tokens.
alter table public.user_credentials
  add column if not exists session_version integer not null default 1;

-- 2. Default biometric settings in app_settings
insert into public.app_settings (key, value, description) values
  ('biometric_login_enabled',        'true'::jsonb,                               'Allow fingerprint / Face ID quick unlock on the mobile app'),
  ('biometric_lock_timeout_minutes', '5'::jsonb,                                  'Minutes in background before mobile requires biometric unlock (0 = always)'),
  ('biometric_allowed_roles',        '["manager","admin","super_admin"]'::jsonb,  'Roles allowed to enroll and use biometric unlock on mobile')
on conflict (key) do nothing;

-- 3. Update update_user_profile so deactivating a user or changing their role revokes active sessions
create or replace function public.update_user_profile(
  p_user_id    uuid,
  p_name       text,
  p_role       public.user_role,
  p_canteen_id uuid default null,
  p_is_active  boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid         uuid;
  v_old_profile public.profiles;
  v_new_profile public.profiles;
  v_action      text;
begin
  v_uid := public.app_uid();
  if v_uid is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may update users' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Name is required' using errcode = '22023';
  end if;

  if p_user_id = v_uid and (coalesce(p_is_active, true) = false or p_role <> 'super_admin') then
    raise exception 'You cannot deactivate or demote your own super_admin account' using errcode = '22023';
  end if;

  select * into v_old_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'User profile % not found', p_user_id using errcode = 'P0001';
  end if;

  update public.profiles
  set name       = trim(p_name),
      role       = p_role,
      canteen_id = p_canteen_id,
      is_active  = coalesce(p_is_active, is_active)
  where id = p_user_id
  returning * into v_new_profile;

  if not v_new_profile.is_active or v_old_profile.role is distinct from v_new_profile.role then
    update public.user_credentials
    set session_version = session_version + 1,
        updated_at = now()
    where user_id = p_user_id;
  end if;

  if v_old_profile.is_active is distinct from v_new_profile.is_active then
    v_action := case when v_new_profile.is_active then 'USER_ACTIVATE' else 'USER_DEACTIVATE' end;
  else
    v_action := 'UPDATE';
  end if;

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    'profiles',
    p_user_id::text,
    v_action,
    to_jsonb(v_old_profile) - 'email',
    to_jsonb(v_new_profile) - 'email',
    v_uid
  );

  return to_jsonb(v_new_profile) - 'email';
end
$$;

-- 4. Extend mobile runtime config RPC with public-safe biometric policy settings
create or replace function public.get_mobile_version_config()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'min_version',                    public.setting_text('mobile_min_version', '5.0.0'),
    'current_version',                public.setting_text('mobile_current_version', '5.0.3'),
    'biometric_login_enabled',        coalesce((select (value)::boolean from public.app_settings where key = 'biometric_login_enabled'), true),
    'biometric_lock_timeout_minutes', coalesce((select (value)::integer from public.app_settings where key = 'biometric_lock_timeout_minutes'), 5),
    'biometric_allowed_roles',        coalesce((select value from public.app_settings where key = 'biometric_allowed_roles'), '["manager","admin","super_admin"]'::jsonb)
  );
$$;

grant execute on function public.get_mobile_version_config() to app_authenticated, public;

-- 5. Audit logging RPC for biometric lifecycle events (never stores secrets or tokens)
create or replace function public.log_biometric_event(
  p_event   text,
  p_user_id uuid default null,
  p_reason  text default null,
  p_label   text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid;
  v_actor uuid;
begin
  if p_event not in ('BIOMETRIC_ENABLED', 'BIOMETRIC_DISABLED', 'BIOMETRIC_UNLOCK_FAILED_FALLBACK') then
    raise exception 'Unsupported biometric audit event: %', p_event using errcode = '22023';
  end if;

  v_uid := public.app_uid();
  if p_event in ('BIOMETRIC_ENABLED', 'BIOMETRIC_DISABLED') and v_uid is null then
    raise exception 'Authentication required for %', p_event using errcode = '42501';
  end if;

  v_actor := coalesce(v_uid, p_user_id);
  if v_actor is not null and not exists (select 1 from public.profiles where id = v_actor) then
    v_actor := null;
  end if;

  insert into public.audit_log (table_name, row_id, action, new_data, actor)
  values (
    'profiles',
    coalesce(v_actor::text, 'unknown'),
    p_event,
    jsonb_strip_nulls(
      jsonb_build_object(
        'label', nullif(left(trim(coalesce(p_label, '')), 40), ''),
        'reason', nullif(left(trim(coalesce(p_reason, '')), 120), '')
      )
    ),
    v_actor
  );
end
$$;

revoke all on function public.log_biometric_event(text, uuid, text, text) from public;
grant execute on function public.log_biometric_event(text, uuid, text, text) to app_authenticated, public;
