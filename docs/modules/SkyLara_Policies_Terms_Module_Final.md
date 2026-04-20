# SkyLara Policies & Terms Module — Final Source of Truth

## Purpose
This document defines the final product, data, API, dashboard, and mobile design for the SkyLara Policies & Terms module.

SkyLara must function as:
- a platform for records, acknowledgements, approvals, workflows, and communications
- not a universal safety authority
- not a universal canopy progression advisor
- not a certifier of jump readiness or equipment suitability

## Product position
SkyLara is a technology platform that brings skydivers and dropzones together in one place.

SkyLara does **not**:
- make jump/no-jump decisions
- certify safety
- certify airworthiness
- approve canopy downsizing
- guarantee weather suitability
- guarantee operational legality
- replace the judgement of the jumper, dropzone, instructor, rigger, pilot, or regulator

Dropzone-specific rules shown in the app must be clearly labeled as **dropzone-authored** and **published by the dropzone**.

## Core principle
Policy ownership must always be explicit:

- SkyLara Policy
- Dropzone Policy · Published by [Dropzone Name]
- Version
- Effective date
- Acceptance state

Never use language like:
- SkyLara approves this jump
- SkyLara recommends this canopy
- SkyLara certifies this setup
- SkyLara confirms this is safe

## Scope
This module covers:
1. SkyLara owner-level policies
2. Dropzone-authored policies
3. Versioning
4. Acceptance logs
5. Attachments (waivers, PDFs, documents)
6. Dashboard publishing controls
7. Web and mobile acknowledgement flows
8. Policy badges in relevant workflows
9. Audit trail

---

## Policy scopes

### SkyLara owner-level policy types
- PLATFORM_TERMS
- PRIVACY_POLICY
- PAYMENT_POLICY
- COMMUNITY_POLICY
- DATA_PROCESSING_NOTICE
- COOKIE_NOTICE
- DISCLAIMER_NOTICE

### Dropzone policy types
- TERMS
- SAFETY
- DOWNSIZING
- EQUIPMENT
- MEDICAL
- MANIFEST
- RENTAL
- EVENT
- LOCAL_OPERATING_RULES

Note:
Do **not** use this module to implement universal downsizing recommendations.
If a dropzone wants downsizing rules, they must be published as **dropzone-authored policy text** or optional dropzone-configured rules.

---

## Database design

### PlatformPolicy
Owner-level policy metadata.

Suggested fields:
- id
- type
- title
- summary
- audience
- requiresAcceptance
- enforcementMode
- isActive
- createdByUserId
- createdAt
- updatedAt
- archivedAt
- deletedAt

### PlatformPolicyVersion
Versioned body for owner policies.

Suggested fields:
- id
- policyId
- versionNumber
- bodyMarkdown
- plainTextSnapshot
- acceptanceTextSnapshot
- changeSummary
- publishedAt
- publishedByUserId
- effectiveFrom
- effectiveTo
- checksum

### DzPolicy
Existing dropzone policy model should be extended, not replaced.

Suggested added fields:
- audience
- enforcementMode
- archivedAt

### DzPolicyVersion
Extend existing version model with:
- plainTextSnapshot
- acceptanceTextSnapshot
- checksum

### PlatformPolicyAcceptance
Owner-level acceptance log.

Suggested fields:
- id
- versionId
- userId
- acceptedAt
- ipAddress
- userAgent
- platform
- acceptanceTextSnapshot

### DzPolicyAcknowledgement
Existing dropzone acceptance log remains the source of truth for DZ policies.

### PolicyAttachment
Shared attachment table.

Suggested fields:
- id
- platformPolicyVersionId nullable
- dzPolicyVersionId nullable
- fileKey
- fileName
- contentType
- sizeBytes
- uploadedByUserId
- uploadedAt

Constraint:
Exactly one of platformPolicyVersionId or dzPolicyVersionId must be set.

### PolicyDisplayMapping
Shared display-target mapping.

Suggested fields:
- id
- platformPolicyId nullable
- dzPolicyId nullable
- target
- isActive
- createdAt

### PolicyAuditLog
Shared policy-specific audit trail.

Suggested fields:
- id
- scope
- platformPolicyId nullable
- dzPolicyId nullable
- versionId nullable
- action
- actorUserId
- dropzoneId nullable
- ipAddress
- userAgent
- beforeState
- afterState
- notes
- createdAt

---

## Enums

### PolicyScope
- SKYLARA_OWNER
- DROPZONE

### PolicyEnforcementMode
- INFO_ONLY
- ACKNOWLEDGEMENT
- MANAGER_REVIEW
- DZ_BLOCK

### AcceptancePlatform
- WEB
- MOBILE
- API

### PolicyDisplayTarget
- SIGNUP_WEB
- SIGNUP_MOBILE
- FIRST_LOGIN_AFTER_UPDATE
- POLICY_CENTER
- PROFILE_SETTINGS
- BEFORE_GEAR_SUBMIT
- BEFORE_SETUP_SUBMIT
- BEFORE_MANIFEST_REQUEST
- BEFORE_EVENT_REGISTRATION
- BEFORE_RENTAL_REQUEST
- BEFORE_PAYMENT
- APPROVAL_FLOW
- MY_GEAR
- READINESS_PAGE

