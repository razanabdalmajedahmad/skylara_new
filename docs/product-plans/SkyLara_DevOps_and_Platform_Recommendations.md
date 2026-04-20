# SkyLara DevOps & Platform Recommendations

**Status:** LIVE · scoped to CI/CD, infra, deploy, observability, platform ops
**Refreshed:** 2026-04-17 (supersedes the 2026-04-14 draft)
**Verified against:** repo head at `/Users/start-tech/Documents/Claude/Projects/SkyLara/app`
**Reads with:** `ARCHITECTURE_CURRENT_STATE.md` (canonical current-state arch) and `CANONICAL_IMPLEMENTATION_TRUTH_V2.md`

---

## 1. Purpose & scope

This doc covers **platform engineering** only: CI, containers, env + secrets, observability, caching, background jobs, deploy story, scale knobs. It is **not** an architecture-wide audit — for that read `ARCHITECTURE_CURRENT_STATE.md`. It is **not** an AI-layer deep dive — for that read `SkyLara_AI_Architecture_Gap_Review.md`.

Everything here is evidence-cited to a file path in the repo. Current-state is in the body; target-state is labeled in §10.

---

## 2. What changed since the 2026-04-14 draft

The earlier draft has stale grades. These areas are materially better than it claimed:

| Area | 2026-04-14 grade | 2026-04-17 reality | Source of truth |
|---|---|---|---|
| Background jobs | **F** ("None") | Live — BullMQ + dedicated worker process, 5 queues, 3× retry with exponential backoff | `apps/api/src/workers/index.ts`, `apps/api/src/services/jobQueue.ts`, `docker-compose.dev.yml` `worker` service |
| Observability | **D** ("Configured, not wired") | Wired — Sentry plugin, `/metrics`, `/metrics/prometheus` (auth + cached), slow-request structured logs, Grafana dashboard JSON | `apps/api/src/plugins/sentry.ts`, `apps/api/src/plugins/observability.ts`, `docs/observability/grafana/assistant_rollout_slos_dashboard.json` |
| Caching | **D** ("In-memory only") | Two caches: response cache (in-mem, TTL + LRU, tenant-keyed) + Redis-backed assistant context cache (NoOp fallback) | `apps/api/src/plugins/responseCache.ts`, `apps/api/src/services/ai/assistantContextCache.ts` |
| Alerting | **F** ("None") | Partial — PromQL starter set + Grafana dashboard committed; no paging target wired yet | `docs/observability/assistant_rollout_alerts.md` |
| Health checks | **B** ("DB + breaker status") | Richer — DB, Redis, S3, circuit breakers, BullMQ queue depth. 200 / 503 semantics | `apps/api/src/index.ts` §256-343 |
| Secret rotation | implicit | Runbook published with schedule + rollback per secret | `docs/SkyLara_Secrets_Rotation_Runbook.md` |

Grades marked accurate in the old draft and still accurate: CDN (none), E2E tests (none), mobile CI build (none), load testing (none), deploy automation beyond GHCR (none).

---

## 3. Current-state DevOps inventory

### 3.1 Monorepo & build

- **npm workspaces** + **Turbo v2** at `app/package.json` / `app/turbo.json`.
- Workspaces: `apps/api`, `apps/web`, `apps/mobile`, `packages/{config,knowledge-base,portal-assistant,types,ui,walkthroughs}`.
- Node 20 engine pin; npm 10+ engine pin.
- Build pipeline: `turbo run build` across workspaces with artifact outputs at `dist/**`, `.next/**`, `build/**`.

### 3.2 CI — GitHub Actions (`.github/workflows/ci.yml`)

Seven jobs, concurrency group per-branch-or-PR with cancel-in-progress:

