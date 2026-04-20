# SkyLara Operational Readiness Execution Plan

**Date:** April 14, 2026
**Scope:** Operational infrastructure only — no product features, no deletions
**Goal:** Production-readiness for controlled launch
**Estimated Total Effort:** 10–14 engineering days across 4 slices

---

## Execution Sequence

```
Slice 1: Sentry + Structured Logging ───────── (2 days)
         │
         ▼
Slice 2: Redis + BullMQ Worker Architecture ── (3–4 days)
         │
         ▼
Slice 3: Critical-Path Tests ──────────────── (3–4 days)
         │
         ▼
Slice 4: Audit Trail Completion ───────────── (2–3 days)
```

**Why this order:**
1. Sentry first = instant visibility into what breaks during Slices 2–4
2. Redis + BullMQ second = largest structural change, benefits from error visibility
3. Tests third = validates Slices 1–2 correctness, catches regressions before Slice 4
4. Audit trail last = purely additive, zero structural risk, benefits from all prior infrastructure

---

## Slice 1: Sentry Wiring + Structured Logging

**Effort:** 2 days
**Risk:** LOW — additive changes only, no behavior change
**Dependencies:** None (can start immediately)
**Fastest production-readiness gain per hour invested**

### Current State (verified)

- `.env.example` has `SENTRY_DSN`, `SENTRY_ENVIRONMENT` placeholders (lines 114–117)
- `apps/api/src/plugins/observability.ts` exists — tracks request timing, exposes `/metrics` — but has NO Sentry integration
- `apps/web/src/lib/logger.ts` exists — structured logger with `debug/info/warn/error` methods — Sentry import is commented out
- No `@sentry/*` packages installed in any app
- API routes (23 files) already use `fastify.log` properly
- 12 console.log calls remain in API services; 7 in web hooks/components

### Implementation Order

#### 1a. Install Sentry packages (parallel across all 3 apps)

**API:**
```
cd apps/api && npm install @sentry/node
```
**Web:**
```
cd apps/web && npm install @sentry/nextjs
```
**Mobile:**
```
cd apps/mobile && npm install @sentry/react-native
```

**Files affected:**
- `apps/api/package.json`
- `apps/web/package.json`
- `apps/mobile/package.json`
- `package-lock.json` (root)

#### 1b. Wire Sentry into API

**CREATE:** `apps/api/src/plugins/sentry.ts`
- Initialize `@sentry/node` with DSN from env
- Register Fastify error handler that captures exceptions
- Add request context (userId, dropzoneId, route) to Sentry scope
- Attach `tracesSampleRate` from env (default 0.1 in prod, 1.0 in dev)
- Make initialization conditional: skip if `SENTRY_DSN` is not set

**EDIT:** `apps/api/src/index.ts`
- Import and register sentry plugin early (before route registration)
- Ensure it loads before other plugins so errors in plugin init are captured

