# SkyLara — Web & API

Private monorepo for SkyLara's web dashboard and backend API. Mobile has been intentionally excluded from this repository.

## Structure

```
apps/
  api/            Fastify + Prisma backend API (JWT auth, WebSocket, Prisma)
  web/            Next.js 14 dashboard (App Router, TanStack Query, Tailwind)
packages/
  config/         Shared config (@repo/config)
  types/          Shared TypeScript types (@repo/types)
  ui/             Shared React UI primitives (@repo/ui)
  knowledge-base/    AI knowledge base
  portal-assistant/  AI assistant for partner portal
  walkthroughs/      Guided walkthrough definitions
prisma/           Database schema, migrations, and seeds (MySQL)
docs/             Source-of-truth documentation (see docs/core/ first)
scripts/          Repo-level maintenance/backfill scripts
.github/workflows/ CI pipeline (install, typecheck, tests)
```

## Prerequisites

- Node.js **>= 20**
- npm **>= 10**
- MySQL 8
- Redis 7 (used by BullMQ job workers)

## Setup

```bash
# 1. Install dependencies (workspaces + turbo)
npm install

# 2. Copy env templates and fill in local secrets
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 3. Generate Prisma client and push the schema
npm run db:generate
npm run db:push

# 4. Seed the database (choose one)
npm run db:seed            # minimal core seed
npm run db:seed:all        # core + support data
```

## Development

```bash
# Run everything via turbo
npm run dev

# Or run just one surface
npm run dev:api            # API on :3001
npm run dev:web            # Web on :3000
```

## Authentication

The login/auth flow is preserved in this repo:

- API: `apps/api/src/routes/auth.ts`, `apps/api/src/routes/authAdvanced.ts`, `apps/api/src/plugins/auth*.ts` — JWT with MFA support
- Web: login routes under `apps/web/src/app/` and shared auth helpers under `apps/web/src/lib/`

Set a strong `JWT_SECRET` (>=32 chars) in your `.env` before booting the API.

## Testing

```bash
# Run every workspace's tests via turbo
npm run test

# Or run them per-workspace
npm test --workspace=@skylara/api
npm test --workspace=@skylara/web
```

Tests use **vitest**. The API test suite hits a real MySQL database (see `apps/api/src/__tests__/setup.ts`) and expects `DATABASE_URL`, `REDIS_URL`, and `JWT_SECRET` to be set.

## Type checking

```bash
npm run type-check
```

## Continuous Integration

GitHub Actions runs on every push and PR against `main`:

1. **Install & Type Check** — `npm ci`, Prisma generate, `tsc --noEmit` across workspaces.
2. **Tests** — spins up MySQL 8 + Redis 7 service containers, pushes the schema, runs the full test suite.

See `.github/workflows/ci.yml`.

## Documentation

Start with `docs/core/` — master index, architecture current state, and canonical truth documents. Surface-specific docs live under `docs/architecture/`, `docs/ai/copilot/`, `docs/operations/`, `docs/weather/`, `docs/identity-auth/`, `docs/modules/`, `docs/QA/`, `docs/super-admin/`, and `docs/product-plans/`.

Operating rules for AI coding agents working in this repo are in [`CLAUDE.md`](./CLAUDE.md).

## License

Private — all rights reserved.
