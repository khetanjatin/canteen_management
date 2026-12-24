-- 19: Master data transactional RPCs (Canteens, Users, Catalog) & canteen lock history audit

-- 1. Update lock_canteen and unlock_canteen to write LOCK / UNLOCK events into audit_log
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
  v_uid         uuid;
  v_role        public.user_role;
  v_old_canteen public.canteens;
  v_canteen     public.canteens;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can lock canteens' using errcode = '42501';
  end if;

  select * into v_old_canteen from public.canteens where id = p_id for update;
  if not found then
    raise exception 'Canteen % not found', p_id using errcode = 'P0001';
  end if;

  update public.canteens
  set is_locked   = true,
      locked_at   = now(),
      locked_by   = v_uid,
      lock_reason = coalesce(nullif(trim(p_reason), ''), 'Manual lock'),
      updated_at  = now()
  where id = p_id
  returning * into v_canteen;

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    'canteens',
    v_canteen.id::text,
    'LOCK',
    to_jsonb(v_old_canteen),
    to_jsonb(v_canteen),
    v_uid
  );

  return to_jsonb(v_canteen);
end
$$;

create or replace function public.unlock_canteen(
  p_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid         uuid;
  v_role        public.user_role;
  v_old_canteen public.canteens;
  v_canteen     public.canteens;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role <> 'super_admin' then
    raise exception 'Only super_admin can unlock canteens' using errcode = '42501';
  end if;

  select * into v_old_canteen from public.canteens where id = p_id for update;
  if not found then
    raise exception 'Canteen % not found', p_id using errcode = 'P0001';
  end if;

  update public.canteens
  set is_locked   = false,
      locked_at   = null,
      locked_by   = null,
      lock_reason = null,
      updated_at  = now()
  where id = p_id
  returning * into v_canteen;

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    'canteens',
    v_canteen.id::text,
    'UNLOCK',
    to_jsonb(v_old_canteen),
    to_jsonb(v_canteen),
    v_uid
  );

  return to_jsonb(v_canteen);
end
$$;

-- Safe SECURITY DEFINER lock history reader for admin & super_admin (keeps raw audit_log super_admin-only)
create or replace function public.get_canteen_lock_history(
  p_canteen_id uuid,
  p_limit      int default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role public.user_role;
  v_rows jsonb;
begin
  v_role := public.app_role();
  if v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can inspect canteen lock history' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'canteen_id', a.row_id,
        'action', a.action,
        'reason', coalesce(a.new_data->>'reason', a.new_data->>'lock_reason', a.old_data->>'lock_reason'),
        'actor_id', a.actor,
        'actor_name', p.name,
        'actor_username', p.username,
        'at', a.at
      )
      order by a.id desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from (
    select id, row_id, action, old_data, new_data, actor, at
    from public.audit_log
    where table_name = 'canteens'
      and row_id = p_canteen_id::text
      and action in ('LOCK', 'UNLOCK', 'AUTO_UNLOCK')
    order by id desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) a
  left join public.profiles p on p.id = a.actor;

  return v_rows;
end
$$;

-- 2. Canteen create / edit RPC (super_admin only)
create or replace function public.upsert_canteen(
  p_name           text,
  p_type           public.canteen_type,
  p_location       text,
  p_contact_number text,
  p_track_stock    boolean default true,
  p_is_active      boolean default true,
  p_id             uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_canteen public.canteens;
begin
  if public.app_uid() is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may create or edit canteens' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null or nullif(trim(p_location), '') is null or nullif(trim(p_contact_number), '') is null then
    raise exception 'Name, location, and contact number are required' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.canteens (name, type, location, contact_number, track_stock, is_active)
    values (trim(p_name), p_type, trim(p_location), trim(p_contact_number), coalesce(p_track_stock, true), coalesce(p_is_active, true))
    returning * into v_canteen;
  else
    update public.canteens
    set name           = trim(p_name),
        type           = p_type,
        location       = trim(p_location),
        contact_number = trim(p_contact_number),
        track_stock    = coalesce(p_track_stock, track_stock),
        is_active      = coalesce(p_is_active, is_active),
        updated_at     = now()
    where id = p_id
    returning * into v_canteen;

    if not found then
      raise exception 'Canteen % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_canteen);
end
$$;

-- 3. User profile update / activate / deactivate RPC (super_admin only; no hard delete)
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

-- 4. Catalog RPCs: categories, units, items (super_admin only)
create or replace function public.upsert_category(
  p_name        text,
  p_description text default null,
  p_stock_mode  public.stock_mode default 'standard',
  p_is_active   boolean default true,
  p_id          uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_category public.categories;
begin
  if public.app_uid() is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may create or edit categories' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Category name is required' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.categories (name, description, stock_mode, is_active)
    values (trim(p_name), nullif(trim(p_description), ''), coalesce(p_stock_mode, 'standard'), coalesce(p_is_active, true))
    returning * into v_category;
  else
    update public.categories
    set name        = trim(p_name),
        description = nullif(trim(p_description), ''),
        stock_mode  = coalesce(p_stock_mode, stock_mode),
        is_active   = coalesce(p_is_active, is_active)
    where id = p_id
    returning * into v_category;

    if not found then
      raise exception 'Category % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_category);
end
$$;

create or replace function public.upsert_unit(
  p_name         text,
  p_abbreviation text,
  p_description  text default null,
  p_is_active    boolean default true,
  p_id           uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_unit public.units;
begin
  if public.app_uid() is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may create or edit units' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null or nullif(trim(p_abbreviation), '') is null then
    raise exception 'Unit name and abbreviation are required' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.units (name, abbreviation, description, is_active)
    values (trim(p_name), trim(p_abbreviation), nullif(trim(p_description), ''), coalesce(p_is_active, true))
    returning * into v_unit;
  else
    update public.units
    set name         = trim(p_name),
        abbreviation = trim(p_abbreviation),
        description  = nullif(trim(p_description), ''),
        is_active    = coalesce(p_is_active, is_active)
    where id = p_id
    returning * into v_unit;

    if not found then
      raise exception 'Unit % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_unit);
end
$$;

create or replace function public.upsert_item(
  p_name        text,
  p_category_id uuid,
  p_unit_id     uuid,
  p_mrp         numeric,
  p_name_hindi  text default null,
  p_description text default null,
  p_is_active   boolean default true,
  p_id          uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item public.items;
begin
  if public.app_uid() is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may create or edit catalog items' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Item name is required' using errcode = '22023';
  end if;

  if p_mrp is null or p_mrp < 0 then
    raise exception 'MRP must be zero or positive' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.items (name, name_hindi, description, category_id, unit_id, mrp, is_active)
    values (
      trim(p_name),
      nullif(trim(p_name_hindi), ''),
      nullif(trim(p_description), ''),
      p_category_id,
      p_unit_id,
      p_mrp,
      coalesce(p_is_active, true)
    )
    returning * into v_item;
  else
    update public.items
    set name        = trim(p_name),
        name_hindi  = nullif(trim(p_name_hindi), ''),
        description = nullif(trim(p_description), ''),
        category_id = p_category_id,
        unit_id     = p_unit_id,
        mrp         = p_mrp,
        is_active   = coalesce(p_is_active, is_active)
    where id = p_id
    returning * into v_item;

    if not found then
      raise exception 'Item % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_item);
end
$$;
