# SkyLara Bug Reporting System — Final Spec

## Purpose
This document defines the final lightweight bug reporting and issue logging system for SkyLara.

The system must help SkyLara:
- automatically capture real runtime bugs
- let users and staff manually report issues from web and mobile
- store all issues in one internal registry
- make bug reports easy to export into Claude for diagnosis and fix planning

This system must stay lightweight and operational.
It must **not** become a giant Jira-style project-management platform.

---

## Product goals
SkyLara should support four bug-reporting paths:
1. automatic runtime issue capture
2. manual in-app reporting
3. internal dashboard triage queue
4. Claude-ready issue export

The bug system should make it easier to answer:
- what broke
- where it broke
- who saw it
- how to reproduce it
- what logs / screenshots are available
- what version / release it happened on
- what Claude needs to diagnose it quickly

---

## Product boundary
This is a bug and issue logging layer.
It is not:
- a full Jira replacement
- a release-management suite
- a feature request system
- a customer support CRM

A bug report is an operational record for diagnosis and resolution.

---

## Core principles
1. Keep it lightweight
2. Reuse Sentry and existing logging patterns
3. Make reporting easy from web and mobile
4. Always capture context automatically where possible
5. Support screenshots and attachments
6. Support request id and build version
7. Support export into Claude in Markdown or JSON
8. Keep dashboard triage simple

---

## System components

### 1. Automatic issue capture
Use the existing Sentry / runtime error layer where available.
Capture:
- error message
- stack trace
- route / screen
- user role
- release / build version
- request id if available
- device / browser context
- breadcrumbs when available

### 2. Manual issue reporting
Provide a Report Issue action from:
- web dashboard
- mobile app

Manual report should support:
- title
- short description
- expected behavior
- actual behavior
- screenshot
- optional attachment
- automatic route / screen capture
- automatic role capture
- automatic build / release capture
- automatic request id capture if present

### 3. Internal bug registry
Keep one internal record system for all manual and linked automatic issues.

### 4. Claude export
Each issue must be exportable as:
- Markdown
- JSON
- one-click “Copy for Claude” text

---

## Data model

### BugReport
Suggested fields:
- id
- title
- description
- expectedBehavior nullable
- actualBehavior nullable
- severity
- status
- source
- category nullable
- routeOrScreen nullable
- role nullable
- userId nullable
- anonymousReporterName nullable
- requestId nullable
- sentryIssueId nullable
- buildVersion nullable
- releaseVersion nullable
- deviceInfo nullable
- browserInfo nullable
- appPlatform nullable
- assignedToUserId nullable
- regressionFlag boolean default false
- duplicateOfBugId nullable
- createdAt
- updatedAt
- resolvedAt nullable

### BugAttachment
Suggested fields:
- id
- bugReportId
- fileKey
- fileName
- contentType
- sizeBytes
- uploadedByUserId nullable
- uploadedAt

### BugComment
Suggested fields:
- id
- bugReportId
- authorUserId nullable
- body
- createdAt

### BugStatusLog
Suggested fields:
- id
- bugReportId
- fromStatus nullable
- toStatus
- changedByUserId nullable
- note nullable
- createdAt

---

## Suggested enums

### BugSeverity
- P0
- P1
- P2
- P3

### BugStatus
- NEW
- TRIAGED
- IN_PROGRESS
- BLOCKED
- FIXED
- VERIFIED
- CLOSED
- WONT_FIX
- DUPLICATE

### BugSource
- AUTO
- MANUAL_WEB
- MANUAL_MOBILE
- QA
n- SUPPORT

### BugPlatform
- WEB
- MOBILE
- API
- DASHBOARD
- SHARED

---

## API surface

### Manual reporting
- POST /bug-reports
- POST /bug-reports/:id/attachments/presign
- POST /bug-reports/:id/attachments

### Reading / triage
- GET /bug-reports
- GET /bug-reports/:id
- POST /bug-reports/:id/comment
- POST /bug-reports/:id/assign
- POST /bug-reports/:id/status

### Export
- GET /bug-reports/:id/export/markdown
- GET /bug-reports/:id/export/json
- GET /bug-reports/:id/export/claude

### Optional linking
- POST /bug-reports/:id/link-sentry

---

## Web UX

### Report Issue entry points
Recommended placements:
- help menu
- user menu
- sticky support button in dashboard
- optionally inside error states

### Report Issue modal
Fields:
- title
- what happened
- expected behavior
- actual behavior
- screenshot upload
- auto-captured route / role / build version / request id

### Success state
Show:
- issue id
- quick copy link
- “Copy for Claude”

---

## Mobile UX

### Entry points
Recommended placements:
- settings / help
- profile menu
- optional error sheet

### Mobile report form
Must support:
- title
- issue description
- screenshot upload if allowed
- auto-captured screen name
- app version
- device info
- user role if known

---

## Dashboard queue

### Main page
`/dashboard/qa/bugs`

### Must support
- list view
- severity filter
- status filter
- source filter
- role / area filter
- assignee filter
- search

### Useful columns
- title
- severity
- status
- source
- route / screen
- sentry link
- request id
- assigned to
- created at
- release version

---

## Sentry integration

### Rules
- do not replace Sentry
- reuse Sentry where it already exists
- link BugReport to Sentry issue when available
- keep manual reports possible even when no Sentry event exists

### Good flow
- runtime error occurs
- Sentry captures it
- user or staff submits a manual bug report
- bug report stores the Sentry issue id if available
- Claude export includes both human summary and machine trace

---

## Claude export format
Each Claude export should include:
- bug title
- bug id
- severity
- current status
- route / screen
- role
- expected behavior
- actual behavior
- reproduction steps
- stack trace if linked
- sentry issue id if linked
- request id
- build / release version
- screenshot links
- attachments
- comments

### Markdown export
Human-readable and easy to paste.

### JSON export
Machine-readable and good for automation.

### Copy for Claude
A concise version focused on:
- bug summary
- repro
- expected vs actual
- logs / attachments
- diagnosis request

---

## Phase plan

### Phase 1
- BugReport model
- BugAttachment model
- simple API routes
- web Report Issue button
- mobile Report Issue entry point
- dashboard bug list
- Markdown export for Claude
- Sentry issue id field

### Phase 2
- filters
- duplicate grouping
- assignee / owner
- regression flag
- release/build tracking
- JSON export

### Phase 3
- tighter Sentry linking
- smarter grouping
- automated regression tagging
- optional Slack / email notifications

---

## Risks / edge cases
- too much scope turns this into a project-management tool
- screenshots may contain sensitive data
- request id may be missing on client-only issues
- mobile uploads may fail offline if not queued
- duplicate reports can flood the queue if grouping is weak
- Sentry links may not exist for manually reported UX-only issues

---

## Final recommendation
Build a thin internal bug-reporting layer on top of:
- Sentry
- existing logging
- screenshot upload
- simple internal queue
- Claude-friendly export

Do not build a heavy issue-management product.
