# SkyLara Architecture — Current State

**Status:** LIVE · single current-state source of truth.
**Derived from:** the repo at `/Users/start-tech/Documents/Claude/Projects/SkyLara/app`, verified 2026-04-17. Architecture memos are secondary references only.

---

## 1. Purpose

This file describes what SkyLara **is today**, based on the implemented system — not on aspirational memos.

Use it when deciding whether a feature already exists, whether the stack needs changing, or whether a doc is describing reality vs roadmap. Current-state is in the body text; target-state is explicitly labeled in §11 and never mixed into the body.

---

## 2. Executive summary

A TypeScript modular monolith. One Fastify API, one MySQL database via Prisma, a Next.js 14 web app with genuine offline-first plumbing, and an Expo React Native mobile app with partial offline. Auth is JWT with optional WebAuthn. File storage is AWS S3 with a local-disk dev fallback. Payments go through Stripe and no raw card data is stored. Background jobs run in a separate BullMQ worker process with Redis optional. GitHub Actions CI is live. Deterministic gates remain authoritative over safety / payments / compliance; AI is advisory. Dropzone-authored policies and SkyLara-authored platform policies are separate tables with versioned acceptance logs. No Supabase, no PowerSync, no Flutter, no Appsmith.

---

## 3. Current-state architecture by layer

### Backend
- **Fastify 4** + TypeScript. Entry `apps/api/src/index.ts`; 70+ route modules registered under `/api`.
- **Prisma 5.7** ORM against **MySQL 8** (`prisma/schema.prisma` `provider = "mysql"`; 283 models).
- Auth: JWT (RS256 prod / HS256 dev) via `@fastify/jwt`, optional WebAuthn via `@simplewebauthn/server`, bcrypt hashing.
- Security middleware: `@fastify/helmet` (strict prod CSP), `@fastify/rate-limit` (three-tier: user:dz > user > IP), `@fastify/cors` with wildcard guard.
- Env validation via Zod; required vars: `DATABASE_URL`, `JWT_SECRET` (32+ chars in non-dev). Most integrations optional and degrade gracefully when missing.
- Schedulers auto-booted: `AadRecalcScheduler`, `EventOutboxRelay`, `WeatherPrewarm`, and `MeteoReEligibilityScheduler` (opt-in via `METEO_SCHEDULER_ENABLED=true`).

### Database
- Single **MySQL 8** instance per deployment. All application reads/writes go through Prisma.
- Global `AuditLog` with SHA-256 chain for tamper detection; per-policy `PolicyDocAuditLog` for the policies system.
- Search today is indexed MySQL columns via Prisma. No Elasticsearch/OpenSearch.
- Migration workflow (corrected 2026-04-18; **decision 2026-04-18**): the active mechanism is `prisma db push` (see `npm run db:push` in `.github/workflows/ci.yml` `test` and `schema-check` jobs). Flat `.sql` files in `prisma/migrations/` are **documentation** of intended DDL — they are not executed by Prisma and no `_prisma_migrations` history table exists in the DB. `--accept-data-loss` is not a normal workflow. **Platform decision D9-A:** remain on `db push` for now; optional future conversion to `prisma migrate` is a separate infra project — see `SkyLara_Pending_Human_Decisions_2026-04-17.md` §D9.1.

### Web
- **Next.js 14** App Router, React 18, TanStack Query 5, Tailwind 3, react-hook-form + zod. 273 `page.tsx` files under `apps/web/src/app/`.
- PWA via `next-pwa` 5.6 with workbox runtime caching (Google Fonts CacheFirst 1 y, CloudFront CacheFirst 30 d, API NetworkFirst 10 s / 5 min).
- **Real offline-first.** `apps/web/src/lib/offlineStore.ts` owns 8 typed IndexedDB object stores; `apps/web/src/lib/syncEngine.ts` runs an outbox with idempotency keys, 7-tier exponential backoff, conflict resolution (LOCAL / SERVER / MANUAL), delta sync via `GET /api/sync/pull`, push via `POST /api/sync/push` with `Idempotency-Key`.
- Uploads: presigned S3 PUT via `/uploads/presign`.

