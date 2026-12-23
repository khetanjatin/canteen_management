# GLA Canteen v2 — Project Brief

**PROJECT:** GLA Canteen v2 — rebuild of an internal canteen Inventory, Supply, Sales and Staff management system (not customer-facing, no payments gateway).

## Stack

- **Monorepo:** TypeScript monorepo (`pnpm` + Turborepo)
- **Backend / Platform:** Supabase (PostgreSQL, Auth, RLS, Storage)
- **`apps/web`:** Next.js (App Router) admin website, Tailwind CSS, shadcn/ui
- **`apps/mobile`:** Expo (React Native, `expo-router` only, no mixed navigation)
- **`apps/worker`:** Small Node service (scheduler, backups, email)
- **`packages/shared`:** Types, Zod schemas, business-date util, API client

## Roles

- **`manager`:** One canteen, mobile
- **`admin`:** All canteens, mobile + web read
- **`super_admin`:** Everything, web + mobile

## Business Rules to Preserve

- **Business day:** Local time minus configurable cutoff hours (default `2h`, timezone `Asia/Kolkata`). Stored as `DATE` (`business_date`).
- **Daily sales:** One sale per canteen per `business_date`. Payments: `cash + online + other = total` within a configurable tolerance.
- **Sale totals & adjustments:** `total_amount = sum(qty * unit_price) + previous_day_adjustment`. Verifying a sale sets `next_day_adjustment` and locks the canteen. Next day's sale copies yesterday's `next_day_adjustment` into `previous_day_adjustment`.
- **Supplies:** Append-only; negative quantity = correction; destination stock may never go below zero.
- **Main canteen:** Main canteen stock is NOT tracked (`canteens.track_stock = false`); supplies only add to destination stock.
- **Machine items:** Items with category `stock_mode = 'meter'`: sold quantity INCREASES the running meter count; no insufficient-stock check.
- **Canteen locking:** Locked canteens reject all writes except from `super_admin` / system jobs (enforced in the DB).
- **Stock history:** Per `(canteen, item, business_date)`: `opening`, `received`, `sold`, `adjusted`, `closing`.

## New Modules

- Staff, shifts, attendance (manager marks manually in the mobile app, with in/out time and overtime; late/early computed from shift + grace)
- Leave types with yearly quotas and balances
- Salary structures, advances with monthly recovery, monthly payroll runs (`draft -> finalized -> paid`) with frozen payslips, PF/ESI as editable rules
- Performance analytics (attendance %, punctuality, absence patterns, overtime, cost trends, sales per staffed day, rankings) and configurable alerts
- Some staff are also app users

## Configuration (`app_settings`)

Everything configurable from the website via `app_settings`:

- Timezone, business-day cutoff, auto-unlock time
- Backup schedule / retention / recipients, SMTP
- Thresholds, attendance edit window, grace minutes, version gate

## Data Migration

- Migrate ALL existing MongoDB data (`sales`, `supplies`, `stock history`, `users`, `items`). `legacy_id` columns hold ObjectIds.

## Non-Negotiables

- No secrets in code or git
- Every write goes through a transaction (Postgres function/RPC)
- RLS on every table
- Zod validation on all inputs
- No `console.log` of sensitive data
- All times via the shared business-date util
- Every feature has tests
