-- 10: Performance analytics views (invoker-scoped so RLS on underlying tables applies)
create or replace view public.staff_month_stats
with (security_invoker = true)
as
select
  a.staff_id,
  date_trunc('month', a.business_date)::date                           as month,
  count(*) filter (where a.status = 'present')                         as present_days,
  count(*) filter (where a.status = 'half_day')                        as half_days,
  count(*) filter (where a.status = 'absent')                          as absent_days,
  count(*) filter (where a.status = 'leave')                           as leave_days,
  count(*) filter (where a.late_minutes > 0)                           as late_count,
  coalesce(sum(a.late_minutes), 0)                                     as late_minutes,
  coalesce(sum(a.overtime_minutes), 0)                                 as overtime_minutes,
  round(
    100.0 * count(*) filter (where a.status in ('present', 'half_day'))
    / nullif(count(*) filter (where a.status not in ('week_off', 'holiday')), 0),
    1
  )                                                                    as attendance_pct,
  round(
    100.0 * count(*) filter (where a.status = 'present' and a.late_minutes = 0)
    / nullif(count(*) filter (where a.status = 'present'), 0),
    1
  )                                                                    as punctuality_pct
from public.attendance a
group by a.staff_id, date_trunc('month', a.business_date);

-- Daily sales vs. staff present: basis for sales-per-staffed-day and per-shift rankings
create or replace view public.canteen_day_productivity
with (security_invoker = true)
as
select
  s.canteen_id,
  s.business_date,
  s.total_amount,
  count(a.id) filter (where a.status in ('present', 'half_day')) as staff_present,
  round(
    s.total_amount / nullif(count(a.id) filter (where a.status in ('present', 'half_day')), 0),
    2
  )                                                                as sales_per_staff
from public.sales s
left join public.attendance a
  on a.canteen_id = s.canteen_id
  and a.business_date = s.business_date
group by s.canteen_id, s.business_date, s.total_amount;
