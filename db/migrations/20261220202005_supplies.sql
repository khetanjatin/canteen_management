-- 05: Supplies (append-only items; negative quantity = correction)
create table public.supplies (
  id              uuid primary key default gen_random_uuid(),
  from_canteen_id uuid not null references public.canteens(id),
  to_canteen_id   uuid not null references public.canteens(id),
  business_date   date not null default public.business_date_of(),
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  unique (from_canteen_id, to_canteen_id, business_date),
  check (from_canteen_id <> to_canteen_id)
);

create index idx_supplies_from_canteen_date on public.supplies (from_canteen_id, business_date);
create index idx_supplies_to_canteen_date on public.supplies (to_canteen_id, business_date);
create index idx_supplies_created_by on public.supplies (created_by);

create table public.supply_items (
  id         uuid primary key default gen_random_uuid(),
  supply_id  uuid not null references public.supplies(id) on delete cascade,
  item_id    uuid not null references public.items(id),
  quantity   numeric(14, 3) not null check (quantity <> 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index idx_supply_items_supply_id on public.supply_items (supply_id);
create index idx_supply_items_item_id on public.supply_items (item_id);
create index idx_supply_items_created_by on public.supply_items (created_by);

create or replace function public.supply_item_to_ledger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s public.supplies;
begin
  select * into s from public.supplies where id = new.supply_id;
  perform public.assert_canteen_open(s.to_canteen_id);
  insert into public.stock_movements (
    canteen_id, item_id, business_date, kind, quantity, ref_table, ref_id, created_by
  )
  values (
    s.to_canteen_id, new.item_id, s.business_date, 'supply',
    new.quantity, 'supply_items', new.id, new.created_by
  );
  return new;
end
$$;

create trigger trg_supplies_lock_guard
  before insert or update or delete on public.supplies
  for each row execute function public.guard_canteen_open('to_canteen_id');

create trigger trg_supply_item_ledger
  after insert on public.supply_items
  for each row execute function public.supply_item_to_ledger();
