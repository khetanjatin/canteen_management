-- 08: Payroll, salary structures, statutory rules, advances, and payslips
create table public.salary_structures (
  id                 uuid primary key default gen_random_uuid(),
  staff_id           uuid not null references public.staff(id),
  effective_from     date not null,
  base_salary        numeric(12, 2) not null, -- monthly fixed
  overtime_rate_hour numeric(10, 2) not null default 0,
  pf_applicable      boolean not null default false,
  esi_applicable     boolean not null default false,
  day_basis          text not null default 'calendar' check (day_basis in ('calendar', 'fixed')),
  fixed_days         int, -- used when day_basis = 'fixed' (e.g. 26)
  unique (staff_id, effective_from)
);

create table public.statutory_rules ( -- rates/ceilings are data, not code; verify values with your accountant
  id             uuid primary key default gen_random_uuid(),
  code           text not null,           -- 'PF' | 'ESI' | custom
  employee_rate  numeric(6, 3) not null,  -- percent
  employer_rate  numeric(6, 3) not null,
  wage_ceiling   numeric(12, 2),
  effective_from date not null,
  unique (code, effective_from)
);

create table public.advances (
  id                 uuid primary key default gen_random_uuid(),
  staff_id           uuid not null references public.staff(id),
  amount             numeric(12, 2) not null check (amount > 0),
  given_on           date not null,
  recovery_per_month numeric(12, 2) not null check (recovery_per_month > 0),
  note               text,
  created_by         uuid references public.profiles(id)
);

create index idx_advances_staff_id on public.advances (staff_id);
create index idx_advances_created_by on public.advances (created_by);

create table public.payroll_runs (
  id           uuid primary key default gen_random_uuid(),
  month        date not null check (extract(day from month) = 1),
  canteen_id   uuid references public.canteens(id), -- null = all canteens
  status       public.payroll_status not null default 'draft',
  created_by   uuid references public.profiles(id),
  finalized_at timestamptz,
  unique (month, canteen_id)
);

create index idx_payroll_runs_canteen_id on public.payroll_runs (canteen_id);
create index idx_payroll_runs_created_by on public.payroll_runs (created_by);

create table public.payslips ( -- frozen snapshot once the run is finalized
  id                 uuid primary key default gen_random_uuid(),
  run_id             uuid not null references public.payroll_runs(id) on delete cascade,
  staff_id           uuid not null references public.staff(id),
  canteen_id         uuid not null references public.canteens(id),
  month_days         numeric(5, 1) not null,
  present_days       numeric(5, 1) not null,
  paid_leave_days    numeric(5, 1) not null default 0,
  unpaid_days        numeric(5, 1) not null default 0,
  overtime_hours     numeric(7, 2) not null default 0,
  base_pay           numeric(12, 2) not null,
  overtime_pay       numeric(12, 2) not null default 0,
  bonus              numeric(12, 2) not null default 0,
  other_deductions   numeric(12, 2) not null default 0,
  advance_recovery   numeric(12, 2) not null default 0,
  pf_employee        numeric(12, 2) not null default 0,
  esi_employee       numeric(12, 2) not null default 0,
  pf_employer        numeric(12, 2) not null default 0,
  esi_employer       numeric(12, 2) not null default 0,
  gross_pay          numeric(12, 2) not null,
  total_deductions   numeric(12, 2) not null,
  net_pay            numeric(12, 2) not null,
  paid_on            date,
  structure_snapshot jsonb not null,
  unique (run_id, staff_id)
);

create index idx_payslips_staff_id on public.payslips (staff_id);
create index idx_payslips_canteen_id on public.payslips (canteen_id);

create table public.payslip_lines ( -- itemized custom bonuses/deductions
  id         uuid primary key default gen_random_uuid(),
  payslip_id uuid not null references public.payslips(id) on delete cascade,
  kind       public.line_kind not null,
  label      text not null,
  amount     numeric(12, 2) not null check (amount >= 0)
);

create index idx_payslip_lines_payslip_id on public.payslip_lines (payslip_id);

create table public.advance_recoveries (
  advance_id uuid not null references public.advances(id),
  payslip_id uuid not null references public.payslips(id) on delete cascade,
  amount     numeric(12, 2) not null,
  primary key (advance_id, payslip_id)
);

create index idx_advance_recoveries_payslip_id on public.advance_recoveries (payslip_id);
