# SkyLara Codebase Audit (Phase 0)

**Status:** Phase 0 complete — audit-only; no destructive changes performed. **Phase 1** locked **`SkyLara_Final_Architecture_Decision_Document.md` v1.0** (see that doc for CI/CD, V1 search, and build order). **Phase 2** completed **target structure**, **doc duplicate inventory** (43 shared basenames + 9 + 16 unique), **`SkyLara_Migration_Map.md` v1.0**, and **`SkyLara_File_Disposition_Register.md`** expansion — still **no file deletions**. **Phase 3** added **`@repo/ui`** foundations, **analytics** facade, **developer env** doc + **`.env.example`**, dashboard **PageLoading** — see **`SkyLara_Implementation_Phases.md`**. **Phase 4** aligned web session with **`/jumpers/me`**, server **audit** on register/login/logout — **`SkyLara_Access_and_Onboarding.md`**. **Phase 5** wired **logbook** UIs to **`/logbook`** + **`/logbook/stats`**, removed mock stat cards, fixed athlete **`/logbook/entries`** bug — **`SkyLara_Phase5_Core_Surfaces.md`**. **Phase 6 (checkpoint)** wired dashboard **bookings**, **end-of-day** (loads + reconciliation), **courses** (AFF + learning catalog), **gear**, and **onboarding center** (including template detail backed by **`GET /onboarding/templates/:id`**) — **`SkyLara_Phase6_Operational_Surfaces.md`**; full Phase 6 scope remains open.  
**Instruction sources:** `app/CLAUDE.md` (canonical **CLAUDE_FINAL** content), `docs/00_Master_Index.md` (canonical replacement for **00_Master_Index_FINAL**), plus root `CLAUDE.md` (shorter variant; align with `app/CLAUDE.md` for migration work).  
**Date:** 2026-04-12  

---

## 1. Executive summary

The implementation lives under **`/app`** as an npm-workspace + **Turborepo** monorepo. The backend is a **Fastify** modular monolith with **Prisma** on **MySQL** (~230 Prisma models), **58 route modules**, **32 service modules**, and standard plugins (auth, prisma, websocket, notifications, circuit breaker, response cache, observability). The web app is **Next.js 14** with **233+ `page.tsx` routes** across dashboard, athlete `app/*`, `account/*`, public marketing shells, and auth. The mobile app is **Expo ~52** / **expo-router** with **~139 TS/TSX files**, TanStack Query, Zustand stores, axios client with JWT refresh, and offline queue utilities.

**Alignment with architecture rules:** The codebase matches a **V1 modular monolith** with rich domain coverage. **Gaps vs. “production-complete” bar:** multiple dashboard pages still use **empty-array mocks**, **offline fallbacks**, or **dev-only mock responses** (e.g. AI assistant, documents; **bookings / EOD / courses / gear / onboarding center** dashboard paths are API-backed per Phase 6 checkpoint). These must be classified (real resilience vs. placeholder) before any feature is marked complete.

**Documentation duplication:** **`docs/`** (~45 markdown files at repo root) and **`app/docs/`** (~59 files) overlap; treat **`/docs` at repo root as canonical** per existing cleanup policy unless `app/docs` is proven the live copy for a specific path.

---

## 2. Repository structure

| Area | Path | Notes |
|------|------|--------|
| Implementation root | `app/` | `package.json`, workspaces `apps/*`, `packages/*`, `prisma/` |
| API | `app/apps/api` | Fastify, `src/index.ts`, `routes/`, `services/`, `plugins/`, `middleware/` |
| Web | `app/apps/web` | Next.js App Router under `src/app/` |
| Mobile | `app/apps/mobile` | Expo Router under `src/app/` |
| Shared packages | `app/packages/` | `@repo/ui`, `@repo/types`, `@repo/config`, `walkthroughs`, `portal-assistant`, `knowledge-base` |
| Database | `app/prisma/schema.prisma` | MySQL; seeds and scenarios under `app/prisma/` |
| Canonical product docs | `/docs` (repo root) | Master index, module specs, architecture |
| Secondary doc copy | `app/docs/` | **Duplicate risk** — needs migration map (Phase 2) |

---

## 3. Backend audit

### 3.1 Entry and plugins

