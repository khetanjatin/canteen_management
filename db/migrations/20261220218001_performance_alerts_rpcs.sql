-- 24: Alerts lifecycle columns (snooze/resolution), Alert Rules configuration RPC,
--     and on-demand SQL alert evaluation matching apps/worker/src/jobs/alerts.ts

alter table public.alerts
  add column if not exists snoozed_until   timestamptz,
  add column if not exists resolved_by     uuid references public.profiles(id),
  add column if not exists resolution_note text;

create index if not exists idx_alerts_resolved_snooze_created
  on public.alerts (resolved_at, snoozed_until, created_at desc);

create index if not exists idx_alerts_resolved_by
  on public.alerts (resolved_by);

-- 1. Resolve an alert (admin / super_admin)
create or replace function public.resolve_alert(
  p_alert_id uuid,
  p_note     text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_row  public.alerts;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can resolve alerts' using errcode = '42501';
  end if;

  update public.alerts
  set resolved_at     = coalesce(resolved_at, now()),
      resolved_by     = coalesce(resolved_by, v_uid),
      resolution_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), resolution_note),
      snoozed_until   = null
  where id = p_alert_id
  returning * into v_row;

  if not found then
    raise exception 'Alert % not found', p_alert_id using errcode = 'P0001';
  end if;

  return to_jsonb(v_row);
end
$$;