1. **lint-and-type-check** — 15 min timeout, Node 20, `npm run lint` + `npm run type-check` across workspaces.
2. **sex-mapping-lockstep** — 5 min. Pure-function guardrail between `scripts/lib/medicalBackfillUtils.ts::mapGenderToSex` and `apps/api/src/services/sexResolver.ts::resolveSex`. Isolated so drift catches in seconds independent of DB flakiness.
3. **test** — 20 min. MySQL 8 + Redis 7 service containers with health checks. Runs `turbo run test` across API + Web + Mobile. 72 API tests, 4 web, 4 mobile.
4. **schema-check** — 10 min. `prisma validate` + non-destructive `db push` against clean MySQL + `prisma migrate diff --from-empty --exit-code` drift check.
5. **security-audit** — 10 min. `npm audit --audit-level=high || true` + `npx audit-ci --high || true`. **Non-blocking** — findings log but don't fail the build. This is a gap.
6. **build** — 25 min. Depends on lint + schema-check. Generates Prisma client then runs `turbo run build`.
7. **docker** — 30 min. Only on `push` to `main`. Multi-stage build → GHCR with branch / semver / sha tags, GHA cache backing.

### 3.3 Containers

- Root `Dockerfile` — multi-stage (base → builder → runner). Alpine Node 20 + `dumb-init` PID 1. Runs as non-root `nextjs` uid 1001. Exposes 3000 (web) + 3001 (api).
- `docker-compose.yml` — MySQL 8, Redis 7, api, web.
- `docker-compose.dev.yml` — MySQL 8, phpMyAdmin, Redis 7, **dedicated worker** container running `npx tsx apps/api/src/workers/index.ts`.
- No Kubernetes manifests in the repo. Compose is the reference topology.

### 3.4 Environment & secrets

- **Zod env validation** at `apps/api/src/utils/env.ts` — ~50 variables with tight ranges (bcrypt 4–31, retries 0–8, token limits ≤200k, rate-limit positive int).
- Required: `DATABASE_URL`; `JWT_SECRET` ≥32 chars in non-dev; explicit dev-secret ban.
- All integrations optional and **degrade gracefully** when env missing (Stripe, Redis, S3, SendGrid, Twilio, Expo push, Sentry, Anthropic, WebAuthn, OAuth, VAPID).
- Per-app `.env.example` templates in `apps/api/` and `apps/web/` (no `.env.example` in `apps/mobile/`).
- Single canonical `.env` per environment. No per-env file split yet (`.env.development` / `.env.staging` / `.env.production`).
- **Secrets rotation runbook** at `docs/SkyLara_Secrets_Rotation_Runbook.md` — quarterly for JWT / DB / Redis / S3; annual for SendGrid / Twilio / Stripe / VAPID / Sentry. Rollback steps per secret.

### 3.5 Security posture at the edge

- `@fastify/helmet` — strict CSP in production only (`default-src 'self'`, `frame-ancestors 'none'`, no inline scripts); dev has CSP disabled for Swagger UI.
- `@fastify/rate-limit` — three-tier key generator: `tenant:<dzId>:user:<sub>` > `user:<sub>` > `ip`. Prevents one DZ starving another.
- `@fastify/cors` — origins from env, optional comma-split, no wildcard in prod, credentials on.
- `@fastify/jwt` — RS256 with keypair in prod; HS256 with secret in dev.
- Body limit 20 MB (to support base64 photo upload in local S3 fallback mode).
- `/api/v1/*` rewrites to `/api/*` at request edge — forward-compat scaffold for future v2.

### 3.6 Observability (live, not aspirational)

- **Sentry** via `@sentry/node` at `apps/api/src/plugins/sentry.ts`. Env-gated on `SENTRY_DSN`. Release tag `skylara-api@<version>`, server name from `HOSTNAME`, `tracesSampleRate` 0.1 prod / 1.0 dev. `beforeSend` filter drops 429s. User context + request ID + route tags + dropzoneId attached via `onError` hook. 2s flush on shutdown.
- **Request observability** plugin at `apps/api/src/plugins/observability.ts`:
  - Per-request high-resolution timing (`process.hrtime.bigint`).
  - Structured warn log for requests > 1 s or status ≥ 500, with userId / dropzoneId / requestId correlation.
  - In-memory metrics (total requests, errors, status-code histogram, top-20 routes by latency).
  - `GET /metrics` — admin JSON summary.
  - `GET /metrics/prometheus` — scrape endpoint. Bearer-token required in production (`METRICS_BEARER_TOKEN`). 10 s response cache (configurable via `METRICS_PROMETHEUS_CACHE_TTL_MS`). Rate-limited (default 60/min). Returns `Cache-Control: no-store`.
