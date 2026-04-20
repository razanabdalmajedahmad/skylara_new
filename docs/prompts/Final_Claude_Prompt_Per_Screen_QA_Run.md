# Final Claude Prompt — Per-Screen QA Run

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use these files together:
1. `docs/prompts/SkyLara_Button_Action_Verification_Skill.md`
2. `docs/qa/SkyLara_Per_Screen_QA_Matrix_Template.md`
3. `docs/misc/SkyLara_Bug_Report_Template.md`
4. `docs/prompts/Final_Claude_Prompt_Button_Action_Audit.md`

Goal
Run a screen-by-screen QA audit of the product and produce:
- one QA matrix per screen
- bug reports for each failing action
- a final summary of working vs broken surfaces

What I need
1. inspect the selected screens first
2. inventory every meaningful action on each screen
3. test actual behavior, not just visuals
4. fill the per-screen QA matrix
5. create a bug report for each broken or flaky action
6. classify every issue by P0 / P1 / P2
7. re-test after fixes where possible

Important rules
- do not say “screen is good” unless actions were actually tested
- check refresh persistence on save/edit/delete flows
- check hidden actions behind menus
- check permission/role states
- capture silent failures and wrong redirects
- if something cannot be verified, say so explicitly

Required output
1. Executive Summary
2. Screens tested
3. Per-screen QA matrices
4. Bug reports created
5. High-priority failures
6. Re-test checklist
7. What could not be verified
