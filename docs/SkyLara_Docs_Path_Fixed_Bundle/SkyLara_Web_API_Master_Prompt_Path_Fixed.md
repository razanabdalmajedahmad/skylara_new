# SkyLara Web/API Master Prompt (Path-Fixed)

You are working on the SkyLara Web/app repo only.

Repo root:
`/Users/start-tech/Documents/Claude/Projects/SkyLara Web/app`

Docs root:
`/Users/start-tech/Documents/Claude/Projects/SkyLara Web/app/docs`

Important:
All documentation folders are inside `docs/`, not at repo root.

Use these paths:
- `docs/core/...`
- `docs/architecture/...`
- `docs/ai/...`
- `docs/operations/...`
- `docs/weather/...`

Do not assume `core/` or `ai/` exist directly at repo root.

## Scope
This prompt is for:
- dashboard
- web
- API
- Prisma
- seeds
- auth
- operations
- reporting
- AI backend/admin

Do not work on the separate mobile repo in this run.

## Read order
1. `docs/core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
2. `docs/core/ARCHITECTURE_CURRENT_STATE.md`
3. `docs/architecture/`
4. `docs/ai/`
5. `docs/identity-auth/`
6. `docs/operations/`
7. `docs/weather/`
8. `docs/super-admin/`
9. `docs/modules/`
10. `docs/product-plans/`
11. `docs/qa/`
12. `docs/backfills/`
13. `docs/legal/`
14. `docs/prompts/`
15. `docs/historical-audits/` only if needed
16. `docs/misc/` only if needed

## Working rules
- audit before adding
- do not mix mobile work
- verify in code before claiming docs are true
- propose smallest delta only
- keep output actionable

## Output
1. Audit summary
2. Existing implementation found
3. Proposed delta
4. Files to touch
5. Risks / dependencies
6. Verification plan
7. Final result
