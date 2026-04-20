# SkyLara Final Architecture Decision Document

**Status:** **v1.0 LOCKED** (Phase 1 complete — 2026-04-12). Changes require a new version row in §Document control and review against `app/CLAUDE.md`.  
**Supersedes:** v0.1 Phase 0 draft.  
**Related:** `SkyLara_Codebase_Audit.md`, `SkyLara_Module_Tech_Decisions.md`, `SkyLara_PCI_and_Security_Boundaries.md`, `SkyLara_Migration_Map.md`, **`SkyLara_AI_Infrastructure_Audit.md`**, **`SkyLara_AI_Infrastructure_V1_V2_Plan.md`** (AI roadmap — implemented vs planned).

---

## Executive summary

SkyLara V1 is a **TypeScript modular monolith**: one **Fastify** API process, one **MySQL** database via **Prisma**, clients on **Next.js 14** (web/PWA) and **Expo** (mobile). Safety and money flows are **server-authoritative**; card data is **not** stored — **Stripe** handles tokenization and payment objects. V2 evolution is **additive** (read replicas, Redis-backed scale, extracted workers, search tier) without rewriting core domain logic.

---

## Product scope summary

Global OS for dropzones: manifest and operations, identity, learning, careers, payments and wallet, rentals, public portal, marketing, platform governance, safety, reporting, AI assistance — per `/docs` (`01_Product_Definition.md`, `SkyLara_Final_Implementation_Spec.md`, `SkyLara_Compiled_Modern_Implementation_Gap_Spec.md`).

---

## Engineering principles (locked)

1. **Modular monolith** — domain logic in `services/`; routes stay thin; avoid new cross-domain SQL.
2. **Migration safety** — no removal of routes/modules until replacement + QA + mapping + rollback (`app/CLAUDE.md`).
3. **Additive delivery** — DB feature flags, adapters, parallel paths.
4. **Deterministic gates** — safety, compliance, weather/aircraft, payments; AI never overrides gates.
5. **Honest UX** — distinguish cache/offline from server-confirmed state (copy and indicators).

---

## Migration safety principles

- Preserve URLs/flows until parity is proven.
- **Feature flags:** `featureFlag` table + `/feature-flags` API (DZ-scoped and platform-wide).
- Deprecations logged in **`SkyLara_Migration_Map.md`** and **`SkyLara_File_Disposition_Register.md`**.

---

## V1 stack (LOCKED — matches implemented repo)

| Layer | Decision | Evidence / notes |
|-------|----------|------------------|
| **Mobile** | Expo (~52), expo-router, NativeWind, TanStack Query, Zustand (selected domains), axios + SecureStore | `app/apps/mobile` |
| **Web** | Next.js 14, React 18, Tailwind, TanStack Query, RHF + Zod, next-pwa | `app/apps/web` |
| **Backend** | Fastify 4, TypeScript | `app/apps/api` |
| **Database** | MySQL 8-compatible, Prisma 5 | `app/prisma/schema.prisma` |
| **Auth** | JWT access + refresh; `authenticate` / `authorize` / `tenantScope`; optional RS256 (`JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY`); WebAuthn optional | `middleware/`, `routes/auth*` |
| **Realtime** | `@fastify/websocket`; Redis when `REDIS_URL` set | Graceful without Redis for dev/small deploys |
| **File storage** | AWS S3 when `S3_BUCKET_NAME` + creds; API documents local upload fallback for dev | `s3Service`, `index.ts` |
| **Notifications** | SendGrid, Twilio, web-push (VAPID), Expo push — **optional** per env | `utils/env.ts` |
| **Payments** | Stripe (Connect + PaymentIntents-style flows in `PaymentService`); webhooks verified with `STRIPE_WEBHOOK_SECRET` | **`SkyLara_PCI_and_Security_Boundaries.md`** |
| **Search (V1)** | **MySQL + Prisma** — indexed columns, `LIKE`/prefix where needed; **no** Elasticsearch in V1 | Full-text / OpenSearch = **V2** |
| **Analytics / errors** | Product analytics: **Phase 3+** event catalog; **Sentry** optional (`SENTRY_DSN`); Fastify structured logs | Expand in Phase 7 |
| **Admin / ops** | Dashboard + `platform*` routes; RBAC from JWT claims | |
| **Package manager** | npm 10+; workspaces; Turbo 2 | `app/package.json` |
| **Runtime** | Node **≥ 20** | Engines in package.json |

---

## CI/CD and release engineering (LOCKED for V1)

