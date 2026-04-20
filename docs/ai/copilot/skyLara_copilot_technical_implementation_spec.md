# SkyLara Copilot Technical Implementation Spec

Version: 2026-04-19.v1  
Owner: SkyLara Product / Platform / AI  
Status: Draft for implementation  
Scope: Dashboard Copilot, Mobile Copilot, governance, quotas, reporting, idea capture

## 1. Purpose

This document defines the technical implementation for SkyLara Copilot across web and mobile. It converts the approved product direction into an additive implementation plan that works with the current API, database, prompt registry, reporting, and dashboard surfaces.

SkyLara Copilot is not a generic chatbot. It is a bounded operational copilot that uses live SkyLara context, feature knowledge, and safety rules to answer user questions safely and usefully.

This spec covers:
- two prompt families: Platform Copilot and Mobile Copilot
- access control by global setting, dropzone, surface, role, and user
- quotas and token budgets
- analytics and reporting
- idea capture into an internal Copilot ideas section
- prompt variable contract and runtime assembly
- implementation phases

## 2. Goals

### Primary goals
- Enable Copilot only for selected roles, surfaces, users, and dropzones
- Support separate system prompts for dashboard and mobile
- Track usage, cost, quality, and prompt adoption
- Identify most-used dropzones, users, intents, and repeated questions
- Capture feature requests and product ideas from Copilot conversations
- Keep all responses safety-aware and permission-aware

### Non-goals for this phase
- No autonomous action execution
- No payments, refunds, role changes, or destructive actions
- No provider switching logic beyond current provider path unless separately scoped
- No encrypted dashboard-managed key storage in this phase

## 3. Current state

Current code already provides:
- assistant route and streaming/json endpoints
- prompt registry and context assembly
- Anthropic provider layer
- server-side usage, cost, and governance hooks
- dashboard AI pages
- local fallback behavior when provider fails

Current missing pieces for this scope:
- formal per-dropzone mobile enablement policy
- formal per-role and per-user entitlement policy
- quota and token budget model surfaced in admin views
- normalized analytics for top questions and ideas
- dedicated documentation for prompt variables and rollout

## 4. Copilot surfaces

### 4.1 Platform Copilot
Used on dashboard and operational pages.

Primary users:
- Platform Administrator
- Dropzone Owner / Manager
- Manifest
- Operations staff
- Instructor
- Pilot
- Other privileged staff roles

Typical tasks:
- operational status
- manifest and load questions
- weather and hold awareness
- route guidance inside dashboard
- blocker detection
- workflow explanation

### 4.2 Mobile Copilot
Used on mobile skydiver and user-facing flows.

Primary users:
- Skydivers
- Event participants
- Returning visitors
- Instructors when using mobile surface

Typical tasks:
- check what is missing before check-in or manifest
- waiver and readiness understanding
- event and dropzone questions
- app navigation
- preparation guidance

## 5. Product rules

### 5.1 Access control decision
A Copilot request is allowed only if all of the following are true:
1. Global Copilot is enabled
2. Surface-specific Copilot is enabled
3. User role is allowed
4. Dropzone is allowed for that surface
5. User is not explicitly blocked
6. User quota is not exhausted
7. Token budget is not exhausted

### 5.2 Mobile dropzone rule
For mobile, Copilot must be evaluated against the user’s selected dropzone context.

Behavior:
- user selects a dropzone they are jumping at or interacting with
- system checks whether that dropzone has mobile Copilot enabled
- if not enabled, Copilot is hidden or disabled with a clear message
- mobile answers should then be grounded to that selected dropzone context

### 5.3 Safe authority model
Copilot is assistive, not authoritative.

It must not:
- approve weather or holds
- approve aircraft suitability
- approve weight and balance
- approve load release or safety release
- certify waiver validity unless explicitly confirmed in context
- certify license, training, event, or gear eligibility unless explicitly confirmed
- expose PII beyond authorized operational need

## 6. Prompt strategy

The system must use two prompt families.

