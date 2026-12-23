-- 20: Operational thresholds reader for admin+ workspace views (without exposing app_settings secrets)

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
    'payment_tolerance', coalesce(public.setting_text('payment_tolerance', '0.01')::numeric, 0.01)
  );
end
$$;
