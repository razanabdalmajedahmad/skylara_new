# SkyLara Super Admin Documentation Spec

## Purpose
Create documentation for the Super Admin area so future contributors and operators can understand what it is, who can access it, how it works, and what must be reviewed before changes are merged.

This documentation should be written for:
- product owners
- engineers
- QA
- operations
- future maintainers

## Documentation goals
1. Explain the role of Super Admin in SkyLara
2. Define permissions and boundaries
3. Document main modules and flows
4. Clarify where UI, logic, and audit expectations live
5. Provide safe change guidance for future development

## Required documentation structure

### 1. Overview
- What Super Admin is
- Why it exists
- Who uses it
- What risks exist if changes are made carelessly

### 2. Access and permissions
Document:
- who can access Super Admin
- how access is granted
- what should remain restricted
- whether actions need audit logging
- what actions are sensitive or destructive

### 3. Main modules
Create sections for each module that exists today. For each one include:
- purpose
- main actions
- important fields
- downstream impact
- validation or safeguards
- audit expectations
- known limitations

Potential modules to document if they exist:
- users
- roles and permissions
- dropzones
- aircraft
- loads
- camps
- booking types
- policies
- reminders
- notifications
- teams
- readiness-related settings
- audit logs
- integrations
- payment-related admin views

### 4. Operational rules
Document the core rules that admins must understand, such as:
- what can be changed live
- what should be changed carefully
- what requires human approval
- what needs legal, operator, or safety review
- what should never be edited without traceability

### 5. UI guidance
For Super Admin screens, document:
- hierarchy expectations
- status color rules
- destructive action patterns
- form validation expectations
- filter/search expectations
- empty, loading, and error states

### 6. Audit and traceability
Document:
- which actions must write to audit logs
- which entities are sensitive
- what before/after data should be preserved
- what must never happen without traceability

### 7. QA expectations
For each critical Super Admin surface, define:
- happy path checks
- validation checks
- permission checks
- regression checks
- destructive action checks
- audit verification checks

### 8. Future change policy
Any future change to Super Admin should state:
- scope
- non-goals
- affected modules
- audit impact
- permission impact
- rollout risk
- rollback path

## Recommended deliverables
Create the following repo docs over time:
1. `docs/SkyLara_Super_Admin_Overview.md`
2. `docs/SkyLara_Super_Admin_Modules.md`
3. `docs/SkyLara_Super_Admin_RBAC_and_Audit.md`
4. `docs/SkyLara_Super_Admin_QA_Checklist.md`
5. `docs/SkyLara_Super_Admin_Change_Policy.md`

## Definition of done
The Super Admin documentation is complete when:
- a new engineer can understand the area without guessing
- product and ops can review behavior safely
- sensitive actions are clearly documented
- audit expectations are explicit
- QA knows what to test before merge
