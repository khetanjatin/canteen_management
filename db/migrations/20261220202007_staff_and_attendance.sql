-- 07: Staff, shifts, transfers, leave types/allocations, and attendance
create table public.shifts (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  start_time    time not null,
  end_time      time not null,
  grace_minutes int,                        -- null = use setting late_grace_minutes
  canteen_id    uuid references public.canteens(id), -- null = usable anywhere
  is_active     boolean not null default true
);

create index idx_shifts_canteen_id on public.shifts (canteen_id);

create table public.staff (
  id            uuid primary key default gen_random_uuid(),
  employee_code text not null unique,
  name          text not null,
  phone         text,
  designation   text,
  canteen_id    uuid not null references public.canteens(id),
  shift_id      uuid references public.shifts(id),
  user_id       uuid references public.profiles(id), -- set when the staff member is also an app user
  joined_on     date not null,
  left_on       date,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create index idx_staff_canteen_id on public.staff (canteen_id);
create index idx_staff_shift_id on public.staff (shift_id);
create index idx_staff_user_id on public.staff (user_id);

create table public.staff_transfers (
  id              uuid primary key default gen_random_uuid(),
  staff_id        uuid not null references public.staff(id),
  from_canteen_id uuid references public.canteens(id),
  to_canteen_id   uuid not null references public.canteens(id),
  effective_on    date not null,
  created_by      uuid references public.profiles(id)
);

create index idx_staff_transfers_staff_id on public.staff_transfers (staff_id);
create index idx_staff_transfers_from_canteen_id on public.staff_transfers (from_canteen_id);
create index idx_staff_transfers_to_canteen_id on public.staff_transfers (to_canteen_id);
create index idx_staff_transfers_created_by on public.staff_transfers (created_by);

create table public.leave_types (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  is_paid      boolean not null default true,
  annual_quota numeric(5, 1) not null default 0,
  is_active    boolean not null default true
);

create table public.leave_allocations (
  staff_id      uuid not null references public.staff(id),
  leave_type_id uuid not null references public.leave_types(id),
  year          int not null,
  days          numeric(5, 1) not null,
  primary key (staff_id, leave_type_id, year)
);

create index idx_leave_allocations_leave_type_id on public.leave_allocations (leave_type_id);

create table public.attendance (
  id                  uuid primary key default gen_random_uuid(),
  staff_id            uuid not null references public.staff(id),
  canteen_id          uuid not null references public.canteens(id),
  business_date       date not null,
  status              public.attendance_status not null,
  leave_type_id       uuid references public.leave_types(id),
  check_in            time,
  check_out           time,
  late_minutes        int not null default 0, -- computed by trigger from shift + grace
  early_leave_minutes int not null default 0,
  overtime_minutes    int not null default 0,
  note                text,
  marked_by           uuid not null references public.profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (staff_id, business_date),
  check (status <> 'leave' or leave_type_id is not null)
);

create index idx_attendance_canteen_date on public.attendance (canteen_id, business_date);
create index idx_attendance_leave_type_id on public.attendance (leave_type_id);
create index idx_attendance_marked_by on public.attendance (marked_by);

create or replace function public.attendance_compute()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  sh    public.shifts;
  grace int;
begin
  select s.* into sh
  from public.shifts s
  join public.staff st on st.shift_id = s.id
  where st.id = new.staff_id;

  if sh.id is not null then
    grace := coalesce(sh.grace_minutes, public.setting_text('late_grace_minutes', '10')::int);
    if new.check_in is not null then
      new.late_minutes := greatest(
        0,
        extract(epoch from (new.check_in - sh.start_time))::int / 60 - grace
      );
    end if;
    if new.check_out is not null then
      new.early_leave_minutes := greatest(
        0,
        extract(epoch from (sh.end_time - new.check_out))::int / 60
      );
      new.overtime_minutes := greatest(
        new.overtime_minutes,
        extract(epoch from (new.check_out - sh.end_time))::int / 60
      );
    end if;
  end if;

  new.updated_at := now();
  return new;
end
$$;

create trigger trg_attendance_lock_guard
  before insert or update or delete on public.attendance
  for each row execute function public.guard_canteen_open('canteen_id');

create trigger trg_attendance_compute
  before insert or update on public.attendance
  for each row execute function public.attendance_compute();

-- Managers can only edit within the configured window (admins/super_admins unrestricted)
create or replace function public.attendance_edit_window()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.app_role() = 'manager' then
    if new.business_date < public.business_date_of()
       - public.setting_text('attendance_edit_window_days', '2')::int then
      raise exception 'Attendance edit window has passed';
    end if;
    if new.canteen_id is distinct from public.app_canteen() then
      raise exception 'Not your canteen';
    end if;
  end if;
  return new;
end
$$;

create trigger trg_attendance_window
  before insert or update on public.attendance
  for each row execute function public.attendance_edit_window();
