# CLAUDE.md — SkyLara Docs Operating Guide

Version: 2026-04-19.v1  
Purpose: Help Claude, Cursor, Codex, and other coding agents understand the cleaned SkyLara docs pack quickly and work safely without mixing mobile, web, and API scope.

## 1. Mission

This repository and doc pack describe SkyLara, a skydiving dropzone platform with separate mobile, web, and API workstreams.

Your job is to:
- audit before adding
- reuse existing work before proposing new systems
- keep changes scoped to the requested surface
- avoid mixing mobile, web, and API work unless explicitly asked
- read the right docs first, not everything blindly
- treat the docs as reference material, not guaranteed truth
- verify against actual code before implementation

## 2. Core operating rules

1. Audit first, implement second.
2. Prefer additive changes over rewrites.
3. Reuse existing modules, routes, schema, and patterns.
4. Do not invent features or routes not supported by the code.
5. Treat docs as directional until confirmed against the codebase.
6. Separate work by surface:
   - mobile = mobile app only
   - web = dashboard/web app only
   - api = backend, prisma, routes, services, seed, auth, provider wiring
7. Never mix scopes unless the task explicitly requires cross-surface changes.
8. If duplicate docs disagree, prefer:
   - current core docs
   - architecture current state
   - canonical implementation truth
   - then supporting specs
   - archives last
9. Keep output concise, specific, and executable.
10. For any major task, return:
   - audit summary
   - proposed delta
   - files to change
   - risks
   - verification plan

## 3. Cleaned docs folder structure

Use this order when reading.

### `core/`
Primary source of truth for repo structure, current state, indexes, and operating guidance.

Read first:
- `core/README.md`
- `core/00_Master_Index.md`
- `core/CLEAN_DOCS_INDEX.md`
- `core/DOCS_READ_ORDER_AND_STRUCTURE.md`
- `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
- `core/ARCHITECTURE_CURRENT_STATE.md`
- `core/CANONICAL_TRUTH.md`

### `architecture/`
High-level technical design, audits, recommendations, and system structure.

Read when the task affects architecture, boundaries, or platform decisions.

### `ai/copilot/`
Copilot strategy, prompts, technical implementation, rollout, and AI-related docs.

Read when the task affects:
- prompts
- assistant routes
- context assembly
- usage tracking
- reporting
- AI governance

### `mobile/`
Mobile implementation, UI refresh, mobile-specific UX and prompts.

Read only for mobile app tasks.

### `operations/`
Manifest, safety, rigs, rules engine, operational readiness, workflow, and equipment staging.

Read for manifest, aircraft, safety, gear, weather-to-ops, or readiness work.

### `weather/`
Weather backend, dashboard, mobile, audits, and implementation planning.

Read when work touches weather data, holds, advisories, or weather UX.

### `identity-auth/`
Auth, onboarding, profile, role selection, sign in/up, and access flows.

Read for login, onboarding, JWT, profile completion, role-gated flows.

### `modules/`
Module-level product specs such as equipment, venue ads, learning, careers, marketplace, and related master specs.

Read only when the task is specifically about one of those modules.

### `product-plans/`
PRDs, plans, implementation phases, recommendations, and roadmap-style docs.

Use to understand planned direction, not as proof of what is currently live.

### `QA/`
Gap analysis, audits, manual checklists, validation docs, and demo readiness.

Use when verifying behavior or building a test plan.

### `super-admin/`
Super-admin documentation, RBAC, audit, modules, and change policy.

Read when the task affects global platform control or admin permissions.

### `legal/templates/`
Canonical legal templates and policy docs.

Use these copies, not old root duplicates.

### `backfills/`
Backfill scripts and migration rollout notes.

Use when working on migrations, historical repairs, or rollout safety.

### `prompts/`
Legacy task prompts, agent prompts, Claude blocks, Cursor prompts, QA task prompts.

Reference only when generating execution prompts or preserving prior working patterns.

### `historical-audits/`
Old phase audits and historical records.

Read only if you need context, not as the primary source of truth.

### `misc/`
Items that were not critical enough to categorize further. Treat as optional reference.

## 4. Required reading by task type

### If task is mobile-only
Read in this order:
1. `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
2. `core/ARCHITECTURE_CURRENT_STATE.md`
3. `mobile/` docs relevant to the task
4. `identity-auth/` if login/profile/onboarding is involved
5. `QA/` if validating gaps

### If task is web-only
Read in this order:
1. `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
2. `core/ARCHITECTURE_CURRENT_STATE.md`
3. `architecture/` and `product-plans/` docs relevant to the feature
4. `operations/`, `weather/`, `super-admin/`, or `modules/` as needed
5. `QA/` for verification

### If task is API-only
Read in this order:
1. `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
2. `core/ARCHITECTURE_CURRENT_STATE.md`
3. `architecture/`
4. `ai/copilot/`, `operations/`, `weather/`, `identity-auth/`, or `backfills/` depending on the task
5. `QA/` for expected behavior and edge cases

### If task is Copilot / AI
Read in this order:
1. `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
2. `ai/copilot/skyLara_copilot_technical_implementation_spec.md`
3. `ai/copilot/skyLara_copilot_prompt_catalog.md`
4. `ai/copilot/skyLara_copilot_rollout_checklist.md`
5. `QA/` and `core/ARCHITECTURE_CURRENT_STATE.md`

## 5. How to handle duplicate or conflicting docs

If multiple docs seem to overlap:
- prefer docs in `core/`
- then prefer docs that describe current state over future plans
- then prefer docs in the most relevant domain folder
- treat `archive/` or `historical-audits/` as reference only
- if conflict remains, verify in code and report the conflict clearly

## 6. Work output format

For major tasks, respond in this structure:
1. Audit summary
2. What already exists
3. Proposed delta only
4. Files likely to change
5. Risks / dependencies
6. Verification steps
7. Final implementation summary

## 7. Repo-surface boundary rules

### Mobile boundary
Allowed:
- app screens
- navigation
- mobile hooks/clients
- mobile UI states
- mobile Copilot UX

Not allowed unless explicitly requested:
- backend route behavior changes
- schema changes
- web dashboard changes

### Web boundary
Allowed:
- dashboard routes
- web components
- admin pages
- analytics pages
- web-only UI behavior

Not allowed unless explicitly requested:
- mobile UI changes
- schema/provider changes

### API boundary
Allowed:
- routes
- services
- prisma
- seeds
- auth
- LLM provider wiring
- reporting data model

Not allowed unless explicitly requested:
- mobile or web UI rewrites

## 8. Verification requirements

Never claim work is complete without verification.

Use the smallest valid verification for the scope:
- typecheck
- build
- route response check
- seeded data smoke test
- UI render test
- log verification

If a task cannot be verified fully, say exactly what was verified and what remains external.

## 9. Seed-data rule

If asked to build demo/test worlds:
- audit existing seeds first
- extend seed infrastructure instead of replacing it
- preserve existing IDs or critical assumptions
- prefer additional scenario scripts over destructive rewrites

## 10. Copilot rule

If asked to improve AI behavior:
- separate mobile and platform prompts
- do not add provider changes unless explicitly requested
- prioritize context quality, governance, and reporting before new features

## 11. Final instruction to agents

Read only what is necessary for the current task.
Do not wander across unrelated folders.
Do not mix surfaces.
Do not rebuild what already exists.
Audit first, then propose the smallest strong delta.
