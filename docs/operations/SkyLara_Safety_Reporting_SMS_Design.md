# SkyLara Safety Reporting / SMS Module — Design Doc

> **DRAFT — design doc only.**
> No code, schema, API, or UI changes accompany this document. The current engineering freeze remains in effect pending counsel review + operator walkthrough feedback. This is a proposal for review, not a build order.

**Audience:** counsel (for liability / wording review), dropzone operators (for workflow + role review), engineering (for scope + sequencing).

**Source prompt:** SkyLara-internal, 2026-04-17.

---

## 1. Executive Summary

A SkyLara Safety Reporting module — aviation-style SMS-adjacent — that lets skydivers submit hazard reports, with a true-anonymous path, routing to dropzone-designated safety staff, and a dashboard queue for operator review. **SkyLara records and routes; operators investigate, decide, and close.** WhatsApp is optional as a delivery/escalation channel only. Rough effort estimate when built: ~8–12 engineering hours across schema (4 tables), API (~10 endpoints), manager dashboard queue, mobile report entry, and notification wiring — lands cleanly after the current policies/meteo freeze lifts.

**Headline design decisions:**
- Anonymous means *actually anonymous* — no userId, IP, user-agent, or device fingerprint stored or logged. Enforced by a single server helper + a Fastify request-log filter.
- The dashboard is the source of truth for report content. WhatsApp (if enabled) carries a summary + deep link, never the full report.
- Every ownership label names the dropzone, not SkyLara.
- The module ships in 7 shippable phases, starting with identified-only MVP and adding the anonymous path immediately after.

---

## 2. Product Positioning / Liability Boundary

**SkyLara does:**
- Provide a structured reporting surface (form, attachments, severity).
- Persist reports with a tamper-resistant audit trail.
- Route reports to the right dropzone-configured reviewers.
- Surface a queue dashboard so operators can triage and resolve.
- Offer optional delivery channels (WhatsApp, push, email) at the operator's choice.
- Distinguish identified from anonymous reports honestly.

**SkyLara does not:**
- Investigate reports as an authority.
- Certify a hazard is resolved, "safe", or compliant.
- Publish findings, risk scores, or platform-level safety conclusions.
- Escalate to regulators on the operator's behalf.
- Make jump/no-jump decisions based on report volume.

**Banned UI wordings:**
*SkyLara resolved · SkyLara approved · SkyLara certified safe · SkyLara investigated · SkyLara determined.*

**Approved wordings:**
*Routed to dropzone management · Under operator review · Closed by dropzone · Escalated to designated safety contact · Acknowledged by [role name].*

---

## 3. Safety Notice Wording

**Short notice** (for placement in signup / manifest / my-gear / readiness / event registration — **placements themselves deferred to Phase 4**):

> **Safety Notice.** You are responsible for your own safety, fitness, equipment, and insurance. SkyLara is a platform and does not make jump decisions or certify safety. If you see a hazard, safety concern, misconduct, or unsafe practice, **Report it**. You may report anonymously. SkyLara will route your report to the relevant dropzone management or designated safety contact.

**Button copy (user-facing):** `Report Safety Concern`

**Footer under the Report button:**
> SkyLara records and routes safety concerns. It does not independently investigate, certify, or approve operational safety outcomes.

**Anonymous explainer (shown inline when user toggles anonymous):**
> If you report anonymously, SkyLara will not store your account, IP address, device, or browser. You will not be contactable unless you also provide a callback email or phone. This reduces our ability to follow up but protects you.

---

## 4. Anonymous vs Identified Reporting Model

This is the section that matters most. "Anonymous" has to actually be anonymous.

### Identified report (default on mobile when signed in)
- `reporterUserId` stored.
- `ipAddress`, `userAgent` captured.
- Standard audit log applies.
- Reporter can see their own report status + history.
- Reporter can be contacted for follow-up.

### Anonymous report
- `reporterUserId = null`.
- `ipAddress = null`.
- `userAgent = null`.
- No device fingerprint.
- No session / auth header stored against the report row.
- The request MAY still transit the same API the rest of the app uses, but the server strips identifying headers **before** writing any row or log line related to that report.
- Global `AuditLog` entry records "anonymous safety report submitted" with zero actor metadata.
- Reporter can optionally provide a **callback email or phone**. If provided, those values are stored on the report (they are content, not identity metadata) and are visible only to the resolving reviewer — not to other users or to Platform Admin unless cross-DZ escalation triggers.
- Reporter gets no in-app "your report" history unless they provided a callback email, in which case updates are sent to that email.
- No client-side "anonymous report tracking token" persisted to device storage — because that would re-link them to the report.

