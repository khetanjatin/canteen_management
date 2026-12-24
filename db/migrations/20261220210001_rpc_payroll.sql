-- 16: Transactional Payroll RPCs mirroring packages/shared/src/payroll.ts

-- Ensure all-canteens payroll runs (canteen_id IS NULL) are also unique per month
create unique index if not exists idx_payroll_runs_month_all_canteens
  on public.payroll_runs (month)
  where canteen_id is null;

-- Lock attendance edits once the corresponding month's payroll run is finalized or paid
create or replace function public.guard_attendance_payroll_lock()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_date       date;
  v_canteen_id uuid;
  v_month      date;
begin
  v_date := coalesce(new.business_date, old.business_date);
  v_canteen_id := coalesce(new.canteen_id, old.canteen_id);
  v_month := date_trunc('month', v_date)::date;

  if exists (
    select 1
    from public.payroll_runs pr
    where pr.month = v_month
      and pr.status in ('finalized', 'paid')
      and (pr.canteen_id is null or pr.canteen_id = v_canteen_id)
  ) then
    raise exception 'Attendance is locked because payroll for % is finalized',
      to_char(v_month, 'YYYY-MM')
      using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end
$$;

create trigger trg_attendance_payroll_lock
  before insert or update or delete on public.attendance
  for each row execute function public.guard_attendance_payroll_lock();

-- Prevent direct edits to finalized/paid payslips and payslip_lines outside lifecycle RPCs
create or replace function public.guard_frozen_payslip()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run_id uuid;
  v_status public.payroll_status;
begin
  if current_setting('app.in_payroll_lifecycle', true) = '1' then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'payslips' then
    v_run_id := coalesce(new.run_id, old.run_id);
  else
    select p.run_id into v_run_id
    from public.payslips p
    where p.id = coalesce(new.payslip_id, old.payslip_id);
  end if;

  select pr.status into v_status from public.payroll_runs pr where pr.id = v_run_id;
  if v_status in ('finalized', 'paid') then
    raise exception 'Cannot modify payslip data once payroll run is %', v_status
      using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end
$$;

create trigger trg_payslips_frozen_guard
  before insert or update or delete on public.payslips
  for each row execute function public.guard_frozen_payslip();

create trigger trg_payslip_lines_frozen_guard
  before insert or update or delete on public.payslip_lines
  for each row execute function public.guard_frozen_payslip();

