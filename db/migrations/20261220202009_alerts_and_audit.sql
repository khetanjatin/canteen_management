-- 09: Alert rules, alerts, and audit logging
create table public.alert_rules (
  key          text primary key, -- e.g. 'late_count_month', 'absent_streak', 'overtime_spike', 'advance_ratio'
  enabled      boolean not null default true,
  config       jsonb not null,   -- thresholds, e.g. {"max_late": 5}
  notify_email boolean not null default false
);

create table public.alerts (
  id          uuid primary key default gen_random_uuid(),
  rule_key    text not null references public.alert_rules(key),
  staff_id    uuid references public.staff(id),
  canteen_id  uuid references public.canteens(id),
  severity    text not null default 'warning',
  message     text not null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

create index idx_alerts_rule_key on public.alerts (rule_key);
create index idx_alerts_staff_id on public.alerts (staff_id);
create index idx_alerts_canteen_id on public.alerts (canteen_id);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  table_name text not null,
  row_id     text,
  action     text not null,
  old_data   jsonb,
  new_data   jsonb,
  actor      uuid,
  at         timestamptz not null default now()
);

create index idx_audit_log_table_at on public.audit_log (table_name, at desc);

create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    tg_table_name,
    coalesce(new.id::text, old.id::text),
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    public.app_uid()
  );
  return coalesce(new, old);
end
$$;

create trigger audit_attendance
  after insert or update or delete on public.attendance
  for each row execute function public.audit_trigger();

create trigger audit_sales
  after update or delete on public.sales
  for each row execute function public.audit_trigger();

create trigger audit_payslips
  after insert or update or delete on public.payslips
  for each row execute function public.audit_trigger();

create trigger audit_salary
  after insert or update or delete on public.salary_structures
  for each row execute function public.audit_trigger();
