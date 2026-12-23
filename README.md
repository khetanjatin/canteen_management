# GLA Canteen v2

Internal canteen Inventory, Supply, Sales, and Staff management system monorepo.

See [PROJECT_BRIEF.md](./PROJECT_BRIEF.md) for architecture, roles, business rules, and non-negotiables.

## Workspace Structure

- `apps/web` — Next.js (App Router) admin website with Tailwind CSS and shadcn/ui
- `apps/mobile` — Expo (React Native + `expo-router`) mobile app for managers and admins
- `apps/worker` — Node 20 background worker service (`tsx`, Vitest) for scheduler, backups, and email
- `packages/shared` — Shared TypeScript types, Zod schemas, business-date utilities, and API client (built with `tsup`, tested with Vitest)

## Prerequisites

- **Node.js:** `>= 20.0.0` (Node 20 LTS or newer)
- **pnpm:** `>= 10.0.0` (`corepack enable` or `npm install -g pnpm`)

## Setup

1. Install dependencies from the repository root:

   ```bash
   pnpm install
   ```

2. Create local environment files from the examples (do not commit real secrets):

   ```bash
   cp apps/web/.env.example apps/web/.env.local
   cp apps/mobile/.env.example apps/mobile/.env
   cp apps/worker/.env.example apps/worker/.env
   ```

3. Build shared packages and verify the workspace:

   ```bash
   pnpm build
   pnpm typecheck
   pnpm lint
   pnpm test
   ```

## Common Commands

Run across all workspaces via Turborepo:

- `pnpm dev` — Start development servers/watchers
- `pnpm build` — Build all packages and apps
- `pnpm typecheck` — Typecheck all packages and apps
- `pnpm lint` — Lint all packages and apps
- `pnpm test` — Run tests across workspaces
- `pnpm format` / `pnpm format:check` — Format or verify formatting with Prettier

## Git Hooks & Commit Conventions

- **Pre-commit (`husky` + `lint-staged`):** Automatically lints and formats staged files.
- **Commit messages (`commitlint`):** Enforces [Conventional Commits](https://www.conventionalcommits.org/) (e.g. `chore: scaffold monorepo`, `feat(web): add auth layout`).