### 6.1 Prompt IDs
- `skylara_platform_copilot@2026-04-19.v1`
- `skylara_mobile_copilot@2026-04-19.v1`

### 6.2 Prompt selection rules
- dashboard, platform, manifest, weather, staff, settings pages -> Platform Copilot
- mobile app, discover, events, dropzone pages, check-in, waiver, readiness flows -> Mobile Copilot

### 6.3 Shared prompt variable contract
Required variables:
- `{promptVersion}`
- `{userRole}`
- `{currentRoute}`
- `{surfaceClass}`
- `{roleFocusTags}`
- `{jumpProfile}`
- `{jumpBand}`
- `{licenseBand}`
- `{progressionStage}`
- `{disciplineBreadth}`
- `{instructionalStaffCapacity}`
- `{dropzoneContextLabel}`
- `{platformContext}`
- `{matchedArticlesOrNoSpecificArticlesFound}`
- `{matchedFeaturesOrNoFeaturesMatchTheQuery}`
- `{copilotAccessScope}`
- `{dropzoneCopilotEnabled}`
- `{userQuotaRemaining}`
- `{dailyMessageCount}`
- `{inputTokenBudgetRemaining}`
- `{outputTokenBudgetRemaining}`
- `{contextFreshnessSummary}`
- `{latestManifestSnapshotAt}`
- `{latestWeatherSnapshotAt}`
- `{latestWaiverSnapshotAt}`

## 7. Prompt variable definitions

### Identity and routing
- `promptVersion`: active system prompt id
- `userRole`: effective role or role summary
- `currentRoute`: current app/dashboard route
- `surfaceClass`: dashboard, mobile, ops, manifest, weather, events, support, etc.

### Capability shaping
- `roleFocusTags`: tags derived from roles and entitlements
- `jumpProfile`: coarse athlete profile hint
- `jumpBand`: coarse jump-count band
- `licenseBand`: coarse license band, not official verification
- `progressionStage`: beginner/intermediate/advanced-type banding
- `disciplineBreadth`: disciplines represented in profile
- `instructionalStaffCapacity`: whether instructional/coaching roles are present in user account context

### Context and knowledge
- `dropzoneContextLabel`: selected or active dropzone name/context
- `platformContext`: assembled operational/live context block
- `matchedArticlesOrNoSpecificArticlesFound`: help or knowledge articles block
- `matchedFeaturesOrNoFeaturesMatchTheQuery`: feature or route knowledge block

### Entitlement and budget
- `copilotAccessScope`: summary such as global+dropzone+surface+role+user entitlement outcome
- `dropzoneCopilotEnabled`: boolean or explicit enabled/disabled statement for selected dropzone
- `userQuotaRemaining`: remaining message quota for the current period
- `dailyMessageCount`: current count already used for the day
- `inputTokenBudgetRemaining`: remaining input-token budget
- `outputTokenBudgetRemaining`: remaining output-token budget

### Freshness and trust
- `contextFreshnessSummary`: compact freshness statement across key live contexts
- `latestManifestSnapshotAt`: timestamp or null
- `latestWeatherSnapshotAt`: timestamp or null
- `latestWaiverSnapshotAt`: timestamp or null

## 8. Data model recommendations

This section proposes additive models or fields. Naming can be adjusted to existing schema patterns.

### 8.1 Copilot entitlement settings
#### Option A: dedicated settings tables
Recommended for clarity.

Table: `CopilotGlobalSettings`
- `id`
- `enabled`
- `dashboardEnabled`
- `mobileEnabled`
- `defaultDailyMessageLimit`
- `defaultDailyInputTokenLimit`
- `defaultDailyOutputTokenLimit`
- `ideaCaptureEnabled`
- `createdAt`
- `updatedAt`

Table: `DropzoneCopilotSettings`
- `id`
- `dropzoneId`
- `enabled`
- `dashboardEnabled`
- `mobileEnabled`
- `skydiverAccessEnabled`
- `staffAccessEnabled`
- `dailyMessageLimitOverride`
- `dailyInputTokenLimitOverride`
- `dailyOutputTokenLimitOverride`
- `createdAt`
- `updatedAt`

