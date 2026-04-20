# SkyLara Safety Reporting / SMS Module — Final MD Spec

## Purpose
This document defines the final product specification for a SkyLara Safety Reporting / SMS module.

SMS here means **Safety Management System** style reporting support inside SkyLara.
SkyLara's role is to:
- let users report hazards or concerns
- preserve a workflow record
- route reports to the relevant dropzone management or designated safety contacts
- support follow-up and closure workflows

SkyLara's role is **not** to:
- certify safety outcomes
- replace dropzone investigation authority
- become the final safety decision-maker
- claim that SkyLara resolved or approved a safety matter

## Product boundary
SkyLara is a reporting and workflow platform.
Dropzone management, safety officers, instructors, riggers, and operators remain responsible for review, investigation, action, and closure.

Use wording like:
- routed to dropzone management
- under operator review
- closed by dropzone
- escalated to designated safety contact

Do not use wording like:
- SkyLara resolved this
- SkyLara approved safety
- SkyLara certified outcome

---

## Safety Notice

### Full notice
**Safety Notice**  
You are responsible for your own safety, fitness, equipment, and insurance.  
SkyLara is a platform and does not make jump decisions or certify safety.  
If you see a hazard, unsafe practice, or serious concern, please report it.  
You may report anonymously. SkyLara will route your report to the relevant dropzone management or designated safety contact.

### Short mobile version
**See something unsafe?**  
Report it here. You may report anonymously. SkyLara will route the report to the dropzone management or designated safety contact.

---

## Core rules
1. Anonymous means truly anonymous.
2. WhatsApp may be used as an optional delivery / escalation channel only.
3. The in-app system and dashboard queue remain the primary source of truth.
4. Safety reports must be auditable.
5. Review and closure are owned by the dropzone or designated safety contacts.
6. SkyLara must never imply final safety authority.

---

## Anonymous vs identified reporting

### Anonymous report
If anonymous is selected:
- do not store userId
- do not store IP address
- do not store user-agent
- do not store device fingerprint
- do not silently link the report back to the account

Allow:
- optional callback email
- optional callback phone
- optional “I want follow-up” field

### Identified report
If identified is selected:
- store reporterUserId
- optionally store audit metadata if your privacy basis supports it
- allow direct follow-up and status updates

### Recommended default
- anonymous by default
- optional callback details

---

## Database design

### SafetyReport
Suggested fields:
- id
- dropzoneId
- eventId nullable
- loadId nullable
- manifestId nullable
- reportType
- severity
- title
- description
- isAnonymous
- reporterUserId nullable
- callbackEmail nullable
- callbackPhone nullable
- locationText nullable
- status
- assignedToUserId nullable
- closedByUserId nullable
- createdAt
- updatedAt
- closedAt nullable

### SafetyReportAttachment
Suggested fields:
- id
- safetyReportId
- fileKey
- fileName
- contentType
- sizeBytes
- uploadedAt

### SafetyReportLog
Suggested fields:
- id
- safetyReportId
- action
- actorUserId nullable
- note
- fromStatus nullable
- toStatus nullable
- createdAt

### Optional visibility / routing config
Use either:
- SafetyReportRoutingRule
or reuse existing dropzone role / notification configuration.

---

## Suggested enums

### SafetyReportType
- EQUIPMENT
- RIGGING
- AIRCRAFT
- BOARDING
- MANIFEST
- WEATHER
- LANDING_AREA
- STAFF_CONDUCT
- HARASSMENT
- MEDICAL
- EVENT
- OTHER

### SafetyReportSeverity
- INFORMATIONAL
- CONCERN
- URGENT
- IMMEDIATE_HAZARD

### SafetyReportStatus
- NEW
- UNDER_REVIEW
- ESCALATED
- AWAITING_FOLLOW_UP
- CLOSED
- ARCHIVED

### SafetyReportAction
- CREATE
- ASSIGN
- ACKNOWLEDGE
- COMMENT
- ESCALATE
- CLOSE
- REOPEN

---

## API design

### User-facing
- POST /safety-reports
- GET /me/safety-reports   (identified reports only)
- GET /safety-reports/types
- POST /safety-reports/:id/attachments/presign
- POST /safety-reports/:id/attachments

### Dashboard / reviewer
- GET /safety-reports
- GET /safety-reports/:id
- POST /safety-reports/:id/assign
- POST /safety-reports/:id/acknowledge
- POST /safety-reports/:id/escalate
- POST /safety-reports/:id/close
- POST /safety-reports/:id/reopen
- POST /safety-reports/:id/comment

### Export
- GET /safety-reports/export

---

## Dashboard UX

### Main page
`/dashboard/ops/safety-reports`

### Filters
- dropzone
- status
- severity
- type
- anonymous / identified
- assigned reviewer

### Roles
- DZ Owner
- DZ Manager
- Safety Officer
- Chief Instructor
- Chief Rigger
- Platform Admin only if required for trust/safety support

### Reviewer actions
- assign
- acknowledge
- comment
- escalate
- close
- reopen

### Status wording
Use:
- routed to dropzone management
- under operator review
- escalated
- closed by dropzone

---

## Mobile / user reporting UX

### Entry points (future placements)
- help / support
- dropzone page
- manifest
- event page
- readiness
- weather
- profile

### Form fields
- concern type
- severity
- short title
- description
- optional event/load context
- optional attachment
- anonymous toggle
- optional callback details

### Guidance text
Keep copy concise and non-legalistic.
Do not imply that SkyLara will adjudicate the issue.

---

## Notification and escalation model

### Primary system of record
- the in-app report record
- the dashboard queue

### Optional delivery channels
- in-app notification
- email
- push
- SMS
- WhatsApp

### WhatsApp rule
WhatsApp may be used only as a secondary delivery / escalation channel.
The official report must live in SkyLara.

---

## Audit / privacy / retention

### Audit
For identified reports:
- full action log
- actor
- timestamps
- status changes

For anonymous reports:
- preserve workflow logs without hidden identifying metadata

### Privacy
If the report is anonymous, do not keep hidden identifiers.
Be honest in product wording about anonymity.

### Retention
Set a documented retention policy later with legal/privacy review.
Allow legal hold where necessary.

---

## Risks and wording guardrails

### Main risks
1. false promise of anonymity
2. overstating SkyLara’s role
3. too much mandatory form data
4. reviewer alert fatigue
5. WhatsApp becoming the unofficial source of truth
6. unclear routing ownership

### Guardrails
Always use:
- routed
- escalated
- under review
- closed by dropzone
- reported concern

Never use:
- certified
- approved safe
- cleared by SkyLara
- resolved by SkyLara

---

## Suggested implementation phases

### Phase 1
- schema
- API
- dashboard queue
- report form
- anonymous logic
- in-app notifications only

### Phase 2
- attachments
- exports
- routing refinement
- identified reporter follow-up flow

### Phase 3
- optional WhatsApp / SMS / email escalations
- analytics / trends
- repeat-hazard clustering
- policy / incident cross-linking

---

## Final note
This module should be positioned as a practical SMS-style reporting workflow inside SkyLara.
It should strengthen trust and escalation without making SkyLara appear to be the final safety authority.