### Server-side guarantee
A single shared helper (e.g. `writeAnonymousReport()`) that writes the row with all PII fields explicitly set to `null` and does not call `auditService.log()` with user IDs. Every write path for anonymous must go through this helper. Documented in code review standard so it is reviewed explicitly.

### What is still captured on anonymous reports (content, not identity)
- The selected `dropzoneId` (required for routing).
- The report content: type, severity, description, optional attachments.
- The optional callback contact if the user chose to provide it.
- Server timestamp.
- No rate-limit-keyed IP storage; rate limiting uses ephemeral in-memory counters that don't persist.

### Warning / double-check pattern
If a user on mobile is signed in and toggles "Report anonymously", show a confirmation sheet spelling out exactly what will and won't be stored so they're not surprised. Matches GDPR-consent flow patterns.

---

## 5. Proposed Database Schema

Four additive tables. Nothing else changes. No drops, no `--accept-data-loss` required.

### `SafetyReport`
| Field | Type | Notes |
|---|---|---|
| `id` | Int PK | |
| `dropzoneId` | Int | Required. Drives routing. |
| `loadId` | Int? | Optional context. |
| `eventId` | Int? | Optional — boogie / event. |
| `reportType` | enum `SafetyReportType` | see enum list below |
| `severity` | enum `SafetySeverity` | INFORMATIONAL / CONCERN / URGENT / IMMEDIATE_HAZARD |
| `title` | VarChar(200) | derived client-side or first N chars |
| `description` | LongText | |
| `isAnonymous` | Boolean | source of truth for anonymity |
| `reporterUserId` | Int? | null iff `isAnonymous = true` |
| `reporterIpAddress` | VarChar(50)? | null iff `isAnonymous` |
| `reporterUserAgent` | VarChar(255)? | null iff `isAnonymous` |
| `callbackEmail` | VarChar(255)? | optional (either mode) |
| `callbackPhone` | VarChar(50)? | optional (either mode) |
| `status` | enum `SafetyReportStatus` | NEW / UNDER_REVIEW / ESCALATED / CLOSED / ARCHIVED |
| `assignedToUserId` | Int? | |
| `assignedAt` | DateTime? | |
| `closedByUserId` | Int? | |
| `closedAt` | DateTime? | |
| `closureReason` | VarChar(255)? | |
| `createdAt` | DateTime | |
| `updatedAt` | DateTime | |

**Indexes:** `(dropzoneId, status)`, `(assignedToUserId, status)`, `(severity, createdAt)`.

**Application-layer invariants:**
- `isAnonymous = true` ⇒ `reporterUserId IS NULL AND reporterIpAddress IS NULL AND reporterUserAgent IS NULL`

### `SafetyReportAttachment`
| Field | Type | Notes |
|---|---|---|
| `id` | Int PK | |
| `safetyReportId` | Int FK | cascade delete |
| `fileKey` | VarChar(500) | S3 key |
| `fileName` | VarChar(255) | |
| `contentType` | VarChar(100) | allow-list PDF / JPG / PNG / MP4 |
| `sizeBytes` | Int | |
| `uploadedAt` | DateTime | |
| `uploaderIsAnonymous` | Boolean | mirrors parent report |

No uploader userId stored when anonymous.

### `SafetyReportLog`
| Field | Type | Notes |
|---|---|---|
| `id` | Int PK | |
| `safetyReportId` | Int FK | cascade delete |
| `action` | enum `SafetyReportAction` | CREATE / ACKNOWLEDGE / ASSIGN / CLASSIFY / COMMENT / ESCALATE / CLOSE / REOPEN / ARCHIVE / NOTIFICATION_SENT |
| `actorUserId` | Int? | null for system actions OR when the action is from an anonymous reporter |
| `notes` | Text? | internal-only notes |
| `metadata` | Json? | structured context (old→new status, escalation target, etc.) |
| `createdAt` | DateTime | |

Index on `(safetyReportId, createdAt)` for timeline queries.

