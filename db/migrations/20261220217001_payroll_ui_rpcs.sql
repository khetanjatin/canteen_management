-- 23: Transactional RPCs for Payroll UI (Salary Structures, Statutory Rules, Advances,
--     Draft Payslip Lines, Run Details & Warnings, Bulk Mark Paid, and Payslip Detail)

-- 1. Salary structures CRUD (admin & super_admin via RLS)
create or replace function public.upsert_salary_structure(
  p_staff_id           uuid,
  p_effective_from     date,
  p_base_salary        numeric,
  p_overtime_rate_hour numeric default 0,
  p_pf_applicable      boolean default false,
  p_esi_applicable     boolean default false,
  p_day_basis          text default 'calendar',
  p_fixed_days         int default null,
  p_id                 uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid        uuid;
  v_role       public.user_role;
  v_fixed_days int;
  v_row        public.salary_structures;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can manage salary structures' using errcode = '42501';
  end if;

  if p_staff_id is null or p_effective_from is null then
    raise exception 'staff_id and effective_from are required' using errcode = '22023';
  end if;

  if p_base_salary is null or p_base_salary < 0 then
    raise exception 'base_salary must be zero or positive' using errcode = '22023';
  end if;

  if p_overtime_rate_hour is null or p_overtime_rate_hour < 0 then
    raise exception 'overtime_rate_hour must be zero or positive' using errcode = '22023';
  end if;

  if p_day_basis not in ('calendar', 'fixed') then
    raise exception 'day_basis must be calendar or fixed' using errcode = '22023';
  end if;

  if p_day_basis = 'fixed' then
    if p_fixed_days is null or p_fixed_days < 1 or p_fixed_days > 31 then
      raise exception 'fixed_days must be between 1 and 31 when day_basis is fixed' using errcode = '22023';
    end if;
    v_fixed_days := p_fixed_days;
  else
    v_fixed_days := null;
  end if;

  if not exists (select 1 from public.staff where id = p_staff_id) then
    raise exception 'Staff member % not found', p_staff_id using errcode = 'P0001';
  end if;

  if p_id is not null then
    update public.salary_structures
    set staff_id           = p_staff_id,
        effective_from     = p_effective_from,
        base_salary        = round(p_base_salary, 2),
        overtime_rate_hour = round(p_overtime_rate_hour, 2),
        pf_applicable      = coalesce(p_pf_applicable, false),
        esi_applicable     = coalesce(p_esi_applicable, false),
        day_basis          = p_day_basis,
        fixed_days         = v_fixed_days
    where id = p_id
    returning * into v_row;

    if not found then
      raise exception 'Salary structure % not found', p_id using errcode = 'P0001';
    end if;
  else
    insert into public.salary_structures (
      staff_id, effective_from, base_salary, overtime_rate_hour,
      pf_applicable, esi_applicable, day_basis, fixed_days
    )
    values (
      p_staff_id, p_effective_from, round(p_base_salary, 2), round(p_overtime_rate_hour, 2),
      coalesce(p_pf_applicable, false), coalesce(p_esi_applicable, false), p_day_basis, v_fixed_days
    )
    on conflict (staff_id, effective_from) do update set
      base_salary        = excluded.base_salary,
      overtime_rate_hour = excluded.overtime_rate_hour,
      pf_applicable      = excluded.pf_applicable,
      esi_applicable     = excluded.esi_applicable,
      day_basis          = excluded.day_basis,
      fixed_days         = excluded.fixed_days
    returning * into v_row;
  end if;

  return to_jsonb(v_row);
end
$$;

create or replace function public.delete_salary_structure(
  p_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_row  public.salary_structures;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can delete salary structures' using errcode = '42501';
  end if;

  select * into v_row from public.salary_structures where id = p_id for update;
  if not found then
    raise exception 'Salary structure % not found', p_id using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.payslips p
    join public.payroll_runs pr on pr.id = p.run_id
    where pr.status in ('finalized', 'paid')
      and p.structure_snapshot->'salary_structure'->>'id' = p_id::text
  ) then
    raise exception 'Cannot delete salary structure referenced by finalized or paid payslips'
      using errcode = 'P0001';
  end if;

  delete from public.salary_structures where id = p_id;
  return jsonb_build_object('deleted', true, 'id', p_id);
end
$$;

-- 2. Statutory rules editor (super_admin only, audited)
create or replace function public.upsert_statutory_rule(
  p_code           text,
  p_employee_rate  numeric,
  p_employer_rate  numeric,
  p_wage_ceiling   numeric default null,
  p_effective_from date default '2026-01-01',
  p_id             uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_role    public.user_role;
  v_code    text;
  v_ceiling numeric(12, 2);
  v_old     public.statutory_rules;
  v_row     public.statutory_rules;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role <> 'super_admin' then
    raise exception 'Only super_admin can modify statutory rules' using errcode = '42501';
  end if;

  v_code := upper(trim(coalesce(p_code, '')));
  if v_code = '' then
    raise exception 'Statutory rule code is required' using errcode = '22023';
  end if;

  if p_employee_rate is null or p_employee_rate < 0 or p_employee_rate > 100 then
    raise exception 'employee_rate must be between 0 and 100' using errcode = '22023';
  end if;

  if p_employer_rate is null or p_employer_rate < 0 or p_employer_rate > 100 then
    raise exception 'employer_rate must be between 0 and 100' using errcode = '22023';
  end if;

  if p_wage_ceiling is not null and p_wage_ceiling < 0 then
    raise exception 'wage_ceiling must be zero or positive when set' using errcode = '22023';
  end if;

  if p_effective_from is null then
    raise exception 'effective_from is required' using errcode = '22023';
  end if;

  v_ceiling := case when p_wage_ceiling is null then null else round(p_wage_ceiling, 2) end;

  if p_id is not null then
    select * into v_old from public.statutory_rules where id = p_id for update;
    if not found then
      raise exception 'Statutory rule % not found', p_id using errcode = 'P0001';
    end if;

    update public.statutory_rules
    set code           = v_code,
        employee_rate  = round(p_employee_rate, 3),
        employer_rate  = round(p_employer_rate, 3),
        wage_ceiling   = v_ceiling,
        effective_from = p_effective_from
    where id = p_id
    returning * into v_row;
  else
    select * into v_old
    from public.statutory_rules
    where code = v_code and effective_from = p_effective_from
    for update;

    insert into public.statutory_rules (
      code, employee_rate, employer_rate, wage_ceiling, effective_from
    )
    values (
      v_code, round(p_employee_rate, 3), round(p_employer_rate, 3), v_ceiling, p_effective_from
    )
    on conflict (code, effective_from) do update set
      employee_rate = excluded.employee_rate,
      employer_rate = excluded.employer_rate,
      wage_ceiling  = excluded.wage_ceiling
    returning * into v_row;
  end if;

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    'statutory_rules',
    v_row.id::text,
    case when v_old.id is null then 'INSERT' else 'UPDATE' end,
    case when v_old.id is null then null else to_jsonb(v_old) end,
    to_jsonb(v_row),
    v_uid
  );

  return to_jsonb(v_row);
end
$$;

-- 3. Advances creation & SQL-computed outstanding balances + recovery schedules
create or replace function public.create_advance(
  p_staff_id           uuid,
  p_amount             numeric,
  p_given_on           date,
  p_recovery_per_month numeric,
  p_note               text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_row  public.advances;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can create staff advances' using errcode = '42501';
  end if;

  if p_staff_id is null or not exists (select 1 from public.staff where id = p_staff_id) then
    raise exception 'Staff member not found' using errcode = 'P0001';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Advance amount must be positive' using errcode = '22023';
  end if;

  if p_recovery_per_month is null or p_recovery_per_month <= 0 then
    raise exception 'Monthly recovery amount must be positive' using errcode = '22023';
  end if;

  if p_given_on is null then
    raise exception 'given_on date is required' using errcode = '22023';
  end if;

  insert into public.advances (
    staff_id, amount, given_on, recovery_per_month, note, created_by
  )
  values (
    p_staff_id,
    round(p_amount, 2),
    p_given_on,
    round(p_recovery_per_month, 2),
    nullif(trim(coalesce(p_note, '')), ''),
    v_uid
  )
  returning * into v_row;

  return to_jsonb(v_row);
end
$$;

create or replace function public.get_advances_overview(
  p_canteen_id uuid default null,
  p_staff_id   uuid default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role            public.user_role;
  v_adv             record;
  v_recovered       numeric(12, 2);
  v_outstanding     numeric(12, 2);
  v_remaining_inst  int;
  v_last_rec_month  date;
  v_next_month      date;
  v_recoveries      jsonb;
  v_schedule        jsonb;
  v_items           jsonb := '[]'::jsonb;
  v_total_given     numeric(12, 2) := 0;
  v_total_recovered numeric(12, 2) := 0;
  v_total_out       numeric(12, 2) := 0;
  v_count           int := 0;
  v_active_count    int := 0;
begin
  v_role := public.app_role();
  if v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can view advances overview' using errcode = '42501';
  end if;

  for v_adv in
    select
      a.*,
      s.employee_code,
      s.name as staff_name,
      s.designation,
      s.canteen_id,
      c.name as canteen_name
    from public.advances a
    join public.staff s on s.id = a.staff_id
    join public.canteens c on c.id = s.canteen_id
    where (p_canteen_id is null or s.canteen_id = p_canteen_id)
      and (p_staff_id is null or a.staff_id = p_staff_id)
    order by a.given_on desc, s.employee_code asc, a.id desc
  loop
    select
      round(coalesce(sum(ar.amount), 0), 2),
      max(pr.month),
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'payslip_id', ar.payslip_id,
            'run_id', pr.id,
            'month', pr.month,
            'run_status', pr.status,
            'amount', ar.amount,
            'paid_on', p.paid_on
          )
          order by pr.month asc, ar.payslip_id asc
        ),
        '[]'::jsonb
      )
    into v_recovered, v_last_rec_month, v_recoveries
    from public.advance_recoveries ar
    join public.payslips p on p.id = ar.payslip_id
    join public.payroll_runs pr on pr.id = p.run_id
    where ar.advance_id = v_adv.id;

    v_outstanding := round(greatest(0, v_adv.amount - v_recovered), 2);
    if v_outstanding > 0 then
      v_remaining_inst := ceil(v_outstanding / v_adv.recovery_per_month)::int;
      v_active_count := v_active_count + 1;
      v_next_month := case
        when v_last_rec_month is not null then (v_last_rec_month + interval '1 month')::date
        else date_trunc('month', v_adv.given_on)::date
      end;

      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'installment_no', g.idx,
            'month', (v_next_month + ((g.idx - 1) * interval '1 month'))::date,
            'scheduled_amount', round(
              least(v_adv.recovery_per_month, greatest(0, v_outstanding - (g.idx - 1) * v_adv.recovery_per_month)),
              2
            ),
            'balance_after', round(
              greatest(0, v_outstanding - g.idx * v_adv.recovery_per_month),
              2
            )
          )
          order by g.idx asc
        ),
        '[]'::jsonb
      )
      into v_schedule
      from generate_series(1, least(v_remaining_inst, 60)) as g(idx);
    else
      v_remaining_inst := 0;
      v_schedule := '[]'::jsonb;
    end if;

    v_count := v_count + 1;
    v_total_given := round(v_total_given + v_adv.amount, 2);
    v_total_recovered := round(v_total_recovered + v_recovered, 2);
    v_total_out := round(v_total_out + v_outstanding, 2);

    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'id', v_adv.id,
        'staff_id', v_adv.staff_id,
        'employee_code', v_adv.employee_code,
        'staff_name', v_adv.staff_name,
        'designation', v_adv.designation,
        'canteen_id', v_adv.canteen_id,
        'canteen_name', v_adv.canteen_name,
        'amount', v_adv.amount,
        'given_on', v_adv.given_on,
        'recovery_per_month', v_adv.recovery_per_month,
        'note', v_adv.note,
        'recovered_amount', v_recovered,
        'outstanding_amount', v_outstanding,
        'remaining_installments', v_remaining_inst,
        'recoveries', v_recoveries,
        'schedule', v_schedule
      )
    );
  end loop;

  return jsonb_build_object(
    'summary', jsonb_build_object(
      'count', v_count,
      'active_count', v_active_count,
      'total_given', v_total_given,
      'total_recovered', v_total_recovered,
      'total_outstanding', v_total_out
    ),
    'advances', v_items
  );
