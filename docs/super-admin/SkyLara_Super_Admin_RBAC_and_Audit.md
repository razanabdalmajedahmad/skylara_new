# SkyLara Super Admin RBAC and Audit

## Purpose
This document defines the baseline expectations for access control and audit behavior in the Super Admin area.

Super Admin must never assume trust by default. Access must be explicit, role-based, and reviewed. Audit behavior must focus on sensitive or high-impact actions that change platform state, permissions, policy interpretation, or operational trust.

---

## RBAC principles
1. Least privilege first
2. Separate view access from edit access
3. Separate edit access from destructive access
4. Sensitive actions should require stronger control than simple content edits
5. Super Admin access should never be broad without clear business ownership
6. Human-gated reviews remain human-gated even if the UI permits setup work

---

## Access levels to document
Every Super Admin module should identify at least these levels where relevant:
- no access
- read only
- edit limited fields
- edit full module
- destructive/admin-only actions
- audit visibility

If the product already has a different model, map it clearly to equivalent behavior.

---

## Recommended role categories
These are documentation categories, not a mandate to invent new app roles.

### 1. Platform Super Admin
Use for highest-trust internal maintainers only.

Typical powers:
- broad read access
- sensitive configuration access
- audit visibility
- ability to manage permissions where allowed

### 2. Ops Admin
Use for controlled operational management.

Typical powers:
- operational entity management
- some configuration edits
- no unrestricted permission editing
- limited destructive authority

### 3. Support Admin
Use for investigation and controlled support actions.

Typical powers:
- read access to operational state
- limited user support edits
- no policy or permission management
- no risky destructive actions

### 4. Finance/Commercial Admin
Use where commercial or payment visibility exists.

Typical powers:
- read payment-related state
- limited controlled adjustments if explicitly supported
- no unrelated operational or permission authority

### 5. Audit/Compliance Reviewer
Use for traceability and oversight.

Typical powers:
- read audit logs
- read sensitive histories
- no editing rights unless separately granted

---

## Permission model expectations
Every sensitive module should document:
- who can view it
- who can edit it
- who can perform destructive actions
- whether changes are audited
- whether changes require confirmation
- whether changes need secondary review outside engineering

---

## Sensitive action categories
The following classes of actions should be considered high sensitivity:

### Access and permission changes
Examples:
- changing a user role
- expanding admin rights
- changing module access scope

Audit expectation:
- always auditable

### Policy changes
Examples:
- readiness-related policy changes
- reminder default changes
- thresholds or block logic changes

Audit expectation:
- auditable
- include before/after values
- ideally include actor and timestamp

### Operational configuration changes
Examples:
- dropzone config
- aircraft capacity or status
- camp defaults with participant impact
- booking-type defaults that affect future behavior

Audit expectation:
- auditable where the change can affect operations or user-visible behavior

### Manual overrides
Examples:
- readiness-related overrides
- manual blocks
- financial-status-related manual changes if supported

Audit expectation:
- auditable
- rationale field strongly recommended where feasible

### Destructive actions
Examples:
- deletion
- deactivation
- archival that changes operational availability
- disconnecting critical integrations

Audit expectation:
- auditable
- confirmation required
- rollback path should be considered

---

## What should usually be auditable
Use this as the baseline list:
- role assignment changes
- permission changes
- user status changes
- policy changes
- reminder-profile changes
- booking-type default changes
- camp-level configuration changes with participant impact
- readiness-related manual changes
- dropzone operational setting changes
- aircraft state changes that affect operations
- destructive actions
- template/config changes for notifications where meaningful

---

## Minimum audit payload expectations
Where an audit log is written, it should preserve as much of the following as possible:
- entity type
- entity id
- actor identity
- action type
- timestamp
- before snapshot
- after snapshot
- contextual note or rationale where supported

If only part of this exists today, document the current truth and identify gaps honestly.

---

## What should not be editable casually
The following should be treated as high-friction or read-mostly unless there is a strong reason:
- audit log records
- historical notification delivery truth
- permission definitions without strong controls
- readiness interpretation fields that can mislead operators
- live-sensitive operational settings without traceability

---

## UI expectations for RBAC and audit safety
Super Admin UI should:
- hide or disable unauthorized actions clearly
- avoid exposing destructive actions with equal visual weight
- present confirmations for risky actions
- show status and scope clearly before changes are saved
- not imply capability where the user lacks permission

---

## QA expectations for RBAC
Every critical Super Admin flow should be tested for:
- authorized happy path
- unauthorized access rejection
- read-only versus edit distinction
- destructive action gating
- audit write verification for sensitive changes
- visibility differences by role if supported

---

## Change review checklist
For any PR touching Super Admin access or audit behavior, reviewers should ask:
- does this expand access scope
- does this remove a safeguard
- does this touch a sensitive module
- should this action now be audited
- does the UI clearly reflect permission boundaries
- is there a rollback or mitigation path

---

## Final rule
If there is uncertainty over whether an action should be permission-gated or audited, bias toward stronger control until a product and engineering owner explicitly decide otherwise.