### `SafetyReportAssignmentRule`
| Field | Type | Notes |
|---|---|---|
| `id` | Int PK | |
| `dropzoneId` | Int | |
| `reportType` | enum `SafetyReportType`? | null = default for all types |
| `severityMin` | enum `SafetySeverity`? | null = any severity |
| `defaultAssigneeRole` | enum `SafetyReviewerRole` | SAFETY_OFFICER / CHIEF_INSTRUCTOR / CHIEF_RIGGER / DZ_MANAGER / DZ_OWNER |
| `escalationPath` | Json | ordered list of roles with delays (see §9) |
| `notificationChannels` | Json | enabled channels (PUSH / EMAIL / WHATSAPP) |
| `isActive` | Boolean | |
| `updatedAt` | DateTime | |
| `updatedByUserId` | Int? | |

Allows per-DZ configuration of routing logic without schema changes per rule.

### Enums
- **`SafetyReportType`:** `EQUIPMENT_RIGGING, AIRCRAFT_BOARDING_LOADING, MANIFEST_PROCESS, WEATHER_OPERATIONAL_JUDGMENT, LANDING_AREA_GROUND_RISK, INSTRUCTOR_COACH_STAFF_CONDUCT, HARASSMENT_BULLYING, MEDICAL_WELFARE, EVENT_BOOGIE_SAFETY, OTHER`
- **`SafetySeverity`:** `INFORMATIONAL, CONCERN, URGENT, IMMEDIATE_HAZARD`
- **`SafetyReportStatus`:** `NEW, UNDER_REVIEW, ESCALATED, CLOSED, ARCHIVED`
- **`SafetyReportAction`:** `CREATE, ACKNOWLEDGE, ASSIGN, CLASSIFY, COMMENT, ESCALATE, CLOSE, REOPEN, ARCHIVE, NOTIFICATION_SENT`
- **`SafetyReviewerRole`:** `DZ_OWNER, DZ_MANAGER, SAFETY_OFFICER, CHIEF_INSTRUCTOR, CHIEF_RIGGER, PLATFORM_ADMIN_ESCALATION`

---

## 6. Proposed API Routes

