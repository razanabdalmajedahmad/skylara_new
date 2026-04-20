# SkyLara Super Admin Documentation Index

## Purpose
This file is the entry point for the Super Admin documentation set. It links the core documents that define what Super Admin is, how it should be controlled, how it should be tested, and how future changes should be reviewed.

## Documentation set
1. `SkyLara_Super_Admin_Overview.md`
   - high-level purpose, boundaries, and operating principles

2. `SkyLara_Super_Admin_Modules.md`
   - module-by-module documentation structure and working inventory

3. `SkyLara_Super_Admin_RBAC_and_Audit.md`
   - permission expectations, sensitive action rules, and audit guidance

4. `SkyLara_Super_Admin_QA_Checklist.md`
   - manual QA and regression checklist for sensitive admin surfaces

5. `SkyLara_Super_Admin_Change_Policy.md`
   - PR, merge, rollback, and documentation rules for Super Admin changes

## Related implementation docs
6. `SkyLara_Mobile_UI_Refresh_Spec.md`
   - mobile and watch UI refresh implementation brief

7. `SkyLara_Cursor_Implementation_Prompt.md`
   - direct Cursor implementation prompt and PR-against-main explanation

8. `SkyLara_Super_Admin_Documentation_Spec.md`
   - documentation structure brief for future Super Admin docs

## Recommended repo placement
Place these files under a consistent docs structure, for example:
- `docs/super-admin/Overview.md`
- `docs/super-admin/Modules.md`
- `docs/super-admin/RBAC_and_Audit.md`
- `docs/super-admin/QA_Checklist.md`
- `docs/super-admin/Change_Policy.md`
- `docs/super-admin/Index.md`

## Recommended next action
Have Cursor:
1. move these docs into the repo `docs/` structure
2. interlink them
3. replace generic placeholders with repo-truth detail from the current implementation
4. update any main project guidance file if documentation standards or operating rules need to be preserved

## Documentation rule
These files should be treated as living docs. When the product changes in ways that affect:
- permissions
- audit behavior
- Super Admin modules
- reminder behavior
- readiness interpretation
- destructive actions
the relevant docs should be updated in the same PR where practical.

## Final note
This index is the starting point for all Super Admin documentation and should be the first file linked from any future documentation landing page.