- **Prometheus series exported** (see §3.8 AI below):
  - `skylara_assistant_events_total{window,metric,transport,failure_category,tier}` (counter).
  - `skylara_ai_cost_usd_total{window}` (gauge).
  - `skylara_ai_tokens_total{window,direction}` (gauge).
- **Grafana dashboard JSON** committed at `docs/observability/grafana/assistant_rollout_slos_dashboard.json`.
- **Alerting starter** at `docs/observability/assistant_rollout_alerts.md` — provider failure spike, usage blocks, SSE fallback ratio, truncation trend, abort anomaly. Not wired to a paging target.
- **Request ID correlation** — `X-Request-Id` response header + `X-API-Version: 1`.

### 3.7 Caching

- **Response cache plugin** — `apps/api/src/plugins/responseCache.ts` (179 LOC). In-memory `Map`, TTL + LRU (5000-entry cap, 10 % batch eviction). Cache key = method + url + tenant. Mutations never cached. Auto-sets `Cache-Control` + `ETag`. Explicit note in the file that it can be swapped to Redis without changing API surface.
- **Assistant context cache** — `apps/api/src/services/ai/assistantContextCache.ts` (125 LOC). Redis-backed with `NoOpAssistantContextCache` fallback. Keys: `skylara:assistant:ctx:v1:weather:dz:<id>` and `skylara:assistant:ctx:v1:ops:dz:<id>:u:<userId>:day:<utcDay>`. `maxRetriesPerRequest: 2`, `enableOfflineQueue: false` — never blocks the request path. TTLs configurable via `ASSISTANT_CONTEXT_CACHE_TTL_WEATHER_SEC` / `ASSISTANT_CONTEXT_CACHE_TTL_OPS_SEC`.
- **Prometheus cache** — `assistantPrometheusCache.ts` wraps the metrics build to absorb scrape bursts.

### 3.8 Background jobs — BullMQ (live, not missing)

- **Dedicated worker process** — `apps/api/src/workers/index.ts` boots `NotificationWorkers`. In `docker-compose.dev.yml` this runs as its own `skylara-worker-dev` container with `npx tsx apps/api/src/workers/index.ts`. In production the Dockerfile defaults `CMD` to the API and is overridden per-service.
- **Queues** — email, push, sms, whatsapp, escalation (`apps/api/src/services/jobQueue.ts` §16-22).
- **Priority** — escalation (1) > sms (2) > push (3) > email (4).
- **Retry policy** — 3× with exponential backoff (2 s, 4 s, 8 s).
- **Graceful degradation** — if Redis missing at API boot, `fastify.jobQueue = null` and notifications dispatch synchronously; `[JobQueue]` log line makes the mode explicit (`apps/api/src/index.ts` §211-220).

### 3.9 Schedulers (in-process)

Registered on API boot at `apps/api/src/index.ts` §614-640:

- `EventOutboxRelay` — financial event processing (transactional outbox pattern).
- `AadRecalcScheduler` — nightly AAD maintenance recalculation.
- `WeatherPrewarm` — pulls snapshot store forward every ~5 min so queries rarely hit the fallback path. Gated by `WEATHER_PREWARM_ENABLED` / `NODE_ENV="test"`.
- `MeteoReEligibilityScheduler` — **OFF by default**; opt-in via `METEO_SCHEDULER_ENABLED=true`. Single-instance deployments can enable in-process; multi-instance should drive via external cron or BullMQ repeatable.

Each registers `onClose` stop hook so tests and SIGTERM shut them down cleanly.

### 3.10 Circuit breakers