Table: `RoleCopilotSettings`
- `id`
- `roleKey`
- `enabled`
- `surfaceClass`
- `dailyMessageLimit`
- `dailyInputTokenLimit`
- `dailyOutputTokenLimit`
- `createdAt`
- `updatedAt`

Table: `UserCopilotOverrides`
- `id`
- `userId`
- `enabled`
- `blocked`
- `dailyMessageLimitOverride`
- `dailyInputTokenLimitOverride`
- `dailyOutputTokenLimitOverride`
- `notes`
- `createdAt`
- `updatedAt`

### 8.2 Usage and analytics
Table: `CopilotUsageEvent`
- `id`
- `requestId`
- `userId`
- `dropzoneId`
- `selectedDropzoneId`
- `surfaceClass`
- `currentRoute`
- `userRole`
- `promptVersion`
- `provider`
- `model`
- `streamed`
- `outcome` (success, fallback, blocked, provider_error, quota_exceeded)
- `inputTokens`
- `outputTokens`
- `estimatedCost`
- `latencyMs`
- `normalizedIntent`
- `normalizedQuestion`
- `isFeatureRequest`
- `isIdea`
- `isBlocker`
- `createdAt`

Table: `CopilotQuestionAggregate`
- `id`
- `normalizedQuestion`
- `normalizedIntent`
- `surfaceClass`
- `roleGroup`
- `dropzoneId`
- `count`
- `lastSeenAt`

Table: `CopilotIdea`
- `id`
- `title`
- `normalizedSummary`
- `sourcePromptExamplesJson`
- `count`
- `dropzoneIdsJson`
- `roleGroupsJson`
- `surfaceClassesJson`
- `opportunityScore`
- `status` (new, reviewed, planned, rejected, shipped)
- `label` default `Copilot`
- `createdAt`
- `updatedAt`

### 8.3 Optional conversation tables
If not already present in current assistant history tables:
- conversation/session id
- turn index
- response summary
- fallback reason

## 9. API design

### 9.1 Existing endpoints to keep
- `POST /api/assistant/message`
- `POST /api/assistant/message/stream`

### 9.2 Recommended admin endpoints
#### Copilot settings
- `GET /api/admin/copilot/settings`
- `PATCH /api/admin/copilot/settings`
- `GET /api/admin/copilot/dropzones`
- `PATCH /api/admin/copilot/dropzones/:dropzoneId`
- `GET /api/admin/copilot/roles`
- `PATCH /api/admin/copilot/roles/:roleKey`
- `GET /api/admin/copilot/users/:userId`
- `PATCH /api/admin/copilot/users/:userId`

#### Reporting
- `GET /api/admin/copilot/overview`
- `GET /api/admin/copilot/reports/dropzones`
- `GET /api/admin/copilot/reports/users`
- `GET /api/admin/copilot/reports/questions`
- `GET /api/admin/copilot/reports/ideas`

#### Ideas workflow
- `POST /api/admin/copilot/ideas/:ideaId/review`
- `PATCH /api/admin/copilot/ideas/:ideaId`

### 9.3 Request-time enforcement flow
For every assistant request:
1. authenticate user
2. identify surface
3. identify selected dropzone context if any
4. load global settings
5. load dropzone settings
6. load role settings
7. load user override
8. compute effective entitlement
9. check message quota and token budgets
10. if blocked, return policy-safe message
11. assemble prompt variables
12. call provider
13. persist usage event and aggregates
14. classify question / idea signals
15. return response

## 10. Dashboard UI / admin surfaces

### 10.1 Copilot admin section
Recommended dashboard area:
- `/dashboard/ai`
- `/dashboard/ai/settings`
- `/dashboard/ai/reports`
- `/dashboard/ai/ideas`

### 10.2 Settings tabs
#### Overview
- global enabled
- dashboard enabled
- mobile enabled
- provider status
- prompt versions active

#### Access control
- by dropzone
- by role
- by user override

