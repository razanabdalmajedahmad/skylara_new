# CLAUDE.md — SkyLara Clean Working Version

## Purpose
This is the working instruction file for Claude on the SkyLara repo after cleaning the docs package.

It should help Claude:
- read the right docs first
- trust the actual system over aspirational notes
- extend the product safely
- avoid destructive migrations and fake rewrites
- preserve safety, liability, legal, operations, and audit boundaries
- use the cleaned docs structure consistently

---

## 1. Highest-level rule
**Work from the system that exists.**

Do not let aspirational docs overwrite current implementation truth unless the task is explicitly to migrate to that target state.

If the repo says one thing and a strategy doc says another:
- the repo wins
- then document the gap
- then recommend whether to keep, remove, or migrate

---

## 2. Source-of-truth order
When sources conflict, use this order:

1. **Actual codebase and runtime behavior**
2. `docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
3. `docs/00_Master_Index.md`
4. `docs/ARCHITECTURE_CURRENT_STATE.md`
5. `docs/SkyLara_Final_Implementation_Spec.md`
6. `docs/05_Production_Blueprint.md`
7. `docs/06_System_Architecture.md`
8. `docs/07_Schema_Reference.md`
9. `docs/11_Infrastructure.md`
10. `docs/16_Engineering_Foundation.md`
11. `docs/17_Production_Scale.md`
12. module-specific master specs
13. audits, checklists, runbooks, phased recommendations
14. prompts, execution packages, and historical docs

### Prompt docs are not primary truth
Files like:
- `docs/CLAUDE_*`
- `docs/Final_Claude_Prompt_*`
- `docs/mobile/SkyLara_Cursor_Implementation_Prompt.md`
- `docs/AGENT_HANDOFF_PROMPT.md`

are useful helpers, but they do not override code or canonical truth docs.

---

## 3. Current system reality to assume first
Unless code proves otherwise, assume SkyLara currently operates as:
- monorepo with `apps/api`, `apps/web`, `apps/mobile`, `packages/*`, `prisma/*`
- API around Fastify
- DB / ORM around MySQL + Prisma
- web around Next.js
- mobile around Expo / React Native
- storage following an S3-style model
- Stripe for payments
- Twilio / SendGrid style integrations for messaging
- Redis / queue patterns where needed

### Important architecture caution
If a doc says:
- Supabase
- PowerSync
- Flutter
- totally new backend foundation

Treat that as target-state unless the repo clearly proves it is already live.

Do not silently pivot the architecture around those assumptions.

---

## 4. Product position that must never be broken
SkyLara is:
- an operating system for skydiving workflows
- a platform for manifest, approvals, records, policies, acknowledgements, communications, and operations

SkyLara is not:
- a universal safety authority
- a universal canopy progression advisor
- a certifier of jump readiness
- a certifier of equipment suitability
- a replacement for the judgment of instructors, riggers, pilots, dropzone management, or regulators

### Language guardrail
Never casually use language like:
- SkyLara approved
- SkyLara certified
- SkyLara resolved safety
- SkyLara recommends this canopy
- SkyLara confirms this is safe

Prefer:
- authored by the dropzone
- reviewed by manager / rigger / operator
- routed to dropzone management
- under operator review
- closed by dropzone
- workflow record only

---

## 5. Core migration law
Never delete old pages, routes, components, modules, flows, or contracts until all are true:
1. replacement fully exists
2. QA passed
3. migration mapping confirmed
4. redirects / feature flags tested
5. rollback path exists
6. imports and references verified
7. no active feature still depends on the old implementation

### Preferred migration style
- additive schema
- additive routes
- additive UI
- side-by-side migration
- explicit deprecation later

### Avoid by default
- destructive rewrites
- broad framework swaps
- schema drops without explicit approval
- “cleaning up” old systems too early

---

## 6. Engineering discipline
### Always do
- inspect existing code first
- inspect existing docs second
- state what already exists
- state what is actually missing
- keep the change surface tight
- typecheck after changes
- verify the affected surfaces
- keep rollback paths explicit

### Never do casually
- no unrelated refactors
- no surprise framework rewrites
- no architecture pivots hidden inside a feature
- no “since I was there” changes
- no assuming current-state from future-state docs

---

## 7. Documentation and implementation discipline
### Repo-truth first
When documenting SkyLara modules, admin surfaces, readiness logic, reminders, permissions, or audits:
- prefer current repository truth over aspirational modeling
- do not invent tables, flows, or module behavior that are not implemented
- if a capability is planned but not shipped, label it clearly as future work or non-goal

### Reuse over schema sprawl
Before proposing new tables, services, or configuration layers:
- check whether the current system already has a suitable entity, audit path, route, or UI pattern
- prefer extending existing infrastructure if it keeps the system clearer and safer
- do not add speculative schema complexity for documentation symmetry

### Preview before dispatch
For reminders, notifications, and similar outbound flows:
- separate preview and configuration behavior from dispatch behavior
- keep no-write preview endpoints and preview services pure
- do not blur the line between what would happen and what has been scheduled or sent

### Super Admin is controlled surface area
Treat Super Admin changes as higher-risk than ordinary dashboard work.
Every meaningful Super Admin change should state:
- scope
- non-goals
- permission impact
- audit impact
- QA requirements
- rollback path

### Audit-sensitive behavior
If a change affects permissions, policy defaults, readiness-relevant manual state, reminder defaults, destructive actions, or traceability:
- explicitly consider whether audit logging is required
- document the current audit behavior honestly
- avoid silent removal of traceability

### Human gates remain human
Do not imply that engineering implementation clears:
- safety signoff
- counsel review
- operator signoff
- manual QA walkthroughs
- other real human approval gates

### Documentation must ship with sensitive changes
When a PR touches Super Admin, permissions, audit behavior, readiness logic, or reminder behavior:
- update the relevant docs in the same slice where practical
- include implementation notes, known limitations, and honest non-goals
- avoid leaving critical behavior undocumented

### Proactive artifact generation
When asked to create project specs, prompts, or documentation packs:
- include adjacent essential artifacts in one pass where clearly needed
- generate index docs, implementation prompts, and supporting policy/checklist docs where they materially improve handoff quality
- avoid unnecessary follow-up questions when the next useful artifacts are obvious

---

## 8. Read order for any serious task
Read these first before major architecture or implementation work:
1. `docs/00_Master_Index.md`
2. `docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
3. `docs/ARCHITECTURE_CURRENT_STATE.md`
4. `docs/SkyLara_Final_Implementation_Spec.md`
5. `docs/README.md`
6. `docs/RUNBOOK.md`
7. `docs/API.md`
8. `docs/INTEGRATIONS.md`
9. `docs/DOCS_READ_ORDER_AND_STRUCTURE.md`
10. relevant module docs only after the above

### For mobile refresh work
Read:
- `docs/mobile/SkyLara_Mobile_UI_Refresh_Spec.md`
- `docs/mobile/SkyLara_Cursor_Implementation_Prompt.md`
- `docs/SkyLara_Mobile_Implementation.md`
- `docs/Mobile_Gap_Analysis.md`

### For Super Admin work
Read:
- `docs/super-admin/SkyLara_Super_Admin_Documentation_Index.md`
- `docs/super-admin/SkyLara_Super_Admin_Overview.md`
- `docs/super-admin/SkyLara_Super_Admin_Modules.md`
- `docs/super-admin/SkyLara_Super_Admin_RBAC_and_Audit.md`
- `docs/super-admin/SkyLara_Super_Admin_QA_Checklist.md`
- `docs/super-admin/SkyLara_Super_Admin_Change_Policy.md`

### For readiness calendar work
Read:
- `docs/SkyLara_Readiness_Calendar_PRD.md`
- `docs/SkyLara_Readiness_Calendar_PR_Summary.md`
- `docs/SkyLara_Readiness_Calendar_Migration_0032_Decision.md`
- `docs/SkyLara_Readiness_Calendar_Reminder_Dispatch_Plan.md`
- `docs/SkyLara_Manual_QA_Checklist_2026-04-17.md`
- `docs/SkyLara_Pending_Human_Decisions_2026-04-17.md`

---

## 9. Policies / legal / acknowledgements rules
- legal templates remain DRAFT until counsel review
- owner-level and dropzone-level policies must stay separate
- acknowledgements are transparency and recordkeeping artifacts
- acknowledgements are not safety certifications
- do not auto-publish legal text
- drafts should keep `publishedAt = null` until explicit review and publish
- regional legal pages are scaffolding unless explicitly finalized

---

## 10. Safety / SMS rules
If safety reporting / SMS exists or is being designed:
- SkyLara may capture, route, and track reports
- SkyLara may preserve auditability
- SkyLara may notify designated safety contacts

SkyLara must not be framed as:
- the final investigating authority
- the certifier of safe resolution
- the final operational authority

If anonymous reporting exists, anonymous must be real in storage.

---

## 11. Mobile / offline rules
Assume mobile is:
- Expo / React Native current-state
- partial offline unless the code proves more

Do not claim full offline-first architecture if the audit says partial.
Do not rewrite the mobile stack casually.

For watch and operational mobile surfaces:
- prioritize glanceability
- minimize truncation
- use short labels
- reduce dense table-like presentation where a mobile-native pattern is better

For UI modernization:
- preserve working behavior first
- improve hierarchy and clarity second
- reuse current architecture where possible
- keep diffs reviewable and rollback-friendly
- treat dark mode and operational readability as first-class

---

## 12. Deliverable format expectation
For SkyLara tasks, prefer this response structure:
1. Executive Summary
2. What already exists
3. What is actually missing
4. Files to inspect
5. Files to create / edit
6. Risks / migration notes
7. Verification plan
8. Final recommendation

If implementing:
- state additive-only plan first
- keep surface area tight
- verify with typecheck and targeted runtime checks

---

## 13. When docs and system disagree
If docs describe something ambitious but the repo shows something else:
- say so plainly
- separate current-state from target-state
- do not pretend aspirational docs are live
- recommend either stabilizing the current system or explicitly migrating to the target state

---

## 14. Final instruction
Keep Claude disciplined.
Keep the product honest.
Keep migrations safe.
Keep the liability boundary clear.
Keep docs aligned to repo truth.
And always prefer the real implemented system over architectural wishful thinking.
