-- 14: Canteen lock/unlock and server time RPCs

-- SECURITY DEFINER: any admin or super_admin can lock a canteen without granting admin raw UPDATE on canteens
create or replace function public.lock_canteen(
  p_id     uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_role    public.user_role;
  v_canteen public.canteens;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can lock canteens' using errcode = '42501';
  end if;

  update public.canteens
  set is_locked   = true,
      locked_at   = now(),
      locked_by   = v_uid,
      lock_reason = coalesce(nullif(trim(p_reason), ''), 'Manual lock'),
      updated_at  = now()
  where id = p_id
  returning * into v_canteen;

  if not found then
    raise exception 'Canteen % not found', p_id using errcode = 'P0001';
  end if;

  return to_jsonb(v_canteen);
end
$$;

-- SECURITY INVOKER: super_admin only (also enforced by canteens_write RLS)
create or replace function public.unlock_canteen(
  p_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_role    public.user_role;
  v_canteen public.canteens;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role <> 'super_admin' then
    raise exception 'Only super_admin can unlock canteens' using errcode = '42501';
  end if;

  update public.canteens
  set is_locked   = false,
      locked_at   = null,
      locked_by   = null,
      lock_reason = null,
      updated_at  = now()
  where id = p_id
  returning * into v_canteen;

  if not found then
    raise exception 'Canteen % not found', p_id using errcode = 'P0001';
  end if;

  return to_jsonb(v_canteen);
end
$$;

-- SECURITY INVOKER: exposes server clock + business-date settings safely to clients
create or replace function public.get_server_time()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
begin
  return jsonb_build_object(
    'now', v_now,
    'business_date', public.business_date_of(v_now),
    'cutoff', public.setting_text('business_day_cutoff_hours', '2')::int,
    'timezone', public.setting_text('timezone', 'Asia/Kolkata')
  );
end
$$;
