-- 04: Stock ledger, derived current stock, and daily stock history
create table public.stock_movements (
  id            uuid primary key default gen_random_uuid(),
  canteen_id    uuid not null references public.canteens(id),
  item_id       uuid not null references public.items(id),
  business_date date not null default public.business_date_of(),
  kind          public.movement_kind not null,
  quantity      numeric(14, 3) not null, -- signed change to stock quantity
  ref_table     text,                    -- 'sale_items' | 'supply_items' | null
  ref_id        uuid,
  note          text,
  created_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now()
);

create index idx_stock_movements_canteen_item_date on public.stock_movements (canteen_id, item_id, business_date);
create index idx_stock_movements_canteen_date on public.stock_movements (canteen_id, business_date);
create index idx_stock_movements_item_id on public.stock_movements (item_id);
create index idx_stock_movements_created_by on public.stock_movements (created_by);

create table public.stock (
  canteen_id uuid not null references public.canteens(id),
  item_id    uuid not null references public.items(id),
  quantity   numeric(14, 3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (canteen_id, item_id)
);

create index idx_stock_item_id on public.stock (item_id);

create table public.stock_history (
  canteen_id             uuid not null references public.canteens(id),
  item_id                uuid not null references public.items(id),
  business_date          date not null,
  opening_stock          numeric(14, 3) not null,
  received_stock         numeric(14, 3) not null default 0,
  sold_stock             numeric(14, 3) not null default 0,
  adjusted_stock         numeric(14, 3) not null default 0,
  closing_stock          numeric(14, 3) not null,
  adjustment_description text not null default '',
  primary key (canteen_id, item_id, business_date)
);

create index idx_stock_history_canteen_date on public.stock_history (canteen_id, business_date);
create index idx_stock_history_item_id on public.stock_history (item_id);

-- Apply a movement: update stock + stock_history atomically
create or replace function public.apply_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  qty_before numeric;
  qty_after  numeric;
  mode       public.stock_mode;
  tracked    boolean;
begin
  select track_stock into tracked from public.canteens where id = new.canteen_id;
  if not tracked then
    return new;
  end if;

  select c.stock_mode into mode
  from public.items i
  join public.categories c on c.id = i.category_id
  where i.id = new.item_id;

  insert into public.stock (canteen_id, item_id, quantity)
  values (new.canteen_id, new.item_id, 0)
  on conflict do nothing;

  select quantity into qty_before
  from public.stock
  where canteen_id = new.canteen_id and item_id = new.item_id
  for update;

  qty_after := qty_before + new.quantity;
  if qty_after < 0 and mode = 'standard' and new.kind <> 'migration_opening' then
    raise exception 'Insufficient stock (item %, available %, change %)',
      new.item_id, qty_before, new.quantity;
  end if;

  update public.stock
  set quantity = qty_after, updated_at = now()
  where canteen_id = new.canteen_id and item_id = new.item_id;

  insert into public.stock_history as h (
    canteen_id, item_id, business_date,
    opening_stock, received_stock, sold_stock, adjusted_stock, closing_stock,
    adjustment_description
  )
  values (
    new.canteen_id, new.item_id, new.business_date,
    qty_before,
    case when new.kind = 'supply'     then new.quantity else 0 end,
    case when new.kind = 'sale'       then
      case when mode = 'meter' then new.quantity else -new.quantity end
    else 0 end,
    case when new.kind = 'adjustment' then new.quantity else 0 end,
    qty_after,
    case when new.kind = 'adjustment' then coalesce(new.note, '') else '' end
  )
  on conflict (canteen_id, item_id, business_date) do update set
    received_stock = h.received_stock + excluded.received_stock,
    sold_stock     = h.sold_stock     + excluded.sold_stock,
    adjusted_stock = h.adjusted_stock + excluded.adjusted_stock,
    closing_stock  = qty_after,
    adjustment_description = case
      when new.kind = 'adjustment' and new.note is not null
        then trim(both '; ' from h.adjustment_description || '; ' || new.note)
      else h.adjustment_description
    end;

  return new;
end
$$;

create trigger trg_stock_movements_lock_guard
  before insert or update or delete on public.stock_movements
  for each row execute function public.guard_canteen_open('canteen_id');

create trigger trg_apply_stock_movement
  after insert on public.stock_movements
  for each row execute function public.apply_stock_movement();