-- Helper: generate or regenerate draft payslips for a month & optional canteen
create or replace function public.generate_payroll_run(
  p_month      date,
  p_canteen_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid              uuid;
  v_role             public.user_role;
  v_month_start      date;
  v_month_end        date;
  v_month_days       numeric(5, 1);
  v_run              public.payroll_runs;
  v_staff            record;
  v_struct           public.salary_structures;
  v_pf_rule          public.statutory_rules;
  v_esi_rule         public.statutory_rules;
  v_denom            numeric;
  v_present          numeric;
  v_half_days        numeric;
  v_paid_leave       numeric;
  v_unpaid_leave     numeric;
  v_week_off         numeric;
  v_holiday          numeric;
  v_absent           numeric;
  v_overtime_hours   numeric(7, 2);
  v_present_days     numeric(5, 1);
  v_paid_leave_days  numeric(5, 1);
  v_payable_days     numeric;
  v_unpaid_days      numeric(5, 1);
  v_base_pay         numeric(12, 2);
  v_overtime_pay     numeric(12, 2);
  v_existing_pid     uuid;
  v_bonus            numeric(12, 2);
  v_other_deductions numeric(12, 2);
  v_gross_pay        numeric(12, 2);
  v_pf_capped        numeric(12, 2);
  v_esi_capped       numeric(12, 2);
  v_pf_employee      numeric(12, 2);
  v_pf_employer      numeric(12, 2);
  v_esi_employee     numeric(12, 2);
  v_esi_employer     numeric(12, 2);
  v_advance_recovery numeric(12, 2);
  v_total_deductions numeric(12, 2);
  v_net_pay          numeric(12, 2);
  v_snapshot         jsonb;
  v_in_scope_ids     uuid[] := '{}';
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can generate payroll runs' using errcode = '42501';
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'p_month must be the first day of a month (YYYY-MM-01)' using errcode = '22023';
  end if;

  v_month_start := p_month;
  v_month_end := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_month_days := extract(day from v_month_end)::numeric(5, 1);

  -- Find or create draft payroll run
  select * into v_run
  from public.payroll_runs pr
  where pr.month = v_month_start
    and pr.canteen_id is not distinct from p_canteen_id
  for update;

  if not found then
    insert into public.payroll_runs (month, canteen_id, status, created_by)
    values (v_month_start, p_canteen_id, 'draft', v_uid)
    returning * into v_run;
  elsif v_run.status <> 'draft' then
    raise exception 'Payroll run is % and cannot be regenerated', v_run.status
      using errcode = 'P0001';
  end if;

  -- Select statutory rules effective for p_month
  select * into v_pf_rule
  from public.statutory_rules sr
  where sr.code = 'PF' and sr.effective_from <= v_month_start
  order by sr.effective_from desc
  limit 1;

  select * into v_esi_rule
  from public.statutory_rules sr
  where sr.code = 'ESI' and sr.effective_from <= v_month_start
  order by sr.effective_from desc
  limit 1;

  for v_staff in
    select s.id, s.canteen_id
    from public.staff s
    where (p_canteen_id is null or s.canteen_id = p_canteen_id)
      and s.joined_on <= v_month_end
      and (s.left_on is null or s.left_on >= v_month_start)
    order by s.employee_code
  loop
    -- Latest salary structure effective on or before month end
    select * into v_struct
    from public.salary_structures ss
    where ss.staff_id = v_staff.id
      and ss.effective_from <= v_month_end
    order by ss.effective_from desc
    limit 1;

    if not found then
      continue;
    end if;

    v_in_scope_ids := array_append(v_in_scope_ids, v_staff.id);

    if v_struct.day_basis = 'fixed' then
      if v_struct.fixed_days is null or v_struct.fixed_days <= 0 then
        raise exception 'fixed_days must be positive when day_basis is fixed (staff %)', v_staff.id
          using errcode = '22023';
      end if;
      v_denom := v_struct.fixed_days::numeric;
    else
      v_denom := v_month_days;
    end if;

    -- Aggregate attendance & paid/unpaid leave for the month
    select
      coalesce(count(*) filter (where a.status = 'present'), 0),
      coalesce(count(*) filter (where a.status = 'half_day'), 0),
      coalesce(count(*) filter (where a.status = 'leave' and coalesce(lt.is_paid, false) = true), 0),
      coalesce(count(*) filter (where a.status = 'leave' and coalesce(lt.is_paid, false) = false), 0),
      coalesce(count(*) filter (where a.status = 'week_off'), 0),
      coalesce(count(*) filter (where a.status = 'holiday'), 0),
      coalesce(count(*) filter (where a.status = 'absent'), 0),
      round(coalesce(sum(a.overtime_minutes), 0)::numeric / 60.0, 2)
    into
      v_present, v_half_days, v_paid_leave, v_unpaid_leave,
      v_week_off, v_holiday, v_absent, v_overtime_hours
    from public.attendance a
    left join public.leave_types lt on lt.id = a.leave_type_id
    where a.staff_id = v_staff.id
      and a.business_date between v_month_start and v_month_end;

    v_payable_days := round(v_present + 0.5 * v_half_days + v_paid_leave + v_week_off + v_holiday, 2);
    v_unpaid_days := round(v_absent + v_unpaid_leave, 1);
    v_present_days := round(v_present + 0.5 * v_half_days, 1);
    v_paid_leave_days := round(v_paid_leave, 1);

    v_base_pay := round((v_struct.base_salary / v_denom) * v_payable_days, 2);
    v_overtime_pay := round(v_overtime_hours * v_struct.overtime_rate_hour, 2);

    -- Preserve any custom bonus/deduction lines already attached to this draft payslip
    select p.id into v_existing_pid
    from public.payslips p
    where p.run_id = v_run.id and p.staff_id = v_staff.id;

    if v_existing_pid is not null then
      select
        round(coalesce(sum(pl.amount) filter (where pl.kind = 'earning'), 0), 2),
        round(coalesce(sum(pl.amount) filter (where pl.kind = 'deduction'), 0), 2)
      into v_bonus, v_other_deductions
      from public.payslip_lines pl
      where pl.payslip_id = v_existing_pid;
    else
      v_bonus := 0;
      v_other_deductions := 0;
    end if;

    v_gross_pay := round(v_base_pay + v_overtime_pay + v_bonus, 2);

    -- PF on base_pay
    if v_struct.pf_applicable and v_pf_rule.id is not null and v_base_pay > 0 then
      v_pf_capped := case
        when v_pf_rule.wage_ceiling is not null then least(v_base_pay, v_pf_rule.wage_ceiling)
        else v_base_pay
      end;
      v_pf_employee := round((v_pf_rule.employee_rate / 100.0) * v_pf_capped, 2);
      v_pf_employer := round((v_pf_rule.employer_rate / 100.0) * v_pf_capped, 2);
    else
      v_pf_employee := 0;
      v_pf_employer := 0;
    end if;

    -- ESI on gross_pay
    if v_struct.esi_applicable and v_esi_rule.id is not null and v_gross_pay > 0 then
      v_esi_capped := case
        when v_esi_rule.wage_ceiling is not null then least(v_gross_pay, v_esi_rule.wage_ceiling)
        else v_gross_pay
      end;
      v_esi_employee := round((v_esi_rule.employee_rate / 100.0) * v_esi_capped, 2);
      v_esi_employer := round((v_esi_rule.employer_rate / 100.0) * v_esi_capped, 2);
    else
      v_esi_employee := 0;
      v_esi_employer := 0;
    end if;

    -- Advance recovery = sum(min(recovery_per_month, outstanding))
    select round(coalesce(sum(round(least(adv.recovery_per_month, adv.outstanding), 2)), 0), 2)
    into v_advance_recovery
    from (
      select
        a.id,
        a.recovery_per_month,
        a.amount - coalesce(
          (select sum(ar.amount) from public.advance_recoveries ar where ar.advance_id = a.id),
          0
        ) as outstanding
      from public.advances a
      where a.staff_id = v_staff.id
        and a.given_on <= v_month_end
    ) adv
    where adv.outstanding > 0;

    v_total_deductions := round(
      v_other_deductions + v_advance_recovery + v_pf_employee + v_esi_employee,
      2
    );
    v_net_pay := round(v_gross_pay - v_total_deductions, 2);

    v_snapshot := jsonb_build_object(
      'salary_structure', to_jsonb(v_struct),
      'pf_rule', case when v_struct.pf_applicable and v_pf_rule.id is not null then to_jsonb(v_pf_rule) else null end,
      'esi_rule', case when v_struct.esi_applicable and v_esi_rule.id is not null then to_jsonb(v_esi_rule) else null end
    );

    insert into public.payslips (
      run_id, staff_id, canteen_id, month_days, present_days, paid_leave_days, unpaid_days,
      overtime_hours, base_pay, overtime_pay, bonus, other_deductions, advance_recovery,
      pf_employee, esi_employee, pf_employer, esi_employer,
      gross_pay, total_deductions, net_pay, structure_snapshot
    )
    values (
      v_run.id, v_staff.id, v_staff.canteen_id, v_month_days, v_present_days, v_paid_leave_days, v_unpaid_days,
      v_overtime_hours, v_base_pay, v_overtime_pay, v_bonus, v_other_deductions, v_advance_recovery,
      v_pf_employee, v_esi_employee, v_pf_employer, v_esi_employer,
      v_gross_pay, v_total_deductions, v_net_pay, v_snapshot
    )
    on conflict (run_id, staff_id) do update set
      canteen_id         = excluded.canteen_id,
      month_days         = excluded.month_days,
      present_days       = excluded.present_days,
      paid_leave_days    = excluded.paid_leave_days,
      unpaid_days        = excluded.unpaid_days,
      overtime_hours     = excluded.overtime_hours,
      base_pay           = excluded.base_pay,
      overtime_pay       = excluded.overtime_pay,
      bonus              = excluded.bonus,
      other_deductions   = excluded.other_deductions,
      advance_recovery   = excluded.advance_recovery,
      pf_employee        = excluded.pf_employee,
      esi_employee       = excluded.esi_employee,
      pf_employer        = excluded.pf_employer,
      esi_employer       = excluded.esi_employer,
      gross_pay          = excluded.gross_pay,
      total_deductions   = excluded.total_deductions,
      net_pay            = excluded.net_pay,
      structure_snapshot = excluded.structure_snapshot;
  end loop;

  -- Remove draft payslips for staff no longer in scope
  delete from public.payslips p
  where p.run_id = v_run.id
    and not (p.staff_id = any(v_in_scope_ids));

  return to_jsonb(v_run) || jsonb_build_object(
    'payslips',
    coalesce(
      (select jsonb_agg(to_jsonb(p) order by p.id)
       from public.payslips p
       where p.run_id = v_run.id),
      '[]'::jsonb
    )
  );
end
$$;

create or replace function public.finalize_payroll_run(
  p_run_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid         uuid;
  v_role        public.user_role;
  v_run         public.payroll_runs;
  v_month_start date;
  v_month_end   date;
  v_mode        text;
  v_warnings    jsonb := '[]'::jsonb;
  v_rec         record;
  v_payslip     public.payslips;
  v_adv         record;
  v_rec_amt     numeric(12, 2);
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can finalize payroll runs' using errcode = '42501';
  end if;

  select * into v_run from public.payroll_runs where id = p_run_id for update;
  if not found then
    raise exception 'Payroll run % not found', p_run_id using errcode = 'P0001';
  end if;

  if v_run.status <> 'draft' then
    raise exception 'Payroll run % is already %', p_run_id, v_run.status using errcode = 'P0001';
  end if;

  v_month_start := v_run.month;
  v_month_end := (date_trunc('month', v_run.month) + interval '1 month - 1 day')::date;
  v_mode := public.setting_text('payroll_unmarked_attendance_mode', 'block');

  -- Check for unmarked attendance days across all staff in the run
  for v_rec in
    select
      p.staff_id,
      s.name,
      greatest(v_month_start, s.joined_on) as active_start,
      least(v_month_end, coalesce(s.left_on, v_month_end)) as active_end
    from public.payslips p
    join public.staff s on s.id = p.staff_id
    where p.run_id = p_run_id
  loop
    declare
      v_expected int := greatest(0, (v_rec.active_end - v_rec.active_start) + 1);
      v_marked   int;
    begin
      select count(*) into v_marked
      from public.attendance a
      where a.staff_id = v_rec.staff_id
        and a.business_date between v_rec.active_start and v_rec.active_end;

      if v_marked < v_expected then
        v_warnings := v_warnings || jsonb_build_array(
          jsonb_build_object(
            'staff_id', v_rec.staff_id,
            'name', v_rec.name,
            'expected_days', v_expected,
            'marked_days', v_marked,
            'missing_days', v_expected - v_marked
          )
        );
      end if;
    end;
  end loop;

  if jsonb_array_length(v_warnings) > 0 and v_mode = 'block' then
    raise exception 'Cannot finalize payroll run: % staff have unmarked attendance days',
      jsonb_array_length(v_warnings)
      using errcode = 'P0001';
  end if;

  -- Freeze payslip snapshots and write advance_recoveries atomically
  perform set_config('app.in_payroll_lifecycle', '1', true);
  begin
    for v_payslip in
      select * from public.payslips where run_id = p_run_id for update
    loop
      update public.payslips
      set structure_snapshot = structure_snapshot || jsonb_build_object('frozen_at', now())
      where id = v_payslip.id;

      for v_adv in
        select
          a.id,
          a.recovery_per_month,
          a.amount - coalesce(
            (select sum(ar.amount) from public.advance_recoveries ar where ar.advance_id = a.id),
            0
          ) as outstanding
        from public.advances a
        where a.staff_id = v_payslip.staff_id
          and a.given_on <= v_month_end
        order by a.given_on, a.id
      loop
        if v_adv.outstanding > 0 then
          v_rec_amt := round(least(v_adv.recovery_per_month, v_adv.outstanding), 2);
          if v_rec_amt > 0 then
            insert into public.advance_recoveries (advance_id, payslip_id, amount)
            values (v_adv.id, v_payslip.id, v_rec_amt);
          end if;
        end if;
      end loop;
    end loop;

    update public.payroll_runs
    set status       = 'finalized',
        finalized_at = now()
    where id = p_run_id
    returning * into v_run;
  exception when others then
    perform set_config('app.in_payroll_lifecycle', '0', true);
    raise;
  end;
  perform set_config('app.in_payroll_lifecycle', '0', true);

  return to_jsonb(v_run) || jsonb_build_object(
    'warnings', v_warnings,
    'payslips',
    coalesce(
      (select jsonb_agg(to_jsonb(p) order by p.id)
       from public.payslips p
       where p.run_id = v_run.id),
      '[]'::jsonb
    )
  );
end
$$;

create or replace function public.mark_payslip_paid(
  p_payslip_id uuid,
  p_paid_on    date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_role    public.user_role;
  v_payslip public.payslips;
  v_run     public.payroll_runs;
  v_paid_on date;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can mark payslips paid' using errcode = '42501';
  end if;

  select * into v_payslip from public.payslips where id = p_payslip_id for update;
  if not found then
    raise exception 'Payslip % not found', p_payslip_id using errcode = 'P0001';
  end if;

  select * into v_run from public.payroll_runs where id = v_payslip.run_id for update;
  if v_run.status not in ('finalized', 'paid') then
    raise exception 'Cannot mark payslip paid while payroll run is %', v_run.status
      using errcode = 'P0001';
  end if;

  v_paid_on := coalesce(p_paid_on, public.business_date_of());

  perform set_config('app.in_payroll_lifecycle', '1', true);
  begin
    update public.payslips
    set paid_on = v_paid_on
    where id = p_payslip_id
    returning * into v_payslip;

    if not exists (
      select 1 from public.payslips p
      where p.run_id = v_run.id and p.paid_on is null
    ) then
      update public.payroll_runs
      set status = 'paid'
      where id = v_run.id
      returning * into v_run;
    end if;
  exception when others then
    perform set_config('app.in_payroll_lifecycle', '0', true);
    raise;
  end;
  perform set_config('app.in_payroll_lifecycle', '0', true);

  return to_jsonb(v_payslip) || jsonb_build_object('run_status', v_run.status);
end
$$;

-- SECURITY DEFINER: super_admin only; writes audit_log entry with reason
create or replace function public.reopen_payroll_run(
  p_run_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid      uuid;
  v_role     public.user_role;
  v_old_run  public.payroll_runs;
  v_new_run  public.payroll_runs;
  v_reason   text;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role <> 'super_admin' then
    raise exception 'Only super_admin can reopen payroll runs' using errcode = '42501';
  end if;

  if p_reason is not null and trim(p_reason) = '' then
    raise exception 'Reopen reason cannot be blank' using errcode = '22023';
  end if;
  v_reason := coalesce(nullif(trim(p_reason), ''), 'Reopened by super_admin');

  select * into v_old_run from public.payroll_runs where id = p_run_id for update;
  if not found then
    raise exception 'Payroll run % not found', p_run_id using errcode = 'P0001';
  end if;

  if v_old_run.status = 'draft' then
    raise exception 'Payroll run % is already draft', p_run_id using errcode = 'P0001';
  end if;

  perform set_config('app.in_payroll_lifecycle', '1', true);
  begin
    delete from public.advance_recoveries ar
    using public.payslips p
    where ar.payslip_id = p.id
      and p.run_id = p_run_id;

    update public.payslips
    set paid_on = null
    where run_id = p_run_id;

    update public.payroll_runs
    set status       = 'draft',
        finalized_at = null
    where id = p_run_id
    returning * into v_new_run;
  exception when others then
    perform set_config('app.in_payroll_lifecycle', '0', true);
    raise;
  end;
  perform set_config('app.in_payroll_lifecycle', '0', true);

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    'payroll_runs',
    p_run_id::text,
    'REOPEN_PAYROLL_RUN',
    to_jsonb(v_old_run),
    to_jsonb(v_new_run) || jsonb_build_object('reason', v_reason),
    v_uid
  );

  return to_jsonb(v_new_run) || jsonb_build_object('reason', v_reason);
end
$$;