### Mobile
- **Expo 52**, expo-router 4, React Native 0.76, NativeWind, TanStack Query 5.6, Zustand 5, axios, `expo-secure-store` 14 for access/refresh tokens, `@react-native-community/netinfo` 12.
- **Partial offline.** `apps/mobile/src/lib/offline-queue.ts` queues 5 action types: `CHECKIN`, `CHECKOUT`, `MANIFEST`, `REMOVE_FROM_LOAD`, `SEND_MESSAGE`. Idempotency keys, max 5 retries, dropped-actions UI.
- Does **not** work offline today: most GET queries (cache lost on restart), image uploads, token refresh when expired.

### Storage
- **AWS S3** (lazy-loaded SDK) when `S3_BUCKET_NAME` + creds present.
- **Local-disk fallback** at `apps/api/uploads/` for dev.
- File types allow-listed; presigned URLs for client PUT.

### Payments
- **Stripe 22** SDK + Connect client ID + webhook secret validation.
- **Zero raw card data in the schema** (grep of `schema.prisma` for `card_number`, `cvv`, `cvc`, `expirationDate` = 0 hits).
- Payment metadata (Stripe IDs, order state) stored. Cardholder data stays with Stripe under PCI-DSS.

### Jobs / workers
- **BullMQ 5.73** on Redis.
- Worker runs as a **separate process**: `apps/api/src/workers/index.ts` (starts `NotificationWorkers` — email / push / SMS / WhatsApp / escalation).
- API boot degrades gracefully when Redis is missing (notifications run synchronously, queue features disabled).

### Notifications
- Expo Push (ready — default push provider), SendGrid (email), Twilio (SMS + WhatsApp), web-push (VAPID). All env-optional; each provider's readiness logged at API boot.

### CI / CD
- **GitHub Actions** workflow at `.github/workflows/ci.yml`. Jobs: `lint-and-type-check`, `sex-mapping-lockstep`, `test` (services: MySQL 8 + Redis 7), `schema-check` (Prisma validate + non-destructive `db push` + drift check), `security-audit` (npm audit + audit-ci), `build` (Turbo), `docker` (multi-stage image → push to `ghcr.io` on push-to-main).
- Container artifacts: root `Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml`.
- No Kubernetes manifests checked in; Compose is the current reference shape.
- Backups / PITR are deployment-target responsibilities; not scripted in this repo.

---

## 4. What is definitely live today

- Fastify API, MySQL + Prisma, Stripe, S3 (with local fallback), BullMQ worker process, Redis-optional realtime + queueing, JWT auth, WebAuthn routes, Helmet + rate-limit + CORS, Sentry (env-optional).
- Next.js 14 dashboard with 273 pages.
- Real web offline — IndexedDB + sync outbox + conflict resolution.
- Expo mobile with 5-action-type offline queue + NetInfo auto-sync on reconnect.
- Policies & Terms: `PlatformPolicyDocument` (7 types) + `DzPolicy` (10 types) + unified `PolicyVersion` + `PolicyAcceptance` + `PolicyAttachment` + `PolicyDisplayMapping` + `PolicyDocAuditLog`. All templates seeded as **DRAFT** (`publishedAt = null`).
- Automated Meteorological Manifest: per-tier `MeteoTierPolicy` + platform-default `MeteoTierDefault` + `MeteoOperatingConfig` + `SpecialLoadPolicy` + `MeteoEligibilityDecision`. 15 `/meteo-manifest/*` endpoints. Deterministic evaluator.
- Equipment catalog + approval workflow, user gear setups, waivers + waiver templates + signing, OperationalRule engine with dashboard editing.
- GitHub Actions CI.

## 5. What is partially built or scaffolded