end
$$;

-- 4. Payroll run detail inspection (SQL totals, warnings, lines, canteen breakdown)
create or replace function public.get_payroll_run_details(
  p_run_id uuid
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role           public.user_role;
  v_run            public.payroll_runs;
  v_canteen_name   text;
  v_mode           text;
  v_month_start    date;
  v_month_end      date;
  v_warnings       jsonb := '[]'::jsonb;
  v_payslips       jsonb := '[]'::jsonb;
  v_canteen_totals jsonb := '[]'::jsonb;
  v_summary        jsonb;
  v_rec            record;
begin
  v_role := public.app_role();
  if v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can view payroll run details' using errcode = '42501';
  end if;

  select * into v_run from public.payroll_runs where id = p_run_id;
  if not found then
    raise exception 'Payroll run % not found', p_run_id using errcode = 'P0001';
  end if;

  if v_run.canteen_id is not null then
    select name into v_canteen_name from public.canteens where id = v_run.canteen_id;
  else
    v_canteen_name := 'All Canteens';
  end if;

  v_mode := public.setting_text('payroll_unmarked_attendance_mode', 'block');
  v_month_start := v_run.month;
  v_month_end := (date_trunc('month', v_run.month) + interval '1 month - 1 day')::date;

  for v_rec in
    select
      p.*,
      s.employee_code,
      s.name as staff_name,
      s.designation,
      c.name as canteen_name,
      greatest(v_month_start, s.joined_on) as active_start,
      least(v_month_end, coalesce(s.left_on, v_month_end)) as active_end
    from public.payslips p
    join public.staff s on s.id = p.staff_id
    join public.canteens c on c.id = p.canteen_id
    where p.run_id = p_run_id
    order by c.name asc, s.employee_code asc
  loop
    declare
      v_expected   int := greatest(0, (v_rec.active_end - v_rec.active_start) + 1);
      v_marked     int;
      v_missing    int;
      v_lines      jsonb;
      v_recoveries jsonb;
    begin
      select count(*) into v_marked
      from public.attendance a
      where a.staff_id = v_rec.staff_id
        and a.business_date between v_rec.active_start and v_rec.active_end;

      v_missing := greatest(0, v_expected - v_marked);

      if v_missing > 0 then
        v_warnings := v_warnings || jsonb_build_array(
          jsonb_build_object(
            'staff_id', v_rec.staff_id,
            'employee_code', v_rec.employee_code,
            'name', v_rec.staff_name,
            'canteen_name', v_rec.canteen_name,
            'expected_days', v_expected,
            'marked_days', v_marked,
            'missing_days', v_missing
          )
        );
      end if;

      select coalesce(
        jsonb_agg(to_jsonb(pl) order by pl.kind asc, pl.label asc, pl.id asc),
        '[]'::jsonb
      )
      into v_lines
      from public.payslip_lines pl
      where pl.payslip_id = v_rec.id;

      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'advance_id', ar.advance_id,
            'given_on', a.given_on,
            'original_amount', a.amount,
            'recovered_here', ar.amount,
            'note', a.note
          )
          order by a.given_on asc, ar.advance_id asc
        ),
        '[]'::jsonb
      )
      into v_recoveries
      from public.advance_recoveries ar
      join public.advances a on a.id = ar.advance_id
      where ar.payslip_id = v_rec.id;

      v_payslips := v_payslips || jsonb_build_array(
        to_jsonb(v_rec)
        - 'active_start'
        - 'active_end'
        || jsonb_build_object(
          'expected_days', v_expected,
          'marked_days', v_marked,
          'missing_days', v_missing,
          'lines', v_lines,
          'advance_recoveries', v_recoveries
        )
      );
    end;
  end loop;

  select jsonb_build_object(
    'payslip_count', count(*),
    'paid_count', count(*) filter (where p.paid_on is not null),
    'unpaid_count', count(*) filter (where p.paid_on is null),
    'warnings_count', jsonb_array_length(v_warnings),
    'total_base_pay', round(coalesce(sum(p.base_pay), 0), 2),
    'total_overtime_pay', round(coalesce(sum(p.overtime_pay), 0), 2),
    'total_bonus', round(coalesce(sum(p.bonus), 0), 2),
    'total_gross_pay', round(coalesce(sum(p.gross_pay), 0), 2),
    'total_pf_employee', round(coalesce(sum(p.pf_employee), 0), 2),
    'total_esi_employee', round(coalesce(sum(p.esi_employee), 0), 2),
    'total_pf_employer', round(coalesce(sum(p.pf_employer), 0), 2),
    'total_esi_employer', round(coalesce(sum(p.esi_employer), 0), 2),
    'total_advance_recovery', round(coalesce(sum(p.advance_recovery), 0), 2),
    'total_other_deductions', round(coalesce(sum(p.other_deductions), 0), 2),
    'total_deductions', round(coalesce(sum(p.total_deductions), 0), 2),
    'total_net_pay', round(coalesce(sum(p.net_pay), 0), 2)
  )
  into v_summary
  from public.payslips p
  where p.run_id = p_run_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'canteen_id', sub.canteen_id,
        'canteen_name', sub.canteen_name,
        'staff_count', sub.staff_count,
        'total_gross_pay', sub.total_gross_pay,
        'total_deductions', sub.total_deductions,
        'total_net_pay', sub.total_net_pay,
        'total_pf_employer', sub.total_pf_employer,
        'total_esi_employer', sub.total_esi_employer,
        'total_employer_statutory', sub.total_employer_statutory
      )
      order by sub.canteen_name asc
    ),
    '[]'::jsonb
  )
  into v_canteen_totals
  from (
    select
      p.canteen_id,
      c.name as canteen_name,
      count(*) as staff_count,
      round(coalesce(sum(p.gross_pay), 0), 2) as total_gross_pay,
      round(coalesce(sum(p.total_deductions), 0), 2) as total_deductions,
      round(coalesce(sum(p.net_pay), 0), 2) as total_net_pay,
      round(coalesce(sum(p.pf_employer), 0), 2) as total_pf_employer,
      round(coalesce(sum(p.esi_employer), 0), 2) as total_esi_employer,
      round(coalesce(sum(p.pf_employer + p.esi_employer), 0), 2) as total_employer_statutory
    from public.payslips p
    join public.canteens c on c.id = p.canteen_id
    where p.run_id = p_run_id
    group by p.canteen_id, c.name
  ) sub;

  return jsonb_build_object(
    'run', to_jsonb(v_run) || jsonb_build_object('canteen_name', coalesce(v_canteen_name, 'All Canteens')),
    'attendance_mode', v_mode,
    'warnings', v_warnings,
    'summary', v_summary,
    'canteen_totals', v_canteen_totals,
    'payslips', v_payslips
  );
