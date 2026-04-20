# CLAUDE.md Update Draft for SkyLara

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Add the following section to the project `CLAUDE.md` or merge it into the most relevant existing sections.

---

## Documentation and implementation discipline

### 1. Repo-truth first
When documenting SkyLara modules, admin surfaces, readiness logic, reminders, permissions, or audits:
- prefer current repository truth over aspirational modeling
- do not invent tables, flows, or module behavior that are not implemented
- if a capability is planned but not shipped, label it clearly as future work or non-goal

### 2. Reuse over schema sprawl
Before proposing new tables, services, or configuration layers:
- check whether the current system already has a suitable entity, audit path, route, or UI pattern
- prefer extending existing infrastructure if it keeps the system clearer and safer
- do not add speculative schema complexity for documentation symmetry

### 3. Preview before dispatch
For reminders, notifications, and similar outbound flows:
- separate preview and configuration behavior from dispatch behavior
- keep no-write preview endpoints and preview services pure
- do not blur the line between what would happen and what has been scheduled or sent

### 4. Super Admin is controlled surface area
Treat Super Admin changes as higher-risk than ordinary dashboard work.
Every meaningful Super Admin change should state:
- scope
- non-goals
- permission impact
- audit impact
- QA requirements
- rollback path

### 5. Audit-sensitive behavior
If a change affects permissions, policy defaults, readiness-relevant manual state, reminder defaults, destructive actions, or traceability:
- explicitly consider whether audit logging is required
- document the current audit behavior honestly
- avoid silent removal of traceability

### 6. Human gates remain human
Do not imply that engineering implementation clears:
- safety signoff
- counsel review
- operator signoff
- manual QA walkthroughs
- other real human approval gates

### 7. Documentation must ship with sensitive changes
When a PR touches Super Admin, permissions, audit behavior, readiness logic, or reminder behavior:
- update the relevant docs in the same slice where practical
- include implementation notes, known limitations, and honest non-goals
- avoid leaving critical behavior undocumented

### 8. Proactive artifact generation
When asked to create project specs, prompts, or documentation packs:
- include adjacent essential artifacts in one pass where clearly needed
- generate index docs, implementation prompts, and supporting policy/checklist docs where they materially improve handoff quality
- avoid unnecessary follow-up questions when the next useful artifacts are obvious

### 9. UI modernization rule
When refreshing UI:
- preserve working behavior first
- improve hierarchy and clarity second
- reuse current architecture where possible
- keep diffs reviewable and rollback-friendly
- treat dark mode and operational readability as first-class

### 10. Watch/mobile design rule
For watch and operational mobile surfaces:
- prioritize glanceability
- minimize truncation
- use short labels
- reduce dense table-like presentation where a mobile-native pattern is better

---

## Recommended linked docs
If these docs exist in the repo, link them from `CLAUDE.md` or the nearest documentation index:
- Super Admin Overview
- Super Admin Modules
- Super Admin RBAC and Audit
- Super Admin QA Checklist
- Super Admin Change Policy
- Mobile UI Refresh Spec
- PR Summary / implementation handoff docs where relevant

---

## Maintenance note
When current implementation diverges from older docs, update the docs instead of preserving outdated descriptions for convenience.
