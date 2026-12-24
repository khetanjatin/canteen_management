-- 21: Collection stats RPC + configurable second-super_admin clear-all-data safety workflow

-- Add configurable setting (default true: require second super_admin approval)
insert into public.app_settings (key, value, description)
values (
  'require_second_super_admin_for_clear',
  'true'::jsonb,
  'Require a second distinct super_admin approval before clearing operational data'
)
on conflict (key) do nothing;

-- Collection row-count stats for super_admin Backups dashboard
create or replace function public.get_collection_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tables text[] := array[
    'app_settings',
    'canteens',
    'profiles',
    'categories',
    'units',
    'items',
    'stock_movements',
    'stock',
    'stock_history',
    'supplies',
    'supply_items',
    'sales',
    'sale_items',
    'shifts',
    'staff',
    'staff_transfers',
    'leave_types',
    'leave_allocations',
    'attendance',
    'salary_structures',
    'statutory_rules',
    'advances',
    'payroll_runs',
    'payslips',
    'payslip_lines',
    'advance_recoveries',
    'alert_rules',
    'alerts',
    'audit_log',
    'backup_runs'
  ];
  v_t     text;
  v_count bigint;
  v_out   jsonb := '[]'::jsonb;
begin
  if public.app_uid() is not null and public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin or service_role may read collection stats' using errcode = '42501';
  end if;

  foreach v_t in array v_tables loop
    execute format('select count(*) from public.%I', v_t) into v_count;
    v_out := v_out || jsonb_build_array(
      jsonb_build_object('table_name', v_t, 'row_count', v_count)
    );
  end loop;

  return v_out;
end
$$;

-- Two-person approval & token-gated requests for clear-all-data
create table public.clear_data_requests (
  id                   uuid primary key default gen_random_uuid(),
  requested_by         uuid not null references public.profiles(id),
  approved_by          uuid references public.profiles(id),
  status               text not null check (status in ('pending_approval', 'approved', 'executed', 'cancelled', 'expired')),
  require_second_admin boolean not null,
  reason               text not null check (char_length(trim(reason)) >= 3),
  dry_run_counts       jsonb not null,
  expires_at           timestamptz not null,
  approved_at          timestamptz,
  executed_at          timestamptz,
  created_at           timestamptz not null default now(),
  check (approved_by is null or approved_by <> requested_by)
);

create index idx_clear_data_requests_created_at on public.clear_data_requests (created_at desc);

alter table public.clear_data_requests enable row level security;
create policy clear_data_requests_super_admin_read on public.clear_data_requests for select
  using (public.app_role() = 'super_admin');

-- Dry-run preview of operational rows cleared by clear_all_data (service_role only)
create or replace function public.preview_clear_all_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if public.app_uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may preview clear_all_data' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'advance_recoveries', (select count(*) from public.advance_recoveries),
    'payslip_lines', (select count(*) from public.payslip_lines),
    'payslips', (select count(*) from public.payslips),
    'payroll_runs', (select count(*) from public.payroll_runs),
    'advances', (select count(*) from public.advances),
    'salary_structures', (select count(*) from public.salary_structures),
    'leave_allocations', (select count(*) from public.leave_allocations),
    'attendance', (select count(*) from public.attendance),
    'staff_transfers', (select count(*) from public.staff_transfers),
    'staff', (select count(*) from public.staff),
    'sale_items', (select count(*) from public.sale_items),
    'sales', (select count(*) from public.sales),
    'supply_items', (select count(*) from public.supply_items),
    'supplies', (select count(*) from public.supplies),
    'stock_history', (select count(*) from public.stock_history),
    'stock_movements', (select count(*) from public.stock_movements),
    'stock', (select count(*) from public.stock),
    'alerts', (select count(*) from public.alerts)
  );
end
$$;

-- Transactional clear_all_data execution gated by clear_data_requests & approval check (service_role only)
create or replace function public.execute_clear_all_data(
  p_request_id uuid,
  p_actor      uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req             public.clear_data_requests;
  v_require_second  boolean;
  v_deleted         jsonb := '{}'::jsonb;
  v_cnt             int;
  v_tables          text[] := array[
    'alerts',
    'advance_recoveries',
    'payslip_lines',
    'payslips',
    'payroll_runs',
    'advances',
    'salary_structures',
    'leave_allocations',
    'attendance',
    'staff_transfers',
    'staff',
    'sale_items',
    'sales',
    'supply_items',
    'supplies',
    'stock_history',
    'stock_movements',
    'stock'
  ];
  v_t               text;
begin
  if public.app_uid() is not null or public.app_role() is not null then
    raise exception 'Only service_role may execute clear_all_data' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_actor and role = 'super_admin' and is_active = true
  ) then
    raise exception 'Executing actor must be an active super_admin' using errcode = '42501';
  end if;

  select * into v_req
  from public.clear_data_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Clear data request % not found', p_request_id using errcode = 'P0001';
  end if;

  if v_req.status <> 'approved' then
    raise exception 'Clear data request is not approved (status: %)', v_req.status using errcode = '42501';
  end if;

  if v_req.expires_at <= now() then
    update public.clear_data_requests set status = 'expired' where id = p_request_id;
    raise exception 'Clear data request has expired' using errcode = '42501';
  end if;

  v_require_second := coalesce(
    public.setting_text('require_second_super_admin_for_clear', 'true')::boolean,
    true
  );

  if (v_req.require_second_admin or v_require_second) then
    if v_req.approved_by is null or v_req.approved_by = v_req.requested_by then
      raise exception 'Second super_admin approval is required before clearing data' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.profiles
      where id = v_req.approved_by and role = 'super_admin' and is_active = true
    ) then
      raise exception 'Approving user is no longer an active super_admin' using errcode = '42501';
    end if;
  end if;

  foreach v_t in array v_tables loop
    execute format('delete from public.%I', v_t);
    get diagnostics v_cnt = row_count;
    v_deleted := v_deleted || jsonb_build_object(v_t, v_cnt);
  end loop;

  update public.canteens
  set is_locked   = false,
      locked_at   = null,
      locked_by   = null,
      lock_reason = null,
      updated_at  = now()
  where is_locked = true;

  update public.clear_data_requests
  set status      = 'executed',
      executed_at = now()
  where id = p_request_id;

  insert into public.audit_log (table_name, row_id, action, new_data, actor)
  values (
    'system',
    p_request_id::text,
    'CLEAR_ALL_DATA',
    jsonb_build_object(
      'request_id', p_request_id,
      'requested_by', v_req.requested_by,
      'approved_by', v_req.approved_by,
      'reason', v_req.reason,
      'deleted', v_deleted
    ),
    p_actor
  );

  return jsonb_build_object(
    'request_id', p_request_id,
    'deleted', v_deleted
  );
end
$$;
