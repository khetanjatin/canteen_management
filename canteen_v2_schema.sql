-- =====================================================================
-- GLA Canteen v2 — PostgreSQL / Supabase schema (draft 1)
-- Core: canteens, catalog, stock ledger, supplies, sales, locks, settings
-- New : staff, shifts, attendance, leave, advances, payroll, alerts
-- Conventions: uuid PKs, business_date (DATE) instead of truncated
-- timestamps, legacy_id columns hold old MongoDB ObjectIds for migration.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type user_role        as enum ('manager', 'admin', 'super_admin');
create type canteen_type     as enum ('main', 'sub');
create type stock_mode       as enum ('standard', 'meter');   -- meter = machine items, count goes UP when sold
create type movement_kind    as enum ('sale', 'supply', 'adjustment', 'migration_opening');
create type attendance_status as enum ('present', 'absent', 'half_day', 'leave', 'week_off', 'holiday');
create type payroll_status   as enum ('draft', 'finalized', 'paid');
create type line_kind        as enum ('earning', 'deduction');

-- ---------- settings (everything configurable from the website) ----------
create table app_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  is_secret   boolean not null default false,   -- e.g. SMTP password: store encrypted, never return to client
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);

insert into app_settings (key, value, description) values
  ('timezone',                 '"Asia/Kolkata"',  'Business timezone'),
  ('business_day_cutoff_hours','2',               'Hours after midnight that still belong to the previous business day'),
  ('auto_unlock_enabled',      'true',            'Run the automatic daily unlock'),
  ('auto_unlock_time',         '"02:00"',         'Local time (HH:MM) when locked canteens unlock'),
  ('payment_tolerance',        '0.01',            'Allowed difference between payment split and total'),
  ('history_default_days',     '30',              'Default days shown in stock/supply history'),
  ('low_stock_threshold',      '20',              'Low stock warning'),
  ('critical_stock_threshold', '5',               'Critical stock warning'),
  ('backup_enabled',           'true',            'Run scheduled backups'),
  ('backup_time',              '"05:00"',         'Local time of the daily backup'),
  ('backup_retention_days',    '30',              'Days of backups to keep'),
  ('backup_recipients',        '[]',              'Email recipients for backups'),
  ('smtp_host',                '""',              'SMTP host'),
  ('smtp_port',                '587',             'SMTP port'),
  ('smtp_user',                '""',              'SMTP username'),
  ('attendance_edit_window_days','2',             'Days a manager can edit past attendance'),
  ('late_grace_minutes',       '10',              'Default grace before a check-in counts as late'),
  ('mobile_min_version',       '"5.0.0"',         'Force-update gate'),
  ('mobile_current_version',   '"5.0.3"',         'Latest mobile version');