end
$$;

-- 5. Draft payslip line CRUD (recalculates draft run via generate_payroll_run so ESI/gross/net stay exact)
create or replace function public.save_payslip_line(
  p_payslip_id uuid,
  p_kind       public.line_kind,
  p_label      text,
  p_amount     numeric,
  p_line_id    uuid default null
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
  v_label   text;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can edit payslip lines' using errcode = '42501';
  end if;

  select * into v_payslip from public.payslips where id = p_payslip_id for update;
  if not found then
    raise exception 'Payslip % not found', p_payslip_id using errcode = 'P0001';
  end if;

  select * into v_run from public.payroll_runs where id = v_payslip.run_id for update;
  if v_run.status <> 'draft' then
    raise exception 'Cannot edit payslip lines once payroll run is %', v_run.status
      using errcode = 'P0001';
  end if;

  v_label := trim(coalesce(p_label, ''));
  if v_label = '' then
    raise exception 'Line label is required' using errcode = '22023';
  end if;

  if p_amount is null or p_amount < 0 then
    raise exception 'Line amount must be zero or positive' using errcode = '22023';
  end if;

  if p_line_id is not null then
    update public.payslip_lines
    set kind   = p_kind,
        label  = v_label,
        amount = round(p_amount, 2)
    where id = p_line_id
      and payslip_id = p_payslip_id;

    if not found then
      raise exception 'Payslip line % not found on payslip', p_line_id using errcode = 'P0001';
    end if;
  else
    insert into public.payslip_lines (payslip_id, kind, label, amount)
    values (p_payslip_id, p_kind, v_label, round(p_amount, 2));
  end if;

  perform public.generate_payroll_run(v_run.month, v_run.canteen_id);
  return public.get_payroll_run_details(v_run.id);
end
$$;

create or replace function public.delete_payslip_line(
  p_line_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_role    public.user_role;
  v_line    public.payslip_lines;
  v_payslip public.payslips;
  v_run     public.payroll_runs;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can delete payslip lines' using errcode = '42501';
  end if;

  select * into v_line from public.payslip_lines where id = p_line_id for update;
  if not found then
    raise exception 'Payslip line % not found', p_line_id using errcode = 'P0001';
  end if;

  select * into v_payslip from public.payslips where id = v_line.payslip_id for update;
  select * into v_run from public.payroll_runs where id = v_payslip.run_id for update;

  if v_run.status <> 'draft' then
    raise exception 'Cannot delete payslip lines once payroll run is %', v_run.status
      using errcode = 'P0001';
  end if;

  delete from public.payslip_lines where id = p_line_id;

  perform public.generate_payroll_run(v_run.month, v_run.canteen_id);
  return public.get_payroll_run_details(v_run.id);
end
$$;

-- 6. Mark all unpaid payslips in a finalized run as paid
create or replace function public.mark_run_all_paid(
  p_run_id  uuid,
  p_paid_on date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_role    public.user_role;
  v_run     public.payroll_runs;
  v_paid_on date;
  v_pid     uuid;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can mark payroll runs paid' using errcode = '42501';
  end if;

  select * into v_run from public.payroll_runs where id = p_run_id for update;
  if not found then
    raise exception 'Payroll run % not found', p_run_id using errcode = 'P0001';
  end if;

  if v_run.status not in ('finalized', 'paid') then
    raise exception 'Payroll run must be finalized before marking paid (current: %)', v_run.status
      using errcode = 'P0001';
  end if;

  v_paid_on := coalesce(p_paid_on, public.business_date_of());

  for v_pid in
    select id from public.payslips where run_id = p_run_id and paid_on is null order by id
  loop
    perform public.mark_payslip_paid(v_pid, v_paid_on);
  end loop;

  return public.get_payroll_run_details(p_run_id);
end
$$;

-- 7. Single payslip detail (for drawer view + server-rendered PDF download)
create or replace function public.get_payslip_detail(
  p_payslip_id uuid
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid          uuid;
  v_role         public.user_role;
  v_payslip      public.payslips;
  v_run          public.payroll_runs;
  v_staff        public.staff;
  v_canteen      public.canteens;
  v_lines        jsonb;
  v_recoveries   jsonb;
  v_att_summary  jsonb;
  v_month_start  date;
  v_month_end    date;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  select * into v_payslip from public.payslips where id = p_payslip_id;
  if not found then
    raise exception 'Payslip % not found', p_payslip_id using errcode = 'P0001';
  end if;

  if v_uid is null or (v_role not in ('admin', 'super_admin') and not public.is_own_staff(v_payslip.staff_id)) then
    raise exception 'Access denied to payslip %', p_payslip_id using errcode = '42501';
  end if;

  select * into v_run from public.payroll_runs where id = v_payslip.run_id;
  select * into v_staff from public.staff where id = v_payslip.staff_id;
  select * into v_canteen from public.canteens where id = v_payslip.canteen_id;

  select coalesce(
    jsonb_agg(to_jsonb(pl) order by pl.kind asc, pl.label asc, pl.id asc),
    '[]'::jsonb
  )
  into v_lines
  from public.payslip_lines pl
  where pl.payslip_id = v_payslip.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'advance_id', ar.advance_id,
        'given_on', a.given_on,
        'original_amount', a.amount,
        'recovered_here', ar.amount,
        'note', a.note
      )
      order by a.given_on asc, ar.advance_id asc
    ),
    '[]'::jsonb
  )
  into v_recoveries
  from public.advance_recoveries ar
  join public.advances a on a.id = ar.advance_id
  where ar.payslip_id = v_payslip.id;

  v_month_start := v_run.month;
  v_month_end := (date_trunc('month', v_run.month) + interval '1 month - 1 day')::date;

  select jsonb_build_object(
    'present', coalesce(count(*) filter (where a.status = 'present'), 0),
    'half_day', coalesce(count(*) filter (where a.status = 'half_day'), 0),
    'paid_leave', coalesce(count(*) filter (where a.status = 'leave' and coalesce(lt.is_paid, false) = true), 0),
    'unpaid_leave', coalesce(count(*) filter (where a.status = 'leave' and coalesce(lt.is_paid, false) = false), 0),
    'week_off', coalesce(count(*) filter (where a.status = 'week_off'), 0),
    'holiday', coalesce(count(*) filter (where a.status = 'holiday'), 0),
    'absent', coalesce(count(*) filter (where a.status = 'absent'), 0),
    'overtime_minutes', coalesce(sum(a.overtime_minutes), 0)
  )
  into v_att_summary
  from public.attendance a
  left join public.leave_types lt on lt.id = a.leave_type_id
  where a.staff_id = v_payslip.staff_id
    and a.business_date between v_month_start and v_month_end;

  return jsonb_build_object(
    'payslip', to_jsonb(v_payslip),
    'run', to_jsonb(v_run),
    'staff', to_jsonb(v_staff),
    'canteen', to_jsonb(v_canteen),
    'lines', v_lines,
    'advance_recoveries', v_recoveries,
    'attendance_breakdown', v_att_summary
  );
end
$$;