- **Mobile query-cache persistence** — not wired. App restart offline = blank screens.
- **Mobile image uploads** — fail silently offline; not queued.
- **Mobile offline auth grace** — token expiry offline boots the user.
- **WatermelonDB on mobile** — `apps/mobile/src/lib/watermelon/*` scaffold present; `@nozbe/watermelondb` NOT installed; adapter falls through to AsyncStorage. Intentionally inactive until a V2 decision.
- **Beach/Demo manifest gate** — evaluator + dry-run endpoint (`GET /meteo-manifest/special-load-eligibility/:loadId/:userId`) live; **not wired** into `apps/api/src/routes/manifest.ts` gate chain.
- **Meteo re-eligibility scheduler** — `MeteoReEligibilityScheduler` class registered in API boot but defaults to **OFF**; requires `METEO_SCHEDULER_ENABLED=true` to run.
- **`/me/data-export`** (GDPR Art. 15) — endpoint exists; flagged as scaffold until counsel finalises scope and format.
- **Legacy `MeteoPolicyOverride`** — co-exists with `MeteoTierPolicy`; deprecation deferred.
- **`PolicyEnforcementMode.DZ_BLOCK`** — schema value exists; no flow uses it today (by design — acknowledgements are non-blocking by default).

## 6. What is not part of the current system

- **Supabase** — zero imports, zero package entries. Only appears in archived memos.
- **PowerSync** — not present.
- **Flutter** — not present. Two doc mentions (one in a competitive audit, one in a future-tokenisation note). Aspirational only.
- **Appsmith or any internal low-code tool** — not present.
- **Elasticsearch / OpenSearch / dedicated search tier** — labeled V2 in existing decision docs.
- **Kubernetes manifests** — not in the repo.
- **Cross-DZ analytics platform / platform-level safety trending** — spec-only.

## 7. Safety, policy, and liability boundaries

- **Deterministic gates are authoritative.** Meteo eligibility (`apps/api/src/services/weather/meteoEligibility.ts`) is a pure evaluator; its output feeds the manifest gate chain with no AI intermediary. Payment gates + compliance gates follow the same rule.
- **AI is advisory only.** AI services assist, explain, and recommend; they never override gates.
- **Dropzone-authored rules belong to the dropzone.** Every policy row in `DzPolicy` is labelled with the authoring dropzone. The UI repeats *"Published by [DZ name]"* on every surface.
- **Policy acknowledgements are workflow + audit artifacts, not certifications.** Acceptance records are stored with IP / UA / platform / acceptance-text snapshot; they do not represent SkyLara certifying the content.
- **Banned UI wordings** remain absent from the codebase: *SkyLara approved / certified / resolved safety / recommends this canopy / confirms this is safe.*

## 8. Payments and PCI boundary

- Stripe is the only payment provider integrated. Hosted checkout + PaymentIntents flows; Connect for operator payouts; webhooks verified with `STRIPE_WEBHOOK_SECRET`.
- No raw card data in the schema. Confirmed by grep of `prisma/schema.prisma` for `card_number`, `cvv`, `cvc`, `expirationDate` = 0 hits.
- Payment metadata (Stripe IDs, status, amounts, order/transaction state) is stored. Cardholder data remains with Stripe.
- Disputes and refunds follow the processor's rules and the operator's published policy; SkyLara is the technical channel, not the arbiter.

## 9. Current-state mobile truth

Web offline is stronger than mobile offline today. **The gap is material.** On web, the IndexedDB + sync outbox + conflict resolution delivers full offline-first behaviour. On mobile, only five manifest-adjacent action types queue for reconnect; the rest of the app (queries, uploads, auth refresh) requires network. Any copy or doc that implies "full offline-first mobile" is inaccurate.

Scaffolded-but-not-live items (§5) all live on mobile: WatermelonDB, query-cache persistence, upload queue, offline auth grace. Closing this gap is the single biggest product truth-gap to fix in the current stack.

## 10. Keep · fix next · remove or relabel

**Keep**
- Modular-monolith framing. Fastify + Prisma + MySQL. Next.js 14 + Expo 52. Stripe-only payments. BullMQ-in-separate-worker with Redis optional. Deterministic gates / AI advisory position. DZ vs platform policy separation. GitHub Actions CI.