- **Entry:** `app/apps/api/src/index.ts` — Helmet, CORS (no wildcard in prod), rate limit (tenant/user/IP), JWT, body limit 20MB for uploads.
- **Plugins:** `prisma`, `auth`, `websocket`, `notifications`, `circuitBreaker`, `responseCache`, `observability`.
- **Middleware:** `authenticate.ts`, `authorize.ts`, `tenantScope.ts`.

### 3.2 Route inventory (58 files)

Representative modules: `auth`, `authAdvanced`, `identity`, `manifest`, `payments`, `paymentsAdvanced`, `gear`, `safety`, `notifications`, `notificationsAdvanced`, `admin`, `sync`, `mobileBootstrap`, `supportIndex` (aggregates help, ideas, walkthroughs, portal assistant), `weather`, `reports`, `reportBuilder`, `onboarding`, `onboardingCenter`, `booking`, `waivers`, `waiverCenter`, `aircraft`, `instructors`, `training`, `boogies`, `branding`, `logbook`, `chat`, `rig-maintenance`, `social`, `shop`, `localization`, `policies`, `verifications`, `careers`, `learning`, `featureFlags`, `uploads`, `opsMessaging`, `dlq`, `migration`, `dataManagement`, `manifestAgent`, `federation`, `giftCards`, `marketing`, `rentals`, `publicPortal`, `platform`, `platformAdvanced`, plus others in `routes/`.

**Observation:** Feature flags are **DB-backed** (`featureFlag` model, DZ-scoped + platform-wide) — good foundation for rollout and rollback.

### 3.3 Services (32 files)

Includes `paymentService` (Stripe), `loadFsm`, `exitOrderAlgorithm`, `cgCalculator`, `validationGates`, `auditService`, `eventOutboxRelay`, `demoDataService`, `notificationService`, `pushService`, `s3Service`, etc.

### 3.4 Data model

- **~230 Prisma models** (`^model ` count in `schema.prisma`).
- **Event outbox:** `EventOutbox` model + `EventOutboxStatus` enum — aligns with transactional outbox pattern for reliable events.

### 3.5 Integrations (from env + code)

- **Stripe** (payments; secret key optional in dev, required in prod for payment service startup path).
- **SendGrid, Twilio** (optional).
- **Web Push VAPID + Expo push** (optional).
- **AWS S3** (optional; local upload fallback referenced in API index).
- **Redis** (optional — caching/RT).
- **Weather API** (optional).

---

## 4. Web frontend audit

### 4.1 Scale

- **233+** `page.tsx` files under `app/apps/web/src/app/`.
- Major surfaces: `dashboard/*` (operations, manifest, aircraft, gear, safety, compliance, platform, AI, rentals, website, admin data management, etc.), `app/*` (athlete), `account/*`, `(public)/*`, auth pages.

### 4.2 State and data fetching

- **TanStack Query** + **react-hook-form** + **Zod** on web.
- API base URL via app config (`@repo/config` pattern).

### 4.3 Risk: mock / fallback / placeholder patterns (non-exhaustive)

| Area | File / pattern | Risk |
|------|----------------|------|
| Roles | `dashboard/roles/page.tsx` | **Updated (Phase 6):** server lists + load banner on failure; no fake “saved locally” on permission save errors |
| Logbook | `dashboard/logbook/page.tsx` | **Updated (Phase 5+):** wired to **`/logbook`** — re-verify if any mock paths remain |
| Courses | `dashboard/courses/page.tsx` | **Updated (Phase 6):** `/training/aff/students` + `/learning/courses`; coach ratings tab empty until aggregate API |
| Bookings | `dashboard/bookings/page.tsx` | **Updated (Phase 6):** list from **`/bookings`** including empty |
| End-of-day | `dashboard/end-of-day/page.tsx` | **Updated (Phase 6):** **`/loads`** + **`/reconciliation/daily`** |
| Documents | `dashboard/documents/page.tsx` | Comment: MOCK DATA until API |
| AI assistant | `dashboard/ai/assistant/page.tsx` | **Mock response in dev** path |
| Ideas | `dashboard/ideas/[id]/page.tsx` | “Comments coming soon!” |
| Athletes | `dashboard/athletes/*` | Offline fallback — classify vs. intentional offline UX |
| Check-in | `dashboard/checkin/page.tsx` | **Updated (Phase 6):** **`GET /users`** with real fields; errors surfaced, no demo queue |
| Dashboard home | `dashboard/page.tsx` | Stale/cached fallback messaging |
| Gear | `dashboard/gear/page.tsx` | **Updated (Phase 6):** **`/gear`** + rentals; errors surfaced |
| Onboarding | `dashboard/onboarding/*` | **Updated (Phase 6):** center APIs; template detail uses **`GET /onboarding/templates/:id`** (uuid or id), no mock template |

