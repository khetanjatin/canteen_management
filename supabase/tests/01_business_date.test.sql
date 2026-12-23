begin;
select plan(8);

-- 1. Default settings from seed: timezone = 'Asia/Kolkata' (+05:30), business_day_cutoff_hours = 2
select is(
  public.business_date_of('2026-12-20 23:59:59+05:30'::timestamptz),
  '2026-12-20'::date,
  'Asia/Kolkata 23:59:59 belongs to 2026-12-20'
);

select is(
  public.business_date_of('2026-12-21 00:00:00+05:30'::timestamptz),
  '2026-12-20'::date,
  'Asia/Kolkata 00:00:00 (midnight) still belongs to previous day 2026-12-20'
);

select is(
  public.business_date_of('2026-12-21 01:59:59+05:30'::timestamptz),
  '2026-12-20'::date,
  'Asia/Kolkata 01:59:59 (1s before 2h cutoff) still belongs to 2026-12-20'
);

select is(
  public.business_date_of('2026-12-21 02:00:00+05:30'::timestamptz),
  '2026-12-21'::date,
  'Asia/Kolkata 02:00:00 (at 2h cutoff) switches to 2026-12-21'
);

-- 2. Alternate settings: timezone = 'America/New_York' (-05:00 in Jan), business_day_cutoff_hours = 4
update public.app_settings set value = '"America/New_York"'::jsonb where key = 'timezone';
update public.app_settings set value = '4'::jsonb where key = 'business_day_cutoff_hours';

select is(
  public.business_date_of('2026-01-15 23:59:59-05:00'::timestamptz),
  '2026-01-15'::date,
  'America/New_York 23:59:59 belongs to 2026-01-15'
);

select is(
  public.business_date_of('2026-01-16 00:00:00-05:00'::timestamptz),
  '2026-01-15'::date,
  'America/New_York 00:00:00 (midnight) belongs to 2026-01-15'
);

select is(
  public.business_date_of('2026-01-16 03:59:59-05:00'::timestamptz),
  '2026-01-15'::date,
  'America/New_York 03:59:59 (1s before 4h cutoff) belongs to 2026-01-15'
);

select is(
  public.business_date_of('2026-01-16 04:00:00-05:00'::timestamptz),
  '2026-01-16'::date,
  'America/New_York 04:00:00 (at 4h cutoff) switches to 2026-01-16'
);

select * from finish();
rollback;
