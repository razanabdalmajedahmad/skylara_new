# Final Claude Prompt — SkyLara Policies & Terms Module

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


You are implementing the final Policies & Terms system for SkyLara.

Read and use these files as the source of truth:
1. `docs/modules/SkyLara_Policies_Terms_Module_Final.md`
2. `CLAUDE.md`

## Goal
Build a complete, practical, auditable Policies & Terms system that works across:
- backend
- database
- dashboard
- mobile
- policy publishing
- versioning
- acceptance logs
- file attachments
- owner-level legal pages
- dropzone-level policy management

SkyLara must remain clearly positioned as a platform, not a universal safety authority.

## What to build

### 1. Database
Implement the final schema described in the source-of-truth spec for:
- PlatformPolicy
- PlatformPolicyVersion
- PlatformPolicyAcceptance
- extended DzPolicy
- extended DzPolicyVersion
- PolicyAttachment
- PolicyDisplayMapping
- PolicyAuditLog

### 2. APIs
Implement all required APIs for:
- owner-level policy CRUD
- dropzone-level policy CRUD
- version history
- publish/archive
- display-target mapping
- file attachments
- user-facing retrieval by target
- acceptance submission
- acceptance history
- data export inclusion

### 3. Dashboard
Implement:
- `/dashboard/settings/policies-and-terms`
- SkyLara Owner tab
- Dropzone Policies tab
- editor
- preview
- publish/archive
- version history
- attachments
- audit
- display target controls

### 4. Mobile
Implement:
- Policy Center
- short-form acceptance at configured checkpoints
- full policy viewer
- acceptance logging
- badges where relevant
- local caching for active policy text if feasible in current stack

### 5. Source-of-truth templates
Use markdown files under `/docs/legal/templates/` as the canonical policy content source.
Build or update:
- markdown template files
- `manifest.json`
- `prisma/seed-policy-templates.ts`

### 6. Seed behavior
Seed starter templates as:
- DRAFT
- requires legal counsel review
- not auto-published

Keep the seed idempotent.

### 7. Guardrails
Do not:
- create global downsizing recommendations
- create universal safety rules
- claim SkyLara certifies readiness or safety
- auto-publish final legal text

Do:
- keep policy ownership explicit
- preserve audit trail
- keep cardholder-data scope minimal
- keep owner/dropzone separation clean

## Output format
Return your work in this exact structure:
1. Executive Summary
2. Files created / edited
3. Schema changes
4. API changes
5. Dashboard changes
6. Mobile changes
7. Seed/template changes
8. Verification
9. Remaining risks
10. Next recommended phase

## Working style
- inspect current repo state first
- use additive, safe changes
- do not do unrelated refactors
- be explicit about anything that still requires counsel or product decision
