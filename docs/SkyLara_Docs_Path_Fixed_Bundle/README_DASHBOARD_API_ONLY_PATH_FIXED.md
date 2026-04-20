# Cleaned SkyLara Docs Package — Dashboard + API Only (Path-Fixed)

This file describes how to use the current non-mobile docs layout in the SkyLara Web/app repo.

## Actual location
All non-mobile docs are inside:

`/Users/start-tech/Documents/Claude/Projects/SkyLara Web/app/docs`

This means the correct folders are:
- `docs/ai`
- `docs/architecture`
- `docs/backfills`
- `docs/core`
- `docs/historical-audits`
- `docs/identity-auth`
- `docs/legal`
- `docs/misc`
- `docs/modules`
- `docs/operations`
- `docs/product-plans`
- `docs/prompts`
- `docs/qa`
- `docs/readiness-calendar`
- `docs/super-admin`
- `docs/weather`

## Scope
Use this package when working only on:
- dashboard
- web
- API
- Prisma
- seeds
- auth
- operations
- weather
- Copilot backend/admin
- super-admin
- reporting
- legal templates
- architecture and planning

Do not use this for mobile implementation work.

## Correct read order
1. `docs/core/`
2. `docs/architecture/`
3. `docs/ai/`
4. `docs/identity-auth/`
5. `docs/operations/`
6. `docs/weather/`
7. `docs/super-admin/`
8. `docs/modules/`
9. `docs/product-plans/`
10. `docs/qa/`
11. `docs/backfills/`
12. `docs/legal/`
13. `docs/prompts/`
14. `docs/historical-audits/` only if needed
15. `docs/misc/` only if needed

## Best use
Use this file to keep Claude/Cursor focused on dashboard + API work without mixing in mobile.

## Important correction
If any prompt or markdown still references `core/...` or `ai/...` directly at repo root, update those references to `docs/core/...` and `docs/ai/...`.