**EDIT:** `apps/api/src/plugins/observability.ts`
- Add Sentry breadcrumb on 5xx errors (supplement, don't replace existing logic)
- Forward slow request warnings to Sentry as breadcrumbs

#### 1c. Wire Sentry into Web App

**EDIT:** `apps/web/src/lib/logger.ts`
- Uncomment Sentry import
- Wire `error()` method to call `Sentry.captureException()` in production
- Wire `warn()` method to call `Sentry.captureMessage()` at warning level

**CREATE:** `apps/web/sentry.client.config.ts`
- Standard Next.js Sentry client init

**CREATE:** `apps/web/sentry.server.config.ts`
- Standard Next.js Sentry server init

**EDIT:** `apps/web/next.config.mjs`
- Wrap with `withSentryConfig()` for source map upload

#### 1d. Wire Sentry into Mobile App

**CREATE:** `apps/mobile/src/lib/sentry.ts`
- Initialize `@sentry/react-native` with DSN from env
- Export `init()` function and `ErrorBoundary` wrapper

**EDIT:** `apps/mobile/src/app/_layout.tsx`
- Call `Sentry.init()` in root layout
- Wrap root component in Sentry ErrorBoundary

#### 1e. Replace console.log with structured logging (API)

**Target files and exact counts:**

| File | console.log Count | Replacement |
|------|-------------------|-------------|
| `apps/api/src/services/emailService.ts` | 11 | `fastify.log.info()` / `fastify.log.debug()` |
| `apps/api/src/services/eventOutboxRelay.ts` | 1 (fallback logger) | Use injected `fastify.log` reference |

**Approach:** The emailService receives no Fastify instance directly. Options:
- Pass `logger` instance during initialization in notifications plugin
- Or use a module-level logger from pino (Fastify's underlying logger)

**Note:** `rentalPartnerSync.ts` was reported with 9 console.log in the prior audit. Verify and replace if present.

#### 1f. Replace console.log in Web App

| File | console.log Count | Replacement |
|------|-------------------|-------------|
| `apps/web/src/hooks/useWebSocket.ts` | 2 | `logger.debug()` (from `@/lib/logger`) |
| `apps/web/src/hooks/useWebPush.ts` | 2 | `logger.debug()` (from `@/lib/logger`) |
| `apps/web/src/components/Toast.tsx` | 3 | `logger.warn()` (from `@/lib/logger`) |

### Verification Steps

1. **Start API with `SENTRY_DSN` unset** → confirm no crash, no Sentry errors, normal operation
2. **Start API with `SENTRY_DSN` set** → trigger a deliberate 500 error → confirm event appears in Sentry dashboard
3. **Start web app** → navigate to a page → trigger error → confirm Sentry captures it
4. **Start mobile app** → trigger error → confirm Sentry captures it
5. **Grep for `console.log` in `apps/api/src/services/`** → confirm zero matches
6. **Grep for `console.log` in `apps/web/src/hooks/` and `apps/web/src/components/Toast.tsx`** → confirm zero matches
7. **Hit `GET /health`** → confirm response unchanged (no regression)
8. **Run existing API test suite** → confirm all 43 test files pass

### Rollout Risk: LOW

- Sentry SDK is purely additive — fails silently if DSN is missing
- Logging changes don't alter business logic
- No database changes
- No API contract changes
- No route changes

---

## Slice 2: Redis Integration + BullMQ Worker Architecture

**Effort:** 3–4 days
**Risk:** MEDIUM — structural change to how notifications are dispatched
**Dependencies:** Slice 1 (Sentry must be live to catch issues)

### Current State (verified)

- `ioredis` v5.10.1 already installed in `apps/api/package.json`
- `docker-compose.dev.yml` already has `redis:7-alpine` service (container: `skylara-redis-dev`, port 6379)
- `.env.example` has `REDIS_URL`, `REDIS_PASSWORD`, `REDIS_DB` placeholders
- No Redis plugin exists — `ioredis` is installed but not initialized
- No BullMQ or Bull installed
- All notification dispatch is synchronous in request handlers:
  - `emailService.sendEmail()` — called in auth.ts (4 places), onboarding.ts, notificationService
  - `pushService.sendPush()` — called via notificationService.dispatchToChannel()
  - `twilioService.sendSMS()` — called via notificationService.dispatchToChannel()
  - `twilioService.sendWhatsApp()` — called via notificationService.dispatchToChannel()
  - `escalationManager.startEscalation()` — uses in-memory `setTimeout()` (lost on restart)
- `EventOutboxRelay` handles financial events via DB polling (500ms interval, 50 batch size) — separate pattern, keep as-is

### Implementation Order

#### 2a. Create Redis plugin

**CREATE:** `apps/api/src/plugins/redis.ts`
- Initialize `ioredis` client from `REDIS_URL` env
- Decorate Fastify with `fastify.redis`
- Add graceful shutdown (close on Fastify close)
- Make connection optional: log warning and continue if Redis unavailable
- Add Redis status to `/health` endpoint (already has TCP check — upgrade to use actual client)

**EDIT:** `apps/api/src/index.ts`
- Import and register Redis plugin before notifications plugin
- Register after auth plugin, before route registration

**EDIT:** Health check section in `apps/api/src/index.ts` (lines 172–246)
- Replace TCP socket Redis check with `fastify.redis.ping()` call

#### 2b. Install BullMQ + create queue infrastructure

**Install:**
```
cd apps/api && npm install bullmq
```

**CREATE:** `apps/api/src/services/jobQueue.ts`
- Export `createJobQueue(redis: Redis)` factory
- Define queue names: `email`, `push`, `sms`, `escalation`
- Define job types with TypeScript interfaces per queue
- Export `enqueueEmail(to, subject, html, type, metadata)` helper
- Export `enqueuePush(userId, title, body, data, eventType)` helper
- Export `enqueueSMS(to, body)` helper
- Export `enqueueWhatsApp(to, body)` helper
- Export `enqueueEscalation(userId, notificationId, eventType, title, body)` helper
- Add default job options: `{ attempts: 3, backoff: { type: 'exponential', delay: 2000 } }`
- Add job priority: escalation > sms > push > email

**CREATE:** `apps/api/src/workers/notificationWorker.ts`
- Create BullMQ `Worker` instances for each queue
- Wire workers to existing service methods:
  - `email` queue → `emailService.sendEmailViaProvider()`
  - `push` queue → `pushService.sendPush()`
  - `sms` queue → `twilioService.sendSMS()`
  - `escalation` queue → `escalationManager.startEscalation()`
- Add Sentry error capture on job failure
- Add structured logging for job lifecycle (started, completed, failed, retried)

**CREATE:** `apps/api/src/workers/index.ts`
- Entry point for worker process
- Initialize Redis connection
- Initialize Prisma client (workers need DB access)
- Start all queue workers
- Add graceful shutdown

#### 2c. Refactor notification dispatch to enqueue

**EDIT:** `apps/api/src/services/notificationService.ts`
- Change `dispatchToChannel()` to enqueue jobs instead of calling services directly
- `sendEmail()` method → calls `enqueueEmail()` instead of `emailService.sendEmailViaProvider()`
- `sendPush()` method → calls `enqueuePush()` instead of `pushService.sendPush()`
- `sendSMS()` method → calls `enqueueSMS()` instead of `twilioService.sendSMS()`
- `sendWhatsApp()` method → calls `enqueueWhatsApp()` instead of `twilioService.sendWhatsApp()`
- `sendInApp()` → stays synchronous (WebSocket broadcast is fast and local)

**EDIT:** `apps/api/src/routes/auth.ts`
- Line 147: `sendWelcomeEmail()` → `enqueueEmail()` with welcome template params
- Line 263: `sendLoginAlertEmail()` → `enqueueEmail()` with login alert params
- Line 522: `sendPasswordResetEmail()` → `enqueueEmail()` with reset template params
- Line 631: `sendPasswordChangedEmail()` → `enqueueEmail()` with changed template params

**EDIT:** `apps/api/src/routes/onboarding.ts`
- Line 593: `sendEmailViaProvider()` → `enqueueEmail()` with onboarding params

**EDIT:** `apps/api/src/services/escalationManager.ts`
- Replace in-memory `setTimeout()` timers with delayed BullMQ jobs
- `startEscalation()` → enqueue SMS job with 30s delay, WhatsApp job with 120s delay
- This fixes the critical bug: escalation timers survive process restarts

#### 2d. Register queue and workers in app lifecycle

**EDIT:** `apps/api/src/index.ts`
- Initialize job queue after Redis plugin loads
- Decorate Fastify with `fastify.jobQueue`
- On Fastify close: gracefully drain queues

**EDIT:** `apps/api/src/plugins/notifications.ts`
- Pass `fastify.jobQueue` to NotificationService during initialization
- Notification services can now enqueue instead of direct-call

**EDIT:** `docker-compose.dev.yml`
- Add worker service alongside API service (same image, different entrypoint)
- Worker uses `apps/api/src/workers/index.ts` as entry

**EDIT:** `apps/api/package.json`
- Add script: `"worker": "tsx src/workers/index.ts"`
- Add script: `"dev:worker": "tsx watch src/workers/index.ts"`

#### 2e. Add queue health checks and admin visibility

**EDIT:** `apps/api/src/index.ts` (health endpoint)
- Add queue depth metrics to `/health` response
- Report: pending jobs per queue, failed job count, worker status

**Considered but deferred:** Bull Board admin UI. Can be added later as a simple route mount. Not blocking for launch.

### Verification Steps

1. **Redis connection:** Start API → confirm log shows "Redis connected" → `GET /health` reports Redis OK
2. **Queue creation:** Start API → confirm no errors → check Redis has BullMQ keys
3. **Email via queue:** Trigger password reset → confirm email job enqueued → start worker → confirm email delivered
4. **Push via queue:** Trigger notification → confirm push job enqueued → worker delivers
5. **Escalation durability:** Start escalation → kill API process → restart → confirm delayed SMS job still fires
6. **Health endpoint:** `GET /health` → shows queue depths and worker status
7. **Existing tests:** Run full API test suite → all 43 files pass (tests don't depend on queue processing)
8. **Load test (manual):** Fire 100 notifications → confirm all process through queue without request-path blocking

### Rollout Risk: MEDIUM

| Risk | Mitigation |
|------|------------|
| Queue job failures silently drop notifications | BullMQ retries (3 attempts, exponential backoff) + Sentry alerts on final failure |
| Worker process crashes | Supervisor/Docker restart policy + unprocessed jobs stay in Redis |
| Redis unavailable | Fallback: if Redis down, dispatch synchronously (degrade to current behavior) |
| Notification timing changes | Users see slight delay (seconds) vs. current synchronous delivery — acceptable |
| Escalation timer migration | Old in-memory timers won't migrate — only affects in-flight escalations during deploy |

### Parallelizable Sub-Tasks

- 2a (Redis plugin) and 2b (BullMQ install + queue service) can be done in parallel
- 2c (refactor dispatch) depends on 2b
- 2d (lifecycle wiring) depends on 2a + 2b
- 2e (health checks) depends on 2d

---

## Slice 3: Critical-Path Tests

**Effort:** 3–4 days
**Risk:** LOW — purely additive, no production code changes
**Dependencies:** Slices 1–2 complete (tests validate the new infrastructure)

### Current State (verified)

- **API:** 43 test files in `apps/api/src/__tests__/`, Vitest config exists, setup.ts + globalSetup.ts exist
- **Web:** 2 test files (`OpsAssistantModal.test.ts`, `assistantMessageClient.test.ts`), `"test": "vitest"` in package.json but no vitest.config
- **Mobile:** 0 test files, no test config, no test script in package.json
- **CI:** Tests run against MySQL 8.0 + Redis 7 in GitHub Actions

### Implementation Order

#### 3a. Mobile test infrastructure setup

**CREATE:** `apps/mobile/vitest.config.ts`
- Environment: jsdom (for React Native Web testing)
- Setup file for React Native mocks
- Path aliases matching `tsconfig.json`

**CREATE:** `apps/mobile/src/__tests__/setup.ts`
- Mock expo-secure-store (returns localStorage on web/test)
- Mock expo-router (useRouter, Redirect)
- Mock React Native Alert, Platform
- Mock API client

**EDIT:** `apps/mobile/package.json`
- Add `"test": "vitest"` script
- Add vitest + @testing-library/react-native as devDependencies

#### 3b. Mobile critical-path tests

**CREATE:** `apps/mobile/src/__tests__/auth-flow.test.ts`
- Test: login with valid credentials → isAuthenticated true → user populated
- Test: login with invalid credentials → error state
- Test: logout → clears tokens → isAuthenticated false
- Test: token refresh on 401 → retries original request
- Test: auth guard redirect when not authenticated

**CREATE:** `apps/mobile/src/__tests__/home-data.test.ts`
- Test: home screen fetches weather, loads, notifications on mount
- Test: home screen shows loading state before data arrives
- Test: home screen handles API errors gracefully

**CREATE:** `apps/mobile/src/__tests__/booking-flow.test.ts`
- Test: package list fetches from API
- Test: booking creation sends correct payload
- Test: booking confirmation displays correctly

**CREATE:** `apps/mobile/src/__tests__/stores.test.ts`
- Test: auth store login/logout state transitions
- Test: dropzone store fetch and activate
- Test: loads store subscription lifecycle

#### 3c. Web test infrastructure setup

**CREATE:** `apps/web/vitest.config.ts`
- Environment: jsdom
- Setup file for Next.js/React mocks
- Path aliases matching `tsconfig.json`

**EDIT:** `apps/web/package.json`
- Add vitest + @testing-library/react as devDependencies

#### 3d. Web critical-path tests

**CREATE:** `apps/web/src/__tests__/dashboard.test.ts`
- Test: dashboard page renders without crash
- Test: dashboard fetches stats from API
- Test: dashboard handles auth redirect

**CREATE:** `apps/web/src/__tests__/manifest-board.test.ts`
- Test: load board renders load list
- Test: load board handles empty state

**CREATE:** `apps/web/src/__tests__/payments.test.ts`
- Test: wallet page fetches balance
- Test: top-up flow submits correct payload

#### 3e. API tests for new infrastructure

**CREATE:** `apps/api/src/__tests__/jobQueue.test.ts`
- Test: email job enqueues correctly
- Test: push job enqueues correctly
- Test: SMS job enqueues correctly
- Test: escalation job enqueues with correct delay
- Test: job retry on failure

**CREATE:** `apps/api/src/__tests__/redis.test.ts`
- Test: Redis plugin connects successfully
- Test: Redis plugin handles connection failure gracefully
- Test: cache set/get/delete operations

**EDIT:** `apps/api/src/__tests__/payments.test.ts`
- Add test: payment operations create audit log entries
- Add test: refund operations create audit log entries

**EDIT:** `apps/api/src/__tests__/safety.test.ts`
- Add test: load approval creates audit log entry
- Add test: grounding creates audit log entry

#### 3f. CI pipeline update

**EDIT:** `.github/workflows/ci.yml`
- Add mobile test job (after lint, parallel with API tests)
- Add web test job (after lint, parallel with API tests)
- Ensure Redis is available for queue tests

### Verification Steps

1. **Mobile tests:** `cd apps/mobile && npm test` → all pass
2. **Web tests:** `cd apps/web && npm test` → all pass
3. **API tests:** `cd apps/api && npm test` → all 43+ files pass (including new queue/redis tests)
4. **CI:** Push branch → confirm all test jobs pass in GitHub Actions
5. **Coverage:** Review test output for critical path coverage

### Rollout Risk: LOW

- No production code changes
- Tests run in isolated environment
- CI changes are additive (new jobs, existing jobs unchanged)

### Parallelizable Sub-Tasks

- 3a + 3c (mobile and web infra setup) can be done in parallel
- 3b + 3d (mobile and web tests) can be done in parallel after their respective infra
- 3e (API queue/redis tests) can be done in parallel with 3b + 3d
- 3f (CI update) depends on all tests existing

---

## Slice 4: Audit Trail Completion

**Effort:** 2–3 days
**Risk:** LOW — additive audit logging, no behavior change
**Dependencies:** Slices 1–3 (Sentry catches logging errors, tests validate correctness)

### Current State (verified)

**AuditService:** Production-grade, append-only, SHA-256 checksum-chained, sensitive field scrubbing. Located at `apps/api/src/services/auditService.ts`.

**AuditAction Enum:** 61 defined actions covering financial, safety, manifest, admin, platform operations.

**24 routes instrumented** (with audit logging):
- manifest.ts (18 calls), rig-maintenance.ts (8), gear.ts (7), boogies.ts (5), auth.ts (4), payments.ts (4), aircraft.ts (4), partnerOnboarding.ts (4), booking.ts (2), coaching.ts (2), identity.ts (2), migration.ts (2), notifications.ts (2), branding.ts (3), giftCards.ts (3), weather.ts (3), opsMessaging.ts (3), admin.ts (3 read-only), platform.ts (1 read-only), platformAdvanced.ts (3), assistantAdvanced.ts (1), featureFlags.ts (1), training.ts (1), waivers.ts (1), instructors.ts (1)

**Critical gaps (routes WITHOUT audit logging):**

| Priority | Route File | Missing Audit Coverage | Why Critical |
|----------|-----------|----------------------|--------------|
| P0 | paymentsAdvanced.ts | Stripe Connect, subscriptions, refunds, payouts | Financial compliance |
| P0 | safety.ts | Verify current coverage is comprehensive (4 calls found) | Safety compliance |
| P1 | careers.ts | Job postings, applications, hiring decisions | Legal/compliance |
| P1 | learning.ts | Enrollments, certifications, grade changes | Credential integrity |
| P1 | onboarding.ts | Step completions, session management | User lifecycle |
| P1 | dataManagement.ts | Data imports, exports, deletions | Data governance |
| P2 | commercialAssets.ts | Asset status changes, rentals | Business operations |
| P2 | rentals.ts | Booking, cancellation, reviews | Business operations |
| P2 | marketing.ts | Campaign activation, reward claims | Business operations |
| P3 | shop.ts, social.ts, chat.ts, logbook.ts | Various user actions | Nice-to-have |

### Implementation Order

#### 4a. P0: Financial audit gap (paymentsAdvanced.ts)

**EDIT:** `apps/api/src/routes/paymentsAdvanced.ts`
- Add audit logging to Stripe Connect account creation/linking
- Add audit logging to subscription create/update/cancel
- Add audit logging to refund processing
- Add audit logging to payout operations
- Add audit logging to payment dispute handling
- Use existing AuditAction enum values: `PAYMENT`, `REFUND`, `WALLET_TRANSFER`, plus any new actions needed

**Actions to audit:** Every mutating endpoint (POST, PUT, PATCH, DELETE)
**Data to capture:** `beforeState`/`afterState` for status changes, amount, currency, userId, stripeEventId

#### 4b. P1: Compliance-critical routes

**EDIT:** `apps/api/src/routes/careers.ts`
- Audit: job posting create/update/archive
- Audit: application status changes (review, accept, reject)
- Audit: interview scheduling
- Audit: offer creation

**EDIT:** `apps/api/src/routes/learning.ts`
- Audit: enrollment create/cancel
- Audit: certification issuance
- Audit: grade/progress updates
- Audit: course publish/unpublish

**EDIT:** `apps/api/src/routes/onboarding.ts`
- Audit: session start
- Audit: step completion
- Audit: session completion/abandonment

**EDIT:** `apps/api/src/routes/dataManagement.ts`
- Audit: data import start/complete
- Audit: data export requests
- Audit: data deletion operations

#### 4c. P2: Business operations routes

**EDIT:** `apps/api/src/routes/commercialAssets.ts`
- Audit: asset status changes
- Audit: rental lifecycle events

**EDIT:** `apps/api/src/routes/rentals.ts`
- Audit: booking create/cancel/modify
- Audit: host approve/reject

**EDIT:** `apps/api/src/routes/marketing.ts`
- Audit: campaign activation/deactivation
- Audit: reward claims
- Audit: coupon creation

#### 4d. Audit coverage verification

**CREATE:** `apps/api/src/__tests__/auditTrail.test.ts`
- Test: payment mutation creates audit log with correct action
- Test: safety mutation creates audit log
- Test: audit log checksum chain is valid
- Test: sensitive fields are scrubbed

### Verification Steps

1. **Manual test:** Create a Stripe Connect account → query `AuditLog` table → confirm entry exists with correct action, entityType, userId
2. **Manual test:** Process a refund → confirm AuditLog entry with beforeState/afterState
3. **Manual test:** Create job posting → confirm AuditLog entry
4. **Manual test:** Complete onboarding step → confirm AuditLog entry
5. **Grep verification:** `grep -rn "auditService\|auditLog.create" apps/api/src/routes/` → confirm all P0/P1 routes now have entries
6. **Checksum chain:** Query last 10 AuditLog entries → verify `prevChecksum` chain is unbroken
7. **Run all tests:** Confirm no regressions

### Rollout Risk: LOW

- Audit logging is fire-and-forget (errors are caught, never block the request)
- No API contract changes
- No database schema changes (AuditLog model and AuditAction enum already support all needed actions)
- No frontend changes

### Parallelizable Sub-Tasks

- 4a (paymentsAdvanced) and 4b (careers, learning, onboarding, dataManagement) can be done in parallel
- 4c (business ops) can be done in parallel with 4a + 4b
- 4d (tests) depends on 4a + 4b

---

## Cross-Slice Dependency Graph

```
Slice 1 (Sentry + Logging)
  ├── 1a: Install packages ─────────── [parallel across apps]
  ├── 1b: Wire API Sentry plugin
  ├── 1c: Wire Web Sentry ──────────── [parallel with 1b]
  ├── 1d: Wire Mobile Sentry ───────── [parallel with 1b, 1c]
  ├── 1e: Replace API console.log ──── [parallel with 1b–1d]
  └── 1f: Replace Web console.log ──── [parallel with 1e]

         ▼ (Slice 1 complete — Sentry catching errors)

Slice 2 (Redis + BullMQ)
  ├── 2a: Redis plugin ─────────────── [no deps]
  ├── 2b: BullMQ + queue service ──── [parallel with 2a]
  ├── 2c: Refactor dispatch ────────── [depends on 2b]
  ├── 2d: Lifecycle wiring ─────────── [depends on 2a + 2b]
  └── 2e: Health + visibility ──────── [depends on 2d]

         ▼ (Slice 2 complete — async notifications working)

Slice 3 (Tests)
  ├── 3a: Mobile test infra ────────── [no deps]
  ├── 3b: Mobile tests ────────────── [depends on 3a]
  ├── 3c: Web test infra ──────────── [parallel with 3a]
  ├── 3d: Web tests ───────────────── [depends on 3c]
  ├── 3e: API queue/redis tests ───── [parallel with 3b, 3d]
  └── 3f: CI pipeline update ──────── [depends on 3b + 3d + 3e]

         ▼ (Slice 3 complete — test safety net in place)

Slice 4 (Audit Trail)
  ├── 4a: paymentsAdvanced.ts ──────── [no deps]
  ├── 4b: careers, learning, etc. ──── [parallel with 4a]
  ├── 4c: business ops routes ──────── [parallel with 4a + 4b]
  └── 4d: Audit trail tests ───────── [depends on 4a + 4b]
```

---

## Complete File Manifest

### Files to CREATE (19 new files)

| File | Slice | Purpose |
|------|-------|---------|
| `apps/api/src/plugins/sentry.ts` | 1 | Sentry SDK init for API |
| `apps/api/src/plugins/redis.ts` | 2 | Redis client plugin |
| `apps/api/src/services/jobQueue.ts` | 2 | BullMQ queue definitions + enqueue helpers |
| `apps/api/src/workers/index.ts` | 2 | Worker process entry point |
| `apps/api/src/workers/notificationWorker.ts` | 2 | Queue workers for email, push, SMS |
| `apps/api/src/__tests__/jobQueue.test.ts` | 3 | Queue integration tests |
| `apps/api/src/__tests__/redis.test.ts` | 3 | Redis plugin tests |
| `apps/api/src/__tests__/auditTrail.test.ts` | 4 | Audit trail coverage tests |
| `apps/web/sentry.client.config.ts` | 1 | Sentry client init for Next.js |
| `apps/web/sentry.server.config.ts` | 1 | Sentry server init for Next.js |
| `apps/web/vitest.config.ts` | 3 | Web test configuration |
| `apps/web/src/__tests__/dashboard.test.ts` | 3 | Dashboard tests |
| `apps/web/src/__tests__/manifest-board.test.ts` | 3 | Manifest board tests |
| `apps/web/src/__tests__/payments.test.ts` | 3 | Payment page tests |
| `apps/mobile/src/lib/sentry.ts` | 1 | Sentry init for mobile |
| `apps/mobile/vitest.config.ts` | 3 | Mobile test configuration |
| `apps/mobile/src/__tests__/setup.ts` | 3 | Mobile test mocks/setup |
| `apps/mobile/src/__tests__/auth-flow.test.ts` | 3 | Auth flow tests |
| `apps/mobile/src/__tests__/home-data.test.ts` | 3 | Home screen data tests |

### Files to EDIT (26 existing files)

| File | Slice | Change |
|------|-------|--------|
| `apps/api/src/index.ts` | 1, 2 | Register sentry + redis plugins, queue init, health check updates |
| `apps/api/src/plugins/observability.ts` | 1 | Add Sentry breadcrumbs |
| `apps/api/src/plugins/notifications.ts` | 2 | Pass jobQueue to NotificationService |
| `apps/api/src/services/emailService.ts` | 1 | Replace 11 console.log |
| `apps/api/src/services/eventOutboxRelay.ts` | 1 | Replace 1 console.log fallback |
| `apps/api/src/services/notificationService.ts` | 2 | Refactor dispatch to enqueue |
| `apps/api/src/services/escalationManager.ts` | 2 | Replace setTimeout with delayed BullMQ jobs |
| `apps/api/src/routes/auth.ts` | 2 | Replace direct email calls with enqueue (4 places) |
| `apps/api/src/routes/onboarding.ts` | 2, 4 | Replace email call + add audit logging |
| `apps/api/src/routes/paymentsAdvanced.ts` | 4 | Add audit logging to all mutations |
| `apps/api/src/routes/careers.ts` | 4 | Add audit logging |
| `apps/api/src/routes/learning.ts` | 4 | Add audit logging |
| `apps/api/src/routes/dataManagement.ts` | 4 | Add audit logging |
| `apps/api/src/routes/commercialAssets.ts` | 4 | Add audit logging |
| `apps/api/src/routes/rentals.ts` | 4 | Add audit logging |
| `apps/api/src/routes/marketing.ts` | 4 | Add audit logging |
| `apps/api/src/__tests__/payments.test.ts` | 3 | Add audit log assertions |
| `apps/api/src/__tests__/safety.test.ts` | 3 | Add audit log assertions |
| `apps/api/package.json` | 1, 2 | Add @sentry/node, bullmq |
| `apps/web/src/lib/logger.ts` | 1 | Uncomment Sentry, wire error/warn |
| `apps/web/next.config.mjs` | 1 | Wrap with withSentryConfig |
| `apps/web/package.json` | 1, 3 | Add @sentry/nextjs, vitest, testing-library |
| `apps/web/src/hooks/useWebSocket.ts` | 1 | Replace 2 console.log |
| `apps/web/src/hooks/useWebPush.ts` | 1 | Replace 2 console.log |
| `apps/web/src/components/Toast.tsx` | 1 | Replace 3 console.log |
| `apps/mobile/src/app/_layout.tsx` | 1 | Add Sentry.init + ErrorBoundary |
| `apps/mobile/package.json` | 1, 3 | Add @sentry/react-native, vitest, testing-library |
| `docker-compose.dev.yml` | 2 | Add worker service |
| `.github/workflows/ci.yml` | 3 | Add mobile + web test jobs |

### Files NOT touched (preserved)

- All route business logic (unchanged)
- All frontend pages (unchanged)
- `prisma/schema.prisma` (no schema changes needed)
- All existing test files (no modifications except adding assertions)
- EventOutboxRelay (keeps running as-is for financial events)
- All mobile screens, web pages, stores, hooks (unchanged)

---

## Summary

| # | Question | Answer |
|---|----------|--------|
| 1 | Files inspected | ~60 source files across API services, plugins, routes, web hooks/components, mobile stores, test infra, CI config, Docker, .env |
| 2 | Execution order | Sentry → Redis+BullMQ → Tests → Audit Trail |
| 3 | Parallelizable workstreams | Within each slice: package installs across apps; API/web/mobile Sentry wiring; Redis plugin + BullMQ setup; mobile + web test infra; P0/P1/P2 audit routes |
| 4 | Highest-risk tasks | Slice 2c (refactoring notification dispatch from sync to async) — most structural change, most callers affected |
| 5 | Fastest wins | Slice 1 (Sentry + logging) — 2 days for full error visibility across all 3 apps |
| 6 | Recommended first implementation slice | Slice 1: Sentry wiring + structured logging. Zero behavioral change, immediate operational value, enables safer execution of all subsequent slices |