create or replace function setting_text(k text, fallback text default null)
returns text language sql stable as
$$ select coalesce((select value #>> '{}' from app_settings where key = k), fallback) $$;

-- Business date = local time minus cutoff hours, as a DATE
create or replace function business_date_of(ts timestamptz default now())
returns date language sql stable as $$
  select ((ts at time zone setting_text('timezone', 'Asia/Kolkata'))
          - make_interval(hours => setting_text('business_day_cutoff_hours', '2')::int))::date
$$;

-- ---------- canteens & users ----------
create table canteens (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  type           canteen_type not null,
  location       text not null,
  contact_number text not null,
  track_stock    boolean not null default true,   -- false for the main canteen
  is_active      boolean not null default true,
  is_locked      boolean not null default false,
  locked_at      timestamptz,
  locked_by      uuid,
  lock_reason    text,
  legacy_id      text unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table profiles (                 -- app users; id = Supabase auth.users.id
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text not null unique,
  name        text not null,
  email       text not null unique,
  role        user_role not null,
  canteen_id  uuid references canteens(id),
  is_active   boolean not null default true,
  legacy_id   text unique,
  created_at  timestamptz not null default now()
);
alter table canteens add constraint canteens_locked_by_fk foreign key (locked_by) references profiles(id);

create or replace function app_role() returns user_role language sql stable security definer as
$$ select role from profiles where id = auth.uid() $$;
create or replace function app_canteen() returns uuid language sql stable security definer as
$$ select canteen_id from profiles where id = auth.uid() $$;

-- ---------- catalog ----------
create table categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  description text,
  stock_mode  stock_mode not null default 'standard',   -- replaces hardcoded SPECIAL_CATEGORY_ID
  is_active   boolean not null default true,
  legacy_id   text unique
);
create table units (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  abbreviation text not null,
  description  text,
  is_active    boolean not null default true,
  legacy_id    text unique
);
create table items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  name_hindi  text,
  description text,
  category_id uuid not null references categories(id),
  unit_id     uuid not null references units(id),
  mrp         numeric(12,2) not null check (mrp >= 0),
  is_active   boolean not null default true,
  legacy_id   text unique,
  created_at  timestamptz not null default now()
);

-- ---------- stock: ledger + derived current stock + daily history ----------
create table stock_movements (
  id            uuid primary key default gen_random_uuid(),
  canteen_id    uuid not null references canteens(id),
  item_id       uuid not null references items(id),
  business_date date not null default business_date_of(),
  kind          movement_kind not null,
  quantity      numeric(14,3) not null,            -- signed change to stock quantity
  ref_table     text,                              -- 'sale_items' | 'supply_items' | null
  ref_id        uuid,
  note          text,
  created_by    uuid references profiles(id),
  created_at    timestamptz not null default now()
);
create index on stock_movements (canteen_id, item_id, business_date);

create table stock (
  canteen_id uuid not null references canteens(id),
  item_id    uuid not null references items(id),
  quantity   numeric(14,3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (canteen_id, item_id)
);

create table stock_history (
  canteen_id             uuid not null references canteens(id),
  item_id                uuid not null references items(id),
  business_date          date not null,
  opening_stock          numeric(14,3) not null,
  received_stock         numeric(14,3) not null default 0,
  sold_stock             numeric(14,3) not null default 0,
  adjusted_stock         numeric(14,3) not null default 0,
  closing_stock          numeric(14,3) not null,
  adjustment_description text not null default '',
  primary key (canteen_id, item_id, business_date)    -- unique, unlike the old index
);

-- Lock guard: locked canteens reject writes except from super_admin or system jobs
create or replace function assert_canteen_open(cid uuid) returns void language plpgsql as $$
declare locked boolean; r user_role;
begin
  select is_locked into locked from canteens where id = cid;
  r := app_role();
  if coalesce(locked, false) and r is not null and r <> 'super_admin' then
    raise exception 'Canteen is locked' using errcode = 'P0001';
  end if;
end $$;

-- Apply a movement: update stock + stock_history atomically
create or replace function apply_stock_movement() returns trigger language plpgsql as $$
declare qty_before numeric; qty_after numeric; mode stock_mode; tracked boolean;
begin
  select track_stock into tracked from canteens where id = new.canteen_id;
  if not tracked then return new; end if;

  select c.stock_mode into mode from items i join categories c on c.id = i.category_id where i.id = new.item_id;

  insert into stock (canteen_id, item_id, quantity) values (new.canteen_id, new.item_id, 0)
    on conflict do nothing;
  select quantity into qty_before from stock
    where canteen_id = new.canteen_id and item_id = new.item_id for update;

  qty_after := qty_before + new.quantity;
  if qty_after < 0 and mode = 'standard' and new.kind <> 'migration_opening' then
    raise exception 'Insufficient stock (item %, available %, change %)', new.item_id, qty_before, new.quantity;
  end if;

  update stock set quantity = qty_after, updated_at = now()
    where canteen_id = new.canteen_id and item_id = new.item_id;

  insert into stock_history as h (canteen_id, item_id, business_date, opening_stock, received_stock,
                                  sold_stock, adjusted_stock, closing_stock, adjustment_description)
  values (new.canteen_id, new.item_id, new.business_date, qty_before,
          case when new.kind = 'supply'     then new.quantity else 0 end,
          case when new.kind = 'sale'       then abs(new.quantity) * case when new.quantity < 0 then 1 else 1 end else 0 end,
          case when new.kind = 'adjustment' then new.quantity else 0 end,
          qty_after, coalesce(new.note, ''))
  on conflict (canteen_id, item_id, business_date) do update set
    received_stock = h.received_stock + excluded.received_stock,
    sold_stock     = h.sold_stock     + excluded.sold_stock,
    adjusted_stock = h.adjusted_stock + excluded.adjusted_stock,
    closing_stock  = qty_after,
    adjustment_description = case when new.kind = 'adjustment' and new.note is not null
        then trim(both '; ' from h.adjustment_description || '; ' || new.note) else h.adjustment_description end;
  return new;
end $$;

create trigger trg_apply_stock_movement after insert on stock_movements
  for each row execute function apply_stock_movement();

-- ---------- supplies (append-only items; negative qty = correction) ----------
create table supplies (
  id             uuid primary key default gen_random_uuid(),
  from_canteen_id uuid not null references canteens(id),
  to_canteen_id   uuid not null references canteens(id),
  business_date  date not null default business_date_of(),
  created_by     uuid not null references profiles(id),
  created_at     timestamptz not null default now(),
  unique (from_canteen_id, to_canteen_id, business_date),
  check (from_canteen_id <> to_canteen_id)
);
create table supply_items (
  id         uuid primary key default gen_random_uuid(),
  supply_id  uuid not null references supplies(id) on delete cascade,
  item_id    uuid not null references items(id),
  quantity   numeric(14,3) not null check (quantity <> 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);
create index on supply_items (supply_id);

create or replace function supply_item_to_ledger() returns trigger language plpgsql as $$
declare s supplies;
begin
  select * into s from supplies where id = new.supply_id;
  perform assert_canteen_open(s.to_canteen_id);
  insert into stock_movements (canteen_id, item_id, business_date, kind, quantity, ref_table, ref_id, created_by)
  values (s.to_canteen_id, new.item_id, s.business_date, 'supply', new.quantity, 'supply_items', new.id, new.created_by);
  return new;
end $$;
create trigger trg_supply_item_ledger after insert on supply_items
  for each row execute function supply_item_to_ledger();

-- ---------- sales ----------
create table sales (
  id                      uuid primary key default gen_random_uuid(),
  canteen_id              uuid not null references canteens(id),
  business_date           date not null default business_date_of(),
  total_amount            numeric(12,2) not null,
  cash_amount             numeric(12,2) not null default 0,
  online_amount           numeric(12,2) not null default 0,
  other_amount            numeric(12,2) not null default 0,
  description             text check (char_length(description) <= 500),
  previous_day_adjustment numeric(12,2) not null default 0,
  previous_day_reason     text,
  next_day_adjustment     numeric(12,2) not null default 0,
  next_day_reason         text,
  verified_by             uuid references profiles(id),
  verified_at             timestamptz,
  created_by              uuid not null references profiles(id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (canteen_id, business_date),                       -- one sale per canteen per business day
  check (abs(cash_amount + online_amount + other_amount - total_amount)
         <= setting_text('payment_tolerance', '0.01')::numeric)  -- NOTE: move to trigger if your PG rejects non-immutable CHECKs
);
create table sale_items (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references sales(id) on delete cascade,
  item_id     uuid not null references items(id),
  quantity    numeric(14,3) not null check (quantity > 0),
  unit_price  numeric(12,2) not null check (unit_price >= 0),
  total_price numeric(12,2) generated always as (round(quantity * unit_price, 2)) stored,
  unique (sale_id, item_id)
);

-- Sale item changes post ledger entries (delta against what was already posted)
create or replace function sale_item_to_ledger() returns trigger language plpgsql as $$
declare s sales; m stock_mode; sign int; delta numeric; sale_row_id uuid;
begin
  sale_row_id := coalesce(new.sale_id, old.sale_id);
  select * into s from sales where id = sale_row_id;
  perform assert_canteen_open(s.canteen_id);
  if s.verified_by is not null and app_role() = 'manager' then
    raise exception 'Sale is verified and cannot be edited by a manager';
  end if;
  select c.stock_mode into m from items i join categories c on c.id = i.category_id
    where i.id = coalesce(new.item_id, old.item_id);
  sign := case when m = 'meter' then 1 else -1 end;       -- meter items count up when sold
  delta := coalesce(new.quantity, 0) - coalesce(old.quantity, 0);
  if delta <> 0 then
    insert into stock_movements (canteen_id, item_id, business_date, kind, quantity, ref_table, ref_id, created_by)
    values (s.canteen_id, coalesce(new.item_id, old.item_id), s.business_date, 'sale', sign * delta,
            'sale_items', coalesce(new.id, old.id), auth.uid());
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_sale_item_ledger after insert or update or delete on sale_items
  for each row execute function sale_item_to_ledger();

-- Verification locks the canteen
create or replace function sale_verified_lock() returns trigger language plpgsql security definer as $$
begin
  if new.verified_by is not null and (old.verified_by is distinct from new.verified_by) then
    update canteens set is_locked = true, locked_at = now(), locked_by = new.verified_by,
           lock_reason = 'Sale verified'
     where id = new.canteen_id;
  end if;
  return new;
end $$;
create trigger trg_sale_verified after update on sales
  for each row execute function sale_verified_lock();

-- ---------- STAFF, ATTENDANCE, LEAVE ----------
create table shifts (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  start_time    time not null,
  end_time      time not null,
  grace_minutes int,                         -- null = use setting late_grace_minutes
  canteen_id    uuid references canteens(id),   -- null = usable anywhere
  is_active     boolean not null default true
);

create table staff (
  id            uuid primary key default gen_random_uuid(),
  employee_code text not null unique,
  name          text not null,
  phone         text,
  designation   text,
  canteen_id    uuid not null references canteens(id),
  shift_id      uuid references shifts(id),
  user_id       uuid references profiles(id),     -- set when the staff member is also an app user
  joined_on     date not null,
  left_on       date,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create index on staff (canteen_id);

create table staff_transfers (
  id             uuid primary key default gen_random_uuid(),
  staff_id       uuid not null references staff(id),
  from_canteen_id uuid references canteens(id),
  to_canteen_id   uuid not null references canteens(id),
  effective_on   date not null,
  created_by     uuid references profiles(id)
);

create table leave_types (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  is_paid       boolean not null default true,
  annual_quota  numeric(5,1) not null default 0,
  is_active     boolean not null default true
);
create table leave_allocations (
  staff_id      uuid not null references staff(id),
  leave_type_id uuid not null references leave_types(id),
  year          int not null,
  days          numeric(5,1) not null,
  primary key (staff_id, leave_type_id, year)
);

create table attendance (
  id                  uuid primary key default gen_random_uuid(),
  staff_id            uuid not null references staff(id),
  canteen_id          uuid not null references canteens(id),
  business_date       date not null,
  status              attendance_status not null,
  leave_type_id       uuid references leave_types(id),
  check_in            time,
  check_out           time,
  late_minutes        int not null default 0,        -- computed by trigger from shift + grace
  early_leave_minutes int not null default 0,
  overtime_minutes    int not null default 0,
  note                text,
  marked_by           uuid not null references profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (staff_id, business_date),
  check (status <> 'leave' or leave_type_id is not null)
);
create index on attendance (canteen_id, business_date);

create or replace function attendance_compute() returns trigger language plpgsql as $$
declare sh shifts; grace int;
begin
  select s.* into sh from shifts s join staff st on st.shift_id = s.id where st.id = new.staff_id;
  if sh.id is not null then
    grace := coalesce(sh.grace_minutes, setting_text('late_grace_minutes', '10')::int);
    if new.check_in is not null then
      new.late_minutes := greatest(0, extract(epoch from (new.check_in - sh.start_time))::int / 60 - grace);
    end if;
    if new.check_out is not null then
      new.early_leave_minutes := greatest(0, extract(epoch from (sh.end_time - new.check_out))::int / 60);
      new.overtime_minutes := greatest(new.overtime_minutes,
                                       extract(epoch from (new.check_out - sh.end_time))::int / 60);
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_attendance_compute before insert or update on attendance
  for each row execute function attendance_compute();

-- Managers can only edit within the configured window (admins/super_admins unrestricted)
create or replace function attendance_edit_window() returns trigger language plpgsql as $$
begin
  if app_role() = 'manager' then
    if new.business_date < business_date_of() - setting_text('attendance_edit_window_days', '2')::int then
      raise exception 'Attendance edit window has passed';
    end if;
    if new.canteen_id is distinct from app_canteen() then
      raise exception 'Not your canteen';
    end if;
  end if;
  return new;
end $$;
create trigger trg_attendance_window before insert or update on attendance
  for each row execute function attendance_edit_window();

-- ---------- PAYROLL ----------
create table salary_structures (
  id                   uuid primary key default gen_random_uuid(),
  staff_id             uuid not null references staff(id),
  effective_from       date not null,
  base_salary          numeric(12,2) not null,             -- monthly fixed
  overtime_rate_hour   numeric(10,2) not null default 0,
  pf_applicable        boolean not null default false,
  esi_applicable       boolean not null default false,
  day_basis            text not null default 'calendar' check (day_basis in ('calendar', 'fixed')),
  fixed_days           int,                                -- used when day_basis = 'fixed' (e.g. 26)
  unique (staff_id, effective_from)
);

create table statutory_rules (                -- rates/ceilings are data, not code; verify values with your accountant
  id             uuid primary key default gen_random_uuid(),
  code           text not null,                 -- 'PF' | 'ESI' | custom
  employee_rate  numeric(6,3) not null,         -- percent
  employer_rate  numeric(6,3) not null,
  wage_ceiling   numeric(12,2),
  effective_from date not null,
  unique (code, effective_from)
);

create table advances (
  id               uuid primary key default gen_random_uuid(),
  staff_id         uuid not null references staff(id),
  amount           numeric(12,2) not null check (amount > 0),
  given_on         date not null,
  recovery_per_month numeric(12,2) not null check (recovery_per_month > 0),
  note             text,
  created_by       uuid references profiles(id)
);

create table payroll_runs (
  id           uuid primary key default gen_random_uuid(),
  month        date not null check (extract(day from month) = 1),
  canteen_id   uuid references canteens(id),            -- null = all canteens
  status       payroll_status not null default 'draft',
  created_by   uuid references profiles(id),
  finalized_at timestamptz,
  unique (month, canteen_id)
);

create table payslips (                          -- frozen snapshot once the run is finalized
  id                 uuid primary key default gen_random_uuid(),
  run_id             uuid not null references payroll_runs(id) on delete cascade,
  staff_id           uuid not null references staff(id),
  canteen_id         uuid not null references canteens(id),
  month_days         numeric(5,1) not null,
  present_days       numeric(5,1) not null,
  paid_leave_days    numeric(5,1) not null default 0,
  unpaid_days        numeric(5,1) not null default 0,
  overtime_hours     numeric(7,2) not null default 0,
  base_pay           numeric(12,2) not null,
  overtime_pay       numeric(12,2) not null default 0,
  bonus              numeric(12,2) not null default 0,
  other_deductions   numeric(12,2) not null default 0,
  advance_recovery   numeric(12,2) not null default 0,
  pf_employee        numeric(12,2) not null default 0,
  esi_employee       numeric(12,2) not null default 0,
  pf_employer        numeric(12,2) not null default 0,
  esi_employer       numeric(12,2) not null default 0,
  gross_pay          numeric(12,2) not null,
  total_deductions   numeric(12,2) not null,
  net_pay            numeric(12,2) not null,
  paid_on            date,
  structure_snapshot jsonb not null,
  unique (run_id, staff_id)
);
create table payslip_lines (                     -- itemized custom bonuses/deductions
  id         uuid primary key default gen_random_uuid(),
  payslip_id uuid not null references payslips(id) on delete cascade,
  kind       line_kind not null,
  label      text not null,
  amount     numeric(12,2) not null check (amount >= 0)
);
create table advance_recoveries (
  advance_id uuid not null references advances(id),
  payslip_id uuid not null references payslips(id) on delete cascade,
  amount     numeric(12,2) not null,
  primary key (advance_id, payslip_id)
);

-- ---------- ALERTS & AUDIT ----------
create table alert_rules (
  key      text primary key,           -- e.g. 'late_count_month', 'absent_streak', 'overtime_spike', 'advance_ratio'
  enabled  boolean not null default true,
  config   jsonb not null,             -- thresholds, e.g. {"max_late": 5}
  notify_email boolean not null default false
);
create table alerts (
  id          uuid primary key default gen_random_uuid(),
  rule_key    text not null references alert_rules(key),
  staff_id    uuid references staff(id),
  canteen_id  uuid references canteens(id),
  severity    text not null default 'warning',
  message     text not null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create table audit_log (
  id         bigint generated always as identity primary key,
  table_name text not null,
  row_id     text,
  action     text not null,
  old_data   jsonb,
  new_data   jsonb,
  actor      uuid,
  at         timestamptz not null default now()
);
create or replace function audit_trigger() returns trigger language plpgsql security definer as $$
begin
  insert into audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (tg_table_name, coalesce(new.id::text, old.id::text), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end, auth.uid());
  return coalesce(new, old);
end $$;
create trigger audit_attendance after insert or update or delete on attendance for each row execute function audit_trigger();
create trigger audit_sales      after update or delete on sales      for each row execute function audit_trigger();
create trigger audit_payslips   after insert or update or delete on payslips for each row execute function audit_trigger();
create trigger audit_salary     after insert or update or delete on salary_structures for each row execute function audit_trigger();

-- ---------- PERFORMANCE VIEWS ----------
create or replace view staff_month_stats as
select a.staff_id,
       date_trunc('month', a.business_date)::date                           as month,
       count(*) filter (where a.status = 'present')                         as present_days,
       count(*) filter (where a.status = 'half_day')                        as half_days,
       count(*) filter (where a.status = 'absent')                          as absent_days,
       count(*) filter (where a.status = 'leave')                           as leave_days,
       count(*) filter (where a.late_minutes > 0)                           as late_count,
       coalesce(sum(a.late_minutes), 0)                                     as late_minutes,
       coalesce(sum(a.overtime_minutes), 0)                                 as overtime_minutes,
       round(100.0 * count(*) filter (where a.status in ('present', 'half_day'))
             / nullif(count(*) filter (where a.status not in ('week_off', 'holiday')), 0), 1) as attendance_pct,
       round(100.0 * count(*) filter (where a.status = 'present' and a.late_minutes = 0)
             / nullif(count(*) filter (where a.status = 'present'), 0), 1)  as punctuality_pct
from attendance a
group by a.staff_id, date_trunc('month', a.business_date);

-- Daily sales vs. staff present: basis for sales-per-staffed-day and per-shift rankings
create or replace view canteen_day_productivity as
select s.canteen_id, s.business_date, s.total_amount,
       count(a.id) filter (where a.status in ('present', 'half_day')) as staff_present,
       round(s.total_amount / nullif(count(a.id) filter (where a.status in ('present','half_day')), 0), 2) as sales_per_staff
from sales s
left join attendance a on a.canteen_id = s.canteen_id and a.business_date = s.business_date
group by s.canteen_id, s.business_date, s.total_amount;

-- ---------- RLS (starter policies; extend per table) ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Settings, payroll, audit: super_admin / admin only
create policy settings_admin on app_settings for all
  using (app_role() = 'super_admin') with check (app_role() = 'super_admin');
create policy payroll_admin on payslips for all
  using (app_role() in ('admin', 'super_admin')) with check (app_role() in ('admin', 'super_admin'));
create policy salary_admin on salary_structures for all
  using (app_role() in ('admin', 'super_admin')) with check (app_role() in ('admin', 'super_admin'));

-- Canteens, catalog: everyone signed in can read; only super_admin writes
create policy canteens_read  on canteens for select using (auth.uid() is not null);
create policy canteens_write on canteens for all using (app_role() = 'super_admin') with check (app_role() = 'super_admin');

-- Sales / attendance / supplies: managers limited to their own canteen, admins everywhere
create policy sales_scope on sales for all
  using (app_role() in ('admin', 'super_admin') or canteen_id = app_canteen())
  with check (app_role() in ('admin', 'super_admin') or canteen_id = app_canteen());
create policy attendance_scope on attendance for all
  using (app_role() in ('admin', 'super_admin') or canteen_id = app_canteen())
  with check (app_role() in ('admin', 'super_admin') or canteen_id = app_canteen());
create policy supplies_scope on supplies for all
  using (app_role() in ('admin', 'super_admin') or to_canteen_id = app_canteen() or from_canteen_id = app_canteen())
  with check (app_role() in ('admin', 'super_admin') or to_canteen_id = app_canteen());
