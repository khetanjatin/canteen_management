-- 15: Complete RLS policies for every table in public

-- SECURITY DEFINER helpers for staff ownership & canteen membership checks inside RLS
create or replace function public.is_own_staff(p_staff_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.staff s
    where s.id = p_staff_id
      and s.user_id = public.app_uid()
  )
$$;

create or replace function public.is_staff_in_canteen(p_staff_id uuid, p_canteen_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_canteen_id is not null and exists (
    select 1
    from public.staff s
    where s.id = p_staff_id
      and s.canteen_id = p_canteen_id
  )
$$;

-- Tighten supplies / supply_items so from_canteen managers only have SELECT (not DELETE/UPDATE) on outbound supplies
drop policy if exists supplies_scope on public.supplies;
create policy supplies_read on public.supplies for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
    or from_canteen_id = public.app_canteen()
  );
create policy supplies_insert on public.supplies for insert
  with check (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
  );
create policy supplies_update on public.supplies for update
  using (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
  )
  with check (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
  );
create policy supplies_delete on public.supplies for delete
  using (
    public.app_role() in ('admin', 'super_admin')
    or to_canteen_id = public.app_canteen()
  );

drop policy if exists supply_items_scope on public.supply_items;
create policy supply_items_read on public.supply_items for select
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
  );
create policy supply_items_insert on public.supply_items for insert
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
create policy supply_items_update on public.supply_items for update
  using (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id
        and (
          public.app_role() in ('admin', 'super_admin')
          or s.to_canteen_id = public.app_canteen()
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
create policy supply_items_delete on public.supply_items for delete
  using (
    exists (
      select 1 from public.supplies s
      where s.id = supply_id
        and (
          public.app_role() in ('admin', 'super_admin')
          or s.to_canteen_id = public.app_canteen()
        )
    )
  );

-- Profiles (users): self read, admin+ read all, super_admin write
create policy profiles_self_read on public.profiles for select
  using (id = public.app_uid());
create policy profiles_admin_read on public.profiles for select
  using (public.app_role() in ('admin', 'super_admin'));
create policy profiles_super_admin_insert on public.profiles for insert
  with check (public.app_role() = 'super_admin');
create policy profiles_super_admin_update on public.profiles for update
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');
create policy profiles_super_admin_delete on public.profiles for delete
  using (public.app_role() = 'super_admin');

-- Shifts: signed-in canteen/admin read, super_admin write
create policy shifts_read on public.shifts for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or (public.app_uid() is not null and (canteen_id is null or canteen_id = public.app_canteen()))
  );
create policy shifts_write on public.shifts for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

-- Staff: managers limited to own canteen (plus linked staff user can read own row); admin+ all canteens
create policy staff_read on public.staff for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or canteen_id = public.app_canteen()
    or user_id = public.app_uid()
  );
create policy staff_insert on public.staff for insert
  with check (
    public.app_role() in ('admin', 'super_admin')
    or canteen_id = public.app_canteen()
  );
create policy staff_update on public.staff for update
  using (
    public.app_role() in ('admin', 'super_admin')
    or canteen_id = public.app_canteen()
  )
  with check (
    public.app_role() in ('admin', 'super_admin')
    or canteen_id = public.app_canteen()
  );
create policy staff_delete on public.staff for delete
  using (
    public.app_role() in ('admin', 'super_admin')
    or canteen_id = public.app_canteen()
  );

-- Staff transfers: canteen/self read, admin+ write
create policy staff_transfers_read on public.staff_transfers for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or from_canteen_id = public.app_canteen()
    or to_canteen_id = public.app_canteen()
    or public.is_own_staff(staff_id)
  );
create policy staff_transfers_write on public.staff_transfers for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

-- Leave types: signed-in read, super_admin write
create policy leave_types_read on public.leave_types for select
  using (public.app_uid() is not null);
create policy leave_types_write on public.leave_types for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

-- Leave allocations: admin+, own canteen staff read, self read; admin+ write
create policy leave_allocations_read on public.leave_allocations for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or public.is_own_staff(staff_id)
    or public.is_staff_in_canteen(staff_id, public.app_canteen())
  );
create policy leave_allocations_write on public.leave_allocations for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

-- Attendance: linked staff user can read their own attendance (managers already have canteen scope)
create policy attendance_self_read on public.attendance for select
  using (public.is_own_staff(staff_id));

-- Statutory rules (payroll config): admin+ read, super_admin write
create policy statutory_rules_read on public.statutory_rules for select
  using (public.app_role() in ('admin', 'super_admin'));
create policy statutory_rules_write on public.statutory_rules for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

-- Advances: admin+ or self read, admin+ write
create policy advances_read on public.advances for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or public.is_own_staff(staff_id)
  );
create policy advances_write on public.advances for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

-- Payroll runs, payslips, payslip_lines, advance_recoveries: admin+ full, staff self-read on own payslips
create policy payroll_runs_admin on public.payroll_runs for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

create policy payslips_self_read on public.payslips for select
  using (public.is_own_staff(staff_id));

create policy payslip_lines_admin on public.payslip_lines for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));
create policy payslip_lines_self_read on public.payslip_lines for select
  using (
    exists (
      select 1 from public.payslips p
      where p.id = payslip_id and public.is_own_staff(p.staff_id)
    )
  );

create policy advance_recoveries_admin on public.advance_recoveries for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));
create policy advance_recoveries_self_read on public.advance_recoveries for select
  using (
    exists (
      select 1 from public.payslips p
      where p.id = payslip_id and public.is_own_staff(p.staff_id)
    )
  );

-- Alert rules: admin+ read, super_admin write
create policy alert_rules_read on public.alert_rules for select
  using (public.app_role() in ('admin', 'super_admin'));
create policy alert_rules_write on public.alert_rules for all
  using (public.app_role() = 'super_admin')
  with check (public.app_role() = 'super_admin');

-- Alerts: admin+, canteen, or self read; admin+ write
create policy alerts_read on public.alerts for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or canteen_id = public.app_canteen()
    or public.is_own_staff(staff_id)
  );
create policy alerts_write on public.alerts for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

-- Audit log: super_admin read-only (writes happen solely via audit_trigger() SECURITY DEFINER)
create policy audit_log_read on public.audit_log for select
  using (public.app_role() = 'super_admin');
