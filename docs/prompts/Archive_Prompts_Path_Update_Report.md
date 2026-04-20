# Archive Prompts Path Update Report

Version: 2026-04-19.v1

This report summarizes the path corrections applied to the 21 markdown prompt files regenerated from `Archive.zip`.

## Why this update was needed

The older prompt files assumed documentation folders such as `core/`, `ai/`, `operations/`, and `weather/` existed directly at repo root. In the current SkyLara Web/app repo, those docs live under `app/docs/` and are typically referenced relative to repo root as `docs/...`.

The regenerated files were updated to:
- point prompt references to `docs/...` paths
- add a path note explaining the current repo structure
- clarify that the mobile app is a separate repo and should not assume the same docs root

## Global path rule now applied

- Web/app docs root: `/Users/start-tech/Documents/Claude/Projects/SkyLara Web/app/docs`
- Prompt references use `docs/...` relative to repo root
- Mobile repo is separate: `/Users/start-tech/Documents/Claude/Projects/SkyLara Mobile App`

## Updated files

### `99_Claude_Runbook.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `CLAUDE_AI_Adoption_Update_Block.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `CLAUDE_Bug_Reporting_Section.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `CLAUDE_Identity_Onboarding_Update_Block.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `CLAUDE_Owner_Manifest_Update_Block.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `CLAUDE_SMS_SECTION.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `CLAUDE_with_AI_Adoption.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `Final_Claude_Prompt_Button_Action_Audit.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `Final_Claude_Prompt_Per_Screen_QA_Run.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `Final_Claude_Prompt_SkyLara_Bug_Reporting.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `Final_Claude_Prompt_SkyLara_Manifest_Print_Profile.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `Final_Claude_Prompt_SkyLara_Policies_Terms_Module.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `Final_Claude_Prompt_SkyLara_Safety_SMS_Module.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_Button_Action_Verification_Skill.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_CLAUDE_Update_Draft.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_Cursor_Agent_Routine_Skill.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_Cursor_Task_Prompt_Template.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_Equipment_Module_Claude_Implementation_Prompt.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_Equipment_Module_Claude_Implementation_Prompt_v2.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `SkyLara_Final_Cursor_Prompt.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

### `prompt-artifacts__CLAUDE_Identity_Onboarding_Update_Block.md`
- added path note header
- uses docs/ path references
- clarifies mobile/web repo split

## Known follow-up note

Some prompt files referenced older document names that may now live in different categorized folders. The regeneration updated those references to the closest current `docs/...` location where possible. Any future repo cleanup should keep `docs/` as the canonical prefix for Web/app documentation references.

## Output bundle

The regenerated 21-file set was packaged as:

- `Archive_Prompts_Path_Updated.zip`
