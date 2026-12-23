-- 17: Worker support tables, advisory-lock RPCs, encrypted secrets, auto-unlock, backup/restore/purge

create table public.backup_runs (
  id           uuid primary key default gen_random_uuid(),
  trigger      text not null check (trigger in ('scheduled', 'manual')),
  status       text not null check (status in ('running', 'success', 'failed')),
  storage_path text,
  size_bytes   bigint,
  row_counts   jsonb,
  error        text,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  triggered_by uuid references public.profiles(id)
);

create index idx_backup_runs_started_at on public.backup_runs (started_at desc);
create index idx_backup_runs_triggered_by on public.backup_runs (triggered_by);

alter table public.backup_runs enable row level security;
create policy backup_runs_super_admin_read on public.backup_runs for select
  using (public.app_role() = 'super_admin');

-- Private storage bucket for backups
insert into storage.buckets (id, name, public)
values ('backups', 'backups', false)
on conflict (id) do nothing;

-- Dedupe support for unresolved alerts
alter table public.alerts
  add column if not exists dedupe_key text;

create unique index if not exists idx_alerts_unresolved_dedupe
  on public.alerts (dedupe_key)
  where resolved_at is null and dedupe_key is not null;

-- Worker job slot coordination backed by Postgres advisory locks
create table public.worker_job_runs (
  job_name     text not null,
  slot         text not null,
  owner_id     text not null,
  status       text not null check (status in ('running', 'completed', 'failed')),
  locked_until timestamptz not null,
  updated_at   timestamptz not null default now(),
  primary key (job_name, slot)
);

alter table public.worker_job_runs enable row level security;

