-- 13: Transactional supply & stock adjustment RPCs

-- Track compensating entries on supply_items to keep supplies strictly append-only and idempotent on removal
alter table public.supply_items
  add column if not exists reversed_item_id uuid references public.supply_items(id) on delete set null;

create unique index if not exists idx_supply_items_reversed_item_id
  on public.supply_items (reversed_item_id)
  where reversed_item_id is not null;

create or replace function public.create_supply(
  p_from  uuid,
  p_to    uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid;
  v_role          public.user_role;
  v_business_date date;
  v_supply        public.supplies;
  v_item          jsonb;
  v_item_id       uuid;
  v_qty           numeric(14, 3);
  v_price         numeric(12, 2);
  v_mrp           numeric(12, 2);
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if v_role = 'manager' and p_to is distinct from public.app_canteen() then
    raise exception 'Managers can only create supplies to their own canteen' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'p_from and p_to must be distinct non-null canteen IDs' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'p_items must be a non-empty JSON array' using errcode = '22023';
  end if;

  v_business_date := public.business_date_of();
  perform public.assert_canteen_open(p_to);

  insert into public.supplies (from_canteen_id, to_canteen_id, business_date, created_by)
  values (p_from, p_to, v_business_date, v_uid)
  on conflict (from_canteen_id, to_canteen_id, business_date) do nothing;

  select * into v_supply
  from public.supplies
  where from_canteen_id = p_from
    and to_canteen_id = p_to
    and business_date = v_business_date
  for update;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_item_id := (v_item ->> 'item_id')::uuid;
    v_qty := (v_item ->> 'quantity')::numeric;

    if v_item_id is null then
      raise exception 'Each supply item must include item_id' using errcode = '22023';
    end if;
    if v_qty is null or v_qty = 0 then
      raise exception 'Supply item quantity must be non-zero' using errcode = '22023';
    end if;

    select mrp into v_mrp from public.items where id = v_item_id;
    if not found then
      raise exception 'Item % not found', v_item_id using errcode = '23503';
    end if;

    v_price := coalesce((v_item ->> 'unit_price')::numeric, v_mrp);
    if v_price < 0 then
      raise exception 'unit_price must be >= 0' using errcode = '22023';
    end if;

    insert into public.supply_items (supply_id, item_id, quantity, unit_price, created_by)
    values (v_supply.id, v_item_id, v_qty, round(v_price, 2), v_uid);
  end loop;

  return to_jsonb(v_supply) || jsonb_build_object(
    'items',
    coalesce(
      (select jsonb_agg(to_jsonb(si) order by si.created_at, si.id)
       from public.supply_items si
       where si.supply_id = v_supply.id),
      '[]'::jsonb
    )
  );
end
$$;

create or replace function public.remove_supply_item(
  p_supply_item_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid;
  v_role          public.user_role;
  v_orig          public.supply_items;
  v_supply        public.supplies;
  v_comp          public.supply_items;
  v_has_non_zero  boolean;
  v_parent_deleted boolean := false;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_orig from public.supply_items where id = p_supply_item_id for update;
  if not found then
    raise exception 'Supply item % not found', p_supply_item_id using errcode = 'P0001';
  end if;

  if v_orig.reversed_item_id is not null then
    raise exception 'Cannot remove a compensating supply entry' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.supply_items where reversed_item_id = p_supply_item_id) then
    raise exception 'Supply item % has already been removed', p_supply_item_id using errcode = 'P0001';
  end if;

  select * into v_supply from public.supplies where id = v_orig.supply_id for update;

  if v_role = 'manager' and v_supply.to_canteen_id is distinct from public.app_canteen() then
    raise exception 'Not authorized for this canteen' using errcode = '42501';
  end if;

  perform public.assert_canteen_open(v_supply.to_canteen_id);

  -- Append a compensating entry with the exact negated quantity (e.g. -(-10) = +10)
  insert into public.supply_items (
    supply_id, item_id, quantity, unit_price, created_by, reversed_item_id
  )
  values (
    v_orig.supply_id,
    v_orig.item_id,
    -v_orig.quantity,
    v_orig.unit_price,
    v_uid,
    v_orig.id
  )
  returning * into v_comp;

  -- Delete parent supply only if net quantity is zero for every item in the supply
  select exists (
    select 1
    from public.supply_items si
    where si.supply_id = v_orig.supply_id
    group by si.item_id
    having sum(si.quantity) <> 0
  ) into v_has_non_zero;

  if not v_has_non_zero then
    delete from public.supplies where id = v_orig.supply_id;
    v_parent_deleted := true;
  end if;

  return jsonb_build_object(
    'supply_id', v_orig.supply_id,
    'removed_item_id', v_orig.id,
    'compensating_item', to_jsonb(v_comp),
    'supply_deleted', v_parent_deleted
  );
end
$$;

-- SECURITY DEFINER: writes directly to stock_movements (which only allows SELECT via RLS)
-- while strictly verifying admin+ role and canteen lock status.
create or replace function public.adjust_stock(
  p_canteen_id   uuid,
  p_item_id      uuid,
  p_new_quantity numeric,
  p_description  text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid;
  v_role          public.user_role;
  v_tracked       boolean;
  v_mode          public.stock_mode;
  v_current       numeric(14, 3);
  v_delta         numeric(14, 3);
  v_business_date date;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can adjust stock' using errcode = '42501';
  end if;

  select track_stock into v_tracked from public.canteens where id = p_canteen_id;
  if not found then
    raise exception 'Canteen % not found', p_canteen_id using errcode = 'P0001';
  end if;

  if not v_tracked then
    raise exception 'Stock is not tracked for this canteen' using errcode = 'P0001';
  end if;

  select c.stock_mode into v_mode
  from public.items i
  join public.categories c on c.id = i.category_id
  where i.id = p_item_id;
  if not found then
    raise exception 'Item % not found', p_item_id using errcode = '23503';
  end if;

  if p_new_quantity is null or (p_new_quantity < 0 and v_mode = 'standard') then
    raise exception 'Adjusted quantity cannot be negative for standard items' using errcode = '22023';
  end if;

  perform public.assert_canteen_open(p_canteen_id);
  v_business_date := public.business_date_of();

  select quantity into v_current
  from public.stock
  where canteen_id = p_canteen_id and item_id = p_item_id
  for update;

  v_current := coalesce(v_current, 0);
  v_delta := p_new_quantity - v_current;

  if v_delta <> 0 then
    insert into public.stock_movements (
      canteen_id, item_id, business_date, kind, quantity, note, created_by
    )
    values (
      p_canteen_id,
      p_item_id,
      v_business_date,
      'adjustment',
      v_delta,
      nullif(trim(coalesce(p_description, '')), ''),
      v_uid
    );
  end if;

  return jsonb_build_object(
    'canteen_id', p_canteen_id,
    'item_id', p_item_id,
    'business_date', v_business_date,
    'previous_quantity', v_current,
    'new_quantity', p_new_quantity,
    'delta', v_delta
  );
end
$$;
