-- 11: Row Level Security (enable on every public table + starter policies)
do $$
declare
  t text;
begin
  for t in
    select tablename
    from pg_tables
    where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end
$$;

-- Settings, payroll, salary: super_admin / admin
create policy settings_admin on public.app_settings for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

create policy payroll_admin on public.payslips for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

create policy salary_admin on public.salary_structures for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

-- Canteens & catalog: everyone signed in can read; only super_admin writes
create policy canteens_read on public.canteens for select
  using (public.app_uid() is not null);
create policy canteens_write on public.canteens for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

create policy categories_read on public.categories for select
  using (public.app_uid() is not null);
create policy categories_write on public.categories for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

create policy units_read on public.units for select
  using (public.app_uid() is not null);
create policy units_write on public.units for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

create policy items_read on public.items for select
  using (public.app_uid() is not null);
create policy items_write on public.items for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

-- Sales / attendance / supplies: managers limited to their own canteen, admins everywhere
create policy sales_scope on public.sales for all
  using (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen())
  with check (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen());

create policy sale_items_scope on public.sale_items for all
  using (
    exists (
      select 1 from public.sales s
      where s.id = sale_id
        and (public.app_role() in ('admin', 'super_admin') or s.canteen_id = public.app_canteen())
    )
  )
  with check (
    exists (
      select 1 from public.sales s
      where s.id = sale_id
        and (public.app_role() in ('admin', 'super_admin') or s.canteen_id = public.app_canteen())
    )
  );

create policy attendance_scope on public.attendance for all
  using (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen())
  with check (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen());

create policy supplies_scope on public.supplies for all
  using (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
    or from_canteen_id = public.app_canteen()
  )
  with check (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
  );

create policy supply_items_scope on public.supply_items for all
  using (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id
        and (
          public.app_role() in ('admin', 'super_admin')
          or s.to_canteen_id = public.app_canteen()
          or s.from_canteen_id = public.app_canteen()
        )
    )
  )
  with check (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id
        and (
          public.app_role() in ('admin', 'super_admin')
          or s.to_canteen_id = public.app_canteen()
        )
    )
  );

-- Stock & ledger read access scoped by canteen
create policy stock_read on public.stock for select
  using (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen());

create policy stock_history_read on public.stock_history for select
  using (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen());

create policy stock_movements_read on public.stock_movements for select
  using (public.app_role() in ('admin', 'super_admin') or canteen_id = public.app_canteen());
