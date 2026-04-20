# SkyLara Super Admin Change Policy

## Purpose
This document defines how changes to the Super Admin area should be proposed, implemented, reviewed, tested, and merged.

Super Admin changes are higher risk than ordinary UI changes because they can affect platform behavior, permissions, operations, notifications, readiness interpretation, and audit trust.

---

## Core policy
Any change to Super Admin must clearly state:
- what is changing
- why it is changing
- what modules are affected
- whether permissions are affected
- whether audit behavior is affected
- whether human review is required beyond engineering
- what the rollback path is

---

## Required PR structure
Every PR touching Super Admin should include:

### 1. Scope
What exactly is included in the change.

### 2. Non-goals
What is intentionally not being changed.

### 3. Affected modules
Which Super Admin modules are touched.

### 4. Risk summary
What could go wrong if the change is incorrect.

### 5. Access impact
Does this change:
- expand who can access something
- change edit authority
- introduce destructive capability
- alter visibility rules

### 6. Audit impact
Does this change:
- add new audit writes
- remove existing audit behavior
- change before/after payload shape
- affect traceability expectations

### 7. QA plan
What needs to be tested manually and automatically.

### 8. Rollback plan
How to reverse the change safely if needed.

---

## Change categories

### Category A: Visual-only change
Examples:
- spacing
- typography
- layout polish
- non-functional hierarchy improvements

Requirements:
- scope and non-goals
- screenshot evidence
- regression QA
- confirmation that permissions and audit behavior are untouched

### Category B: Workflow/UI behavior change
Examples:
- form flow updates
- new filters
- new action placement
- different create/edit interaction

Requirements:
- clear UX rationale
- permission review
- validation review
- manual QA

### Category C: Access or permission change
Examples:
- role behavior changes
- new admin actions
- exposure of previously hidden modules

Requirements:
- strict review
- explicit access mapping
- manual QA
- audit review
- strong rollback path

### Category D: Policy or readiness-impacting change
Examples:
- reminder defaults
- readiness-related manual controls
- booking-type or policy precedence changes

Requirements:
- explicit operational review
- manual QA
- audit review
- human decision trace where applicable

### Category E: Destructive or traceability-sensitive change
Examples:
- delete/deactivate actions
- audit behavior changes
- actions that affect compliance or investigations

Requirements:
- highest review standard
- clear confirmation pattern
- rollback or mitigation path
- manual QA required

---

## Human review gates
Some changes may require review beyond engineering. These remain human decisions and must not be treated as auto-clearable by implementation alone.

Examples:
- safety-related workflow implications
- legal or counsel-reviewed policy behavior
- operator-trust or operations-signoff changes
- changes that alter how human decisions are represented in product

---

## Implementation rules
When changing Super Admin:
- prefer repo-truth over aspirational modeling
- reuse existing infrastructure where practical
- avoid speculative schema growth
- separate preview from dispatch or side-effecting behavior
- preserve working flows
- keep changes reviewable and bounded

---

## Documentation rule
If a PR changes Super Admin meaningfully, update or add documentation for:
- overview impact
- module behavior
- RBAC or audit expectations
- QA requirements
- known limitations

Documentation should be treated as part of the change, not optional follow-up.

---

## Audit policy
If uncertainty exists over whether a Super Admin action should be audited:
- bias toward auditing
- document current truth
- escalate for product/engineering decision if needed

If uncertainty exists over whether a user should be able to access a sensitive action:
- bias toward stronger restriction until decided otherwise

---

## Merge requirements
A Super Admin PR should not merge until:
- scope is documented
- permissions impact is understood
- audit impact is understood
- QA is completed for touched risk areas
- screenshots or evidence are provided for UI changes
- known limitations are stated honestly

---

## Rollback expectations
Every non-trivial Super Admin change should identify one of:
- code rollback only
- config rollback
- data rollback
- partial mitigation if full rollback is not possible

Do not assume rollback is obvious.

---

## Final rule
Super Admin changes should be treated as controlled platform changes, not casual dashboard edits. When in doubt, choose the safer, more explicit, and more auditable path.
