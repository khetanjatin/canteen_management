# GLA Canteen v2

Internal canteen Inventory, Supply, Sales, and Staff management system monorepo backed by **standalone PostgreSQL**.

See [PROJECT_BRIEF.md](./PROJECT_BRIEF.md) for architecture, roles, business rules, and non-negotiables.

## Workspace Structure

- `apps/web` — Next.js (App Router) admin website + `/api/mobile/*` REST/RPC gateway over PostgreSQL
- `apps/mobile` — Expo (React Native + `expo-router`) mobile app for managers and admins
- `apps/worker` — Node 20 background worker service (`tsx`, Vitest) for scheduler, local disk backups, and email
- `packages/shared` — Platform-neutral TypeScript types, Zod schemas, business-date utilities, payroll engine, and query descriptors
- `packages/db` — Standalone PostgreSQL client (`pg`), scrypt password hashing, HS256 JWT auth, and RLS transaction wrapper
- `db/` — Pure PostgreSQL migrations (`db/migrations/`), seed data (`db/seed.sql`), and SQL test suite (`db/tests/`)

## Prerequisites

- **Node.js:** `>= 20.0.0` (Node 20 LTS or newer)
- **pnpm:** `>= 10.0.0` (`corepack enable` or `npm install -g pnpm`)
- **PostgreSQL:** PostgreSQL 15+ (tested on PostgreSQL 18)

## Setup

1. Install dependencies from the repository root:

   ```bash
   pnpm install
   ```

2. Create local environment files from the examples (do not commit real secrets):

   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env.local
   cp apps/mobile/.env.example apps/mobile/.env
   cp apps/worker/.env.example apps/worker/.env
   ```

   Set `DATABASE_URL` (pointing to your PostgreSQL database) and a strong `AUTH_JWT_SECRET` (at least 32 characters; must match between `apps/web` and `apps/worker`).

3. Build packages, run PostgreSQL migrations/seed, and verify the workspace:

   ```bash
   pnpm build
   pnpm db:reset
   pnpm seed:dev
   pnpm typecheck
   pnpm lint
   pnpm test
   ```

## Mobile App & Biometrics Note

- Biometric login (Face ID / Fingerprint via `expo-local-authentication` + hardware-protected `expo-secure-store` entries) requires a native **development build (EAS Dev Client)** or standalone production build (`eas build --profile development` / `production`), not Expo Go, so native Face ID usage descriptions and OS biometric authentication prompts work properly.

## Windows Server Production Deployment (PM2)

Use [ecosystem.config.cjs](./ecosystem.config.cjs) at the repository root to run `gla-canteen-web` (Next.js) and `gla-canteen-worker` (background scheduler + backup HTTP server) directly under Node 20 without `.cmd` shell wrappers:

1. Build all workspaces and run database migrations in PowerShell:

   ```powershell
   pnpm install --frozen-lockfile
   pnpm build
   pnpm db:migrate
   ```

2. Ensure production `.env` / `.env.local` values are set in `apps/web` and `apps/worker` (matching `DATABASE_URL`, `AUTH_JWT_SECRET`, and `APP_SETTINGS_ENCRYPTION_KEY`; `ecosystem.config.cjs` defaults web to port `3001`, worker to port `4002`, and `WORKER_URL` to `http://127.0.0.1:4002`, overrideable via `.env.production`).
3. Start and save with PM2:

   ```powershell
   npm install -g pm2
   pm2 start ecosystem.config.cjs --env production
   pm2 save
   ```

4. Logs are written to `./logs/web-*.log` and `./logs/worker-*.log`. Use `pm2 status` and `pm2 logs` to inspect processes, and place `apps/web` (port `3001`) behind IIS / Caddy / Nginx for HTTPS termination (keep `apps/worker` port `4002` bound to localhost / internal firewall only).

## V1 Data Migration (Export & Import)

1. Download a JSON backup from the running V1 backend (replace `4000` with your V1 backend port if different):

   ```powershell
   Invoke-WebRequest -Uri "http://127.0.0.1:4000/canteen_store/backup/download" -OutFile "v1-backup.json"
   ```

2. Import that backup into V2 PostgreSQL from the V2 root (after `pnpm build` and `pnpm db:migrate`; clears existing operational tables except `superadmin` before importing):

   ```powershell
   node --env-file=.env scripts/import-v1-backup.mjs v1-backup.json
   ```

## Common Commands

Run across all workspaces via Turborepo:

- `pnpm dev` — Start development servers/watchers
- `pnpm build` — Build all packages and apps
- `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:reset` — Manage standalone PostgreSQL schema and seed data
- `pnpm seed:dev` — Seed local dev users and sample operational data
- `pnpm typecheck` — Typecheck all packages and apps
- `pnpm lint` — Lint all packages and apps
- `pnpm test` — Run tests across workspaces
- `pnpm format` / `pnpm format:check` — Format or verify formatting with Prettier

## Git Hooks & Commit Conventions

- **Pre-commit (`husky` + `lint-staged`):** Automatically lints and formats staged files.
- **Commit messages (`commitlint`):** Enforces [Conventional Commits](https://www.conventionalcommits.org/) (e.g. `chore: scaffold monorepo`, `feat(web): add auth layout`).