create or replace function public.acquire_worker_job_lock(
  p_job_name    text,
  p_slot        text,
  p_owner       text,
  p_ttl_seconds int default 300
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing public.worker_job_runs;
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may acquire worker job locks' using errcode = '42501';
  end if;

  if not pg_try_advisory_xact_lock(hashtext(p_job_name || ':' || p_slot)) then
    return false;
  end if;

  select * into v_existing
  from public.worker_job_runs
  where job_name = p_job_name and slot = p_slot
  for update;

  if found then
    if v_existing.status = 'completed' or v_existing.locked_until > now() then
      return false;
    end if;

    update public.worker_job_runs
    set owner_id     = p_owner,
        status       = 'running',
        locked_until = now() + make_interval(secs => p_ttl_seconds),
        updated_at   = now()
    where job_name = p_job_name and slot = p_slot;
    return true;
  end if;

  insert into public.worker_job_runs (job_name, slot, owner_id, status, locked_until)
  values (p_job_name, p_slot, p_owner, 'running', now() + make_interval(secs => p_ttl_seconds));

  return true;
end
$$;

create or replace function public.complete_worker_job_lock(
  p_job_name text,
  p_slot     text,
  p_status   text default 'completed'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may complete worker job locks' using errcode = '42501';
  end if;

  if p_status not in ('completed', 'failed') then
    raise exception 'Invalid job status: %', p_status using errcode = '22023';
  end if;

  update public.worker_job_runs
  set status       = p_status,
      locked_until = now(),
      updated_at   = now()
  where job_name = p_job_name and slot = p_slot;
end
$$;

-- Encrypted secret settings using pgcrypto (never returned to clients)
create or replace function public.set_encrypted_setting(
  p_key            text,
  p_plaintext      text,
  p_encryption_key text,
  p_description    text default null
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_cipher text;
begin
  if auth.uid() is not null and public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin or service_role may write encrypted settings' using errcode = '42501';
  end if;

  if coalesce(p_encryption_key, '') = '' then
    raise exception 'Encryption key is required' using errcode = '22023';
  end if;

  v_cipher := encode(pgp_sym_encrypt(coalesce(p_plaintext, ''), p_encryption_key), 'base64');

  insert into public.app_settings (key, value, description, is_secret, updated_by, updated_at)
  values (
    p_key,
    to_jsonb(v_cipher),
    coalesce(p_description, 'Encrypted setting'),
    true,
    auth.uid(),
    now()
  )
  on conflict (key) do update set
    value       = excluded.value,
    is_secret   = true,
    updated_by  = auth.uid(),
    updated_at  = now();
end
$$;

create or replace function public.get_decrypted_secret_setting(
  p_key            text,
  p_encryption_key text
)
returns text
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_raw text;
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may decrypt secret settings' using errcode = '42501';
  end if;

  select value #>> '{}' into v_raw
  from public.app_settings
  where key = p_key and is_secret = true;

  if v_raw is null or v_raw = '' or coalesce(p_encryption_key, '') = '' then
    return null;
  end if;

  return pgp_sym_decrypt(decode(v_raw, 'base64'), p_encryption_key);
end
$$;

-- Auto-unlock all locked canteens (service_role only) + audit log per canteen
create or replace function public.unlock_all_locked_canteens(
  p_reason text default 'Auto-unlock scheduled job'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old_canteen public.canteens;
  v_new_canteen public.canteens;
  v_unlocked    uuid[] := '{}';
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may run unlock_all_locked_canteens' using errcode = '42501';
  end if;

  for v_old_canteen in
    select * from public.canteens where is_locked = true for update
  loop
    update public.canteens
    set is_locked   = false,
        locked_at   = null,
        locked_by   = null,
        lock_reason = null,
        updated_at  = now()
    where id = v_old_canteen.id
    returning * into v_new_canteen;

    v_unlocked := array_append(v_unlocked, v_old_canteen.id);

    insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
    values (
      'canteens',
      v_old_canteen.id::text,
      'AUTO_UNLOCK',
      to_jsonb(v_old_canteen),
      to_jsonb(v_new_canteen) || jsonb_build_object('reason', coalesce(p_reason, 'Auto-unlock scheduled job')),
      null
    );
  end loop;

  return jsonb_build_object(
    'unlocked_count', coalesce(array_length(v_unlocked, 1), 0),
    'canteen_ids', to_jsonb(v_unlocked)
  );
end
$$;

-- Purge preview & execution (service_role only, single transaction)
create or replace function public.preview_purge_old_data(p_cutoff_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may preview purge' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'cutoff_date', p_cutoff_date,
    'stock_movements', (select count(*) from public.stock_movements where business_date < p_cutoff_date),
    'stock_history', (select count(*) from public.stock_history where business_date < p_cutoff_date),
    'resolved_alerts', (select count(*) from public.alerts where resolved_at is not null and resolved_at::date < p_cutoff_date),
    'audit_log', (select count(*) from public.audit_log where at::date < p_cutoff_date),
    'backup_runs', (select count(*) from public.backup_runs where started_at::date < p_cutoff_date)
  );
end
$$;

create or replace function public.purge_old_data(
  p_cutoff_date date,
  p_actor       uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sm  int;
  v_sh  int;
  v_al  int;
  v_au  int;
  v_br  int;
  v_res jsonb;
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may purge data' using errcode = '42501';
  end if;

  delete from public.stock_movements where business_date < p_cutoff_date;
  get diagnostics v_sm = row_count;

  delete from public.stock_history where business_date < p_cutoff_date;
  get diagnostics v_sh = row_count;

  delete from public.alerts where resolved_at is not null and resolved_at::date < p_cutoff_date;
  get diagnostics v_al = row_count;

  delete from public.audit_log where at::date < p_cutoff_date;
  get diagnostics v_au = row_count;

  delete from public.backup_runs where started_at::date < p_cutoff_date;
  get diagnostics v_br = row_count;

  v_res := jsonb_build_object(
    'cutoff_date', p_cutoff_date,
    'stock_movements', v_sm,
    'stock_history', v_sh,
    'resolved_alerts', v_al,
    'audit_log', v_au,
    'backup_runs', v_br
  );

  insert into public.audit_log (table_name, row_id, action, new_data, actor)
  values ('system', p_cutoff_date::text, 'PURGE_DATA', v_res, p_actor);

  return v_res;
end
$$;

-- Transactional backup snapshot restore (service_role only)
create or replace function public.restore_backup_snapshot(
  p_payload jsonb,
  p_actor   uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tables     jsonb;
  v_counts     jsonb := '{}'::jsonb;
  v_table_name text;
  v_rows       jsonb;
  v_order      text[] := array[
    'app_settings',
    'canteens',
    'categories',
    'units',
    'items',
    'shifts',
    'leave_types',
    'statutory_rules',
    'alert_rules'
  ];
  v_upserted   int;
begin
  if auth.uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may restore backups' using errcode = '42501';
  end if;

  if p_payload is null or jsonb_typeof(p_payload->'tables') <> 'object' then
    raise exception 'Backup payload must contain a "tables" object' using errcode = '22023';
  end if;

  v_tables := p_payload->'tables';

  foreach v_table_name in array v_order loop
    v_rows := v_tables->v_table_name;
    if v_rows is null or jsonb_typeof(v_rows) <> 'array' or jsonb_array_length(v_rows) = 0 then
      v_counts := v_counts || jsonb_build_object(v_table_name, 0);
      continue;
    end if;

    if v_table_name = 'app_settings' then
      insert into public.app_settings (key, value, description, is_secret, updated_by, updated_at)
      select r.key, r.value, r.description, r.is_secret, r.updated_by, r.updated_at
      from jsonb_populate_recordset(null::public.app_settings, v_rows) r
      on conflict (key) do update set
        value       = excluded.value,
        description = excluded.description,
        is_secret   = excluded.is_secret,
        updated_by  = excluded.updated_by,
        updated_at  = excluded.updated_at;
    elsif v_table_name = 'canteens' then
      insert into public.canteens
      select * from jsonb_populate_recordset(null::public.canteens, v_rows)
      on conflict (id) do update set
        name           = excluded.name,
        type           = excluded.type,
        location       = excluded.location,
        contact_number = excluded.contact_number,
        track_stock    = excluded.track_stock,
        is_active      = excluded.is_active,
        is_locked      = excluded.is_locked,
        locked_at      = excluded.locked_at,
        locked_by      = excluded.locked_by,
        lock_reason    = excluded.lock_reason,
        updated_at     = excluded.updated_at;
    elsif v_table_name = 'categories' then
      insert into public.categories
      select * from jsonb_populate_recordset(null::public.categories, v_rows)
      on conflict (id) do update set
        name        = excluded.name,
        description = excluded.description,
        stock_mode  = excluded.stock_mode,
        is_active   = excluded.is_active;
    elsif v_table_name = 'units' then
      insert into public.units
      select * from jsonb_populate_recordset(null::public.units, v_rows)
      on conflict (id) do update set
        name         = excluded.name,
        abbreviation = excluded.abbreviation,
        description  = excluded.description,
        is_active    = excluded.is_active;
    elsif v_table_name = 'items' then
      insert into public.items
      select * from jsonb_populate_recordset(null::public.items, v_rows)
      on conflict (id) do update set
        name        = excluded.name,
        name_hindi  = excluded.name_hindi,
        description = excluded.description,
        category_id = excluded.category_id,
        unit_id     = excluded.unit_id,
        mrp         = excluded.mrp,
        is_active   = excluded.is_active;
    elsif v_table_name = 'shifts' then
      insert into public.shifts
      select * from jsonb_populate_recordset(null::public.shifts, v_rows)
      on conflict (id) do update set
        name          = excluded.name,
        start_time    = excluded.start_time,
        end_time      = excluded.end_time,
        grace_minutes = excluded.grace_minutes,
        canteen_id    = excluded.canteen_id,
        is_active     = excluded.is_active;
    elsif v_table_name = 'leave_types' then
      insert into public.leave_types
      select * from jsonb_populate_recordset(null::public.leave_types, v_rows)
      on conflict (id) do update set
        name         = excluded.name,
        is_paid      = excluded.is_paid,
        annual_quota = excluded.annual_quota,
        is_active    = excluded.is_active;
    elsif v_table_name = 'statutory_rules' then
      insert into public.statutory_rules
      select * from jsonb_populate_recordset(null::public.statutory_rules, v_rows)
      on conflict (id) do update set
        code           = excluded.code,
        employee_rate  = excluded.employee_rate,
        employer_rate  = excluded.employer_rate,
        wage_ceiling   = excluded.wage_ceiling,
        effective_from = excluded.effective_from;
    elsif v_table_name = 'alert_rules' then
      insert into public.alert_rules
      select * from jsonb_populate_recordset(null::public.alert_rules, v_rows)
      on conflict (key) do update set
        enabled      = excluded.enabled,
        config       = excluded.config,
        notify_email = excluded.notify_email;
    end if;

    get diagnostics v_upserted = row_count;
    v_counts := v_counts || jsonb_build_object(v_table_name, v_upserted);
  end loop;

  insert into public.audit_log (table_name, row_id, action, new_data, actor)
  values ('system', 'restore', 'RESTORE_BACKUP', v_counts, p_actor);

  return jsonb_build_object('restored', v_counts);
end
$$;