`apps/api/src/plugins/circuitBreaker.ts` (159 LOC). CLOSED / OPEN / HALF_OPEN states. Default: 5 failures in 30 s → OPEN; reset try after 30 s; close after 3 consecutive HALF_OPEN successes. Registry exposed on `fastify.circuitBreakers`; breaker states surfaced in `/health` output (`apps/api/src/index.ts` §307-314).

### 3.11 Tests

- 72 API test files under `apps/api/src/__tests__/` (unit + integration + 6 `e2e-*` flows: assistant-governance, auth-advanced, booking-lifecycle, manifest-lifecycle, payment-lifecycle, safety-chain, smoke).
- 4 web test files, 4 mobile test files.
- Vitest across all three workspaces.
- No Playwright / Detox / contract tests / k6 load tests.

### 3.12 Health endpoint

`GET /health` (`apps/api/src/index.ts` §256-343) probes **DB** (critical — 503 if down), **Redis** (degraded if down), **S3** (degraded if configured and down), **circuit breaker states** (degraded if any OPEN), **BullMQ queue depths** (degraded if > 50 failed jobs). Returns `{ status, timestamp, version, uptime, checks, queues }`. Only DB failure returns 503; others return 200 with `status: "degraded"`.

No `/health/deep` today.

### 3.13 Database migrations

- `prisma/migrations/` — 26 migrations (`0001_init` → `0026_manifest_print_profiles`). Each a raw SQL file.
- Deploy path: `npm run db:migrate:deploy` (alias for `prisma migrate deploy`).
- Dev path: `npm run db:migrate` (alias for `prisma migrate dev`).
- `db push --accept-data-loss` explicitly not a normal workflow (`app/CLAUDE.md` §7).

---

## 4. What's actually missing (evidence-based gaps)

These were flagged in the 2026-04-14 draft and are still real gaps today:

1. **No CDN** — static assets served directly. No CloudFlare / CloudFront configuration in repo.
2. **No deploy automation beyond GHCR push** — `docker` job publishes the image; no ECS/Fly/Railway/K8s manifest triggers a roll.
3. **No E2E test job in CI** — 6 `e2e-*` vitest files exist in API but there's no Playwright (web) or Detox (mobile) job in `ci.yml`.
4. **No mobile EAS build in CI** — `apps/mobile` compiles only as part of the `test` job; no Expo EAS build verification.
5. **No performance / load testing** — no k6, no artillery, no synthetic probe.
6. **Security audit is non-blocking** — `|| true` suffix on both `npm audit` and `audit-ci` in `ci.yml` §204-207. Findings are logged but never fail the build. **Fix: remove the `|| true` or gate to non-PR branches.**
7. **No dependency license check** — will be a blocker for enterprise / gov DZs.
8. **No bundle size regression check** — web and mobile bundle size drift is invisible.
9. **No per-env env file split** — a single `.env` on each machine; no `.env.production` vs `.env.staging` convention in tree (deployment-target responsibility today).
10. **Metrics endpoint auth is soft in dev** — `/metrics/prometheus` auth is only required in production OR when `METRICS_BEARER_TOKEN` is set. Fine as-is, but document it.
11. **No `/health/deep`** — the current `/health` is already fairly deep; adding a separate deep endpoint is optional.
12. **No read replica routing** — `prisma.ts` is a single client. Weather / public portal / report paths all hit the primary.
13. **No DB backup automation in repo** — backups are deployment-target responsibility (documented in `ARCHITECTURE_CURRENT_STATE.md` §3 but not scripted).
14. **Alerts are not routed anywhere** — PromQL starter set exists; no Opsgenie/PagerDuty/Slack wiring.
15. **Web and mobile have only 4 test files each** — disproportionate vs the API's 72. UI regression coverage is shallow.
16. **No experimental feature-flag evaluation caching** — `FeatureFlag` model + routes exist but evaluation hits DB each time (no Redis memoization).

---

## 5. Recommendations — now

Tight list, scoped to production readiness of what already exists. **No architecture changes; no stack swaps.**

### N1. Make the security audit job blocking
One-character fix. Remove `|| true` from both `npm audit --audit-level=high` and `npx audit-ci --high` in `ci.yml` §204-207. High-severity CVEs should block `main`. Allow-list known false-positives via `.audit-ci.json`.

