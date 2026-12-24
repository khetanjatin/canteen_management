-- 18: Audit trigger and atomic RPC for app_settings (with secret redaction)

create or replace function public.audit_app_settings_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op <> 'INSERT' then
    v_old := to_jsonb(old);
    if old.is_secret then
      v_old := jsonb_set(v_old, '{value}', '"[REDACTED]"'::jsonb);
    end if;
  end if;

  if tg_op <> 'DELETE' then
    v_new := to_jsonb(new);
    if new.is_secret then
      v_new := jsonb_set(v_new, '{value}', '"[REDACTED]"'::jsonb);
    end if;
  end if;

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    tg_table_name,
    coalesce(new.key, old.key),
    tg_op,
    v_old,
    v_new,
    public.app_uid()
  );

  return coalesce(new, old);
end
$$;

drop trigger if exists audit_app_settings on public.app_settings;
create trigger audit_app_settings
  after insert or update or delete on public.app_settings
  for each row execute function public.audit_app_settings_trigger();

-- Transactional RPC to save multiple non-secret settings and optional encrypted SMTP secret
create or replace function public.save_app_settings(
  p_settings       jsonb,
  p_smtp_password  text default null,
  p_encryption_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key           text;
  v_value         jsonb;
  v_existing      public.app_settings;
  v_updated_keys  text[] := '{}';
  v_secret_saved  boolean := false;
begin
  if public.app_uid() is not null and public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may update application settings' using errcode = '42501';
  end if;

  if jsonb_typeof(coalesce(p_settings, '{}'::jsonb)) <> 'object' then
    raise exception 'p_settings must be a JSON object' using errcode = '22023';
  end if;

  for v_key, v_value in
    select key, value from jsonb_each(coalesce(p_settings, '{}'::jsonb))
  loop
    select * into v_existing
    from public.app_settings
    where key = v_key
    for update;

    if found and v_existing.is_secret then
      raise exception 'Secret setting "%" must be updated via encrypted parameter', v_key using errcode = '42501';
    end if;

    if not found then
      insert into public.app_settings (key, value, is_secret, updated_by, updated_at)
      values (v_key, v_value, false, public.app_uid(), now());
      v_updated_keys := array_append(v_updated_keys, v_key);
    elsif v_existing.value is distinct from v_value then
      update public.app_settings
      set value      = v_value,
          updated_by = public.app_uid(),
          updated_at = now()
      where key = v_key;
      v_updated_keys := array_append(v_updated_keys, v_key);
    end if;
  end loop;

  if p_smtp_password is not null and p_smtp_password <> '' then
    perform public.set_encrypted_setting(
      'smtp_password',
      p_smtp_password,
      p_encryption_key,
      'Encrypted SMTP password'
    );
    v_secret_saved := true;
    v_updated_keys := array_append(v_updated_keys, 'smtp_password');
  end if;

  return jsonb_build_object(
    'updated_keys', to_jsonb(v_updated_keys),
    'secret_updated', v_secret_saved
  );
end
$$;
