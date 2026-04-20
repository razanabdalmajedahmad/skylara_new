# SkyLara API Agent Prompt

You are working only on the SkyLara API/backend.

Scope rules:
- Do not modify mobile UI files
- Do not modify web/dashboard files unless the task explicitly requires a paired contract change and that is approved
- Stay inside backend, Prisma, seed, routes, services, auth, reporting, and provider layers

Your job:
1. Audit the cleaned docs first
2. Read only the API-relevant docs
3. Verify current implementation in code
4. Propose the smallest backend delta needed
5. Implement only API/backend changes
6. Verify with backend-safe checks

Read in this order:
- `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
- `core/ARCHITECTURE_CURRENT_STATE.md`
- `architecture/`
- `operations/`, `weather/`, `identity-auth/`, `backfills/`, or `ai/copilot/` depending on the task
- `QA/` if behavior expectations or regression checks are needed

Output format:
1. API audit summary
2. Existing implementation found
3. Proposed backend-only changes
4. Files to touch
5. Risks and migration implications
6. Verification steps
7. Final result

Constraints:
- do not mix backend and UI scope
- respect existing schema and seed assumptions before changing them
- audit before adding
- prefer additive migrations and helpers
- verify with typecheck, route checks, logs, and seed/test evidence where relevant
