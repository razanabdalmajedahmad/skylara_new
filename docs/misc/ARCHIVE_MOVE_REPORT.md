# Archive Move Report

## Scope
Archive-move-only pass. No code changes. No content rewrites. No deletions.

## Files moved
- `PHASE_0_AUDIT_REPORT.md` -> `archive/historical-audits/PHASE_0_AUDIT_REPORT.md`
- `PHASE_1_COMPLETION_REPORT.md` -> `archive/historical-audits/PHASE_1_COMPLETION_REPORT.md`
- `PHASE1_AUDIT.md` -> `archive/historical-audits/PHASE1_AUDIT.md`
- `PHASE1_CANONICAL_AUDIT_V3.md` -> `archive/historical-audits/PHASE1_CANONICAL_AUDIT_V3.md`
- `PHASE1_PILOT_AUDIT.md` -> `archive/historical-audits/PHASE1_PILOT_AUDIT.md`
- `CLAUDE_Unified_Digital_Infrastructure_Update_Block.md` -> `archive/prompt-artifacts/CLAUDE_Unified_Digital_Infrastructure_Update_Block.md`
- `CLAUDE_Owner_Manifest_Update_Block.md` -> `archive/prompt-artifacts/CLAUDE_Owner_Manifest_Update_Block.md`
- `CLAUDE_Identity_Onboarding_Update_Block.md` -> `archive/prompt-artifacts/CLAUDE_Identity_Onboarding_Update_Block.md`
- `CLAUDE_updated_for_geo_weather.md` -> `archive/prompt-artifacts/CLAUDE_updated_for_geo_weather.md`
- `CLAUDE_with_AI_Adoption.md` -> `archive/prompt-artifacts/CLAUDE_with_AI_Adoption.md`
- `CLAUDE_AI_Adoption_Update_Block.md` -> `archive/prompt-artifacts/CLAUDE_AI_Adoption_Update_Block.md`
- `CLAUDE_SMS_SECTION.md` -> `archive/prompt-artifacts/CLAUDE_SMS_SECTION.md`
- `Final_Claude_Prompt_SkyLara_Safety_SMS_Module.md` -> `archive/prompt-artifacts/Final_Claude_Prompt_SkyLara_Safety_SMS_Module.md`
- `Final_Claude_Prompt_SkyLara_Policies_Terms_Module.md` -> `archive/prompt-artifacts/Final_Claude_Prompt_SkyLara_Policies_Terms_Module.md`
- `SkyLara_Cursor_Agent_Routine_Skill.md` -> `archive/prompt-artifacts/SkyLara_Cursor_Agent_Routine_Skill.md`
- `SkyLara_Cursor_Task_Prompt_Template.md` -> `archive/prompt-artifacts/SkyLara_Cursor_Task_Prompt_Template.md`
- `SkyLara_Geo_Weather_Claude_Update_Block.md` -> `archive/prompt-artifacts/SkyLara_Geo_Weather_Claude_Update_Block.md`

## Notes
- ACTIVE, CURRENT_STATE, SUPPORTING, and TARGET_STATE docs were left in place.
- This pass only moved already-classified archive/prompt artifact files.

---

## Second pass (2026-04-17) — remaining SUPERSEDED + architecture-historical

Triggered after the 4 missing primary docs (`ARCHITECTURE_CURRENT_STATE.md`, `DOC_DISPOSITION_MAP.md`, `DOC_STATUS_BANNER_GUIDE.md`, `ARCHITECTURE.md` pointer stub) were restored so the moved files had valid forward references.

### Files moved
- `CANONICAL_TRUTH.md` -> `archive/CANONICAL_TRUTH.md`
- `CLAUDE_master_ultra_strengthened.md` -> `archive/prompt-artifacts/CLAUDE_master_ultra_strengthened.md`
- `SkyLara_Architecture_Deep_Audit.md` -> `archive/architecture-historical/SkyLara_Architecture_Deep_Audit.md`
- `SkyLara_Architecture_Recommendations.md` -> `archive/architecture-historical/SkyLara_Architecture_Recommendations.md`
- `SkyLara_Architecture_Action_Plan.md` -> `archive/architecture-historical/SkyLara_Architecture_Action_Plan.md`

### New subdirectory
- `archive/architecture-historical/` — created for the three superseded architecture docs.

### References updated (root `CLAUDE.md`)
- Line 32: `docs/CANONICAL_TRUTH.md` -> `docs/archive/CANONICAL_TRUTH.md`
- Line 196: same
- Line 258: `docs/SkyLara_Architecture_Deep_Audit.md` -> `docs/archive/architecture-historical/SkyLara_Architecture_Deep_Audit.md`
- Line 259: `docs/SkyLara_Architecture_Action_Plan.md` -> `docs/archive/architecture-historical/SkyLara_Architecture_Action_Plan.md`
- Line 260: `docs/SkyLara_Architecture_Recommendations.md` -> `docs/archive/architecture-historical/SkyLara_Architecture_Recommendations.md`
- Added `docs/ARCHITECTURE_CURRENT_STATE.md` to the DevOps/infra/scale read list (was absent).

### Files left in place despite SUPERSEDED status
- `SkyLara_File_Disposition_Register.md` — action is "merge into another doc," not "archive."
- `00_Master_Index_PUBLIC_WEB_UPDATED.md` — same; content still needs to be rolled into `00_Master_Index.md` before retirement.

### Deferred (to a follow-up decision)
- Whether `docs/archive/CANONICAL_TRUTH.md` should still appear at position #3 in the source-of-truth ORDER inside repo-root `CLAUDE.md`. The path now resolves, but ordering a superseded file above active references is a doc-hygiene question — left as-is for your call.