### PolicyAuditAction
- CREATE
- UPDATE
- PUBLISH
- ARCHIVE
- UNPUBLISH
- ACCEPT
- ATTACH
- UNATTACH
- MAP
- UNMAP

---

## API design

### Owner-level policy APIs
- GET /platform-policies
- GET /platform-policies/:type
- PUT /platform-policies/:type
- GET /platform-policies/:type/versions
- POST /platform-policies/:type/versions
- POST /platform-policy-versions/:id/publish
- POST /platform-policy-versions/:id/archive

### Dropzone policy APIs
- GET /dz-policies
- GET /dz-policies/:type
- PUT /dz-policies/:type
- GET /dz-policies/:type/versions
- POST /dz-policies/:type/versions
- POST /dz-policy-versions/:id/publish
- POST /dz-policy-versions/:id/archive
- GET /dz-policies/:type/audit

### Attachment APIs
- POST /policy-versions/:scope/:id/attachments/presign
- POST /policy-versions/:scope/:id/attachments
- GET /policy-versions/:scope/:id/attachments
- DELETE /policy-attachments/:id

### Display-target APIs
- GET /policies/display/:target
- PUT /policies/:scope/:id/display/:target
- DELETE /policies/:scope/:id/display/:target

### User-facing retrieval and acceptance APIs
- GET /me/policies/outstanding
- GET /me/policies/by-target/:target
- POST /platform-policy-versions/:id/accept
- POST /dz-policy-versions/:id/accept
- GET /me/policies/history

### Export / rights APIs
- GET /me/data-export

---

## Dashboard UX

### Path
`/dashboard/settings/policies-and-terms`

### Tabs
#### SkyLara Owner
- Platform Terms
- Privacy Policy
- Payment Policy
- Community Policy
- Data Processing Notice
- Cookie Notice
- Disclaimer Notice

#### Dropzone Policies
- Terms
- Safety
- Downsizing
- Equipment
- Medical
- Manifest
- Rental
- Event
- Local Operating Rules

### Editor requirements
- markdown or rich-text body
- summary
- acceptance text
- audience targeting
- display-target mapping
- draft/publish/archive
- version history
- attachments
- audit trail
- preview mode

### Required labels
- SkyLara Policy
- Dropzone Policy
- Published by [Dropzone Name]
- Version X
- Effective [Date]
- Accepted / Pending / Info only

---

## Mobile UX

### Policy Center
Add a mobile Policy Center where users can:
- view outstanding required policies
- view acknowledged policies
- open full policy text
- view publisher, version, effective date
- accept where required

### Short-form mobile acceptance
Use short summary + full-text link + acceptance button.

Starter short-form text:
“SkyLara is a platform that connects skydivers and dropzones in one place. It does not make jump decisions, certify safety, approve canopy downsizing, or determine whether you should participate in any activity. Final decisions remain with you and the relevant dropzone or authorized personnel.”

### Offline
Cache active policy text locally.
Queue acceptance actions where appropriate if mobile already supports offline mutation queues.
Do not invent final offline rules if current mobile offline stack is incomplete.

---

## Display / push locations

Managers must be able to choose where each policy appears.

Supported display locations:
- signup web
- signup mobile
- first login after update
- profile settings
- policy center
- before gear submit
- before setup submit
- before manifest request
- before event registration
- before rental request
- before payment
- approval flow
- my gear
- readiness page

---

## Acceptance logging

Acceptance logs must capture:
- user id
- policy version id
- dropzone id where applicable
- accepted at
- IP address
- user agent
- platform
- acceptance text snapshot

Version changes must trigger fresh outstanding state for the new version if acceptance is required.

---

## Starter templates

### SkyLara owner-level starter templates
- Platform Terms
- Privacy Policy
- Payment Policy
- Community Policy
- Data Processing Notice
- Disclaimer Notice

### Dropzone starter templates
- Terms
- Safety
- Downsizing
- Equipment
- Medical
- Manifest
- Rental
- Event

All starter content must be seeded as:
- DRAFT
- requires legal counsel review
- not auto-published

---

## Seed strategy

Use markdown files as the source of truth.

Recommended structure:
- /docs/legal/templates/
  - skylara-platform-terms.md
  - skylara-privacy-policy.md
  - dropzone-terms-template.md
  - dropzone-safety-template.md
  - dropzone-downsizing-template.md
  - dropzone-equipment-template.md
  - dropzone-medical-template.md
  - dropzone-manifest-template.md
  - manifest.json
- /prisma/seed-policy-templates.ts

### Manifest file
Each template entry should define:
- file
- scope
- policyType
- title
- requiresAcceptance
- enforcementMode
- defaultDisplayTargets
- draft

### Seeding behavior
- idempotent
- upsert owner/dropzone template records
- create initial version rows
- preserve manually published live content
- seed only DRAFT templates unless explicitly published later

---

## Guardrails

Do not:
- create global downsizing recommendations
- create universal operational safety rules
- claim SkyLara certifies equipment or readiness
- auto-publish final legal text
- blur owner vs dropzone policy ownership

Do:
- keep SkyLara positioned as a platform
- keep dropzone policy ownership explicit
- support rich text/markdown and file attachments
- preserve audit trail and version history
- keep counsel review outside engineering

---

## Final note
This document is the source-of-truth spec for the Policies & Terms system.
Final legal wording must still be reviewed by qualified counsel before publication.
