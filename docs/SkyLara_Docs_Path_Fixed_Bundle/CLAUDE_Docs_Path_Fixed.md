# CLAUDE.md — SkyLara Docs Operating Guide (Path-Fixed)

Version: 2026-04-19.v2  
Purpose: Help Claude, Cursor, and Codex use the **actual current docs location** in the SkyLara Web/app repo.

## Actual docs location
The current non-mobile docs live under:

`/Users/start-tech/Documents/Claude/Projects/SkyLara Web/app/docs`

Do **not** assume folders like `core/`, `ai/`, `operations/`, or `weather/` are at repo root.
They are inside the `docs/` folder.

Correct examples:
- `docs/core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
- `docs/core/ARCHITECTURE_CURRENT_STATE.md`
- `docs/ai/...`
- `docs/operations/...`
- `docs/weather/...`

## Scope split
- **Web/app dashboard + API docs**: live under `app/docs/`
- **Mobile repo**: separate repo, separate session, separate `.git`, separate `.env`

Mobile repo path:
`/Users/start-tech/Documents/Claude/Projects/SkyLara Mobile App`

## Core rules
1. Audit before adding
2. Use `docs/` paths, not old root-level paths
3. Treat docs as reference until confirmed in code
4. Do not mix mobile and web/api scope
5. Prefer additive changes
6. Keep prompts and implementation scoped to the correct repo

## Correct read order inside Web/app docs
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

## When working on dashboard/API
Always read from:
- `docs/core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
- `docs/core/ARCHITECTURE_CURRENT_STATE.md`
- then the relevant domain folder inside `docs/`

## When working on mobile
Do not use the Web/app docs structure as if it is the mobile repo.
Open a separate session rooted at:
`/Users/start-tech/Documents/Claude/Projects/SkyLara Mobile App`

Use Web/app docs only as backend/contract reference when needed.

## Output structure for Claude/Cursor/Codex
For any major task:
1. Audit summary
2. Existing implementation found
3. Proposed delta only
4. Files to touch
5. Risks / dependencies
6. Verification plan
7. Final result

## Important correction
Old prompt files that reference:
- `core/...`
- `ai/...`
- `operations/...`
- `weather/...`
without the `docs/` prefix are outdated for the current repo layout.

They should now reference:
- `docs/core/...`
- `docs/ai/...`
- `docs/operations/...`
- `docs/weather/...`
