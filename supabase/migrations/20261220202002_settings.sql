-- 02: Application settings & business-date helper functions
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  is_secret   boolean not null default false, -- e.g. SMTP password: store encrypted, never return to client
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);

create or replace function public.setting_text(k text, fallback text default null)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select value #>> '{}' from public.app_settings where key = k), fallback)
$$;

-- Business date = local time minus cutoff hours, as a DATE
create or replace function public.business_date_of(ts timestamptz default now())
returns date
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (
    (ts at time zone public.setting_text('timezone', 'Asia/Kolkata'))
    - make_interval(hours => public.setting_text('business_day_cutoff_hours', '2')::int)
  )::date
$$;