### N2. Add Playwright E2E job to CI
Web dashboard has 186 pages; 4 unit tests covers almost nothing of the user journey. Start with the 10 highest-risk flows (login → dashboard, manifest build, check-in, payment, policy acceptance). Gate on `needs: [build]`. Timeout 30 min.

### N3. Add Detox mobile CI build
At minimum add `expo export --platform web` verification so mobile can't build-break silently. Full iOS / Android via Expo EAS is a follow-up.

### N4. Wire the Grafana/alert starter to an actual paging target
The PromQL is written. The dashboard JSON is committed. Point Grafana at `/metrics/prometheus`, wire the 5 alerts to a Slack channel for now, upgrade to PagerDuty after one week of baselining.

### N5. Schema-check: add a guard for destructive migrations
The CI schema-check runs `prisma migrate diff --exit-code || true` — the `|| true` swallows drift. Flip that to fail the job if drift is detected between `schema.prisma` and an empty DB replayed through migrations.

---

## 6. Recommendations — next quarter (Q3-equivalent)

### Q1. Deploy target decision
Repo has no deploy target wired. Pick one and codify it:
- **Railway** — easiest, supports Docker + MySQL + Redis. Fits current team size.
- **Fly.io** — better for global edge; matters if DZs are in multiple regions.
- **AWS ECS/Fargate** — most control, needed if regulators (FAA, USPA reporting) require it.
- **Kubernetes** — only when engineering headcount > 5. Today it's premature.

### Q2. Move response cache to Redis when horizontal-scaling
Response cache is in-memory Map today. Fine for single pod. When scaling > 1 API pod, duplicate cache misses and stale-data-per-pod appear. The plugin's own comment notes: "When REDIS_URL is configured in a future phase, this can be swapped to a Redis-backed cache without changing the API surface."

### Q3. Read-replica routing for read-heavy paths
Target read paths: weather, public portal, reports, search. Prisma supports this via a secondary client wired to the replica — additive, no schema change.

### Q4. Per-env secret management
Move JWT keypair and Stripe keys out of `.env` files into Doppler / AWS Secrets Manager / 1Password Secrets Automation. Keep `.env.example` as the canonical variable list.

### Q5. DB backup + PITR automation
Deployment-target responsibility but put it in-repo as an infrastructure-as-code snippet (Terraform or the managed-service CLI). RPO 1 h / RTO 4 h target per 2026-04-14 draft still reasonable.

### Q6. Quarterly CI check: feature-flag evaluation latency
FeatureFlag eval hits the DB each time. Add a Redis-memoized read path (5 s TTL per flag) before flag count grows.

---

## 7. Recommendations — platform operations (owner-level)

### P1. WAF + DDoS at the edge
CloudFlare Pro or AWS Shield. Sits cheapest at the CDN layer once one is in place. The `/public/*` and `/portal/*` endpoints are the obvious abuse targets.

### P2. PCI scope documentation
Stripe handles cardholder data; SkyLara has zero raw card data in the schema (verified in `ARCHITECTURE_CURRENT_STATE.md` §8). PCI scope reduction memo should live in `docs/SkyLara_PCI_and_Security_Boundaries.md` (already there) and be refreshed annually.

### P3. Quarterly external pen test
Scoped to: auth flows, policy acceptance attestation, payment webhooks, file upload abuse, `/metrics/prometheus` Bearer, rate-limit bypass.

### P4. Annual SOC 2 Type I prep (only if enterprise DZs ask)
Not needed for pilot DZs. Will become needed before the first enterprise customer. Observability + rotation runbook + audit log are already the hard parts.

---

## 8. QA / testing recommendations

### T1. Testing-pyramid shape today
- API unit + integration: strong (72 files).
- API e2e vitest: 6 flows — good start.
- Web: 4 files — thin.
- Mobile: 4 files — thin.
- No browser-driven E2E; no mobile device E2E; no load; no contract.

