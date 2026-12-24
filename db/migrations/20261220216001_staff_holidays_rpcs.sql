-- 22: Holidays calendar table + Staff, Shifts, Leave Allocations & Attendance Admin RPCs

-- 1. Holidays table (global when canteen_id IS NULL, or canteen-scoped)
create table public.holidays (
  id           uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name         text not null,
  canteen_id   uuid references public.canteens(id),
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now()
);

create unique index idx_holidays_global_date
  on public.holidays (holiday_date)
  where canteen_id is null;

create unique index idx_holidays_canteen_date
  on public.holidays (holiday_date, canteen_id)
  where canteen_id is not null;

create index idx_holidays_canteen_id on public.holidays (canteen_id);
create index idx_holidays_created_by on public.holidays (created_by);

alter table public.holidays enable row level security;

create policy holidays_read on public.holidays for select
  using (
    public.app_role() in ('admin', 'super_admin')
    or (public.app_uid() is not null and (canteen_id is null or canteen_id = public.app_canteen()))
  );

create policy holidays_write on public.holidays for all
  using (public.app_role() in ('admin', 'super_admin'))
  with check (public.app_role() in ('admin', 'super_admin'));

-- Ensure attendance audit captures human-friendly staff/canteen context
create or replace function public.get_attendance_audit_history(
  p_canteen_id uuid,
  p_month      date,
  p_staff_id   uuid default null,
  p_limit      int  default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role        public.user_role;
  v_month_start date;
  v_month_end   date;
  v_rows        jsonb;
begin
  v_role := public.app_role();
  if v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can inspect attendance audit history' using errcode = '42501';
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'p_month must be YYYY-MM-01' using errcode = '22023';
  end if;

  v_month_start := p_month;
  v_month_end := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'row_id', a.row_id,
        'action', a.action,
        'business_date', coalesce(a.new_data->>'business_date', a.old_data->>'business_date'),
        'staff_id', coalesce(a.new_data->>'staff_id', a.old_data->>'staff_id'),
        'staff_name', s.name,
        'employee_code', s.employee_code,
        'old_status', a.old_data->>'status',
        'new_status', a.new_data->>'status',
        'old_data', a.old_data,
        'new_data', a.new_data,
        'actor_id', a.actor,
        'actor_name', p.name,
        'actor_username', p.username,
        'at', a.at
      )
      order by a.id desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from (
    select id, row_id, action, old_data, new_data, actor, at
    from public.audit_log
    where table_name = 'attendance'
      and coalesce(new_data->>'canteen_id', old_data->>'canteen_id') = p_canteen_id::text
      and (coalesce(new_data->>'business_date', old_data->>'business_date'))::date
          between v_month_start and v_month_end
      and (
        p_staff_id is null
        or coalesce(new_data->>'staff_id', old_data->>'staff_id') = p_staff_id::text
      )
    order by id desc
    limit greatest(1, least(coalesce(p_limit, 100), 300))
  ) a
  left join public.profiles p on p.id = a.actor
  left join public.staff s
    on s.id = nullif(coalesce(a.new_data->>'staff_id', a.old_data->>'staff_id'), '')::uuid;

  return v_rows;
end
$$;

