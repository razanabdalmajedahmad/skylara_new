# Docs Read Order and Structure

## Goal
Make it easy for Cursor and Claude to understand how to use the markdown documentation without getting lost in duplicate, historical, or aspirational files.

## Top-level rules
1. Trust the codebase first.
2. Use canonical truth and current-state architecture before broad specs.
3. Treat prompt docs as helpers, not primary truth.
4. Treat archive docs as historical unless the task is explicitly historical.
5. Do not invent behavior that is not in the repo.

## Recommended read order for any serious task
1. `CLAUDE.md`
2. `docs/00_Master_Index.md`
3. `docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
4. `docs/ARCHITECTURE_CURRENT_STATE.md`
5. `docs/SkyLara_Final_Implementation_Spec.md`
6. `docs/README.md`
7. `docs/RUNBOOK.md`
8. `docs/API.md`
9. `docs/INTEGRATIONS.md`
10. module-specific docs only as needed

## Module-specific reading examples

### Mobile
- `docs/mobile/SkyLara_Mobile_UI_Refresh_Spec.md`
- `docs/mobile/SkyLara_Cursor_Implementation_Prompt.md`
- `docs/SkyLara_Mobile_Implementation.md`
- `docs/SkyLara_Mobile_Onboarding_CheckIn_Gear_UX_Master_Spec.md`
- `docs/Mobile_Gap_Analysis.md`

### Super Admin
- `docs/super-admin/SkyLara_Super_Admin_Documentation_Index.md`
- `docs/super-admin/SkyLara_Super_Admin_Overview.md`
- `docs/super-admin/SkyLara_Super_Admin_Modules.md`
- `docs/super-admin/SkyLara_Super_Admin_RBAC_and_Audit.md`
- `docs/super-admin/SkyLara_Super_Admin_QA_Checklist.md`
- `docs/super-admin/SkyLara_Super_Admin_Change_Policy.md`

### Readiness Calendar
- `docs/SkyLara_Readiness_Calendar_PRD.md`
- `docs/SkyLara_Readiness_Calendar_PR_Summary.md`
- `docs/SkyLara_Readiness_Calendar_Migration_0032_Decision.md`
- `docs/SkyLara_Readiness_Calendar_Reminder_Dispatch_Plan.md`
- `docs/SkyLara_Manual_QA_Checklist_2026-04-17.md`
- `docs/SkyLara_Pending_Human_Decisions_2026-04-17.md`

## What to ignore unless needed
- duplicate prompt docs
- archive docs
- old gap docs that contradict current-state truth
- files with names like `Final_Claude_Prompt_*` unless the task explicitly asks for them

## Task execution discipline
For any task, the agent should answer:
1. what already exists
2. what is actually missing
3. which docs are relevant
4. which files should be edited
5. what is risky
6. how it will be verified
