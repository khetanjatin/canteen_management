-- Restrict manual stock adjustment (adjust_stock) exclusively to super_admin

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

  if v_uid is null or v_role <> 'super_admin' then
    raise exception 'Only super_admin can adjust stock' using errcode = '42501';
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