### User-facing / reporter side
| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/safety-reports` | Anonymous OR authenticated | Creates report. Body carries `isAnonymous`. Server strips PII when true. Rate-limited per-IP but count not stored. |
| `POST` | `/safety-reports/:id/attachments/presign` | Same as parent report's auth | S3 presigned PUT. |
| `POST` | `/safety-reports/:id/attachments` | Same | Records uploaded file metadata. |
| `GET` | `/me/safety-reports` | Authenticated | List of caller's own identified reports. Anonymous reports never appear here even if the same user submitted them. |
| `GET` | `/safety-reports/:id` | Caller must be: (a) the identified reporter OR (b) a reviewer of that DZ | |

### Dashboard / reviewer side
| Method | Path | Auth | Notes |
|---|---|---|---|
| `GET` | `/dz/:dzId/safety-reports` | Reviewer roles (see §7) | Filtered queue — status / severity / type / assigned / date range. |
| `GET` | `/dz/:dzId/safety-reports/:id` | Same | Full report + timeline + attachments. |
| `POST` | `/safety-reports/:id/assign` | Reviewer | `{ assignedToUserId }` |
| `POST` | `/safety-reports/:id/status` | Reviewer | `{ status, reason? }` — transitions tracked in the log |
| `POST` | `/safety-reports/:id/notes` | Reviewer | internal-only note; never visible to reporter |
| `POST` | `/safety-reports/:id/escalate` | Reviewer | advances along the configured escalation path |
| `GET` | `/dz/:dzId/safety-reports/export` | DZ_OWNER / DZ_MANAGER | CSV; anonymous rows scrub callback fields by default unless explicitly requested with a warning |
| `GET` | `/dz/:dzId/safety-report-assignment-rules` | Same | |
| `PUT` | `/dz/:dzId/safety-report-assignment-rules/:id` | Same | |

### System / internal
- `POST /safety-reports/:id/delivery-log` — called by notification worker to record WhatsApp / email / push delivery status.

### Never built in this module
- No cross-DZ search for Platform Admin unless a specific cross-DZ escalation rule is triggered.
- No public API for bulk statistics across DZs.

---

## 7. Dashboard Queue / Reviewer Workflow

**Location:** `/dashboard/safety/reports` — sibling to existing incidents. (Note: Incidents and Safety Reports are distinct. Incidents is the after-the-fact event system; Safety Reports is the user-driven hazard/concern intake.)

### Queue view columns
created-at, dropzone (filter), severity (color), type, summary (first ~80 chars), anonymous badge, assigned-to, status badge.

### Filters
status, severity, type, assigned-to-me, anonymous-only, date range.

### Detail view layout
- Top: severity banner + report type + status badge + "Owner: [Dropzone name] — safety review in progress" (not SkyLara).
- Report body: title, description, optional context (load / event / location).
- Attachments viewer (thumbnails for images, inline PDF view).
- Reporter block: "Identified: [Name]" or "Anonymous — no identity stored"; callback details if present (eye icon to reveal, with reveal event logged).
- Timeline: every `SafetyReportLog` entry rendered chronologically with actor + action + notes.
- Action bar: Acknowledge, Assign, Escalate, Close (requires closure reason), Reopen, Archive.
- Internal notes panel — staff-only.

### Reviewer roles (can read + act)
- **DZ_OWNER** — full
- **DZ_MANAGER** — full
- **SAFETY_OFFICER** — full
- **CHIEF_INSTRUCTOR** — full for instructor / training / student reports
- **CHIEF_RIGGER** — full for equipment / rigging reports
- **PLATFORM_ADMIN** — **only** when a report has been explicitly escalated to platform (e.g. allegation against DZ management itself). Not routine.

### Closure
Requires `status → CLOSED`, `closureReason` text, timestamped. No implicit close. No cascade close.

### Status transitions (enforced server-side)
- `NEW → UNDER_REVIEW → CLOSED` (happy path)
- `NEW → UNDER_REVIEW → ESCALATED → CLOSED`
- `CLOSED → NEW` (reopen; requires reason, flagged as reopen in log)
- `CLOSED → ARCHIVED` (after retention window; manager-only)

---

## 8. Mobile / User Reporting Flow

### Entry points (design — none placed yet)
- Home / menu drawer: "Report Safety Concern" item.
- Dropzone profile page: same button.
- Manifest screen: "Report" icon on the load detail.
- Event / boogie page: same.
- Help / Settings: "Report Safety Concern".

### Form flow — 5 steps, each < 10 seconds
1. **Dropzone** — auto-filled from current DZ context; user can change.
2. **Concern type** — 10-choice grid of `SafetyReportType`.
3. **Severity** — 4-choice list with plain-language descriptions:
   - "Right now, during jumps" = `IMMEDIATE_HAZARD`
   - "Dangerous situation, not currently active" = `URGENT`
   - "Something I want reviewed" = `CONCERN`
   - "FYI / minor" = `INFORMATIONAL`
4. **Description + context** — free text; optional attachments; optional load/event context dropdown (auto-populated if the user was on a load screen).
5. **Anonymous toggle + submit** — clear explainer on anonymous (from §4). Identified by default when signed in. If anonymous, show optional "callback email / phone" inputs.

### Offline-aware
Uses existing mobile offline queue. If offline when submitted, queued with an `isAnonymous` flag. When flushed, the normal server logic applies — the offline payload is sent without additional PII.

### Post-submit confirmation
- **Identified:** *"Thanks. Your report has been sent to [Dropzone name]. You can track status in your profile."* + button to view in `/me/safety-reports`.
- **Anonymous:** *"Thanks. Your anonymous report has been routed to [Dropzone name]. No identity information has been stored. If you provided a callback, we'll reach out there."*

### What we don't do
- No ticket number shown prominently for anonymous reports (to discourage linking back). Just a "routed" confirmation.
- No "your report was resolved" push from SkyLara. That copy belongs to the operator if they choose to send it.

---

## 9. Notification and Escalation Flow

### On create
- Evaluate `SafetyReportAssignmentRule` rows for the DZ + report type + severity.
- Primary assignee notified via the DZ-configured channels (push, email, optionally WhatsApp — see §10).
- If no matching rule, default to `DZ_OWNER` + `SAFETY_OFFICER` if present; fall back to `DZ_OWNER` alone.
- `IMMEDIATE_HAZARD` severity: always pushes with high priority + email to all reviewer roles regardless of assignment rule.

### Escalation timing (configurable per DZ; defaults below)
- `IMMEDIATE_HAZARD`: escalate if not acknowledged in **15 minutes**.
- `URGENT`: 2 hours.
- `CONCERN`: 24 hours.
- `INFORMATIONAL`: 7 days (soft; optional).

### Escalation chain
Primary assignee → backup reviewer(s) → DZ_OWNER → PLATFORM_ADMIN (only if a cross-DZ or DZ-management-conflict flag is raised).

### Reporter-side updates (identified only)
- Report acknowledged → push + email.
- Status change → push + email (configurable).
- Closed → push + email with `closureReason`.
- Never mentions SkyLara's judgment; always *"[Dropzone] has closed this report."*

### Anonymous reporter with callback
Callback email receives status updates if the reporter opted in. No in-app push possible (no account to target).

### Dedup
Existing `WeatherAlert.triggerKey` pattern can be reused if needed to prevent duplicate escalation notifications — but acknowledgement events are one-shot so this is mostly a nice-to-have.

### Notification provider
Reuse existing `NotificationService` / `notificationDispatcher`. SendGrid (email) + Expo Push + Twilio (SMS/WhatsApp) are already scaffolded per prior audits; env vars must be set for each channel before it goes live.

---

## 10. Optional WhatsApp Delivery Channel

**Role:** delivery + escalation only. Not source of truth. Not a content store.

### Configuration
- Per-DZ, per-assignee, per-severity in `SafetyReportAssignmentRule.notificationChannels`.
- Default off. DZ must explicitly opt in.

### Message format
- Never contain the full report description or attachments in the WhatsApp body.
- Carry: `[DZ name] — Safety report · Severity · Type · Short summary (≤100 chars) · deep link to dashboard`.
- Deep link requires the reviewer to authenticate in the dashboard to see the report content.

### Why keep content out of WhatsApp
Anonymity + privacy. A WhatsApp thread is not a privacy-grade channel for third-party content; it can be forwarded, screenshotted, or backed up to a personal cloud. The dashboard is the source of truth.

### Delivery receipt
Twilio webhook updates a `SafetyReportLog` entry with `action = NOTIFICATION_SENT` + `metadata: { channel, providerMessageId, status }`. No extra table needed.

### Outbound only
SkyLara does not receive WhatsApp messages as report intake in this module. If a DZ wants WhatsApp intake, that is a separate workstream and not in scope.

---

## 11. Audit / Privacy / Retention Model

### What is logged
- Every `SafetyReportLog` action writes a row.
- For identified reports: `actorUserId` is populated for both reporter actions (CREATE) and reviewer actions.
- For anonymous reports: `actorUserId = null` on CREATE; reviewer actions still carry their own `actorUserId`.
- Global `AuditLog` gets one summary row per create + per status change (`entityType = SafetyReport`, `entityId = <id>`). For anonymous, `userId = null`.

### What is NOT logged
For anonymous reports: no IP, UA, or device info anywhere — not even in request logs. This requires a request-log filter at the Fastify layer (drop request-log lines when the path matches `POST /safety-reports` AND body contains `isAnonymous: true`). Log filter must be reviewed in code review.

### Retention
- **Open / in-progress reports:** indefinite while not archived.
- **Closed identified reports:** per DZ policy, minimum 2 years (configurable).
- **Closed anonymous reports:** same minimum 2 years, but contain no PII to begin with.
- **Archived:** retained for 7 years or as jurisdiction requires, then purged.
- **Exports:** CSV + JSON; anonymous rows export with callback fields scrubbed unless reviewer explicitly confirms need-to-contact (logged as a reveal event).

### GDPR / rights
- **Identified reports:** subject to access (Art 15) — included in `/me/data-export`. Subject to erasure (Art 17) — report content itself is retained under legal-hold exception, but `reporterUserId` is nulled + personal fields scrubbed, with the row preserved as "report by pseudonymized reporter". Reporter's rights to access their own follow-up notes preserved until erasure.
- **Anonymous reports:** no personal data to erase; no rights request applies by definition.

### Attachment handling
- Stored in S3 under `safety-reports/<id>/<filename>`. Signed URLs for reviewer download.
- Same retention as parent report.
- Attachments on anonymous reports are themselves anonymous — the S3 object has no user tagging.

### Tamper resistance
- `SafetyReportLog` is append-only at the application layer (no UPDATE routes exposed).
- Global `AuditLog` already has SHA-256 chain — summary entries participate in it.

---

## 12. Risks and Wording Guardrails

### Risks

| # | Risk | Mitigation |
|---|---|---|
| 1 | "Anonymous" that leaks identity via timing, IP, or request logs | Request-log filter + explicit `writeAnonymousReport()` helper + code review rule |
| 2 | Users expect SkyLara will investigate | Footer wording + post-submit copy makes operator ownership explicit |
| 3 | Reviewer misuse — revealing anonymous callback details casually | Callback fields hidden behind a reveal button; reveal events logged |
| 4 | False or abusive reports | Rate limit per IP (ephemeral counter, not persisted), no hard block; reviewer can archive; repeat-abuse via same account (identified) can be referred to DZ Owner |
| 5 | Cross-DZ conflict — user reports their own DZ's management | Escalation path can route to Platform Admin explicitly; anonymous option always available |
| 6 | WhatsApp message forwarded with sensitive content | Body carries link + summary only, never full report |
| 7 | Retaliation against identified reporter | DZ-level policy matter; SkyLara surfaces identity only to reviewers with roles granted by the DZ |
| 8 | Export PII leakage | Anonymous rows scrub callback fields by default; reveal requires explicit confirmation |
| 9 | User submits via offline queue then deletes their mobile app | Identified report is already at server; anonymous report will have no trace on device once the queue flushes |
| 10 | Attachment malware | Content-type allow-list + size cap + no client-side rendering for unknown MIME |
| 11 | Platform authority creep | All strings reviewed against the banned-wording list; feature never auto-closes a report |
| 12 | SkyLara-side log inclusion for anonymous reports | Fastify request log filter; Sentry scrubbing for anonymous paths |

### Wording guardrails
- System copy must use passive / DZ-owned phrasing: *"Routed to…"*, *"Under review by…"*, *"Closed by…"*, *"Escalated to…"*
- Never: *"SkyLara resolved / certified / investigated / determined / approved"*.
- When surfacing status to the reporter, always name the dropzone: *"Your report to [Dropzone name] is now under review."*
- Anonymous page copy double-emphasizes what will and won't be stored.
- Platform Admin UI — if cross-DZ escalation happens — uses *"Platform-level review of the escalation path"*, not *"SkyLara safety review"*.

---

## 13. Suggested Implementation Phases

Built in order; each phase shippable on its own and reviewable in isolation.

### Phase 1 — Schema + identified reporting MVP (≈3 hr)
- Add 4 tables + enums + indexes (additive-only Prisma migration; no `--accept-data-loss`).
- `POST /safety-reports` (identified only; anonymous accepted in payload but treated identically for now).
- `GET /me/safety-reports`.
- Minimal dashboard list + detail at `/dashboard/safety/reports` (read-only).
- No new notice placements — they come in Phase 4.

### Phase 2 — True anonymous path (≈2 hr)
- `writeAnonymousReport()` server helper.
- Request-log filter for anonymous path.
- UI toggle + explainer in the mobile form.
- Audit test: submit anonymous, verify DB + request logs + audit trail contain zero PII.

### Phase 3 — Reviewer workflow (≈3 hr)
- Assign / status / notes / escalate / close / reopen endpoints.
- Dashboard timeline view.
- Assignment rule editor (simple form; no deep UX).
- Closure reason enforcement.

### Phase 4 — Safety Notice placements (≈1 hr)
- Short notice component.
- Placed in: signup, manifest, my-gear, readiness, event registration.
- Flag-gated per DZ so an operator can opt out if they have their own briefing flow.

### Phase 5 — Notifications + escalation (≈2 hr)
- Wire `NotificationService` calls on state changes.
- Escalation scheduler (or BullMQ job) — NOT auto-booted; triggered by a repeatable job.
- Per-severity escalation defaults + DZ override.
- Reporter-side status updates (identified + callback emails).

### Phase 6 — Optional WhatsApp channel (≈1 hr)
- Twilio WhatsApp integration check (env vars).
- Message template: summary + deep link, no content.
- Delivery receipt via webhook.

### Phase 7 — Export + GDPR integration (≈1 hr)
- CSV export with PII scrub defaults.
- Extend `/me/data-export` to include identified safety reports.
- Anonymous rows explicitly excluded from user-scoped export.

### Deferred / not in scope for initial build
- Cross-DZ analytics.
- WhatsApp intake.
- Platform-level "trust & safety" role beyond cross-DZ escalation.
- Hazard-trending dashboards across operators.
- Anonymous reporter callback loop via ephemeral tokens.

---

**End of design doc.** No code, schema, API, or UI changes accompany this document. Awaiting counsel review (§3, §4, §11, §12) and operator review (§7, §9, §13) before any implementation begins.