**Fix next**
- Mobile offline gap (query persistence + upload queue + auth grace + WatermelonDB go/no-go).
- Beach/Demo gate wire-in to `manifest.ts` gate chain with regression tests.
- `/me/data-export` finalisation once counsel confirms scope.
- Legacy `MeteoPolicyOverride` sunset plan.

**Remove or relabel**
- Any doc that mentions Supabase / PowerSync / Flutter / Appsmith as SkyLara's stack: relabel as rejected alternatives or target-state options.
- Architecture docs that conflict with this file: already bannered SUPERSEDED / TARGET-STATE / SCOPED (see §12).
- Client-side `TIER_DEFAULTS_FALLBACK` constants: kept only as last-resort fallback; the server endpoint `GET /meteo-manifest/policy-defaults` is now the source of truth.

## 11. Target-state items (labeled, not committed)

Listed separately so they don't leak into current-state claims:
- Full mobile offline-first (relational local DB + generalised mutation queue + query-cache persistence + offline auth grace).
- Dedicated search tier (Elasticsearch / OpenSearch).
- Read replicas + extracted worker tiers for horizontal scale.
- Regional data-residency deployments beyond a single MySQL instance.
- Cross-DZ analytics + platform-level safety trending.
- Richer markdown / attachment editors in policy authoring.
- Mobile checkpoint-prompting for policy acceptance.

## 12. Document discipline

This file is the canonical current-state architecture doc. Others are bannered accordingly:
- **Active companions** — `SkyLara_Final_Architecture_Decision_Document.md` (V1 decision record; one correction noted for CI), `SkyLara_Module_Tech_Decisions.md` (per-module decisions).
- **Scoped** — `SkyLara_AI_Architecture_Gap_Review.md` (AI-layer only).
- **Target state** — `06_System_Architecture.md` (grand aspirational arch).
- **Superseded** — `SkyLara_Architecture_Deep_Audit.md`, `SkyLara_Architecture_Recommendations.md`, `SkyLara_Architecture_Action_Plan.md` (all moved to `archive/architecture-historical/` in the 2026-04-17 archive pass).

If a future doc proposes a material architecture change, propose it here first with a `> target-state` note and only promote it to body text when the code matches.

Standing rules from `CLAUDE.md` apply: codebase wins over any doc; additive-only by default; `db push --accept-data-loss` is not a normal workflow; safety gates deterministic; AI advisory.

---

## 13. Final architecture statement

**What SkyLara actually is today.** A TypeScript modular monolith. Fastify API on MySQL via Prisma. Next.js 14 web with genuine offline-first (IndexedDB + sync outbox + conflict resolution). Expo + React Native mobile with partial offline (5 action types queue and sync on reconnect; query cache, uploads, and offline auth don't survive yet). JWT auth with optional WebAuthn. S3 with local-disk fallback. Stripe for payments; no raw card data stored. BullMQ worker process with Redis optional. GitHub Actions CI with MySQL + Redis service containers, schema-drift check, security audit, and Docker push. Deterministic gates authoritative; AI advisory. Dropzone-authored policies separate from platform policies; all templates currently DRAFT. No Supabase, no PowerSync, no Flutter, no Appsmith.

**What SkyLara should become next.** Close the mobile-offline gap so the app is honest end-to-end: persist the query cache, queue image uploads, let users read cached data when their token has expired, decide yes or no on WatermelonDB. Wire the two meteo pieces currently dangling: flip the re-eligibility scheduler on in production via env flag once ops is ready, connect the Beach/Demo gate into the manifest flow with proper tests. Hold the modular monolith; don't trade it for a platform rewrite. Keep Stripe-only for payments, keep deterministic gates authoritative over AI, keep dropzone-authored rules attributed to the dropzone. Once counsel reviews the seeded templates, a small publish-readiness pass makes platform policies live. Everything else — cross-DZ analytics, Elasticsearch, WhatsApp intake, richer editors — stays labeled V2 until a real user need moves it in.

---

**Last verified:** 2026-04-17. Next review should re-confirm §4–§6 lists and §3 CI job list against the repo head.
