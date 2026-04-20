# Final Claude Prompt — SkyLara Safety Reporting / SMS Module

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


You are implementing the SkyLara Safety Reporting / SMS module.

Read and use these files as the source of truth:
1. `docs/modules/SkyLara_Safety_SMS_Module_Final.md`
2. `docs/prompts/CLAUDE_SMS_SECTION.md`

## Goal
Build a practical, auditable aviation-style safety reporting capability for SkyLara.

SkyLara must remain a reporting and workflow platform, not the final safety authority.

## What to build

### 1. Database
Implement the schema described in the source-of-truth spec for:
- SafetyReport
- SafetyReportAttachment
- SafetyReportLog
- any minimal routing/visibility support if needed

### 2. APIs
Implement the required routes for:
- report submission
- reviewer queue
- assignment
- acknowledgement
- escalation
- closure
- comments
- export
- attachment upload flow

### 3. Dashboard
Implement:
- safety reports queue
- filters
- detail view
- reviewer actions
- status transitions

### 4. Mobile / user UX
Implement:
- report form
- anonymous / identified toggle
- optional callback flow
- concise guidance text

### 5. Notifications
Implement:
- in-app notifications first
- optional secondary channels only if clearly scoped
- keep WhatsApp as optional delivery only

### 6. Guardrails
Do not:
- make SkyLara the safety authority
- use language implying SkyLara resolved or certified outcomes
- fake anonymity
- use WhatsApp as the primary record

Do:
- keep the in-app system as the source of truth
- keep anonymous reporting truly anonymous
- route to dropzone management or designated safety contacts
- preserve workflow and audit records

## Output format
Return your work in this exact structure:
1. Executive Summary
2. Files created / edited
3. Schema changes
4. API changes
5. Dashboard changes
6. Mobile changes
7. Notification / escalation changes
8. Verification
9. Remaining risks
10. Next recommended phase

## Working style
- inspect current repo state first
- use additive, safe changes
- do not do unrelated refactors
- be explicit about privacy or liability tradeoffs