-- 2. Reopen a resolved or snoozed alert (admin / super_admin)
create or replace function public.reopen_alert(
  p_alert_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_row  public.alerts;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can reopen alerts' using errcode = '42501';
  end if;

  update public.alerts
  set resolved_at     = null,
      resolved_by     = null,
      resolution_note = null,
      snoozed_until   = null
  where id = p_alert_id
  returning * into v_row;

  if not found then
    raise exception 'Alert % not found', p_alert_id using errcode = 'P0001';
  end if;

  return to_jsonb(v_row);
end
$$;

-- 3. Snooze an unresolved alert for N hours (keeps resolved_at NULL so worker dedupe stays intact)
create or replace function public.snooze_alert(
  p_alert_id     uuid,
  p_snooze_hours int default 24
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_row  public.alerts;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can snooze alerts' using errcode = '42501';
  end if;

  if p_snooze_hours is null or p_snooze_hours < 1 or p_snooze_hours > 720 then
    raise exception 'p_snooze_hours must be between 1 and 720 hours' using errcode = '22023';
  end if;

  select * into v_row from public.alerts where id = p_alert_id for update;
  if not found then
    raise exception 'Alert % not found', p_alert_id using errcode = 'P0001';
  end if;

  if v_row.resolved_at is not null then
    raise exception 'Cannot snooze an already resolved alert; reopen it first'
      using errcode = 'P0001';
  end if;

  update public.alerts
  set snoozed_until = now() + make_interval(hours => p_snooze_hours)
  where id = p_alert_id
  returning * into v_row;

  return to_jsonb(v_row);
end
$$;

-- 4. Configure alert_rules thresholds and email notifications (super_admin only, audited)
create or replace function public.upsert_alert_rule(
  p_key          text,
  p_enabled      boolean,
  p_config       jsonb,
  p_notify_email boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_role public.user_role;
  v_key  text;
  v_old  public.alert_rules;
  v_new  public.alert_rules;
  v_cfg  jsonb;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role <> 'super_admin' then
    raise exception 'Only super_admin can configure alert rules' using errcode = '42501';
  end if;

  v_key := trim(coalesce(p_key, ''));
  if v_key not in ('late_count_month', 'absent_streak', 'overtime_spike', 'advance_ratio') then
    raise exception 'Unsupported alert rule key: %', v_key using errcode = '22023';
  end if;

  if p_config is null or jsonb_typeof(p_config) <> 'object' then
    raise exception 'p_config must be a JSON object' using errcode = '22023';
  end if;

  if v_key = 'late_count_month' then
    if (p_config->>'max_late') is null or (p_config->>'max_late')::int < 1 then
      raise exception 'max_late must be >= 1' using errcode = '22023';
    end if;
    v_cfg := jsonb_build_object('max_late', (p_config->>'max_late')::int);
  elsif v_key = 'absent_streak' then
    if (p_config->>'min_streak') is null or (p_config->>'min_streak')::int < 1 then
      raise exception 'min_streak must be >= 1' using errcode = '22023';
    end if;
    v_cfg := jsonb_build_object('min_streak', (p_config->>'min_streak')::int);
  elsif v_key = 'overtime_spike' then
    if (p_config->>'max_overtime_minutes') is null or (p_config->>'max_overtime_minutes')::int < 0 then
      raise exception 'max_overtime_minutes must be >= 0' using errcode = '22023';
    end if;
    v_cfg := jsonb_build_object('max_overtime_minutes', (p_config->>'max_overtime_minutes')::int);
  else
    if (p_config->>'max_ratio') is null or (p_config->>'max_ratio')::numeric <= 0 then
      raise exception 'max_ratio must be > 0' using errcode = '22023';
    end if;
    v_cfg := jsonb_build_object('max_ratio', round((p_config->>'max_ratio')::numeric, 3));
  end if;

  select * into v_old from public.alert_rules where key = v_key for update;

  insert into public.alert_rules (key, enabled, config, notify_email)
  values (v_key, coalesce(p_enabled, true), v_cfg, coalesce(p_notify_email, false))
  on conflict (key) do update set
    enabled      = excluded.enabled,
    config       = excluded.config,
    notify_email = excluded.notify_email
  returning * into v_new;

  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor)
  values (
    'alert_rules',
    v_key,
    case when v_old.key is null then 'INSERT' else 'UPDATE' end,
    case when v_old.key is null then null else to_jsonb(v_old) end,
    to_jsonb(v_new),
    v_uid
  );

  return to_jsonb(v_new);
end
$$;

-- 5. On-demand alert rule check (mirrors worker evaluateAlertsJob dedupe keys)
create or replace function public.evaluate_alerts_now()
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid;
  v_role          public.user_role;
  v_today         date;
  v_month_start   date;
  v_ym            text;
  v_rule          public.alert_rules;
  v_created_count int := 0;
  v_inserted      int;
  v_eval_count    int := 0;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();

  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can evaluate alerts' using errcode = '42501';
  end if;

  v_today := public.business_date_of();
  v_month_start := date_trunc('month', v_today)::date;
  v_ym := to_char(v_today, 'YYYY-MM');

  for v_rule in
    select * from public.alert_rules where enabled = true order by key
  loop
    v_eval_count := v_eval_count + 1;

    if v_rule.key = 'late_count_month' then
      insert into public.alerts (rule_key, staff_id, canteen_id, severity, message, dedupe_key)
      select
        v_rule.key,
        s.id,
        s.canteen_id,
        'warning',
        format('%s has %s late check-ins in %s (threshold %s).',
          s.name, sms.late_count, v_ym, coalesce((v_rule.config->>'max_late')::int, 5)),
        format('%s:%s:%s', v_rule.key, s.id, v_ym)
      from public.staff_month_stats sms
      join public.staff s on s.id = sms.staff_id
      where s.is_active = true
        and sms.month = v_month_start
        and sms.late_count >= coalesce((v_rule.config->>'max_late')::int, 5)
      on conflict (dedupe_key) where resolved_at is null and dedupe_key is not null do nothing;

      get diagnostics v_inserted = row_count;
      v_created_count := v_created_count + v_inserted;

    elsif v_rule.key = 'overtime_spike' then
      insert into public.alerts (rule_key, staff_id, canteen_id, severity, message, dedupe_key)
      select
        v_rule.key,
        s.id,
        s.canteen_id,
        'warning',
        format('%s logged %s overtime minutes in %s (threshold %s).',
          s.name, sms.overtime_minutes, v_ym, coalesce((v_rule.config->>'max_overtime_minutes')::int, 1800)),
        format('%s:%s:%s', v_rule.key, s.id, v_ym)
      from public.staff_month_stats sms
      join public.staff s on s.id = sms.staff_id
      where s.is_active = true
        and sms.month = v_month_start
        and sms.overtime_minutes >= coalesce((v_rule.config->>'max_overtime_minutes')::int, 1800)
      on conflict (dedupe_key) where resolved_at is null and dedupe_key is not null do nothing;

      get diagnostics v_inserted = row_count;
      v_created_count := v_created_count + v_inserted;

    elsif v_rule.key = 'absent_streak' then
      with latest_non_absent as (
        select
          a.staff_id,
          max(a.business_date) filter (where a.status <> 'absent') as last_ok_date,
          max(a.business_date) as latest_date
        from public.attendance a
        where a.business_date <= v_today
        group by a.staff_id
      ),
      streaks as (
        select
          l.staff_id,
          l.latest_date,
          count(a.id)::int as streak_days
        from latest_non_absent l
        join public.attendance a
          on a.staff_id = l.staff_id
         and a.business_date <= v_today
         and a.status = 'absent'
         and (l.last_ok_date is null or a.business_date > l.last_ok_date)
        group by l.staff_id, l.latest_date
      )
      insert into public.alerts (rule_key, staff_id, canteen_id, severity, message, dedupe_key)
      select
        v_rule.key,
        s.id,
        s.canteen_id,
        'critical',
        format('%s has an absent streak of %s days through %s.',
          s.name, st.streak_days, st.latest_date),
        format('%s:%s:%s', v_rule.key, s.id, st.latest_date)
      from streaks st
      join public.staff s on s.id = st.staff_id
      where s.is_active = true
        and st.streak_days >= coalesce((v_rule.config->>'min_streak')::int, 3)
      on conflict (dedupe_key) where resolved_at is null and dedupe_key is not null do nothing;

      get diagnostics v_inserted = row_count;
      v_created_count := v_created_count + v_inserted;

    elsif v_rule.key = 'advance_ratio' then
      with adv_outstanding as (
        select
          a.staff_id,
          round(sum(
            greatest(
              0,
              a.amount - coalesce(
                (select sum(ar.amount) from public.advance_recoveries ar where ar.advance_id = a.id),
                0
              )
            )
          ), 2) as outstanding
        from public.advances a
        group by a.staff_id
      ),
      latest_struct as (
        select distinct on (ss.staff_id)
          ss.staff_id,
          ss.base_salary
        from public.salary_structures ss
        order by ss.staff_id, ss.effective_from desc
      )
      insert into public.alerts (rule_key, staff_id, canteen_id, severity, message, dedupe_key)
      select
        v_rule.key,
        s.id,
        s.canteen_id,
        'warning',
        format('%s has outstanding advances of %s (%s%% of base salary).',
          s.name, to_char(ao.outstanding, 'FM999999990.00'),
          round(100.0 * ao.outstanding / ls.base_salary, 0)),
        format('%s:%s:%s', v_rule.key, s.id, v_ym)
      from adv_outstanding ao
      join latest_struct ls on ls.staff_id = ao.staff_id and ls.base_salary > 0
      join public.staff s on s.id = ao.staff_id and s.is_active = true
      where (ao.outstanding / ls.base_salary) >= coalesce((v_rule.config->>'max_ratio')::numeric, 0.5)
      on conflict (dedupe_key) where resolved_at is null and dedupe_key is not null do nothing;

      get diagnostics v_inserted = row_count;
      v_created_count := v_created_count + v_inserted;
    end if;
  end loop;

  return jsonb_build_object(
    'evaluated_rules', v_eval_count,
    'created_alerts', v_created_count
  );
end
$$;
