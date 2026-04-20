# Final Cursor Prompt

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use this as the main execution prompt for Cursor.

Implement the SkyLara mobile UI refresh and documentation pack on a feature branch, then open a PR targeting `main`.

## Objectives
1. Refresh the existing SkyLara mobile app UI and Apple Watch companion UI without redesigning from scratch.
2. Preserve current business logic, navigation, APIs, and working flows.
3. Improve hierarchy, spacing, card design, typography, action clarity, dark mode quality, and watch glanceability.
4. Add the generated documentation files into the repo docs structure and link them together.
5. Update `CLAUDE.md` if needed so the project retains the new documentation and implementation discipline.

## Implementation scope
Touch these mobile/watch areas:
- Home / Dashboard
- My Loads
- Load Builder
- Transaction History
- Activity Log
- OAuth provider screen
- Dark mode polish
- Apple Watch quick-action and load-related screens

Use the existing spec docs as the source of truth:
- `docs/mobile/SkyLara_Mobile_UI_Refresh_Spec.md`
- `docs/mobile/SkyLara_Cursor_Implementation_Prompt.md`
- `docs/super-admin/SkyLara_Super_Admin_Documentation_Spec.md`
- `docs/super-admin/SkyLara_Super_Admin_Overview.md`
- `docs/super-admin/SkyLara_Super_Admin_Modules.md`
- `docs/super-admin/SkyLara_Super_Admin_RBAC_and_Audit.md`
- `docs/super-admin/SkyLara_Super_Admin_QA_Checklist.md`
- `docs/super-admin/SkyLara_Super_Admin_Change_Policy.md`
- `docs/super-admin/SkyLara_Super_Admin_Documentation_Index.md`

## Documentation tasks
1. Move or recreate the generated docs inside the repo `docs/` structure.
2. Interlink them with an index page.
3. Replace generic placeholders with repo-truth details where current implementation supports it.
4. Do not invent behavior that does not exist.
5. If `CLAUDE.md` contains project operating guidance, merge in the update draft where appropriate.

## Strict rules
- Do not break existing business logic.
- Do not change backend contracts unless absolutely necessary.
- Do not invent speculative schema changes.
- Reuse existing infrastructure over adding parallel systems.
- Keep reminder preview separate from real dispatch behavior.
- Treat Super Admin, permissions, audit behavior, and readiness-related changes as sensitive.
- Human-gated reviews remain human-gated.
- Keep diffs reviewable and safe to merge.

## UI direction
- Premium operational feel
- stronger next-load hierarchy
- cleaner grid/actions on dashboard
- less table-heavy mobile presentation
- clearer destructive vs safe actions
- intentional dark mode
- better watch truncation and tap flow

## Expected deliverables
1. Updated mobile UI implementation
2. Updated watch UI implementation where applicable
3. Reusable shared UI primitives if helpful
4. Repo docs added or updated
5. `CLAUDE.md` updated if appropriate
6. Before/after screenshots
7. PR notes covering scope, non-goals, risk, known limitations, and verification

## PR target
Open the PR against `main`.

## Verification before PR
- light mode and dark mode checked
- long names and long load IDs checked
- empty/loading/error states checked
- selection states checked
- watch truncation checked
- no route regressions
- no silent permission or audit regressions
- docs linked and readable

## Final instruction
Prefer preserving working behavior, improving clarity, and documenting sensitive areas properly over doing a flashy redesign. Keep the work practical, maintainable, and merge-ready.