-- 2. Staff upsert & transfer RPCs (admin & super_admin)
create or replace function public.upsert_staff(
  p_employee_code text,
  p_name          text,
  p_canteen_id    uuid,
  p_joined_on     date,
  p_phone         text default null,
  p_designation   text default null,
  p_shift_id      uuid default null,
  p_user_id       uuid default null,
  p_left_on       date default null,
  p_is_active     boolean default true,
  p_id            uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid;
  v_role  public.user_role;
  v_old   public.staff;
  v_staff public.staff;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();
  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin may manage staff profiles' using errcode = '42501';
  end if;

  if nullif(trim(p_employee_code), '') is null or nullif(trim(p_name), '') is null then
    raise exception 'Employee code and name are required' using errcode = '22023';
  end if;

  if p_left_on is not null and p_left_on < p_joined_on then
    raise exception 'left_on cannot be earlier than joined_on' using errcode = '22023';
  end if;

  if p_user_id is not null then
    if exists (
      select 1 from public.staff s
      where s.user_id = p_user_id
        and (p_id is null or s.id <> p_id)
    ) then
      raise exception 'This app user is already linked to another staff record' using errcode = '23505';
    end if;
  end if;

  if p_id is null then
    insert into public.staff (
      employee_code, name, phone, designation, canteen_id, shift_id, user_id,
      joined_on, left_on, is_active
    )
    values (
      trim(p_employee_code), trim(p_name), nullif(trim(p_phone), ''),
      nullif(trim(p_designation), ''), p_canteen_id, p_shift_id, p_user_id,
      p_joined_on, p_left_on, coalesce(p_is_active, true)
    )
    returning * into v_staff;
  else
    select * into v_old from public.staff where id = p_id for update;
    if not found then
      raise exception 'Staff % not found', p_id using errcode = 'P0001';
    end if;

    update public.staff
    set employee_code = trim(p_employee_code),
        name          = trim(p_name),
        phone         = nullif(trim(p_phone), ''),
        designation   = nullif(trim(p_designation), ''),
        canteen_id    = p_canteen_id,
        shift_id      = p_shift_id,
        user_id       = p_user_id,
        joined_on     = p_joined_on,
        left_on       = p_left_on,
        is_active     = coalesce(p_is_active, is_active)
    where id = p_id
    returning * into v_staff;

    if v_old.canteen_id is distinct from v_staff.canteen_id then
      insert into public.staff_transfers (
        staff_id, from_canteen_id, to_canteen_id, effective_on, created_by
      )
      values (
        v_staff.id, v_old.canteen_id, v_staff.canteen_id, public.business_date_of(), v_uid
      );
    end if;
  end if;

  return to_jsonb(v_staff);
end
$$;

create or replace function public.transfer_staff(
  p_staff_id      uuid,
  p_to_canteen_id uuid,
  p_effective_on  date,
  p_new_shift_id  uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid      uuid;
  v_role     public.user_role;
  v_staff    public.staff;
  v_transfer public.staff_transfers;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();
  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin may transfer staff' using errcode = '42501';
  end if;

  select * into v_staff from public.staff where id = p_staff_id for update;
  if not found then
    raise exception 'Staff % not found', p_staff_id using errcode = 'P0001';
  end if;

  if v_staff.canteen_id = p_to_canteen_id then
    raise exception 'Staff is already assigned to this canteen' using errcode = '22023';
  end if;

  insert into public.staff_transfers (
    staff_id, from_canteen_id, to_canteen_id, effective_on, created_by
  )
  values (
    v_staff.id, v_staff.canteen_id, p_to_canteen_id, p_effective_on, v_uid
  )
  returning * into v_transfer;

  update public.staff
  set canteen_id = p_to_canteen_id,
      shift_id   = coalesce(p_new_shift_id, shift_id)
  where id = p_staff_id
  returning * into v_staff;

  return jsonb_build_object(
    'staff', to_jsonb(v_staff),
    'transfer', to_jsonb(v_transfer)
  );
end
$$;

-- 3. Shifts CRUD (super_admin only)
create or replace function public.upsert_shift(
  p_name          text,
  p_start_time    time,
  p_end_time      time,
  p_grace_minutes int default null,
  p_canteen_id    uuid default null,
  p_is_active     boolean default true,
  p_id            uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_shift public.shifts;
begin
  if public.app_uid() is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may manage shifts' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Shift name is required' using errcode = '22023';
  end if;

  if p_grace_minutes is not null and p_grace_minutes < 0 then
    raise exception 'grace_minutes must be >= 0' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.shifts (name, start_time, end_time, grace_minutes, canteen_id, is_active)
    values (trim(p_name), p_start_time, p_end_time, p_grace_minutes, p_canteen_id, coalesce(p_is_active, true))
    returning * into v_shift;
  else
    update public.shifts
    set name          = trim(p_name),
        start_time    = p_start_time,
        end_time      = p_end_time,
        grace_minutes = p_grace_minutes,
        canteen_id    = p_canteen_id,
        is_active     = coalesce(p_is_active, is_active)
    where id = p_id
    returning * into v_shift;

    if not found then
      raise exception 'Shift % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_shift);
end
$$;

-- 4. Leave Types & Yearly Leave Allocations
create or replace function public.upsert_leave_type(
  p_name         text,
  p_is_paid      boolean default true,
  p_annual_quota numeric default 0,
  p_is_active    boolean default true,
  p_id           uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lt public.leave_types;
begin
  if public.app_uid() is null or public.app_role() <> 'super_admin' then
    raise exception 'Only super_admin may manage leave types' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null or p_annual_quota < 0 then
    raise exception 'Leave type name is required and annual_quota must be >= 0' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.leave_types (name, is_paid, annual_quota, is_active)
    values (trim(p_name), coalesce(p_is_paid, true), p_annual_quota, coalesce(p_is_active, true))
    returning * into v_lt;
  else
    update public.leave_types
    set name         = trim(p_name),
        is_paid      = coalesce(p_is_paid, is_paid),
        annual_quota = p_annual_quota,
        is_active    = coalesce(p_is_active, is_active)
    where id = p_id
    returning * into v_lt;

    if not found then
      raise exception 'Leave type % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_lt);
end
$$;

create or replace function public.upsert_leave_allocation(
  p_staff_id      uuid,
  p_leave_type_id uuid,
  p_year          int,
  p_days          numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_alloc public.leave_allocations;
begin
  if public.app_uid() is null or public.app_role() not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin may manage leave allocations' using errcode = '42501';
  end if;

  if p_year < 2000 or p_year > 2100 or p_days < 0 then
    raise exception 'Invalid year or allocation days' using errcode = '22023';
  end if;

  insert into public.leave_allocations (staff_id, leave_type_id, year, days)
  values (p_staff_id, p_leave_type_id, p_year, p_days)
  on conflict (staff_id, leave_type_id, year) do update set
    days = excluded.days
  returning * into v_alloc;

  return to_jsonb(v_alloc);
end
$$;

create or replace function public.bulk_allocate_leave_for_year(
  p_year       int,
  p_canteen_id uuid default null,
  p_overwrite  boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  if public.app_uid() is null or public.app_role() not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin may bulk-allocate leave' using errcode = '42501';
  end if;

  if p_year < 2000 or p_year > 2100 then
    raise exception 'Year must be between 2000 and 2100' using errcode = '22023';
  end if;

  if coalesce(p_overwrite, false) then
    insert into public.leave_allocations (staff_id, leave_type_id, year, days)
    select s.id, lt.id, p_year, lt.annual_quota
    from public.staff s
    cross join public.leave_types lt
    where s.is_active = true
      and lt.is_active = true
      and (p_canteen_id is null or s.canteen_id = p_canteen_id)
    on conflict (staff_id, leave_type_id, year) do update set
      days = excluded.days;
  else
    insert into public.leave_allocations (staff_id, leave_type_id, year, days)
    select s.id, lt.id, p_year, lt.annual_quota
    from public.staff s
    cross join public.leave_types lt
    where s.is_active = true
      and lt.is_active = true
      and (p_canteen_id is null or s.canteen_id = p_canteen_id)
    on conflict (staff_id, leave_type_id, year) do nothing;
  end if;

  get diagnostics v_count = row_count;
  return jsonb_build_object('year', p_year, 'affected_rows', v_count);
end
$$;

-- 5. Holidays CRUD (admin & super_admin)
create or replace function public.upsert_holiday(
  p_holiday_date date,
  p_name         text,
  p_canteen_id   uuid default null,
  p_id           uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid;
  v_holiday public.holidays;
begin
  v_uid := public.app_uid();
  if v_uid is null or public.app_role() not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin may manage holidays' using errcode = '42501';
  end if;

  if nullif(trim(p_name), '') is null or p_holiday_date is null then
    raise exception 'Holiday date and name are required' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.holidays (holiday_date, name, canteen_id, created_by)
    values (p_holiday_date, trim(p_name), p_canteen_id, v_uid)
    returning * into v_holiday;
  else
    update public.holidays
    set holiday_date = p_holiday_date,
        name         = trim(p_name),
        canteen_id   = p_canteen_id
    where id = p_id
    returning * into v_holiday;

    if not found then
      raise exception 'Holiday % not found', p_id using errcode = 'P0001';
    end if;
  end if;

  return to_jsonb(v_holiday);
end
$$;

create or replace function public.delete_holiday(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.app_uid() is null or public.app_role() not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin may delete holidays' using errcode = '42501';
  end if;

  delete from public.holidays where id = p_id;
  if not found then
    raise exception 'Holiday % not found', p_id using errcode = 'P0001';
  end if;

  return jsonb_build_object('deleted', true, 'id', p_id);
end
$$;

-- 6. Admin Attendance single-cell edit, bulk-mark, and holiday-aware month generation
create or replace function public.admin_upsert_attendance(
  p_staff_id         uuid,
  p_canteen_id       uuid,
  p_business_date    date,
  p_status           public.attendance_status,
  p_leave_type_id    uuid default null,
  p_check_in         time default null,
  p_check_out        time default null,
  p_overtime_minutes int default 0,
  p_note             text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid        uuid;
  v_role       public.user_role;
  v_att        public.attendance;
  v_leave_id   uuid;
  v_check_in   time;
  v_check_out  time;
  v_ot_mins    int;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();
  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can edit attendance from the admin portal' using errcode = '42501';
  end if;

  if p_status = 'leave' and p_leave_type_id is null then
    raise exception 'leave_type_id is required when status is leave' using errcode = '22023';
  end if;

  v_leave_id := case when p_status = 'leave' then p_leave_type_id else null end;
  v_check_in := case when p_status in ('present', 'half_day') then p_check_in else null end;
  v_check_out := case when p_status in ('present', 'half_day') then p_check_out else null end;
  v_ot_mins := greatest(0, coalesce(p_overtime_minutes, 0));

  insert into public.attendance (
    staff_id, canteen_id, business_date, status, leave_type_id,
    check_in, check_out, late_minutes, early_leave_minutes, overtime_minutes,
    note, marked_by
  )
  values (
    p_staff_id, p_canteen_id, p_business_date, p_status, v_leave_id,
    v_check_in, v_check_out, 0, 0, v_ot_mins,
    nullif(trim(p_note), ''), v_uid
  )
  on conflict (staff_id, business_date) do update set
    canteen_id          = excluded.canteen_id,
    status              = excluded.status,
    leave_type_id       = excluded.leave_type_id,
    check_in            = excluded.check_in,
    check_out           = excluded.check_out,
    late_minutes        = 0,
    early_leave_minutes = 0,
    overtime_minutes    = excluded.overtime_minutes,
    note                = excluded.note,
    marked_by           = v_uid
  returning * into v_att;

  return to_jsonb(v_att);
end
$$;

create or replace function public.bulk_mark_attendance(
  p_canteen_id    uuid,
  p_dates         date[],
  p_status        public.attendance_status,
  p_staff_ids     uuid[] default null,
  p_leave_type_id uuid default null,
  p_note          text default null,
  p_overwrite     boolean default true
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid;
  v_role  public.user_role;
  v_d     date;
  v_staff record;
  v_count int := 0;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();
  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can bulk-mark attendance' using errcode = '42501';
  end if;

  if p_dates is null or coalesce(array_length(p_dates, 1), 0) = 0 then
    raise exception 'At least one date is required' using errcode = '22023';
  end if;

  if p_status = 'leave' and p_leave_type_id is null then
    raise exception 'leave_type_id is required when bulk-marking leave' using errcode = '22023';
  end if;

  perform public.assert_canteen_open(p_canteen_id);

  foreach v_d in array p_dates loop
    for v_staff in
      select s.id
      from public.staff s
      where s.canteen_id = p_canteen_id
        and s.joined_on <= v_d
        and (s.left_on is null or s.left_on >= v_d)
        and (p_staff_ids is null or s.id = any(p_staff_ids))
    loop
      if coalesce(p_overwrite, true) then
        insert into public.attendance (
          staff_id, canteen_id, business_date, status, leave_type_id,
          check_in, check_out, late_minutes, early_leave_minutes, overtime_minutes,
          note, marked_by
        )
        values (
          v_staff.id,
          p_canteen_id,
          v_d,
          p_status,
          case when p_status = 'leave' then p_leave_type_id else null end,
          null, null, 0, 0, 0,
          nullif(trim(p_note), ''),
          v_uid
        )
        on conflict (staff_id, business_date) do update set
          canteen_id          = excluded.canteen_id,
          status              = excluded.status,
          leave_type_id       = excluded.leave_type_id,
          check_in            = null,
          check_out           = null,
          late_minutes        = 0,
          early_leave_minutes = 0,
          overtime_minutes    = 0,
          note                = excluded.note,
          marked_by           = v_uid;
        v_count := v_count + 1;
      else
        insert into public.attendance (
          staff_id, canteen_id, business_date, status, leave_type_id,
          note, marked_by
        )
        values (
          v_staff.id,
          p_canteen_id,
          v_d,
          p_status,
          case when p_status = 'leave' then p_leave_type_id else null end,
          nullif(trim(p_note), ''),
          v_uid
        )
        on conflict (staff_id, business_date) do nothing;
        if found then
          v_count := v_count + 1;
        end if;
      end if;
    end loop;
  end loop;

  return jsonb_build_object('affected_rows', v_count);
end
$$;

-- Respects public.holidays (canteen-specific or global) when generating attendance rows for a month
create or replace function public.generate_month_attendance(
  p_canteen_id    uuid,
  p_month         date,
  p_week_off_days int[] default array[0], -- 0=Sunday .. 6=Saturday
  p_mode          text  default 'holidays_and_weekoffs', -- or 'full_month_default'
  p_overwrite     boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid;
  v_role          public.user_role;
  v_month_start   date;
  v_month_end     date;
  v_d             date;
  v_holiday_name  text;
  v_is_weekoff    boolean;
  v_status        public.attendance_status;
  v_note          text;
  v_staff         record;
  v_holiday_rows  int := 0;
  v_weekoff_rows  int := 0;
  v_present_rows  int := 0;
begin
  v_uid := public.app_uid();
  v_role := public.app_role();
  if v_uid is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admin or super_admin can generate monthly attendance' using errcode = '42501';
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'p_month must be YYYY-MM-01' using errcode = '22023';
  end if;

  if p_mode not in ('holidays_and_weekoffs', 'full_month_default') then
    raise exception 'Invalid generation mode: %', p_mode using errcode = '22023';
  end if;

  perform public.assert_canteen_open(p_canteen_id);
  v_month_start := p_month;
  v_month_end := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;

  for v_d in
    select gs::date
    from generate_series(v_month_start, v_month_end, interval '1 day') as gs
  loop
    -- Canteen-specific holiday takes precedence over global holiday
    select h.name into v_holiday_name
    from public.holidays h
    where h.holiday_date = v_d
      and (h.canteen_id = p_canteen_id or h.canteen_id is null)
    order by (h.canteen_id is null) asc
    limit 1;

    v_is_weekoff := extract(dow from v_d)::int = any(coalesce(p_week_off_days, array[]::int[]));

    if v_holiday_name is not null then
      v_status := 'holiday';
      v_note := v_holiday_name;
    elsif v_is_weekoff then
      v_status := 'week_off';
      v_note := 'Weekly Off';
    elsif p_mode = 'full_month_default' then
      v_status := 'present';
      v_note := 'Generated default';
    else
      continue;
    end if;

    for v_staff in
      select s.id
      from public.staff s
      where s.canteen_id = p_canteen_id
        and s.joined_on <= v_d
        and (s.left_on is null or s.left_on >= v_d)
    loop
      if coalesce(p_overwrite, false) then
        insert into public.attendance (
          staff_id, canteen_id, business_date, status, note, marked_by
        )
        values (v_staff.id, p_canteen_id, v_d, v_status, v_note, v_uid)
        on conflict (staff_id, business_date) do update set
          canteen_id          = excluded.canteen_id,
          status              = excluded.status,
          leave_type_id       = null,
          check_in            = null,
          check_out           = null,
          late_minutes        = 0,
          early_leave_minutes = 0,
          overtime_minutes    = 0,
          note                = excluded.note,
          marked_by           = v_uid;

        if v_status = 'holiday' then v_holiday_rows := v_holiday_rows + 1;
        elsif v_status = 'week_off' then v_weekoff_rows := v_weekoff_rows + 1;
        else v_present_rows := v_present_rows + 1;
        end if;
      else
        insert into public.attendance (
          staff_id, canteen_id, business_date, status, note, marked_by
        )
        values (v_staff.id, p_canteen_id, v_d, v_status, v_note, v_uid)
        on conflict (staff_id, business_date) do nothing;

        if found then
          if v_status = 'holiday' then v_holiday_rows := v_holiday_rows + 1;
          elsif v_status = 'week_off' then v_weekoff_rows := v_weekoff_rows + 1;
          else v_present_rows := v_present_rows + 1;
          end if;
        end if;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'month', v_month_start,
    'holiday_rows', v_holiday_rows,
    'week_off_rows', v_weekoff_rows,
    'present_rows', v_present_rows
  );
end
$$;