**Classification directive:** Each item is **not** automatically “delete”; classify as **keep**, **keep for migration**, **merge later**, **archive candidate**, or **delete candidate only after proof** (per `app/CLAUDE.md`).

---

## 5. Mobile audit

### 5.1 Structure

- **Expo Router:** `src/app/` with `(tabs)`, `(auth)`, manifest, booking, payments, profile, discover, coach, manager, ops, safety, social, weather, learn, careers, rig, chat, notifications, checkin, logbook, onboarding.
- **State:** Zustand stores (`auth`, `manifest`, `coach`, `onboarding`, `notifications`, `dropzone`).
- **Hooks:** Strong API integration hooks (`useLoads`, `useManifestValidation`, `useWallet`, `useWeather`, `useLogbook`, realtime hooks, etc.).
- **HTTP:** `src/lib/api.ts` — axios, `EXPO_PUBLIC_API_URL`, JWT refresh queue, envelope unwrapping `{ success, data }`.
- **Offline:** `offline-queue.ts`, manifest stores — aligns with offline-first requirement; needs parity review vs. web for safety/financial gates.

### 5.2 Gaps to track

- Confirm each screen’s API contract matches server routes and tenant scoping.
- Ensure no raw UUIDs in user-facing copy (audit per screen in later phases).

---

## 6. Shared packages

| Package | Purpose |
|---------|---------|
| `@repo/ui` | Shared React components |
| `@repo/types` | Shared types + Zod |
| `@repo/config` | Shared config |
| `walkthroughs`, `portal-assistant`, `knowledge-base` | Product UX / assistant — verify consumers |

---

## 7. Configs and tooling

- **Turbo:** `app/turbo.json` — dev persistent, build outputs for `dist`, `.next`.
- **Node:** `>=20` in package engines.
- **Tests:** Vitest in API and web; e2e smoke tests exist under API.

---

## 8. Comparison to `app/CLAUDE.md` (CLAUDE_FINAL) rules

| Rule | Status |
|------|--------|
| Modular monolith V1 | **Met** (single API process, domain routes) |
| No cross-module SQL at boundaries | **Requires ongoing review** (Prisma allows any table access) |
| Audit for financial/safety | **Partial** — `auditService`, `EventOutbox` present; coverage per feature TBD |
| One backend truth | **Intended** — web/mobile/API aligned; verify per feature |
| Offline-first | **Partial** — mobile + sync routes; web fallbacks need clarity |
| No fake completion | **Gap** — several dashboard areas still mock/fallback-heavy |
| No destructive removal without parity | **Honored in Phase 0** — no deletes performed |

---

## 9. Active vs legacy vs duplicate

- **Active:** All registered API routes and Next pages are **live entry points** until proven otherwise; do not remove.
- **Legacy:** Not systematically renamed; “legacy” may mean **older UX patterns** within same routes — map in **Migration Map** (Phase 2).
- **Duplicate docs:** `app/docs` vs `/docs` — **merge later** / **document canonical path** per file cluster.

---

## 10. Risky areas (for Phase 3+)

1. **Payment + PCI:** Stripe tokenization assumed; ensure no PAN storage and restricted logging (see PCI doc).
2. **Mock/fallback surfaces:** Risk of **false confidence** in QA if fallbacks look like real data.
3. **Doc drift:** Two doc trees risk contradictory instructions.
4. **Scale:** Redis optional — RT features may degrade without it; document in V2 path.

---

## 11. Phase 0 conclusion

- **Inspected:** Monorepo layout, API routes/services, Prisma scale, web pages, mobile screens, feature flags, env/integrations, mock/fallback patterns, doc duplication.
- **Created:** This audit + companion architecture/migration/phase/PCI/disposition docs.
- **Changed:** Documentation only (no application code).
- **Preserved:** All existing routes, components, and modules.
- **Deletion candidates:** None in Phase 0 (no proof pass).
- **Next:** Phase 1 — finalize architecture decision document (lock stack and boundaries).
