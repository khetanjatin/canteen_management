-- Group bulk supply submissions into distinct batches per submission while preserving
-- the unique (from_canteen_id, to_canteen_id, business_date) constraint on public.supplies.

alter table public.supply_items
  add column if not exists batch_id uuid;

with batch_groups as (
  select
    supply_id,
    created_by,
    date_trunc('second', created_at) as ts_bucket,
    gen_random_uuid() as batch_uuid
  from public.supply_items
  group by supply_id, created_by, date_trunc('second', created_at)
)
update public.supply_items si
set batch_id = bg.batch_uuid
from batch_groups bg
where si.supply_id = bg.supply_id
  and si.created_by = bg.created_by
  and date_trunc('second', si.created_at) = bg.ts_bucket
  and si.batch_id is null;

alter table public.supply_items
  alter column batch_id set default gen_random_uuid(),
  alter column batch_id set not null;

create index if not exists idx_supply_items_batch_id
  on public.supply_items (batch_id);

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