### T2. Priority test additions
1. Playwright E2E — top 10 web journeys (login, dashboard, manifest build, check-in, payment, policy acceptance, waiver, gear, weather, reports).
2. API contract tests — OpenAPI schema already generated via Swagger; add a Pact / Dredd runner.
3. Load tests — k6 script for `/api/manifest/*`, `/api/weather/*`, `/api/assistant/*`. Gate on staging only.
4. Mobile smoke — `expo export` in CI, Detox smoke for login + check-in after Q1.

### T3. Release process
Current: PR → CI → merge-to-main → GHCR image. No promotion step.
Target:
1. PR → CI (lint, types, tests, schema-check, security-audit-blocking, build).
2. Merge to `main` → Docker image published to GHCR.
3. Manual promote to staging (no current step).
4. E2E on staging → manual promote to production.
5. Canary watch 1 h → full rollout.

---

## 9. Infra cost control (scoped, not prescriptive)

Today's infra cost drivers will be:
- MySQL (primary instance) — single largest.
- Redis (queue + caches + context store) — second.
- Anthropic API tokens — already tracked per-user-per-day in `AssistantUsageDaily` with tier-override caps (see AI Gap Review §3).
- S3 / egress — scales with upload volume (waiver PDFs, rig photos).
- Sentry ingest — sampled to 0.1 in prod (`sentry.ts` §27).

**Knobs already in place:**
- Soft / hard daily AI usage limits per tenant tier (`assistantUsageControl.ts`).
- Prometheus scrape cache (10 s TTL).
- Response cache (5 000 entry LRU).
- Circuit breakers limit blast radius on external-service outages.

**Missing cost knobs:**
- Upload dedup by content hash (S3 storage inefficiency).
- Hot-path query cost review (no EXPLAIN plans checked in).
- Stripe webhook replay cost (retry storms can flood API — partially mitigated by rate-limit).

---

## 10. Target-state items (labeled, not committed)

Everything below is aspirational. None of it is committed in code today.

- Multi-region deployment (Americas / EU / APAC) with managed MySQL cross-region replication and Redis Cluster.
- GeoDNS routing to nearest region.
- Read replicas extracted for weather / public / reports.
- Dedicated search tier (Elasticsearch / OpenSearch) to replace indexed MySQL column search.
- Infrastructure-as-code for full environment recreation (Terraform / CDK).
- Feature-flag evaluation cached in Redis with webhook-driven invalidation.
- BullMQ workers extracted to their own deployment tier (not just a separate process on the same host).
- Platform-level analytics (cross-DZ trending) — separate warehouse path; not mixed into the operational DB.
- Expo EAS Build in CI with phased mobile rollouts (10 % → 50 % → 100 %).
- OTA mobile updates via Expo Updates + CDN.
- SOC 2 Type I posture.

---

## 11. Related docs

- `ARCHITECTURE_CURRENT_STATE.md` — canonical current-state architecture (source of truth).
- `CANONICAL_IMPLEMENTATION_TRUTH_V2.md` — module-level truth table.
- `SkyLara_AI_Architecture_Gap_Review.md` — AI-layer refresh companion to this doc.
- `SkyLara_Secrets_Rotation_Runbook.md` — secret rotation procedures.
- `SkyLara_PCI_and_Security_Boundaries.md` — payment / PCI scope boundaries.
- `SkyLara_Final_Architecture_Decision_Document.md` — V1 decision record.
- `SkyLara_Module_Tech_Decisions.md` — per-module technology choices.
- `docs/observability/assistant_rollout_alerts.md` — PromQL alert starters.
- `docs/observability/grafana/assistant_rollout_slos_dashboard.json` — Grafana dashboard.
- **Archived** (2026-04-17): `docs/archive/architecture-historical/SkyLara_Architecture_Deep_Audit.md`, `SkyLara_Architecture_Recommendations.md`, `SkyLara_Architecture_Action_Plan.md`.

---

**Last verified:** 2026-04-17. Next review should re-check §3.2 CI job list, §3.8 BullMQ queues, §3.9 schedulers, and §4 gap list against repo head.
