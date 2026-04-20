# SkyLara Super Admin Modules

## Purpose
This document defines how Super Admin modules should be documented and reviewed. It is intended as the working inventory and structure for all major Super Admin areas.

Each module section should be expanded with repo-truth details as implementation evolves.

---

## Module template
Use this structure for each module:
- Purpose
- Main users
- Key actions
- Important fields
- Validations and safeguards
- Downstream impact
- Audit expectations
- QA expectations
- Known limitations

---

## 1. Users

### Purpose
Manage platform users, status, and internal visibility of account-level information.

### Key actions
- search user
- view user details
- update allowed profile/admin fields
- activate or deactivate access where allowed
- inspect linked entities where applicable

### Important fields
- name
- email
- status
- role assignment
- dropzone relationships
- verification or linked identity state if supported

### Safeguards
- prevent accidental destructive edits
- clearly separate editable from derived fields
- sensitive changes should be restricted and auditable

### Downstream impact
Can affect login, access, assignments, and visibility.

### Audit expectations
Role changes, access changes, and status changes should be auditable.

---

## 2. Roles and Permissions

### Purpose
Control what different actors can see and do.

### Key actions
- view roles
- assign roles
- update permission sets if supported
- inspect effective access

### Important fields
- role name
- permission keys
- scope
- assignment target
- inheritance or overrides if supported

### Safeguards
- no unclear permission toggles
- sensitive permission changes should be explicit
- destructive permission edits require strong confirmation

### Downstream impact
Affects security, access control, and operational authority.

### Audit expectations
All permission-changing actions should be auditable.

---

## 3. Dropzones

### Purpose
Manage dropzone-level master settings and operational metadata.

### Key actions
- create or edit dropzone records
- update status or metadata
- configure operational defaults
- link related entities

### Important fields
- name
- status
- timezone
- location
- operational settings
- linked aircraft or policies where relevant

### Safeguards
- timezone and operational settings should be validated
- avoid silent changes to shared defaults

### Downstream impact
Can affect loads, reminders, readiness timing, and operational displays.

### Audit expectations
Major config changes should be auditable.

---

## 4. Aircraft

### Purpose
Manage aircraft data used by operational surfaces.

### Key actions
- add aircraft
- edit aircraft details
- enable or disable aircraft
- manage operational identifiers

### Important fields
- aircraft name
- type
- capacity
- operational status
- dropzone link

### Safeguards
- capacity and status must be validated
- aircraft should not silently disappear from operational views

### Downstream impact
Affects load planning, manifesting, and operational displays.

### Audit expectations
Create, deactivate, and capacity changes should be auditable.

---

## 5. Loads

### Purpose
Provide oversight into load-related master or admin-level configuration.

### Key actions
- inspect loads
- update certain administrative states where allowed
- review load metadata

### Important fields
- load identifier
- aircraft
- status
- scheduled time
- slot capacity

### Safeguards
- avoid allowing risky live changes without operational review
- clearly distinguish admin visibility from live manifest actions

### Downstream impact
Affects operations, user visibility, and potentially safety-sensitive workflows.

### Audit expectations
Sensitive admin-side load changes should be auditable.

---

## 6. Camps

### Purpose
Manage camp-level entities, configuration, and related scheduling behavior.

### Key actions
- create camp
- edit camp details
- manage participants or settings where supported
- inspect reminder profile or booking rules

### Important fields
- camp name
- dates
- capacity
- linked booking type
- reminder profile
- participant/readiness-related fields where relevant

### Safeguards
- date logic and capacity rules must be validated
- changes with participant impact should be clear

### Downstream impact
Affects bookings, readiness, reminders, and calendar views.

### Audit expectations
Critical camp-level configuration changes should be auditable.

---

## 7. Booking Types

### Purpose
Define reusable booking behavior and defaults.

### Key actions
- create booking type
- edit defaults
- manage linked reminder/policy settings

### Important fields
- booking type name
- active state
- default behaviors
- reminder defaults
- operational flags

### Safeguards
- defaults should be explicit
- downstream precedence rules must be documented

### Downstream impact
Can affect multiple future camps or bookings.

### Audit expectations
Changes to defaults should be auditable.

---

## 8. Policies

### Purpose
Manage operational or business policies that influence behavior.