**Repository state (2026-04-18):** **GitHub Actions** is checked in at `.github/workflows/ci.yml` (lint, tests, schema-check, security-audit, build, Docker). The paragraph below on **schema sync** supersedes any older row that implied `prisma migrate deploy` as the live app convention.

| Stage | Required actions | Commands / artifacts (from `app/`) |
|-------|------------------|-------------------------------------|
| **Install** | Clean `npm ci` at monorepo root | `app/package.json` workspaces |
| **Lint / typecheck** | `npm run lint`, `npm run type-check` | Turbo tasks |
| **Test** | `npm run test` | API + web Vitest; expand coverage over time |
| **DB client** | `npm run db:generate` | Prisma client must match schema |
| **Build** | `npm run build` | Turbo: `apps/api` → `dist/`, `apps/web` → `.next/` |
| **Schema sync (current convention)** | **`npm run db:push`** (Prisma) | CI `test` + `schema-check` jobs use this. Flat `.sql` files under `prisma/migrations/` are **documentation**, not Prisma Migrate history; `_prisma_migrations` is not used today. **Decision D9-A** — see `app/docs/SkyLara_Pending_Human_Decisions_2026-04-17.md` §D9.1 and `app/docs/ARCHITECTURE_CURRENT_STATE.md` §3 Database. |
| **Migrations (optional script)** | `npm run db:migrate:deploy` exists in `package.json` | **Not** what CI runs today. Reserved for a **future infra conversion** to tracked migrations (option B in §D9); do not assume prod applies this until that project ships. |
| **Container image** | Multi-stage **`app/Dockerfile`** | Builds web + api; exposes **3000** (web) and **3001** (api); default **CMD** runs **API** `node apps/api/dist/index.js` — orchestration must start **web** separately or override CMD |
| **Deploy** | Run API + Web as separate processes or services; set env from secret store | See `utils/env.ts` for full variable set |

