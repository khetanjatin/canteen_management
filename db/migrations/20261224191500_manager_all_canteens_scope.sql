-- Allow managers with canteen_id IS NULL (who are not linked to a self-service staff row)
-- to access and operate across all canteens while keeping staff-only accounts (staff.user_id)
-- restricted from canteen-wide sales/stock/supplies.

create or replace function public.can_access_canteen(p_canteen_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_canteen_id is not null and exists (
    select 1
    from public.profiles p
    where p.id = public.app_uid()
      and p.is_active = true
      and (
        p.role in ('admin', 'super_admin')
        or (
          p.role = 'manager'
          and (
            p.canteen_id = p_canteen_id
            or (
              p.canteen_id is null
              and not exists (
                select 1 from public.staff st where st.user_id = p.id
              )
            )
          )
        )
      )
  )
$$;

-- Sales & sale_items RLS
drop policy if exists sales_scope on public.sales;
create policy sales_scope on public.sales for all
  using (public.can_access_canteen(canteen_id))
  with check (public.can_access_canteen(canteen_id));

drop policy if exists sale_items_scope on public.sale_items;
create policy sale_items_scope on public.sale_items for all
  using (
    exists (
      select 1 from public.sales s
      where s.id = sale_id and public.can_access_canteen(s.canteen_id)
    )
  )
  with check (
    exists (
      select 1 from public.sales s
      where s.id = sale_id and public.can_access_canteen(s.canteen_id)
    )
  );

-- Supplies & supply_items RLS
drop policy if exists supplies_read on public.supplies;
drop policy if exists supplies_insert on public.supplies;
drop policy if exists supplies_update on public.supplies;
drop policy if exists supplies_delete on public.supplies;

create policy supplies_read on public.supplies for select
  using (
    public.can_access_canteen(to_canteen_id)
    or public.can_access_canteen(from_canteen_id)
  );
create policy supplies_insert on public.supplies for insert
  with check (public.can_access_canteen(to_canteen_id));
create policy supplies_update on public.supplies for update
  using (public.can_access_canteen(to_canteen_id))
  with check (public.can_access_canteen(to_canteen_id));
create policy supplies_delete on public.supplies for delete
  using (public.can_access_canteen(to_canteen_id));

drop policy if exists supply_items_read on public.supply_items;
drop policy if exists supply_items_insert on public.supply_items;
drop policy if exists supply_items_update on public.supply_items;
drop policy if exists supply_items_delete on public.supply_items;

create policy supply_items_read on public.supply_items for select
  using (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id
        and (
          public.can_access_canteen(s.to_canteen_id)
          or public.can_access_canteen(s.from_canteen_id)
        )
    )
  );
create policy supply_items_insert on public.supply_items for insert
  with check (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id and public.can_access_canteen(s.to_canteen_id)
    )
  );
create policy supply_items_update on public.supply_items for update
  using (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id and public.can_access_canteen(s.to_canteen_id)
    )
  )
  with check (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id and public.can_access_canteen(s.to_canteen_id)
    )
  );
create policy supply_items_delete on public.supply_items for delete
  using (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id and public.can_access_canteen(s.to_canteen_id)
    )
  );

-- Stock & ledger read policies
drop policy if exists stock_read on public.stock;
create policy stock_read on public.stock for select
  using (public.can_access_canteen(canteen_id));

drop policy if exists stock_history_read on public.stock_history;
create policy stock_history_read on public.stock_history for select
  using (public.can_access_canteen(canteen_id));

drop policy if exists stock_movements_read on public.stock_movements;
create policy stock_movements_read on public.stock_movements for select
  using (public.can_access_canteen(canteen_id));

-- RPCs: use public.can_access_canteen() for manager authorization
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

  if v_role = 'manager' and not public.can_access_canteen(p_canteen_id) then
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

  delete from public.sale_items si
  where si.sale_id = v_sale.id
    and not exists (
      select 1
      from jsonb_to_recordset(v_normalized) as d(item_id uuid, quantity numeric(14, 3), unit_price numeric(12, 2))
      where d.item_id = si.item_id
    );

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
  v_batch_id      uuid := gen_random_uuid();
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

  if v_role = 'manager' and not public.can_access_canteen(p_to) then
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

    insert into public.supply_items (supply_id, batch_id, item_id, quantity, unit_price, created_by)
    values (v_supply.id, v_batch_id, v_item_id, v_qty, round(v_price, 2), v_uid);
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
  v_uid            uuid;
  v_role           public.user_role;
  v_orig           public.supply_items;
  v_supply         public.supplies;
  v_comp           public.supply_items;
  v_has_non_zero   boolean;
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

  if v_role = 'manager' and not public.can_access_canteen(v_supply.to_canteen_id) then
    raise exception 'Not authorized for this canteen' using errcode = '42501';
  end if;

  perform public.assert_canteen_open(v_supply.to_canteen_id);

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
