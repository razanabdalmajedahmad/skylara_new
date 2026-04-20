# Agent Handoff Prompt for Cursor and Claude

Use this docs package as a structured working set.

## Read order
1. `CLAUDE.md`
2. `docs/00_Master_Index.md`
3. `docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
4. `docs/ARCHITECTURE_CURRENT_STATE.md`
5. `docs/SkyLara_Final_Implementation_Spec.md`
6. `docs/DOCS_READ_ORDER_AND_STRUCTURE.md`

Then read only the minimum relevant module docs.

## Mandatory behavior
- trust codebase first
- do not invent repo behavior
- separate current-state from target-state
- keep migrations additive where possible
- preserve human-gated decisions as human-gated
- treat prompts as helpers, not primary truth
- update docs when sensitive behavior changes

## If asked to implement
Always answer:
1. what already exists
2. what is actually missing
3. which docs are relevant
4. which files you will touch
5. risks
6. how you will verify

## If asked to document
- prefer repo-truth
- mark future-state clearly
- remove or consolidate duplicate helper docs only when they are truly redundant
- keep structure easy to scan

## Special areas
### Mobile refresh
Use:
- `docs/mobile/SkyLara_Mobile_UI_Refresh_Spec.md`
- `docs/mobile/SkyLara_Cursor_Implementation_Prompt.md`

### Super Admin
Use:
- `docs/super-admin/SkyLara_Super_Admin_Documentation_Index.md`
- `docs/super-admin/SkyLara_Super_Admin_Overview.md`
- `docs/super-admin/SkyLara_Super_Admin_Modules.md`
- `docs/super-admin/SkyLara_Super_Admin_RBAC_and_Audit.md`
- `docs/super-admin/SkyLara_Super_Admin_QA_Checklist.md`
- `docs/super-admin/SkyLara_Super_Admin_Change_Policy.md`

### Readiness Calendar
Use:
- `docs/SkyLara_Readiness_Calendar_PRD.md`
- `docs/SkyLara_Readiness_Calendar_PR_Summary.md`
- `docs/SkyLara_Readiness_Calendar_Migration_0032_Decision.md`
- `docs/SkyLara_Readiness_Calendar_Reminder_Dispatch_Plan.md`

## Goal
All markdown docs should work in harmony:
- clean read order
- less duplication
- clear source-of-truth hierarchy
- easier implementation planning
- easier identification of what still exists, what is missing, and what remains human-gated