#### Limits
- message quotas
- token limits
- fallback thresholds

#### Prompt management
- active platform prompt version
- active mobile prompt version
- prompt history

### 10.3 Reports tabs
#### Overview
- total prompts
- success rate
- fallback rate
- total tokens
- total cost
- active users
- active dropzones

#### By dropzone
Columns:
- dropzone
- prompts
- users
- input tokens
- output tokens
- cost
- top categories
- fallback rate
- mobile vs dashboard usage

#### By user
Columns:
- user
- role
- dropzone
- prompts
- tokens
- cost
- last active
- success/fallback ratio

#### Top questions
Columns:
- normalized question
- count
- category
- dropzones
- roles
- trend

#### Ideas
Columns:
- idea title
- count
- affected dropzones
- affected roles
- opportunity score
- status

## 11. Idea capture logic

Copilot should classify prompts after response generation.

Detect signals such as:
- “you should add”
- “it would be better if”
- “why can’t I”
- repeated blocked actions
- repeated confusion around same workflow
- repeated support questions that imply missing UX

When detected:
- normalize the idea or pain point
- increment frequency count
- attach source examples
- label it as `Copilot`
- expose it in reports

## 12. Analytics classification

Recommended intent categories:
- manifest
- loads
- weather
- waiver
- check-in
- events
- booking
- navigation
- support
- safety
- gear
- rental
- feature_request
- bug_report
- idea
- other

## 13. Prompt assembly contract

The context assembler must produce a stable structure.

### Minimum contract
- explicit route
- explicit surface
- explicit selected dropzone label if any
- explicit freshness summary
- explicit access scope summary
- quota and budget summary
- live context blocks with timestamps when available

### Example freshness summary
`Manifest snapshot: 2026-04-19T08:10:00Z | Weather snapshot: 2026-04-19T08:12:00Z | Waiver snapshot: 2026-04-19T07:58:00Z`

## 14. Fallback policy

Fallback should remain available when:
- provider unavailable
- provider error
- quota block at provider edge
- malformed provider response

Fallback response must:
- avoid pretending live answers were confirmed
- acknowledge limitation
- still offer next safe step

## 15. Security and privacy

- do not store raw secrets in admin reporting
- mask PII in generated responses where not needed
- only authorized admins can view detailed usage by user
- tenant boundaries must be respected for dropzone data
- prompt variables must never imply permissions that were not enforced upstream

## 16. Observability

Every request should log:
- request id
- user id
- dropzone id
- route
- surface
- prompt version
- provider/model
- outcome
- tokens
- cost
- latency
- classification tags

Prometheus or equivalent metrics should expose:
- request count
- success count
- fallback count
- provider error count
- blocked count
- token usage
- cost estimates
- p50/p95 latency

## 17. Rollout plan

### Phase 1
- add documentation
- finalize prompt variables
- wire effective access scope and quota variables into context assembler
- keep current provider path

### Phase 2
- add settings tables or additive settings fields
- add effective entitlement evaluator
- add usage event persistence for analytics

### Phase 3
- add dashboard settings and reports tabs
- add top questions and ideas aggregation

### Phase 4
- refine mobile enablement by selected dropzone
- improve stale context handling and freshness warnings

## 18. Definition of done

This scope is done when:
- platform and mobile use separate prompts
- access is enforceable by global, dropzone, role, and user level
- quotas and token budgets are enforced
- usage is reportable by dropzone, user, and category
- top questions are visible
- idea capture labeled `Copilot` is visible
- prompt variables listed in this spec are assembled reliably
- dashboard/admin users can review settings and reports

## 19. Open implementation decisions

These need confirmation during build:
- whether settings live in dedicated tables or existing operational settings tables
- whether idea capture runs inline or in background aggregation
- whether normalized question aggregation happens request-time or via scheduled job
- whether per-user detailed reports are visible only to platform admins or also dropzone admins

## 20. Recommended next files

This spec should be paired with:
- prompt catalog markdown
- prompt variables integration guide
- rollout checklist markdown
