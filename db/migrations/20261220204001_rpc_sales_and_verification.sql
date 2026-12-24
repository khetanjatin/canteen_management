-- 12: Transactional sales & verification RPCs (SECURITY INVOKER)

-- Allow update_verification() to update today's already-verified sale on a locked canteen
-- while keeping direct/unverified edits on locked canteens blocked for non-super_admin.
create or replace function public.guard_canteen_open()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cid uuid;
begin
  if tg_table_name = 'sales' and tg_op = 'UPDATE' then
    if (to_jsonb(old) ->> 'verified_by') is not null
       and current_setting('app.in_update_verification', true) = '1'
       and public.app_role() in ('admin', 'super_admin') then
      return new;
    end if;
  end if;

  cid := (to_jsonb(coalesce(new, old)) ->> tg_argv[0])::uuid;
  if cid is not null then
    perform public.assert_canteen_open(cid);
  end if;
  return coalesce(new, old);
end
$$;

create or replace function public.create_or_update_sale(
  p_canteen_id      uuid,
  p_items           jsonb,
  p_cash            numeric default 0,
  p_online          numeric default 0,
  p_other           numeric default 0,
  p_description     text    default null,
  p_prev_adjustment numeric default null,
  p_prev_reason     text    default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role          public.user_role;
  v_uid           uuid;
  v_business_date date;
  v_sale          public.sales;
  v_prev_adj      numeric(12, 2);
  v_prev_reason   text;
  v_items_total   numeric(12, 2) := 0;
  v_total_amount  numeric(12, 2);
  v_item          jsonb;
  v_item_id       uuid;
  v_qty           numeric(14, 3);
  v_price         numeric(12, 2);
  v_mrp           numeric(12, 2);
  v_seen_ids      uuid[] := '{}';
  v_normalized    jsonb  := '[]'::jsonb;
  v_desired       record;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if v_role = 'manager' and p_canteen_id is distinct from public.app_canteen() then
    raise exception 'Not authorized for this canteen' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a JSON array' using errcode = '22023';
  end if;

  v_business_date := public.business_date_of();
  perform public.assert_canteen_open(p_canteen_id);

  select * into v_sale
  from public.sales
  where canteen_id = p_canteen_id and business_date = v_business_date
  for update;

  if v_sale.id is not null and v_sale.verified_by is not null and v_role = 'manager' then
    raise exception 'Sale is verified and cannot be edited by a manager' using errcode = 'P0001';
  end if;

  -- Resolve previous_day_adjustment from yesterday's next_day_adjustment when omitted
  if p_prev_adjustment is null then
    select coalesce(s.next_day_adjustment, 0), s.next_day_reason
    into v_prev_adj, v_prev_reason
    from public.sales s
    where s.canteen_id = p_canteen_id
      and s.business_date = (v_business_date - 1);

    v_prev_adj := coalesce(v_prev_adj, 0);
    if p_prev_reason is not null then
      v_prev_reason := p_prev_reason;
    end if;
  else
    v_prev_adj := round(p_prev_adjustment, 2);
    v_prev_reason := p_prev_reason;
  end if;

  -- Parse, validate, and normalize desired items
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_item_id := (v_item ->> 'item_id')::uuid;
    v_qty := (v_item ->> 'quantity')::numeric;

    if v_item_id is null then
      raise exception 'Each sale item must include item_id' using errcode = '22023';
    end if;
    if v_item_id = any(v_seen_ids) then
      raise exception 'Duplicate item_id % in p_items', v_item_id using errcode = '23505';
    end if;
    v_seen_ids := array_append(v_seen_ids, v_item_id);

    if v_qty is null or v_qty <= 0 then
      raise exception 'Item quantity must be > 0' using errcode = '22023';
    end if;

    select mrp into v_mrp from public.items where id = v_item_id;
    if not found then
      raise exception 'Item % not found', v_item_id using errcode = '23503';
    end if;

    v_price := coalesce((v_item ->> 'unit_price')::numeric, v_mrp);
    if v_price < 0 then
      raise exception 'unit_price must be >= 0' using errcode = '22023';
    end if;

    v_price := round(v_price, 2);
    v_normalized := v_normalized || jsonb_build_array(
      jsonb_build_object('item_id', v_item_id, 'quantity', v_qty, 'unit_price', v_price)
    );

    v_items_total := v_items_total + round(v_qty * v_price, 2);
  end loop;

  v_total_amount := v_items_total + v_prev_adj;

  if v_sale.id is null then
    insert into public.sales (
      canteen_id, business_date, total_amount, cash_amount, online_amount, other_amount,
      description, previous_day_adjustment, previous_day_reason, created_by
    )
    values (
      p_canteen_id, v_business_date, v_total_amount,
      coalesce(p_cash, 0), coalesce(p_online, 0), coalesce(p_other, 0),
      p_description, v_prev_adj, v_prev_reason, v_uid
    )
    returning * into v_sale;
  else
    update public.sales
    set total_amount            = v_total_amount,
        cash_amount             = coalesce(p_cash, 0),
        online_amount           = coalesce(p_online, 0),
        other_amount            = coalesce(p_other, 0),
        description             = p_description,
        previous_day_adjustment = v_prev_adj,
        previous_day_reason     = v_prev_reason,
        updated_at              = now()
    where id = v_sale.id
    returning * into v_sale;
  end if;

  -- Diff sale_items so triggers post exact deltas:
  -- 1) Delete removed items (restores their stock first)
  delete from public.sale_items si
  where si.sale_id = v_sale.id
    and not exists (
      select 1
      from jsonb_to_recordset(v_normalized) as d(item_id uuid, quantity numeric(14, 3), unit_price numeric(12, 2))
      where d.item_id = si.item_id
    );

  -- 2) Update existing items whose quantity or unit_price changed
  for v_desired in
    select d.item_id, d.quantity, d.unit_price
    from jsonb_to_recordset(v_normalized) as d(item_id uuid, quantity numeric(14, 3), unit_price numeric(12, 2))
    join public.sale_items si
      on si.sale_id = v_sale.id and si.item_id = d.item_id
    where si.quantity is distinct from d.quantity
       or si.unit_price is distinct from d.unit_price
  loop
    update public.sale_items
    set quantity   = v_desired.quantity,
        unit_price = v_desired.unit_price
    where sale_id = v_sale.id and item_id = v_desired.item_id;
  end loop;

  -- 3) Insert newly added items
  insert into public.sale_items (sale_id, item_id, quantity, unit_price)
  select v_sale.id, d.item_id, d.quantity, d.unit_price
  from jsonb_to_recordset(v_normalized) as d(item_id uuid, quantity numeric(14, 3), unit_price numeric(12, 2))
  where not exists (
    select 1 from public.sale_items si
    where si.sale_id = v_sale.id and si.item_id = d.item_id
  );

  return to_jsonb(v_sale) || jsonb_build_object(
    'items',
    coalesce(
      (select jsonb_agg(to_jsonb(si) order by si.id)
       from public.sale_items si
       where si.sale_id = v_sale.id),
      '[]'::jsonb
    )
  );
