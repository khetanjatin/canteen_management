-- 26: Extend get_operational_thresholds() with attendance settings and add get_my_payslips() for linked staff

create or replace function public.get_operational_thresholds()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role public.user_role;
begin
  v_role := public.app_role();
  if v_role is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'timezone', coalesce(public.setting_text('timezone', 'Asia/Kolkata'), 'Asia/Kolkata'),
    'business_day_cutoff_hours', coalesce(public.setting_text('business_day_cutoff_hours', '2')::int, 2),
    'history_default_days', coalesce(public.setting_text('history_default_days', '30')::int, 30),
    'low_stock_threshold', coalesce(public.setting_text('low_stock_threshold', '20')::numeric, 20),
    'critical_stock_threshold', coalesce(public.setting_text('critical_stock_threshold', '5')::numeric, 5),
    'payment_tolerance', coalesce(public.setting_text('payment_tolerance', '0.01')::numeric, 0.01),
    'attendance_edit_window_days', coalesce(public.setting_text('attendance_edit_window_days', '2')::int, 2),
    'late_grace_minutes', coalesce(public.setting_text('late_grace_minutes', '10')::int, 10)
  );
end
$$;

-- Self-service payslips reader for app users linked to a staff record (staff.user_id = public.app_uid()).
-- Exposes only finalized/paid payslips belonging to the caller along with run month, status, canteen name, and itemized lines.
create or replace function public.get_my_payslips()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
begin
  v_uid := public.app_uid();
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        to_jsonb(p) || jsonb_build_object(
          'month', to_char(pr.month, 'YYYY-MM-01'),
          'run_status', pr.status,
          'canteen_name', c.name,
          'staff_name', s.name,
          'employee_code', s.employee_code,
          'lines', coalesce(
            (
              select jsonb_agg(to_jsonb(pl) order by pl.kind, pl.label)
              from public.payslip_lines pl
              where pl.payslip_id = p.id
            ),
            '[]'::jsonb
          )
        )
        order by pr.month desc, p.id
      )
      from public.payslips p
      join public.payroll_runs pr on pr.id = p.run_id
      join public.staff s on s.id = p.staff_id
      join public.canteens c on c.id = p.canteen_id
      where s.user_id = v_uid
        and pr.status in ('finalized', 'paid')
    ),
    '[]'::jsonb
  );
end
$$;

revoke all on function public.get_my_payslips() from public;
grant execute on function public.get_my_payslips() to app_authenticated;