**Schema workflow:** Prototyping / sync-first posture per [Prisma](https://www.prisma.io/docs/orm/prisma-migrate/workflows/prototyping-your-schema) — `db push` prioritizes end-state schema alignment over migration-file history. **`db push --accept-data-loss` is not a normal workflow** (`app/CLAUDE.md`). Production operators still apply schema deliberately; when the org adopts **Prisma Migrate** for replayable history, that will be a **dedicated** change, not ad hoc per feature.

**Rollback:** Revert deployment artifact; DB changes are planned with the same care as forward schema evolution — prefer expand/contract for breaking changes. Without Migrate history, rollback is operational (restore / forward fix), not “revert migration N” unless/until option B is implemented.

---

## V2 scaling path (non-destructive)

| Mechanism | Trigger |
|-----------|---------|
| **Read replicas** | Reporting / analytics load dominates primary |
| **Redis required** | Realtime fan-out, rate limit clustering, permission cache at scale |
| **Outbox workers** | Multiple consumers for `EventOutbox` throughput |
| **Extracted services** | Webhook ingress, notification fan-out, heavy reporting jobs |
| **CDN** | Public portal assets and media |
| **Search tier** | OpenSearch/Elasticsearch when DB search latency or relevance fails SLOs |

**Remains in monolith:** Core REST, manifest FSM, auth, most business routes until metrics justify split.

---

## AI infrastructure — V1 vs V2 (addendum 2026-04-12)

**Status:** Documentation only — **no code changes** implied by this section. Authoritative detail: **`docs/SkyLara_AI_Infrastructure_V1_V2_Plan.md`**. Code-evidence baseline: **`docs/SkyLara_AI_Infrastructure_Audit.md`**.

| Topic | Implemented today (code) | Planned (Phase 1–2 / later) |
| --- | --- | --- |
| **LLM (Anthropic)** | `callClaudeAPI` + fallback in `assistantAdvanced.ts` | Provider wrapper, timeouts, retries, redaction, structured output validation |
| **Persistence** | Assistant-related Prisma models (MySQL) | Token budgets, prompt versioning — **when** productized |
| **Redis** | **Not** AI cache/context in app code; **optional** TCP health if `REDIS_URL` | Redis-backed prompt/session cache **when** scale/cost needs |
| **Rules** | Deterministic `validationGates`, `loadFsm`, payment/weather paths | Optional **V2** policy product — **not** V1 default |
| **Forecast** | Heuristic `PredictionEngine` + Open-Meteo weather routes | ML / multi-provider — **V2** triggers |
| **Clients** | Web: `PortalAssistant` / `useAssistant` | Mobile assistant parity — **backlog** |
| **PCI** | No card data in LLM prompts (policy + review) | Same boundary — see **`SkyLara_PCI_and_Security_Boundaries.md`** §11 |

**V1:** modular monolith unchanged; AI stays **inside** Fastify with strict service boundaries. **V2:** selective extraction (workers, Redis, optional AI edge service) **only** when metrics justify — **no deletion** of monolith routes.

---

## Security layers (locked summary)

| Layer | V1 controls |
|-------|-------------|
| Device | Mobile: SecureStore for tokens; no card data in local stores |
| Auth/session | JWT expiry; refresh rotation; tenant scope on DZ routes |
| API | Helmet; CORS allowlist; rate limit; Zod/type validation on inputs |
| Database | Prisma; prod DB user least privilege; `dropzone_id` scoping in app layer |
| Files/media | Server-mediated upload; signed URLs when S3 enabled |
| Payments | Stripe-only card entry via Stripe UIs/SDK; server stores Stripe IDs only |
| Admin | Elevated roles; impersonation routes require audit (verify wiring per feature) |
| Secrets | `validateEnv()`; production must not use default JWT placeholders |
| Logging | No full payment body logging; redact tokens/PII in centralized logging (harden in Phase 7) |

Detail: **`SkyLara_PCI_and_Security_Boundaries.md`**.

---

## PCI scope (pointer)

SkyLara **does not** store PAN/CVC. Server uses Stripe secrets; clients use Stripe Elements / mobile SDKs. Formal SAQ level = business decision + channel mix.

---

## Module-by-module tech choices

Authoritative table: **`docs/SkyLara_Module_Tech_Decisions.md`** (v1.0 aligned with this AD).

---

## Build order (locked priority)

| Order | Focus |
|-------|--------|
| **1** | Auth, tenant boundaries, RBAC correctness |
| **2** | Manifest / operations + safety gates (server FSM, validation engines) |
| **3** | Payments + webhooks + reconciliation visibility |
| **4** | Mobile–web parity on operational reads/writes |
| **5** | Replace or label mock/dashboard fallbacks on “production-ready” surfaces |
| **6** | Rentals, learning, marketing depth |
| **7** | Hardening: observability, audit coverage, performance |
| **8** | Safe cleanup per disposition register |

---

## Backend architecture (V1)

- REST + JSON envelope `{ success, data }` (mobile axios unwraps).
- WebSocket for realtime manifest/board where enabled.
- **Services** own rules (`loadFsm`, `validationGates`, `cgCalculator`, `paymentService`, etc.).
- **EventOutbox** for reliable downstream events.

---

## Mobile architecture (V1)

- expo-router; TanStack Query + Zustand; offline queue for non-financial drafts; **financial and safety confirmation online** unless explicitly designed and tested otherwise.

---

## Web / PWA

- App Router; share APIs with mobile; PWA via next-pwa — treat offline as **cache**, not source of truth for money/safety.

---

## Data layer

- Single Prisma schema; additive migrations; avoid breaking API contracts without versioned adapters.

---

## Offline-first policy (V1)

- **Tier:** Profile/emergency cached; manifest ops sync with server conflict rules; **payments online-only** for settlement.
- Document per-screen in Phase 5–6 implementation notes.

---

## Observability (V1 minimum)

- Structured Fastify logging; optional Sentry.
- **Phase 7:** correlation ID on all requests, metrics (manifest latency, payment errors), alert thresholds.

---

## QA and release gates

- Critical paths: auth, manifest transition, payment intent + webhook, gear grounding.
- No “feature complete” with UI-only or undisclosed mock data.

---

## Cleanup and deprecation

- **`SkyLara_File_Disposition_Register.md`** only path to deletion.

---

## Residual risks (accepted / tracked)

| Risk | Mitigation |
|------|------------|
| Dual doc trees (`/docs` vs `app/docs`) | Phase 2 merge plan |
| Mock fallbacks on some dashboard pages | Explicit QA matrix; label or remove per surface |
| No CI YAML in repo yet | Implement pipeline matching §CI/CD |
| Infra doc (`11_Infrastructure.md`) references patterns (e.g. WatermelonDB) not identical to current mobile | Align mobile data layer docs in Phase 3–5 |

---

## Document control

| Version | Date | Status |
|---------|------|--------|
| 0.1 | 2026-04-12 | Phase 0 draft |
| **1.0** | **2026-04-12** | **LOCKED — Phase 1** |
| **1.0 + addendum** | **2026-04-12** | **AI infrastructure §** added (non-breaking); stack table unchanged |
