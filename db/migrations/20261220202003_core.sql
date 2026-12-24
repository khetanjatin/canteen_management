-- 03: Core tables (canteens, profiles, catalog) & auth/lock helper functions
create table public.canteens (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  type           public.canteen_type not null,
  location       text not null,
  contact_number text not null,
  track_stock    boolean not null default true, -- false for the main canteen
  is_active      boolean not null default true,
  is_locked      boolean not null default false,
  locked_at      timestamptz,
  locked_by      uuid,
  lock_reason    text,
  legacy_id      text unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.profiles ( -- app users (standalone PostgreSQL)
  id         uuid primary key default gen_random_uuid(),
  username   text not null unique,
  name       text not null,
  email      text not null unique,
  role       public.user_role not null,
  canteen_id uuid references public.canteens(id),
  is_active  boolean not null default true,
  legacy_id  text unique,
  created_at timestamptz not null default now()
);

-- Isolated credentials table (RLS enabled with no client policies; only server auth touches this)
create table public.user_credentials (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  password_hash text not null,
  updated_at    timestamptz not null default now()
);

alter table public.user_credentials enable row level security;

alter table public.canteens
  add constraint canteens_locked_by_fk
  foreign key (locked_by) references public.profiles(id);

create index idx_canteens_locked_by on public.canteens (locked_by);
create index idx_profiles_canteen_id on public.profiles (canteen_id);

create or replace function public.app_role()
returns public.user_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = public.app_uid()
$$;

create or replace function public.app_canteen()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select canteen_id from public.profiles where id = public.app_uid()
$$;

-- Lock guard: locked canteens reject writes except from super_admin or system jobs
create or replace function public.assert_canteen_open(cid uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  locked boolean;
  r public.user_role;
begin
  select is_locked into locked from public.canteens where id = cid;
  r := public.app_role();
  if coalesce(locked, false) and r is not null and r <> 'super_admin' then
    raise exception 'Canteen is locked' using errcode = 'P0001';
  end if;
end
$$;

-- Reusable BEFORE trigger guard: pass canteen FK column name as trigger arg (e.g. 'canteen_id')
create or replace function public.guard_canteen_open()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cid uuid;
begin
  cid := (to_jsonb(coalesce(new, old)) ->> tg_argv[0])::uuid;
  if cid is not null then
    perform public.assert_canteen_open(cid);
  end if;
  return coalesce(new, old);
end
$$;

-- Catalog
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  description text,
  stock_mode  public.stock_mode not null default 'standard',
  is_active   boolean not null default true,
  legacy_id   text unique
);

create table public.units (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  abbreviation text not null,
  description  text,
  is_active    boolean not null default true,
  legacy_id    text unique
);

create table public.items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  name_hindi  text,
  description text,
  category_id uuid not null references public.categories(id),
  unit_id     uuid not null references public.units(id),
  mrp         numeric(12, 2) not null check (mrp >= 0),
  is_active   boolean not null default true,
  legacy_id   text unique,
  created_at  timestamptz not null default now()
);

create index idx_items_category_id on public.items (category_id);
create index idx_items_unit_id on public.items (unit_id);
