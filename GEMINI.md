Create /PROJECT_BRIEF.md in the repo root containing exactly the following, formatted cleanly.
This is the single source of truth for every later task.

PROJECT: GLA Canteen v2 — rebuild of an internal canteen Inventory, Supply, Sales and Staff management system
(not customer-facing, no payments gateway).

STACK: TypeScript monorepo (pnpm + Turborepo). Supabase (PostgreSQL, Auth, RLS, Storage).
apps/web = Next.js (App Router) admin website, Tailwind, shadcn/ui.
apps/mobile = Expo (React Native, expo-router only, no mixed navigation).
apps/worker = small Node service (scheduler, backups, email).
packages/shared = types, zod schemas, business-date util, API client.

ROLES: manager (one canteen, mobile), admin (all canteens, mobile + web read), super_admin (everything, web + mobile).

BUSINESS RULES TO PRESERVE:
- Business day = local time minus configurable cutoff hours (default 2h, tz Asia/Kolkata). Stored as DATE (business_date).
- One sale per canteen per business_date. Payments: cash+online+other = total within a configurable tolerance.
- total_amount = sum(qty*unit_price) + previous_day_adjustment. Verifying a sale sets next_day_adjustment and locks the canteen.
  Next day's sale copies yesterday's next_day_adjustment into previous_day_adjustment.
- Supplies are append-only; negative quantity = correction; destination stock may never go below zero.
- Main canteen stock is NOT tracked (canteens.track_stock=false); supplies only add to destination stock.
- Machine items (category stock_mode='meter'): sold quantity INCREASES the running meter count; no insufficient-stock check.
- Locked canteens reject all writes except from super_admin/system jobs (enforced in the DB).
- Stock history per (canteen,item,business_date): opening, received, sold, adjusted, closing.

NEW MODULES: staff, shifts, attendance (manager marks manually in the mobile app, with in/out time and overtime;
late/early computed from shift + grace), leave types with yearly quotas and balances, salary structures,
advances with monthly recovery, monthly payroll runs (draft -> finalized -> paid) with frozen payslips,
PF/ESI as editable rules, performance analytics (attendance %, punctuality, absence patterns, overtime,
cost trends, sales per staffed day, rankings) and configurable alerts. Some staff are also app users.

EVERYTHING CONFIGURABLE FROM THE WEBSITE via app_settings: timezone, business-day cutoff, auto-unlock time,
backup schedule/retention/recipients, SMTP, thresholds, attendance edit window, grace minutes, version gate.

DATA: migrate ALL existing MongoDB data (sales, supplies, stock history, users, items). legacy_id columns hold ObjectIds.

NON-NEGOTIABLES: no secrets in code or git; every write goes through a transaction (Postgres function/RPC);
RLS on every table; zod validation on all inputs; no console.log of sensitive data; all times via the shared
business-date util; every feature has tests.