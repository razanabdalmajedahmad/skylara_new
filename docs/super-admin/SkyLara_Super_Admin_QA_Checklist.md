# SkyLara Super Admin QA Checklist

## Purpose
This checklist defines the minimum QA approach for Super Admin surfaces. It is intended to guide manual verification before merge and help ensure that sensitive admin functionality remains safe, understandable, and traceable.

---

## 1. General QA rules
- Test with appropriate admin and non-admin roles where possible
- Verify both happy path and failure path
- Confirm loading, empty, and error states
- Confirm validation feedback is clear
- Confirm sensitive actions do not feel too easy to execute
- Confirm audit behavior for critical actions where applicable
- Record any module-specific caveats honestly

---

## 2. Navigation and access
### Checks
- Super Admin entry point is visible only to allowed roles
- unauthorized users cannot access the routes
- direct route access is blocked correctly for non-authorized users
- read-only users do not see edit controls they should not use
- edit users do not automatically receive destructive authority

---

## 3. Forms and validation
### Checks
- required fields are enforced
- invalid inputs produce useful error messages
- save buttons are disabled or guarded appropriately
- long values display correctly
- cancelling out of a form does not accidentally persist changes
- destructive actions use confirmation where required

---

## 4. Status and hierarchy
### Checks
- status badges are readable and consistent
- warning, danger, success, and neutral states are visually distinct
- destructive actions are not visually equal to safe actions
- important metadata is easy to scan
- filters and search behave clearly

---

## 5. Audit verification
### Checks
For sensitive actions, confirm:
- an audit entry is created where expected
- entity type is correct
- entity id is correct
- actor is captured correctly
- before/after values are meaningful where supported
- actions that should not write do not create misleading audit noise

---

## 6. Role and permission checks
### Checks
- role changes are permission-gated
- users without authority cannot escalate privileges
- permission-related controls are restricted properly
- UI does not expose hidden capability through disabled but misleading controls
- sensitive permission changes are auditable

---

## 7. Module-level checklist template
Use this for each Super Admin module:
- route loads correctly
- list/search/filter works
- empty state is sensible
- details screen shows correct data
- create flow works if supported
- edit flow works if supported
- delete/deactivate flow works if supported
- validation works
- permissions work
- audit behavior works where expected
- regression check completed

---

## 8. Users module
### Checks
- search users works
- user detail loads correctly
- editable fields save correctly
- status changes behave correctly
- role-linked info displays correctly if present
- sensitive changes are gated and audited where required

---

## 9. Roles and permissions module
### Checks
- role list/detail loads
- permission assignments save correctly
- unauthorized users cannot modify roles
- destructive or broad permission changes are clearly warned
- audit entries appear for permission changes

---

## 10. Dropzones module
### Checks
- dropzone create/edit works
- timezone and config values validate
- status changes behave correctly
- linked operational settings display correctly
- config changes with downstream impact are reviewed and, where expected, audited

---

## 11. Aircraft module
### Checks
- aircraft create/edit works
- capacity validation works
- active/inactive status behaves correctly
- linked dropzone context displays correctly
- high-impact changes are auditable if designed that way

---

## 12. Loads module
### Checks
- load list/detail loads
- administrative updates are scoped correctly
- live-sensitive operations are not accidentally exposed
- status display is clear
- any sensitive admin-side edits follow permission and audit expectations

---

## 13. Camps module
### Checks
- camp create/edit works
- dates validate correctly
- capacity fields validate correctly
- linked booking type and reminder settings load correctly
- participant-affecting changes are understandable
- sensitive changes are audited where expected

---

## 14. Booking types module
### Checks
- create/edit works
- default values persist correctly
- precedence behavior is documented and clear
- active/inactive behavior is correct
- downstream-affecting changes are audited where expected

---

## 15. Policies module
### Checks
- policy create/edit works
- thresholds or rule fields validate
- active state toggles correctly
- no ambiguous policy state is displayed
- policy changes with operational impact are auditable

---

## 16. Reminders module
### Checks
- reminder profile loads correctly
- active/inactive state behaves correctly
- offset fields validate correctly
- preview remains no-write
- camp versus booking-type precedence is clear
- changes are audited if expected

---

## 17. Notifications module
### Checks
- templates or notification views load
- filters work
- statuses and failures display meaningfully
- editing, if supported, is clearly permissioned
- changes do not occur silently without audit where expected

---

## 18. Teams module
### Checks
- team create/edit loads correctly
- user lookup behaves correctly
- long names display gracefully
- membership changes are clear
- sensitive membership changes are audited where required

---

## 19. Readiness-related settings
### Checks
- readiness-relevant fields display clearly
- manual overrides are clearly separated from computed outputs
- warning/block/manual-review states are understandable
- changes that affect readiness trust are audited where expected

---

## 20. Audit logs module
### Checks
- audit log list loads
- filter/search works
- entity type and actor data display clearly
- records are not editable
- before/after views are legible and trustworthy

---

## 21. Integrations module
### Checks
- integration status displays correctly
- health/error state is visible if supported
- sensitive connection settings are not exposed casually
- any edits are tightly permissioned
- critical changes are auditable if expected

---

## 22. Payment-related admin views
### Checks
- balances and payment states display clearly
- filters work
- no ambiguous financial status wording
- any manual adjustments are tightly permissioned
- adjustments are auditable where supported

---

## 23. Regression checks
Before approving a Super Admin PR, verify:
- no route regressions
- no broken permission boundaries
- no unguarded destructive actions
- no missing validation on touched forms
- no accidental audit spam
- no silent loss of traceability
- no visual confusion between safe and dangerous actions

---

## 24. Signoff rule
Super Admin QA should not be treated as optional if the PR touches:
- permissions
- policy logic
- reminder behavior
- readiness-related manual controls
- destructive actions
- audit behavior
