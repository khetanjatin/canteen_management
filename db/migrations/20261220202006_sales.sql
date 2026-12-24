-- 06: Sales, payment-split trigger validation, stock deduction, and verification lock
create table public.sales (
  id                      uuid primary key default gen_random_uuid(),
  canteen_id              uuid not null references public.canteens(id),
  business_date           date not null default public.business_date_of(),
  total_amount            numeric(12, 2) not null,
  cash_amount             numeric(12, 2) not null default 0,
  online_amount           numeric(12, 2) not null default 0,
  other_amount            numeric(12, 2) not null default 0,
  description             text check (char_length(description) <= 500),
  previous_day_adjustment numeric(12, 2) not null default 0,
  previous_day_reason     text,
  next_day_adjustment     numeric(12, 2) not null default 0,
  next_day_reason         text,
  verified_by             uuid references public.profiles(id),
  verified_at             timestamptz,
  created_by              uuid not null references public.profiles(id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (canteen_id, business_date) -- one sale per canteen per business day
);

create index idx_sales_verified_by on public.sales (verified_by);
create index idx_sales_created_by on public.sales (created_by);

-- Validate payment split against configurable payment_tolerance setting
create or replace function public.validate_sale_payment_split()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  tol numeric;
begin
  tol := coalesce(public.setting_text('payment_tolerance', '0.01')::numeric, 0.01);
  if abs((new.cash_amount + new.online_amount + new.other_amount) - new.total_amount) > tol then
    raise exception 'Payment split (% + % + %) must equal total_amount (%) within tolerance (%)',
      new.cash_amount, new.online_amount, new.other_amount, new.total_amount, tol
      using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger trg_sales_lock_guard
  before insert or update or delete on public.sales
  for each row execute function public.guard_canteen_open('canteen_id');

create trigger trg_validate_sale_payment_split
  before insert or update on public.sales
  for each row execute function public.validate_sale_payment_split();

create table public.sale_items (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales(id) on delete cascade,
  item_id     uuid not null references public.items(id),
  quantity    numeric(14, 3) not null check (quantity > 0),
  unit_price  numeric(12, 2) not null check (unit_price >= 0),
  total_price numeric(12, 2) generated always as (round(quantity * unit_price, 2)) stored,
  unique (sale_id, item_id)
);

create index idx_sale_items_item_id on public.sale_items (item_id);

-- Sale item changes post ledger entries (delta against what was already posted)
create or replace function public.sale_item_to_ledger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s           public.sales;
  m           public.stock_mode;
  sign        int;
  delta       numeric;
  sale_row_id uuid;
begin
  sale_row_id := coalesce(new.sale_id, old.sale_id);
  select * into s from public.sales where id = sale_row_id;
  perform public.assert_canteen_open(s.canteen_id);

  if s.verified_by is not null and public.app_role() = 'manager' then
    raise exception 'Sale is verified and cannot be edited by a manager';
  end if;

  select c.stock_mode into m
  from public.items i
  join public.categories c on c.id = i.category_id
  where i.id = coalesce(new.item_id, old.item_id);

  sign := case when m = 'meter' then 1 else -1 end; -- meter items count up when sold
  delta := coalesce(new.quantity, 0) - coalesce(old.quantity, 0);

  if delta <> 0 then
    insert into public.stock_movements (
      canteen_id, item_id, business_date, kind, quantity, ref_table, ref_id, created_by
    )
    values (
      s.canteen_id, coalesce(new.item_id, old.item_id), s.business_date, 'sale',
      sign * delta, 'sale_items', coalesce(new.id, old.id), public.app_uid()
    );
  end if;

  return coalesce(new, old);
end
$$;

create trigger trg_sale_item_ledger
  after insert or update or delete on public.sale_items
  for each row execute function public.sale_item_to_ledger();

-- Verification locks the canteen
create or replace function public.sale_verified_lock()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.verified_by is not null and (old.verified_by is distinct from new.verified_by) then
    update public.canteens
    set is_locked = true,
        locked_at = now(),
        locked_by = new.verified_by,
        lock_reason = 'Sale verified'
    where id = new.canteen_id;
  end if;
  return new;
end
$$;

create trigger trg_sale_verified
  after update on public.sales
  for each row execute function public.sale_verified_lock();