### Key actions
- create policy
- edit thresholds or rules
- activate or deactivate policies
- inspect precedence where supported

### Important fields
- policy type
- active state
- trigger values
- scope
- notes or rationale if supported

### Safeguards
- policies should not be ambiguous
- any policy affecting human/safety/legal decisions should remain human reviewed

### Downstream impact
Can affect readiness, booking behavior, notifications, and operator trust.

### Audit expectations
Policy changes should be auditable.

---

## 9. Reminders

### Purpose
Configure reminder behavior and defaults.

### Key actions
- set reminder profile
- activate or deactivate reminder rules
- preview reminder schedule if supported

### Important fields
- active state
- reminder offsets
- precedence source
- event-driven versus scheduled type

### Safeguards
- preview should remain no-write
- dispatch behavior should be separated from config behavior
- precedence between camp and booking type must be explicit

### Downstream impact
Affects communication, notification trust, and operational timing.

### Audit expectations
Reminder-profile changes should be auditable.

---

## 10. Notifications

### Purpose
Oversee templates, dispatch visibility, and delivery interpretation where exposed.

### Key actions
- inspect templates
- inspect delivery status
- manage safe defaults if supported

### Important fields
- template name
- channel
- active state
- delivery status
- failure reason if available

### Safeguards
- avoid editing live templates without review
- notification meaning must remain consistent

### Downstream impact
Affects user communication and reliability.

### Audit expectations
Template and critical notification configuration changes should be auditable.

---

## 11. Teams

### Purpose
Manage team entities tied to calendar and operational collaboration.

### Key actions
- create team
- edit team
- assign linked users or coaches if supported
- inspect team details

### Important fields
- team name
- members
- coach or owner
- active state
- linked camp or schedule context if applicable

### Safeguards
- user lookup flows should be safe and clear
- team-member changes should be understandable and reviewable

### Downstream impact
Affects calendar, booking, and participant coordination flows.

### Audit expectations
Sensitive membership changes should be auditable where required.

---

## 12. Readiness-related Settings

### Purpose
Control what readiness logic can surface or how readiness inputs are configured.

### Key actions
- inspect or update settings tied to readiness presentation
- review configuration that affects readiness interpretation

### Important fields
- fee-related state inputs
- ticket-related state inputs
- manual block or review fields
- reminder or readiness thresholds if applicable

### Safeguards
- avoid speculative schema expansion
- distinguish computed readiness from editable state
- preserve repo-truth over aspirational modeling

### Downstream impact
Affects participant readiness, calendar views, and operator trust.

### Audit expectations
Readiness-relevant manual overrides should be auditable.

---

## 13. Audit Logs

### Purpose
Provide traceability for sensitive changes.

### Key actions
- search audit logs
- filter by entity or actor
- inspect before/after snapshots where supported

### Important fields
- entity type
- entity id
- actor
- timestamp
- action
- before/after summary

### Safeguards
- logs should not be editable from UI
- search and filters should preserve trust and accuracy

### Downstream impact
Supports investigations, QA, and trust.

### Audit expectations
This module is itself the audit surface and should remain reliable.

---

## 14. Integrations

### Purpose
Manage third-party or internal integration connections if exposed through Super Admin.

### Key actions
- inspect integration status
- update limited configuration
- monitor health state where supported

### Important fields
- provider
- connection status
- last sync or activity
- failure indicators

### Safeguards
- avoid unsafe direct edits
- sensitive credentials should never be exposed casually

### Downstream impact
Can affect notifications, payments, identity, weather, and sync flows.

### Audit expectations
Sensitive configuration changes should be auditable.

---

## 15. Payment-related Admin Views

### Purpose
Provide controlled visibility into financial-related operational state without turning Super Admin into a finance back office unless intentionally designed.

### Key actions
- inspect payment status
- inspect balances or ticket interpretations where relevant
- review related operational effects

### Important fields
- balance state
- payment status
- ticket state
- linked booking or participant context

### Safeguards
- financial states must be displayed clearly
- sensitive adjustments should be tightly restricted

### Downstream impact
Affects readiness, reminders, and operational decisions.

### Audit expectations
Any manual financial-status overrides should be auditable.

---

## Next step
Each module above should be filled with repo-truth detail and linked to actual routes, entities, UI surfaces, and audit behavior.
