-- 01: Extensions, custom enum types, and standalone PostgreSQL auth context
create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_authenticated') then
    create role app_authenticated nologin;
  end if;
end
$$;

grant usage on schema public to app_authenticated;

create or replace function public.app_uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create type public.user_role         as enum ('manager', 'admin', 'super_admin');
create type public.canteen_type      as enum ('main', 'sub');
create type public.stock_mode        as enum ('standard', 'meter'); -- meter = machine items, count goes UP when sold
create type public.movement_kind     as enum ('sale', 'supply', 'adjustment', 'migration_opening');
create type public.attendance_status as enum ('present', 'absent', 'half_day', 'leave', 'week_off', 'holiday');
create type public.payroll_status    as enum ('draft', 'finalized', 'paid');
create type public.line_kind         as enum ('earning', 'deduction');
