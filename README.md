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