end
$$;

create or replace function public.verify_sale(
  p_sale_id    uuid,
  p_adjustment numeric default 0,
  p_reason     text    default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_sale public.sales;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can verify sales' using errcode = '42501';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale % not found', p_sale_id using errcode = 'P0001';
  end if;

  if v_sale.verified_by is not null then
    raise exception 'Sale is already verified; use update_verification()' using errcode = 'P0001';
  end if;

  update public.sales
  set next_day_adjustment = coalesce(round(p_adjustment, 2), 0),
      next_day_reason     = p_reason,
      verified_by         = v_uid,
      verified_at         = now(),
      updated_at          = now()
  where id = p_sale_id
  returning * into v_sale;

  return to_jsonb(v_sale) || jsonb_build_object(
    'items',
    coalesce(
      (select jsonb_agg(to_jsonb(si) order by si.id)
       from public.sale_items si
       where si.sale_id = v_sale.id),
      '[]'::jsonb
    )
  );
end
$$;

create or replace function public.update_verification(
  p_sale_id    uuid,
  p_adjustment numeric default 0,
  p_reason     text    default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_sale public.sales;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can update verification' using errcode = '42501';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale % not found', p_sale_id using errcode = 'P0001';
  end if;

  if v_sale.verified_by is null then
    raise exception 'Sale is not verified yet; use verify_sale()' using errcode = 'P0001';
  end if;

  if v_sale.business_date <> public.business_date_of() then
    raise exception 'Verification can only be updated for the current business_date' using errcode = 'P0001';
  end if;

  perform set_config('app.in_update_verification', '1', true);
  begin
    update public.sales
    set next_day_adjustment = coalesce(round(p_adjustment, 2), 0),
        next_day_reason     = p_reason,
        verified_by         = v_uid,
        verified_at         = now(),
        updated_at          = now()
    where id = p_sale_id
    returning * into v_sale;
  exception when others then
    perform set_config('app.in_update_verification', '0', true);
    raise;
  end;
  perform set_config('app.in_update_verification', '0', true);

  return to_jsonb(v_sale) || jsonb_build_object(
    'items',
    coalesce(
      (select jsonb_agg(to_jsonb(si) order by si.id)
       from public.sale_items si
       where si.sale_id = v_sale.id),
      '[]'::jsonb
    )
  );
end
$$;
