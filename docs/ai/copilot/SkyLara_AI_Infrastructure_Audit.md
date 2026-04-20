# SkyLara AI Infrastructure Audit

**Date:** 2026-04-12  
**Scope:** Repository inspection against a target architecture for AI-assisted operations: frontend apps, backend API, Claude API integration, rules engine, forecast engine, MySQL (Prisma), Redis/context store, weather API, notification API, payments API.  
**Method:** Code and config review (not production runtime verification).

**Errata (2026-04-12):** Earlier drafts mentioned PostgreSQL; **`app/prisma/schema.prisma`** uses **`provider = "mysql"`** — body text below is corrected. **`SkyLara_AI_Infrastructure_V1_V2_Plan.md`** §0 records the reconciliation with architecture docs.

---

## 1. Current stack (evidence in repo)

| Layer | What exists | Primary locations |
| --- | --- | --- |
| **Frontend (web)** | Next.js 14 App Router, React 18, TanStack Query, Tailwind | `app/apps/web/` |
| **Frontend (mobile)** | Expo / React Native app, shared API client patterns | `app/apps/mobile/` |
| **Backend API** | Fastify modular monolith, many route modules, Prisma ORM | `app/apps/api/src/` |
| **Database** | MySQL via Prisma (`schema.prisma` at repo `app/prisma/schema.prisma`) | `app/prisma/schema.prisma`, `app/apps/api/src/plugins/prisma.ts` |
| **LLM (Claude)** | Anthropic Messages API only via **`services/llm`** (`anthropicClaudeProvider.ts`); non-streaming `complete()` with retry/backoff; optional **`openCompletionStream`** (SSE upstream, single connect attempt → fallback to `complete()`); normalized taxonomy + audit-safe logs; `POST /api/assistant/message` (JSON) + **`POST /api/assistant/message/stream`** (SSE); KB fallback unchanged | `app/apps/api/src/services/llm/`, `app/apps/api/src/routes/assistantAdvanced.ts` |
| **Rules / heuristics** | Deterministic validation gates, load FSM, onboarding eligibility, heuristic prediction engine (not a separate “rules DSL” product) | `app/apps/api/src/services/validationGates.ts`, `loadFsm.ts`, `onboardingCenter.ts` (comment block), `predictionEngine.ts` |
| **Forecast engine** | **Operational:** `PredictionEngine` (heuristics + DB reads). **Weather:** Open-Meteo HTTP. **Revenue:** simple 7-day heuristic in `forecastRevenue` | `app/apps/api/src/services/predictionEngine.ts`, `routes/weather.ts`, `routes/publicPortal.ts`, routes in `assistantAdvanced.ts` (`/assistant/predictions`, `/assistant/revenue-forecast`) |
| **Redis** | **Not used as application cache/context store in code reviewed.** Health check does TCP connect when `REDIS_URL` set; response cache is **in-memory Map** with note to swap to Redis later | `app/apps/api/src/index.ts` (`/health`), `app/apps/api/src/plugins/responseCache.ts` |
| **Weather API** | Open-Meto public forecast URLs (no separate paid aviation feed in code paths reviewed) | `app/apps/api/src/routes/weather.ts`, `routes/publicPortal.ts` |
| **Notifications** | Email (SendGrid), SMS (Twilio), push (Expo / web-push), in-app notification routes and services | `app/apps/api/src/routes/notifications.ts`, `notificationsAdvanced.ts`, `notificationCenter.ts`, `services/notificationService.ts`, `services/pushService.ts`, `services/twilioService.ts`, `services/emailService.ts` |
| **Payments** | Stripe integration in advanced payment service; wallet/charges in routes | `app/apps/api/src/services/paymentService.ts`, `routes/payments.ts`, `routes/paymentsAdvanced.ts` |

---

## 2. Target architecture vs repository — summary

| Capability | Already implemented | Partially implemented | Documented only | Missing / placeholder |
| --- | --- | --- | --- | --- |
| **Frontend app (AI surfaces)** | Web: `PortalAssistant`, `useAssistant`, dashboard integration | Mobile: operational screens; **no `/assistant` client usage found** in mobile grep | Product docs describe AI assistant, Redis TTLs, token budgets (`docs/04_Platform_Blueprint.md`) | Mobile-native assistant parity; structured JSON output mode as in docs |
| **Backend API** | Large Fastify surface; assistant + predictions + knowledge search | — | — | Central “AI service” boundary (optional V2) not separated; acceptable for V1 monolith if boundaries stay clean |
| **Claude API** | `services/llm` + system prompt + conversation persistence; Phase 4–5: retries (non-stream), taxonomy, logs; **Phase 5:** provider SSE + parallel SSE route with fallback to `complete()` | Strict JSON schema validation **not** implemented | Blueprint: Sonnet model naming, cost controls | Per-tenant token budgets, prompt versioning table, formal eval harness |
| **Rules engine** | **Deterministic** gates (`validationGates`, load FSM, safety/compliance paths) | “Eligibility rules” in onboarding is code, not user-editable rules engine | Docs refer to heuristic + LLM layers | Configurable policy DSL, visual rule builder (not in API as product) |
| **Forecast engine** | `PredictionEngine` + `/assistant/predictions`, `/assistant/revenue-forecast` | Uses heuristics; not ML training pipeline | Advanced weather/4D grid in narrative docs | Dedicated ML models; WRF/Meteoblue-style feeds |
| **MySQL (Prisma)** | Prisma schema including `AssistantConversation`, `AssistantQuery`, `AssistantRecommendation`, etc. | — | — | — |
| **Redis / context store** | Env + health probe | In-memory response cache with **comment** to migrate to Redis | Blueprint: 60s/300s TTL cache for AI | **Redis-backed** prompt cache, session/context store, rate limit store (partially separate: rate limit is Fastify plugin) |
| **Weather API** | Open-Meteo integration | Single-provider; no multi-source fusion in code reviewed | Richer aviation forecasting in long-form docs | Aviation-specific providers, hold automation as described in some docs |
| **Notification API** | Full routes + multi-channel services | — | — | Tight coupling of “AI recommended” actions to audited notification sends (verify per workflow) |
| **Payments API** | Stripe + wallet flows in codebase | — | — | LLM must not bypass payment or settlement rules (by design; enforce in reviews) |

---

## 3. File-by-file evidence (high signal)

### 3.1 Claude / assistant (backend)

| File | Role |
| --- | --- |
| `app/apps/api/src/routes/assistantAdvanced.ts` | Portal chat: **`POST /assistant/message`** (JSON) and **`POST /assistant/message/stream`** (SSE; same body; `delta` / optional `replace` / `done` / `error` events). Shared prep: `prepareAssistantMessageContext`. KB fallback when LLM returns null. Predictions/forecast routes elsewhere in file. |
| `app/apps/api/src/services/predictionEngine.ts` | **Forecast / prediction** logic: comments describe heuristics; `forecastRevenue(dropzoneId)` returns `dailyForecasts`; not a hosted ML model. |
| `app/prisma/schema.prisma` | Models: `AssistantQuery`, `AssistantSuggestion`, `AssistantFeedback`, `AssistantConversation`, `AssistantRecommendation` (persistence for analytics and recommendations). |

### 3.2 Rules and deterministic safety

| File | Role |
| --- | --- |
| `app/apps/api/src/services/validationGates.ts` | Slot/load validation imports; **lint** noted unused symbols (`SLOT_RULES`, `MaintenanceStatus`) — logic may be partial or dead imports. |
| `app/apps/api/src/services/loadFsm.ts` | Load state transitions (safety-critical path). |
| `app/apps/api/src/routes/onboardingCenter.ts` | Comment: “Eligibility Rules Engine” — implement as code checks, not a separate engine product. |

### 3.3 Redis and caching

| File | Role |
| --- | --- |
| `app/apps/api/src/index.ts` | `/health`: DB `SELECT 1`; if `REDIS_URL`, TCP connectivity check; not ioredis command usage. |
| `app/apps/api/src/plugins/responseCache.ts` | **In-memory** LRU/TTL; explicit comment: swap to Redis when `REDIS_URL` “in a future phase”. |

### 3.4 Weather

| File | Role |
| --- | --- |
| `app/apps/api/src/routes/weather.ts` | Open-Meteo `forecast` URL for lat/lng; operational jumpability-style fields derived in handler layer (see file for full query params). |
| `app/apps/api/src/routes/publicPortal.ts` | Similar Open-Meteo usage for public portal weather snippet. |

### 3.5 Notifications

| File | Role |
| --- | --- |
| `app/apps/api/src/routes/notifications.ts` | Core notification APIs. |
| `app/apps/api/src/services/notificationService.ts` | Large service: multi-channel delivery, preferences (file size reflects breadth). |
| `app/apps/api/src/services/pushService.ts`, `twilioService.ts`, `emailService.ts` | Channel adapters. |

### 3.6 Payments

| File | Role |
| --- | --- |
| `app/apps/api/src/services/paymentService.ts` | Stripe-centric operations (accounts, transfers, etc.—verify against your compliance checklist). |
| `app/apps/api/src/routes/payments.ts` | Wallet, charges, redeem flows with audit hooks (`AuditService` usage in routes). |

### 3.7 Frontend (web) — AI UX

| File | Role |
| --- | --- |
| `app/apps/web/src/components/PortalAssistant.tsx` | Chat UI; calls `useAssistant` → backend. |
| `app/apps/web/src/hooks/useAssistant.ts` | `apiPost` / `apiGet` to assistant endpoints; rich route map for deep links. |

### 3.8 Documented architecture (cross-check)

| File | Role |
| --- | --- |
| `docs/04_Platform_Blueprint.md` | Table: Claude Sonnet, Redis TTLs, rule fallback, token budgets — **aspirational** vs current code (Redis TTL cache for AI not implemented in `responseCache` as Redis). |
| `docs/Building_SkyLara_AI_Agents_Master_Implementation.md` | Long-form agent design; use for roadmap, not as proof of implementation. |

### 3.9 Placeholder / demo (called out explicitly)

| File | Role |
| --- | --- |
| `app/apps/web/src/components/QRScanner.tsx` | Comment: QR detection placeholder; production would use jsQR / html5-qrcode. |
| `app/apps/web/src/components/walkthroughs/WalkthroughProvider.tsx` | `MOCK_TOURS` constant; comment says production should fetch from API; `apiGet('/tours/progress')` exists but tours are still mock definitions. |

---

## 4. Gaps vs target architecture

1. **Redis as AI cache / context store:** Not implemented; in-memory cache only. Blueprint-level TTL invalidation on state change is not wired to Redis.
2. **Claude integration maturity:** `services/llm` has **timeout + non-stream retries/backoff + SSE streaming path + normalized taxonomy + structured audit-safe logs** (Phases 4–5, 2026-04-12). **Dashboard web** consumes SSE via `useAssistant` (Phase 6, **§15**). **Still open:** strict JSON-schema validation, mobile SSE consumer, prompt/token budgets (contrast with `docs/04_Platform_Blueprint.md`).
3. **Forecast “engine”:** Implemented as **heuristic** `PredictionEngine` + Open-Meteo; not the 4D/ML pipeline described in narrative marketing docs.
4. **Rules engine product:** Business rules live in **TypeScript services**, not a user-managed rules platform.
5. **Mobile assistant:** No evidence of mobile calling assistant endpoints in the same way as web (grep in `app/apps/mobile` at audit time).
6. **Lint / hygiene (API):** ESLint reports many `no-unused-vars` warnings; web app lint is clean. API cleanup or stricter CI policy is a follow-up.

---

## 5. What can be reused

- **Monolith API** as single integration point for Anthropic, persistence, and audit (matches V1 modular monolith rule in `CLAUDE.md`).
- **Prisma models** for assistant conversations, queries, feedback, recommendations — already aligned with auditable AI operations.
- **`PredictionEngine` + routes** as the hook for richer models later (swap implementation behind same route contracts).
- **`useAssistant` + PortalAssistant** as the web pattern for “AI suggests; humans act.”
- **Open-Meteo** as a low-cost baseline; abstract a `WeatherProvider` interface before adding aviation feeds.

---

## 6. What must be built next (recommended order)

1. **Redis-backed cache** for idempotent assistant prompts and rate limiting (or confirm Fastify rate limit store for Redis in production).
2. **Further LLM hardening:** structured output validation + first streaming UI consumer (**§14** + Phase 6 roadmap); retries/taxonomy/logging: **§13–§14**.
3. **Token / tenant budgets** persisted per dropzone plan (tables + enforcement middleware).
4. **Mobile assistant** client (shared types with web, same API contract).
5. **Replace or augment** heuristic predictions with evaluated models only where data pipelines exist; keep deterministic gates for safety.
6. **Weather provider abstraction** for second-source aviation data and testing.

---

## 7. Risks

| Risk | Mitigation |
| --- | --- |
| LLM bypass of safety/compliance | Keep all safety outcomes in deterministic services; LLM informational only for ops chat (as in blueprint intent). |
| Stale or mock UI (walkthroughs, QR) | Mark as non-production in QA; track in gap spec. |
| Single weather provider | Monitor Open-Meteo ToS/uptime; add redundant provider for critical holds. |
| API warning debt | Treat as tech debt; use `_` prefix / remove unused imports; optional `--max-warnings` CI gate once count is low. |
| Cost runaway on Claude | Per-tenant budgets + alerting before broad rollout. |

---

## 8. Recommended V1 AI infrastructure for SkyLara

**Pragmatic V1 (fits modular monolith + safety-first docs):**

1. **Runtime:** Keep Fastify + Prisma on MySQL as system of record.
2. **LLM:** Anthropic Messages API behind **`services/llm`** (`anthropicClaudeProvider.ts`); mandatory **fallback** path when key absent (already present).
3. **Cache:** Introduce **Redis** for (a) assistant prompt/response deduplication with short TTL, (b) optional session context, not for authoritative safety state.
4. **Rules:** Continue **deterministic** validation in `validationGates`, `loadFsm`, payment and weather gates; document that “rules engine” = these modules until a policy product is justified.
5. **Forecast:** Ship **heuristic** `PredictionEngine` + Open-Meteo; label UI/API as “insights” not certified meteorology.
6. **Notifications & payments:** No change to “AI triggers” without audit records — reuse existing `AuditService` / notification logging patterns.
7. **Observability:** Log assistant queries (already have query models) with **PII minimization** and retention policy.

This V1 set matches what is largely **already implemented**, with **Redis**, **Claude hardening**, and **mobile parity** as the highest-impact gaps to close next.

---

## 9. Verification commands (local)

- Web lint: `cd app/apps/web && npm run lint` (expect **no warnings** after 2026-04-12 cleanup).
- Monorepo lint: `cd app && npm run lint`.
- API lint: `cd app/apps/api && npm run lint` (currently **warnings only**, exit 0 unless configured otherwise).
- Assistant LLM route (mocked Anthropic): `cd app/apps/api && npx vitest run src/__tests__/assistantMessage.integration.test.ts src/__tests__/assistantMessageStream.integration.test.ts src/__tests__/anthropicClaudeProvider.test.ts src/__tests__/anthropicSseParser.test.ts src/__tests__/llmRetryPolicy.test.ts src/__tests__/llmStructuredLog.test.ts`

---

## 10. Phase 1 hardening verification (2026-04-12)

**Implemented (code):**

- **Provider:** `anthropicClaudeProvider` — `AbortController` timeout, safe structured logs via `llmStructuredLog.ts` (no prompt bodies or secrets; `assertNoForbiddenLogKeys` guard), JSON parse failure handling, `request-id` header when present.
- **Env:** `getEnv()` / `validateEnv()` in `utils/env.ts`; optional `ANTHROPIC_*` keys; `resetEnvCacheForTests()` for tests only.
- **Route:** `POST /api/assistant/message` — `assistant.message.llm` log line (outcome + `usedLlmText` only).
- **Context:** `fetchOpsSnapshotForAssistant` uses `UserRole.dropzoneId`; Prisma selects aligned with `Load` / `Aircraft` / `WaiverSubmission` / `OnboardingApplication` schema; KB search aligned with `HelpArticle` / `FeatureRegistry` (MySQL-compatible `contains` without `mode: insensitive`).
- **Tests:** Integration test with mocked `fetch`; provider unit tests including abort/timeout simulation.

**Still open (by design for later phases):** register-flow audit FK noise in some test DB states (non-blocking for assistant response). Assistant context Redis cache: **§12**. Retry/taxonomy (non-stream): **§13**. Streaming provider + SSE route: **§14**.

---

## 11. Phase 2 — deterministic context enrichment (2026-04-12)

**Implemented (code):**

- **Shared Open-Meteo math:** `services/weather/openMeteoCore.ts` — jumpability index, conversions, forecast URL builder (same formulas as `routes/weather.ts`).
- **Assistant weather fetch:** `services/weather/openMeteoSnapshot.ts` — `fetchOpenMeteoAssistantSnapshot` returns **null** on failure (no mock weather injected into assistant context).
- **Dropzone resolution:** `resolveDropzoneForAssistant` loads coordinates + timezone from `UserRole` → `Dropzone` for Open-Meteo and threshold evaluation.
- **Weather facts block:** `fetchWeatherFactsForAssistant` runs when `WEATHER_KEYWORDS` match; attaches Open-Meteo current conditions + **default** `WeatherThresholdEngine` results for `FUN_JUMP`, `STUDENT`, `TANDEM` (advisory copy; human review required). Bounded (`clampAssistantContext`).
- **Operational facts:** `fetchOpsSnapshotForAssistant` adds **active weather holds** (`WeatherHold.releasedAt IS NULL`) and **open incidents** (`REPORTED` / `INVESTIGATING`) when a dropzone is resolved.
- **Platform context:** `buildPortalPlatformContext` accepts `weatherSnapshot` + `opsSnapshot`; total length capped at 12k characters.
- **Route:** `POST /api/assistant/message` loads weather + ops in parallel — **response JSON contract unchanged**.

**Partial / not in this slice:**

- DZ policy overrides for thresholds (requires `PolicyEngine` + DB policy resolution — engine supports it; assistant uses `new WeatherThresholdEngine()` without policy for predictable defaults).
- METAR/TAF text in assistant context (route `/weather/metar` exists; not wired to avoid duplicating large raw strings in prompts).
- Latest `WeatherData` row as fallback when Open-Meteo fails (deferred — would need staleness rules).

**Tests:** `openMeteoCore.test.ts`, `openMeteoSnapshot.test.ts`, extended `assistantContextAssembly.test.ts`.

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/openMeteoCore.test.ts src/__tests__/openMeteoSnapshot.test.ts src/__tests__/assistantContextAssembly.test.ts`

---

## 12. Phase 3 — Redis-backed assistant context cache (2026-04-12)

**Implemented (code):**

- **Interface:** `AssistantContextCache` (`get` / `set` with TTL) in `services/ai/assistantContextCache.ts`.
- **Redis:** `ioredis` + `RedisAssistantContextCache` — errors on get/set treated as **miss** / **no-op**; correctness always from recomputation.
- **No-op:** When `REDIS_URL` unset or client creation fails — `NoOpAssistantContextCache` (same behavior as pre–Phase 3).
- **Keys (deterministic, no secrets):** `skylara:assistant:ctx:v1:weather:dz:{dropzoneId}`; `skylara:assistant:ctx:v1:ops:dz:{dz|0}:u:{userId}:day:{YYYY-MM-DD}`.
- **TTL:** Defaults — weather **90s**, ops **45s**; override via `ASSISTANT_CONTEXT_CACHE_TTL_WEATHER_SEC` / `ASSISTANT_CONTEXT_CACHE_TTL_OPS_SEC` (Zod in `env.ts`, caps 3600s). Assembly reads TTL from `process.env` for defaults to avoid coupling unit tests to full `validateEnv()`.
- **Integration:** `fetchWeatherFactsForAssistant` / `fetchOpsSnapshotForAssistant` accept optional `cache` + audit-safe `log` (`assistant.context.cache` events: `hit` / `miss` / `error` / `set_error` — **no** key/value logging).
- **Route:** `assistantAdvanced.ts` uses `getDefaultAssistantContextCache()` (singleton per process). **`POST /api/assistant/message` response shape unchanged.**

**Deferred:** Session memory, prompt token budgets, cross-request conversation cache (extension points only).

**Tests:** `assistantContextCache.test.ts`; cache hit/miss/fallback in `assistantContextAssembly.test.ts`.

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/assistantContextCache.test.ts src/__tests__/assistantContextAssembly.test.ts`

---

## 13. Phase 4 — LLM provider hardening (2026-04-12)

**Implemented (code):**

- **Retry policy:** `services/llm/llmRetryPolicy.ts` — `isRetryableHttpStatus` (429, 500, 502, 503, 504); exponential backoff + jitter via `computeRetryDelayMs`; `sleepMs`. Policy is **only** used inside the Anthropic provider (monolith boundary preserved).
- **Provider:** `anthropicClaudeProvider.ts` — retries **timeout** (`AbortError`), **network** fetch throws, **429**, and **selected 5xx**; **no** retry on parse/shape failures, **4xx** except 429, or auth/forbidden responses. Config: `maxRetries` (default 2 → up to 3 HTTP calls), `retryBaseDelayMs`, `retryMaxDelayMs`; env: `ANTHROPIC_MAX_RETRIES`, `ANTHROPIC_RETRY_BASE_MS`, `ANTHROPIC_RETRY_MAX_DELAY_MS` in `utils/env.ts`, wired in `services/llm/index.ts`.
- **Error taxonomy:** `types.ts` — `LlmFailureCategory`, `LlmCompletionOutcome`, `httpStatusToFailureCategory`, `categoryToOutcome`; `LlmChatCompletionResult` adds optional `attemptsUsed`, `failureCategory` (backward compatible for callers).
- **Logging:** `llmStructuredLog.ts` — events `llm.completion` and `llm.completion.attempt` with `attemptIndex`, `willRetry`, `attemptsUsed`, `failureCategory`, etc.; **no** prompt bodies or secrets (`assertNoForbiddenLogKeys`).
- **Route:** `assistantAdvanced.ts` — `assistant.message.llm` adds `attemptsUsed` when present and `failureCategory` when the model path failed (`text` null); **JSON response contract unchanged**; KB fallback unchanged.

**Intentionally deferred (post–Phase 5):** multi-provider router, prompt versioning, token budgets, Redis changes for LLM (optional cache remains §3 / §12 only), streaming retries, dashboard/mobile SSE consumers (Phase 6).

**Tests:** `anthropicClaudeProvider.test.ts` (retry vs non-retry), `llmRetryPolicy.test.ts`, `llmStructuredLog.test.ts`.

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/anthropicClaudeProvider.test.ts src/__tests__/llmRetryPolicy.test.ts src/__tests__/llmStructuredLog.test.ts`

---

## 14. Phase 5 — Streaming provider + SSE route (2026-04-12)

**Implemented (code):**

- **Types:** `llmStreamTypes.ts` — `LlmUpstreamStreamEvent` (`delta` | `end` | `error`), `LlmStreamOptions` (optional `signal` + structured `log`), `LlmStreamInitResult` (`ok` + `abort` + `events` async generator, or `failure` shaped like `complete()`).
- **Provider contract:** `LlmChatProvider.openCompletionStream?` in `types.ts` (optional for future multi-provider).
- **Anthropic:** `openCompletionStream` in `anthropicClaudeProvider.ts` — `stream: true`, `Accept: text/event-stream`; **timeout applies to initial HTTP/headers**; **no retry loop** on stream open (failures fall back to `complete()` at route). `anthropicSseParser.ts` parses SSE → `LlmUpstreamStreamEvent` (CRLF-safe; `content_block_delta` / `text_delta`, `message_stop`, API `error` events).
- **Logging:** `llmStructuredLog` events `llm.stream.open`, `llm.stream.fallback` (+ existing completion events on fallback path). Route logs `assistant.message.stream.summary`, `assistant.message.stream.provider_error`, `assistant.message.llm` with `sseStream` / `streamFallback` flags — **no prompt bodies or secrets**.
- **Route:** `POST /api/assistant/message/stream` — hijacked raw SSE; client `close` aborts upstream via `AbortSignal`; on stream failure or empty stream → **`complete()`** (retries intact) + optional `replace` event + chunked `delta` replay; **`done`** carries `conversationId`, `sources`, `usedLlmText`, `streamFallback`. **`POST /api/assistant/message` JSON contract unchanged.**

**Intentionally deferred:** Retries on streaming connection itself; `thinking_delta` / tool JSON deltas; UI wiring (web dashboard / mobile — Phase 6); strict JSON schema for assistant output.

**Tests:** `anthropicSseParser.test.ts`, `openCompletionStream` cases in `anthropicClaudeProvider.test.ts`, `assistantMessageStream.integration.test.ts`.

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/anthropicSseParser.test.ts src/__tests__/assistantMessageStream.integration.test.ts`

---

## 15. Phase 6 — Dashboard web streaming consumer (2026-04-12)

**Implemented (code):**

- **Client:** `app/apps/web/src/lib/assistantMessageClient.ts` — `postAssistantMessageStream` (fetch SSE, `delta` / `replace` / `done` / `error`), `parseAssistantSseBlock` (testable), `sourcesToActionLinks`; **no** client logging of prompts/secrets.
- **Hook:** `useAssistant` — after local knowledge match, tries **SSE** `POST /assistant/message/stream`, then **JSON** `POST /assistant/message`, then legacy `POST /assistant/query`; persists `conversationId` for multi-turn; exposes `streamBuffer`, `abortAssistantRequest`; `AssistantResponse.aborted` when user stops generation.
- **UI:** `PortalAssistant.tsx` — live streaming bubble + **Stop** control; `portal-assistant/ask/page.tsx` — same streaming UX + Stop.
- **Tests:** `app/apps/web/src/lib/assistantMessageClient.test.ts` (Vitest).

**Intentionally deferred:** Mobile consumer; admin/ops surface; prompt versioning; token budgets (Phase 7).

**Verification:** `cd app/apps/web && npm run type-check && npx vitest run src/lib/assistantMessageClient.test.ts`

---

## 16. Phase 7 — Prompt versioning, token budgets, analytics-safe usage metadata (2026-04-13)

**Implemented (code):**

- **Prompt version metadata:** `ASSISTANT_PROMPT_VERSION` (env) defaults to `portal_assistant@2026-04-13.v1` (see `services/ai/assistantGovernance.ts`). `buildPortalAssistantSystemPrompt` prefixes `Prompt-Version: …` (no prompt bodies logged).
- **Input token budgeting (approx):** `ASSISTANT_INPUT_TOKEN_BUDGET` (env, default **6500**) enforced in `assistantAdvanced.ts` for both JSON + SSE routes via `applyAssistantInputTokenBudget`:
  - drops oldest conversation turns first (keeps recent context)
  - clamps system prompt by characters if still over budget
  - emits structured governance metadata log `assistant.message.governance` with `promptVersion`, `inputTokensEstimated`, truncation indicators (no message bodies).
- **Output token cap:** `ASSISTANT_OUTPUT_MAX_TOKENS` (env) optionally caps the provider max tokens (`min(ANTHROPIC_MAX_TOKENS, ASSISTANT_OUTPUT_MAX_TOKENS)`) in `services/llm/index.ts`.
- **Tests:** `src/__tests__/assistantGovernance.test.ts` validates drop-oldest + clamp behavior.

**Preserved contracts:** No changes to `POST /api/assistant/message` JSON response shape or SSE event schema for `POST /api/assistant/message/stream`.

**Intentionally deferred:** Persistent per-tenant quotas and plan-based enforcement, token-accurate accounting per provider, prompt registry tables and migration, mobile consumer (Phase 8).

**Verification:** `cd app/apps/api && npx tsc --noEmit && npx vitest run src/__tests__/assistantGovernance.test.ts`

---

## 17. Phase 8 — Mobile consumer integration (2026-04-13)

**Implemented (code):**

- **Mobile client:** `app/apps/mobile/src/lib/assistantMessageClient.ts` — `postAssistantMessageStream` (SSE when supported) + `postAssistantMessageJson` fallback via axios (`api` client). SSE parsing handles `delta`, `replace`, `done`, `error`. If the runtime does not support `response.body.getReader()`, returns `unsupported` to force JSON fallback.
- **Mobile UI (single surface):** `app/apps/mobile/src/app/(tabs)/chat.tsx` — adds an **Assistant modal** within the existing Messages screen (one consumer surface only). Shows streaming partial text, Stop/cancel, final completion, and error state; preserves existing chat UI and dashboard untouched.
- **Backend unchanged:** Streaming + JSON contracts preserved; governance/budgets from Phase 7 remain authoritative server-side.

**Tests:** None added (mobile repo has no configured test runner/pattern in code reviewed; type-check used instead).

**Verification:** `cd app/apps/mobile && npm run type-check`

---

## 18. Phase 9 — Usage controls + rollout guardrails + safe metrics (2026-04-13)

**Implemented (code):**

- **Usage primitives:** `services/ai/assistantUsageStore.ts` provides an **in-memory per-user daily counter** (additive, no schema changes). `assistantUsageControl.ts` defines policy + decisions; both are designed to swap to Redis/DB later without changing route contracts.
- **Enforcement hooks:** `assistantAdvanced.ts`:
  - counts requests/day per user via `assistantQuery.count({ userId, createdAt >= UTC day })`
  - applies soft/hard limits via `assistantUsageControl.ts`
  - on block: returns a controlled response (JSON route) or SSE `delta`+`done` (SSE route) **without changing contracts**
- **Rollout flags:** `ASSISTANT_STREAMING_ENABLED` and `ASSISTANT_JSON_ONLY_MODE` disable provider streaming attempts inside `/assistant/message/stream` while preserving SSE output and JSON fallback.
- **Safe metrics:** emits structured `assistant.metric` events for JSON success/fallback, stream success/fallback, and budget truncation occurrences (prompt-safe, secret-safe).
- **Tests:** `assistantUsageControl.test.ts` and updated `assistantMessageStream.integration.test.ts` (JSON-only mode).

**Intentionally deferred:** Persistent DB/Redis storage for quotas, plan/tenant quota enforcement policy, feature-flag service, dashboards/graphs, multi-provider routing.

**Verification:** `cd app/apps/api && npx tsc --noEmit && npx vitest run src/__tests__/assistantUsageControl.test.ts src/__tests__/assistantMessageStream.integration.test.ts`

---

## 19. Phase 10 — Admin/Ops assistant surface (Manifest) (2026-04-13)

**Implemented (code):**

- **Surface chosen:** `app/apps/web/src/app/dashboard/manifest/page.tsx` (Manifest Board) — realistic ops workflow surface.
- **UI:** `OpsAssistantModal` provides an RBAC-gated Ops Assistant panel (streaming-first via `/assistant/message/stream` with JSON fallback via `/assistant/message`), plus Stop/cancel and safe error handling.
- **RBAC:** `canUseOpsAssistant` restricts to ops/safety roles (`PLATFORM_ADMIN`, `DZ_MANAGER`, `DZ_OPERATOR`, `MANIFEST_STAFF`, `SAFETY_OFFICER`). Non-authorized users can still access Manifest per existing permissions, but the Ops Assistant modal is not usable.
- **No backend changes:** reuses existing routes, usage controls, rollout flags, and token budgets.

**Tests:** `OpsAssistantModal.test.ts` (RBAC helper).

**Verification:** `cd app/apps/web && npm run type-check && npx vitest run src/app/dashboard/manifest/OpsAssistantModal.test.ts`

---

## 20. Phase 11 — Persistent quota storage + tenant/plan enforcement (2026-04-13)

**Implemented (code):**

- **Persistent daily usage store:** `AssistantUsageDaily` (Prisma model) + `services/ai/assistantUsagePersistentStore.ts` (atomic upsert/increment by day + orgId + userId).
- **Tenant/plan adapter:** `services/ai/assistantTenantPlan.ts` derives `{ orgId, dropzoneId, subscriptionTier }` using `UserRole` and `Organization.subscriptionTier` (safe defaults when missing).
- **Plan-aware limits:** `services/ai/assistantUsageControl.ts` adds `getAssistantUsagePolicyForTenant()` with optional `ASSISTANT_USAGE_LIMITS_BY_TIER_JSON` overrides, while preserving the existing default env policy.
- **Route wiring:** `routes/assistantAdvanced.ts` uses persistent counting when available, with safe fallback to the legacy in-memory store on DB errors; route contracts unchanged.
- **Observability:** prompt-safe `assistant.message.governance` logs now include `usageSource`, `subscriptionTier`, `policySource`; block logs include the effective tier policy values (no prompt content, no secrets).

**Tests:** `assistantUsageControlTierPolicy.test.ts`.

**Intentionally deferred:** Monthly windows, per-tenant aggregate caps, Stripe subscription/price syncing, admin UI for quotas, dashboards/graphs.

---

## 21. Phase 12 — Observability dashboards + rollout reporting + alert readiness (2026-04-13)

**Implemented (code):**

- **DB-backed metric events:** `AssistantMetricEvent` (Prisma) stores **prompt-safe counters** (no prompt bodies, no secrets) with UTC `dayKey`, metric name, and minimal tags.
- **Metric sink:** `services/ai/assistantMetricEvents.ts` provides `recordAssistantMetricEvent()` (best-effort, non-blocking).
- **Report builder:** `services/ai/assistantRolloutReport.ts` aggregates:
  - usage by org/tier (from `AssistantUsageDaily`)
  - rollout counters by day / tier (from `AssistantMetricEvent`)
- **Secure reporting endpoint:** `GET /api/assistant/rollout/report?days=7` (admin roles) returns prompt-safe JSON suitable for dashboards and alerting.
- **Dashboard surface:** `app/apps/web/src/app/dashboard/ai/rollout/page.tsx` shows rollout health cards + org usage table + daily table.

**Alert-friendly signals (examples):**

- `assistant.stream.fallback` spike vs `assistant.stream.success`
- `assistant.usage.blocked` spike
- `assistant.provider.failure` spike
- `assistant.budget.truncation` sustained increases
- `assistant.stream.aborted` abnormal increases

**Intentionally deferred:** Full charting/BI, scheduled alerts, external metrics exporters, per-tenant dashboards, log pipeline integrations.

---

## 22. Phase 13 — External metrics export + alert/SLO wiring (2026-04-13)

**Implemented (code):**

- **Prometheus scrape endpoint:** `GET /api/metrics/prometheus` (text format) exports prompt-safe assistant counters aggregated from `AssistantMetricEvent` for `1h` and `24h` windows.
- **Optional protection:** `METRICS_BEARER_TOKEN` secures the scrape endpoint via `Authorization: Bearer ...` (no secrets emitted in metrics).
- **Metric definition:** `skylara_assistant_events_total{window,metric,transport,failure_category,tier}` counter series (derived from internal metric events).

**Alert/SLO readiness (documented targets):**

- Streaming fallback ratio \(24h\): `assistant.stream.fallback / (assistant.stream.success + assistant.stream.fallback)`
- Provider failure spike \(1h\): `assistant.provider.failure` (optionally by `failure_category`)
- Usage blocks spike \(1h\): `assistant.usage.blocked`
- Truncation sustained \(24h\): `assistant.budget.truncation`
- Abort anomaly \(1h\): `assistant.stream.aborted / (assistant.stream.success + assistant.stream.fallback)`

**Intentionally deferred:** Full OTEL/metrics SDK integration, push-based exporters, scheduled anomaly jobs, alert delivery wiring (PagerDuty/Slack), dashboards in external tooling.

---

## 23. Phase 14 — Production hardening for metrics export + dashboard templates (2026-04-13)

**Implemented (code):**

- **Caching + DB load reduction:** `/api/metrics/prometheus` now uses an **in-process TTL cache** with **stale-while-revalidate** (`assistantPrometheusCache.ts`) to avoid repeated DB aggregations under scrape traffic.
- **Scrape protection:** route-level rate limits applied via existing Fastify rate-limit plugin (defaults: 60/min; configurable).
- **Production auth default:** in `NODE_ENV=production`, `/api/metrics/prometheus` requires `METRICS_BEARER_TOKEN` and a matching `Authorization: Bearer ...` header.
- **Grafana dashboard template:** `docs/observability/grafana/assistant_rollout_slos_dashboard.json`
- **Alert suggestions:** `docs/observability/assistant_rollout_alerts.md`

**Intentionally deferred:** External alert delivery wiring, external dashboard provisioning automation, OTEL SDK integration.

---

## 24. Phase 15 — Second high-value mobile assistant surface (Dropzone Detail) (2026-04-13)

**Implemented (code):**

- **Surface chosen:** Mobile Dropzone Detail (`app/apps/mobile/src/app/discover/[id].tsx`)
- **Assistant UI:** Adds an **Ask** button and an `AssistantModal` (`src/components/assistant/AssistantModal.tsx`) that uses **streaming-first** via `/assistant/message/stream` with **JSON fallback** via `/assistant/message`.
- **States:** loading/streaming/final/error/stopped (Stop cancels via `AbortController`).
- **Backend unchanged:** reuses existing rollout flags, usage controls, budgets, and contracts.

**Verification:** `cd app/apps/mobile && npm run type-check`

---

## 25. Phase 16 — Shared mobile assistant pattern (Chat + Dropzone Detail) (2026-04-13)

**Implemented (code):**

- **Shared UI:** `AssistantModal` (`src/components/assistant/AssistantModal.tsx`) is the single mobile assistant surface implementation for:
  - Messages (`app/apps/mobile/src/app/(tabs)/chat.tsx`)
  - Dropzone Detail (`app/apps/mobile/src/app/discover/[id].tsx`)
- **Shared client:** both surfaces use `postAssistantMessageStream` + `postAssistantMessageJson` from `src/lib/assistantMessageClient.ts`.
- **Lifecycle safety:** modal stops in-flight requests when closed (`visible=false`).

A **third** consumer was added in Phase 17 (§26): Discover list.

**Verification:** `cd app/apps/mobile && npm run type-check`

---

## 26. Phase 17 — Third mobile assistant surface (Discover list — events & trips) (2026-04-13)

**Product note:** A dedicated **Events / Camps** route is not present in the mobile app tree yet. The third integration targets **Discover dropzone list** (`app/apps/mobile/src/app/discover/index.tsx`): multi-DZ discovery and planning for **boogies, camps, and travel** before opening Dropzone Detail (which already has an assistant).

**Implemented (code):**

- **Entry:** Header **assistant** control (cpu icon, `accessibilityLabel="Open assistant"`) opens `AssistantModal`.
- **Context:** `currentRoute: '/mobile/discover'`, `currentPage: 'Discover Dropzones'`.
- **Quick prompts:** Event/boogie shortlisting, skill expectations, weather/travel logistics, packing, registration/booking orientation (surface-specific `suggestions` prop).
- **Client:** Same `AssistantModal` → `postAssistantMessageStream` + `postAssistantMessageJson` as Chat and Dropzone Detail.

**Verification:** `cd app/apps/mobile && npm run type-check`

---

## 27. Phase 18 — Shared mobile assistant conversation hook (2026-04-13)

**Implemented (code):**

- **`useAssistantConversation`** (`app/apps/mobile/src/hooks/useAssistantConversation.ts`): centralizes input, turns, loading, stream buffer, error, **send** (SSE → JSON fallback), **stop** (abort + clear streaming UI), and **active** gating (when `active` is false, same as closing the modal: abort in-flight work).
- **`AssistantModal`** now consumes the hook; **Chat**, **Discover list**, and **Dropzone Detail** unchanged at call sites (still render `AssistantModal` only).
- **Types:** `AssistantTurn`, `AssistantMessageContext` exported from the hook for reuse by future non-modal surfaces.

**Verification:** `cd app/apps/mobile && npm run type-check`

---

## 28. Phase 19 — Role-aware prompts and context shaping (2026-04-13)

**Implemented (code):**

- **`assistantShaping.ts`:** `deriveAssistantRoleFocusTags(jwt role names)` maps known `Role.name` / `JUMPER` / `STUDENT` values to stable capability tags; unknown roles ignored; empty → `general_authenticated_user`.
- **`classifyAssistantSurface(currentRoute, currentPage)`:** coarse surface id (`mobile_chat`, `mobile_discover_list`, `mobile_dropzone_detail`, `dashboard_manifest`, `dashboard_assistant_chat`, `dashboard_ops`, `web_generic`) from **existing client `context` fields** — no new UI.
- **`fetchAssistantProfileForShaping` / `fetchAssistantJumpProfile`:** one `user.findUnique` with `athlete` + `licenses` — coarse jump profile from real `licenseLevel` / license rows (no invented profile). Phase 22 extends the same fetch with bands (see §31).
- **`buildPortalAssistantSystemPrompt`** receives optional **`shaping`**; additive **“Context shaping”** section (instructions only; no PII).
- **`prepareAssistantMessageContext`:** passes **full `request.user.roles` array** into shaping (not only `roles[0]`); parallel fetch with ops/weather for jump profile.
- **Governance logs** (`assistant.message.governance`): `assistantSurfaceClass`, `assistantRoleFocusTags`, `assistantJumpProfile` (metadata only). Phase 22 adds band fields (see §31).
- **Default prompt template:** superseded by Phase 20 registry + Phase 22 default **v3** (`assistantGovernance.ts` re-exports `DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID`).

**Tests:** `src/__tests__/assistantShaping.test.ts` (Vitest; no DB).

**Verification (with DB):** `cd app/apps/api && npx vitest run src/__tests__/assistantMessage.integration.test.ts src/__tests__/assistantMessageStream.integration.test.ts`

---

## 29. Phase 20 — Prompt registry and versioned templates (2026-04-13)

**Implemented (code):**

- **`assistantPromptRegistry.ts`:** `ASSISTANT_PROMPT_REGISTRY` with versioned template ids (**v3** default after Phase 22, **v2** Phase-19-only shaping, **v1** legacy without shaping block).
- **Composition:** `composePortalAssistantSystemPromptFromRegistry`, `resolveRegisteredAssistantTemplateId`; **section constants** `PORTAL_ASSISTANT_V2_SECTIONS` for base, KB headings, response/ops/security rules, and shaping headings/lines.
- **Shaping split for maintainability:** `composePromptRoleShapingLines`, `composePromptSurfaceAndAthleteLines`, `composePromptShapingV2` (used by `buildAssistantShapingSection` in `assistantShaping.ts`).
- **`buildPortalAssistantSystemPrompt`:** delegates to registry; **unknown** `ASSISTANT_PROMPT_VERSION` values resolve to the **default (v3)** template and **header** normalized to default template id.
- **`DEFAULT_ASSISTANT_PROMPT_VERSION`** in governance re-exports the registry default id (single source).
- **Tests:** `src/__tests__/assistantPromptRegistry.test.ts` (Vitest; no DB).

**Future expansion:** Add new registry keys without changing route contracts; pin via `ASSISTANT_PROMPT_VERSION` (e.g. **v2** for Phase-19-only shaping).

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/assistantPromptRegistry.test.ts`

---

## 30. Phase 21 — Dedicated Events/Camps mobile journey + assistant (2026-04-13)

**Product / data:** Uses existing **public** API `GET /public/events` and `GET /public/events/:id` (published boogies — no new backend).

**Implemented (mobile):**

- **Stack:** `app/apps/mobile/src/app/events/` — list (`index.tsx`) and detail (`[id].tsx`), `_layout.tsx` matches discover stack pattern.
- **Navigation:** Root `Stack.Screen name="events"`; **Home** quick action **Events & Camps** → `/events`; quick-action grid generalized to **N rows of 3**.
- **List:** `usePublicEvents` (`src/hooks/usePublicEvents.ts`) — optional `dropzoneId` from active home DZ; shows title, location, dates, short description; **no raw UUIDs** in UI.
- **Assistant (list):** `AssistantModal` — `currentRoute: '/mobile/events'`, `currentPage: 'Events and Camps'`; trip/camp planning quick prompts.
- **Assistant (detail):** `AssistantModal` — `currentRoute: '/mobile/events/[id]'`, `currentPage: 'Event Detail'`, `subtitle` = event **title**; suggestions reference truncated title (no ids).
- **Backend shaping:** `classifyAssistantSurface` extended with `mobile_events_camps` and `mobile_event_detail` (`assistantShaping.ts`).

**Verification:** `cd app/apps/mobile && npm run type-check` · `cd app/apps/api && npx vitest run src/__tests__/assistantShaping.test.ts`

---

## 31. Phase 22 — Richer athlete/profile signals in assistant shaping (2026-04-13)

**Goal:** Improve answer calibration (events/camps, prep, suitability hints) using **real** `User` → `Athlete` + `License` data only — coarse bands, not eligibility verification.

**Implemented (code):**

- **`assistantAthleteSignals.ts`:** Deterministic classifiers — jump count band, license band, progression stage, discipline breadth (from `athlete.disciplines` JSON list), plus `bestEffectiveLicenseLevel` across athlete + license rows; `deriveAssistantJumpProfile` unchanged in spirit (coarse profile enum).
- **`assistantShaping.ts`:** `fetchAssistantProfileForShaping` replaces athlete-only lookup; `instructionalStaffFromJwtRoles` (`yes`/`no` from COACH / AFF / TANDEM / CAMERA_COACH roles); `AssistantShapingInput` extended; `buildAssistantShapingSection` → `composePromptShapingV3`.
- **`assistantPromptRegistry.ts`:** Default template **`portal_assistant@2026-04-13.v3`** (Phase 19 block + `composePromptAthleteSignalLines`); **v2** pins Phase-19-only shaping; **v1** unchanged (no shaping block).
- **`assistantContextAssembly.ts`:** Passes full shaping (including Phase 22 fields) into the registry — required for v3 athlete lines in the system prompt.
- **`assistantAdvanced.ts`:** Governance log `assistant.message.governance` adds safe metadata: `assistantJumpBand`, `assistantLicenseBand`, `assistantProgressionStage`, `assistantDisciplineBreadth`, `assistantInstructionalStaff`, `athleteProfileClass` (alias of progression stage). No prompt bodies.

**Fallback:** Missing athlete and license rows → `not_on_file` / `unknown` bands; instructional capacity `no` unless JWT indicates instructional role.

**Tests:** `assistantAthleteSignals.test.ts`, updated `assistantShaping.test.ts`, `assistantPromptRegistry.test.ts`.

**Verification:** `cd app/apps/api && npx tsc --noEmit && npx vitest run src/__tests__/assistantAthleteSignals.test.ts src/__tests__/assistantShaping.test.ts src/__tests__/assistantPromptRegistry.test.ts`

**Intentionally deferred:** Finer personalization beyond coarse bands, any UI changes.

---

## 32. Phase 23 — Per-organization prompt template selection (2026-04-13)

**Goal:** Choose `ASSISTANT_PROMPT_REGISTRY` template per tenant from real org data, without forking routes or prompt composition.

**Resolution order (deterministic):**

1. **`Organization.assistantPromptTemplateId`** when non-empty (after trim) — must be a **registry id**; unknown values normalize to the default template via `resolveRegisteredAssistantTemplateId`.
2. **`ASSISTANT_PROMPT_VERSION`** (parsed env) when org pin absent or whitespace-only.
3. **`DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID`** when neither applies.

**Phase 26 extension (§35):** When there is **no** org pin, a **staged experiment** row may supply a registry template **before** env/default (cohort + deterministic percentage bucket; global kill-switch env). Org pin always wins.

**Implemented (code):**

- **Schema:** `organizations.assistantPromptTemplateId` nullable `VARCHAR(120)` — migration `prisma/migrations/0004_org_assistant_prompt_template.sql`.
- **`assistantPromptTemplateResolve.ts`:** `resolveAssistantPromptTemplateSelection` — returns `{ templateId, headerVersion, selectionSource, requestedPin }` (no logging).
- **`assistantTenantPlan.ts`:** `AssistantTenantPlanContext.assistantPromptTemplateId` loaded whenever an org is resolved (JWT dropzone → org, or `UserRole` → org, or dropzone-only → org).
- **`assistantAdvanced.ts`:** Loads tenant **before** `prepareAssistantMessageContext`; passes tenant into prep; system prompt uses resolved `headerVersion`. Governance log `assistant.message.governance` adds: `assistantPromptTemplateId` (resolved), `assistantPromptTemplateSource` (`organization` | `environment` | `registry_default`), `assistantPromptTemplateRequested` (trimmed pin or null), `orgId`, `dropzoneId`; `promptVersion` log field = resolved header (backward-compatible traceability).

**Preserved:** `POST /api/assistant/message` and `POST /api/assistant/message/stream` contracts, shaping, budgets, quotas, rollout flags, usage controls, fallback behavior. No prompt bodies in logs.

**Tests:** `src/__tests__/assistantPromptTemplateResolve.test.ts`.

**Verification:** `cd app && npx prisma migrate deploy` (or `db push`) then `cd app/apps/api && npx tsc --noEmit && npx vitest run src/__tests__/assistantPromptTemplateResolve.test.ts`

**Intentionally deferred:** Dropzone-level overrides, durable audit trail for template changes (beyond optional `AuditLog` when a dropzone exists), feature-flag service integration. Admin UI: **Phase 24 (§33)**.

---

## 33. Phase 24 — Dashboard admin control for organization prompt template (2026-04-13)

**Goal:** Let authorized staff set `Organization.assistantPromptTemplateId` without SQL, with registry validation and metadata-only visibility.

**Implemented (code):**

- **`assistantPromptRegistry.ts`:** `listRegisteredAssistantTemplateSummaries()`, `isRegisteredAssistantTemplateId()` — **id + description only** for UI (no prompt bodies).
- **`assistantOrgPromptAdminView.ts`:** `buildOrgAssistantPromptAdminView()` — org row + effective resolution preview (reuses Phase 23 resolver + env).
- **API (`assistantAdvanced.ts`):**
  - `GET /api/assistant/org-prompt-template` — `authenticate` + `authorize(['PLATFORM_ADMIN','DZ_MANAGER','DZ_OWNER'])`; org from `getAssistantTenantPlanContext` (same seam as assistant); **404** if no org resolved.
  - `PUT /api/assistant/org-prompt-template` — body `{ assistantPromptTemplateId: string | null }` (required key); **clear** with `null` or empty string; **reject** unknown ids with **400**; updates org row + durable audit (**Phase 25 §34**); **structured log** `assistant.org_prompt_template.updated`.
- **Web:** `app/apps/web/src/app/dashboard/ai/org-prompt-template/page.tsx` — `RouteGuard` same roles; dropdown from registry summaries + clear; read-only **effective** panel (requested pin, resolved id, `selectionSource`, header version, fallback help). Linked from AI Hub (`/dashboard/ai`).
- **`RouteGuard` / `ROLES`:** `DZ_OWNER` constant added for reuse.

**Preserved:** Assistant message routes, resolution order, governance fields, no prompt text in API/UI/logs.

**Tests:** `assistantOrgPromptAdminView.test.ts`, registry tests for list/isRegistered.

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/assistantOrgPromptAdminView.test.ts src/__tests__/assistantPromptRegistry.test.ts` · `cd app/apps/web && npm run type-check`

**Intentionally deferred:** Platform-admin multi-org picker, dropzone overrides, cross-cutting feature-flag service (org-scoped staged experiments: **Phase 26 §35**). Durable template history: **Phase 25 (§34)**.

---

## 34. Phase 25 — Durable audit trail for org assistant prompt template changes (2026-04-13)

**Goal:** Every successful template pin change is recorded in an **org-scoped** table that does **not** require `dropzoneId`, for long-term governance.

**Persistence:**

- **Model:** `OrganizationAssistantPromptTemplateChange` — typed columns: `organizationId`, `previousTemplateId`, `newTemplateId`, `actorUserId`, `actorRoleSummary`, `changeSource`, `effectiveSelectionSource` (post-change resolution per Phase 23), `createdAt`. **No** prompt bodies, **no** opaque JSON blobs for core facts.
- **Migration:** `prisma/migrations/0005_organization_assistant_prompt_template_changes.sql`.
- **Service:** `organizationAssistantPromptTemplateChange.ts` — `applyOrganizationAssistantPromptTemplateWithAudit()` runs **`$transaction`**: `organization.update` + `organizationAssistantPromptTemplateChange.create` (all-or-nothing).

**API / admin flow:**

- **`PUT /api/assistant/org-prompt-template`:** On real change (`previous !== next`), uses the transaction above. On failure → **503** and **no** partial org update. No-op saves (unchanged value) skip the transaction. Legacy **AuditLog** path for this action **removed** in favor of the dedicated table.
- **`GET /api/assistant/org-prompt-template/history?limit=`** (1–100, default 30) — same RBAC as GET/PUT; read-only rows for the session org.

**Web:** Org template dashboard page shows a **Change history** table (metadata only); reloads after save.

**Logging:** `assistant.org_prompt_template.transaction_failed` on Prisma transaction errors (no prompt content). Success log includes `durableAudit: true/false`.

**Tests:** `src/__tests__/organizationAssistantPromptTemplateChange.test.ts`.

**Verification:** `cd app && npx prisma migrate deploy` (or `db push`) · `cd app/apps/api && npx vitest run src/__tests__/organizationAssistantPromptTemplateChange.test.ts` · `cd app/apps/web && npm run type-check`

**Intentionally deferred:** Export/reporting across orgs for platform admins, retention policies, full experiment lifecycle UI beyond minimal org config.

---

## 35. Phase 26 — Tenant rollout flags and staged prompt-template experiments (2026-04-13)

**Goal:** Controlled, deterministic assignment of a **registry** assistant template for a subset of users per org (cohort tier + percentage), without bypassing org pin, governance logs, quotas, or message route contracts.

**Resolution order (after Phase 26):**

1. **Explicit org template pin** — `Organization.assistantPromptTemplateId` (non-empty trim); unknown ids normalize via registry defaulting.
2. **Staged experiment** — when **no** pin: `OrganizationAssistantPromptExperiment` row with `enabled=true`, template id registered, optional comma-separated `cohortTiers` (empty = all tiers), `rolloutPercent` 0–100, stable `experimentKey`; user must pass tier match and **SHA-256** bucket on `(userId, organizationId)`; **disabled** when `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED=false` (undefined/other = experiments allowed).
3. **Environment** — `ASSISTANT_PROMPT_VERSION`.
4. **Registry default** — `DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID`.

**Persistence:**

- **Model:** `OrganizationAssistantPromptExperiment` — `organizationId` (unique), `enabled`, `experimentTemplateId`, `cohortTiers`, `rolloutPercent`, `experimentKey`, timestamps. **No** prompt bodies.
- **Migration:** `prisma/migrations/0006_organization_assistant_prompt_experiments.sql`.

**Code:**

- **`assistantPromptExperimentRollout.ts`:** `resolveOrganizationAssistantPromptExperimentAssignment` — cohort parsing, deterministic bucket 0–99, returns assigned template id + record id + key or null.
- **`assistantPromptTemplateResolve.ts`:** `resolveAssistantPromptTemplateSelection` accepts optional experiment fields; `selectionSource` includes **`experiment`**; `experimentId` / `experimentKey` on result.
- **`assistantAdvanced.ts`:** Loads experiment row in `prepareAssistantMessageContext`; merges into template resolution; governance log adds `assistantPromptExperimentId`, `assistantPromptExperimentKey` (metadata only).
- **`PUT /api/assistant/org-prompt-template/experiment`** — upsert experiment config (same RBAC as org template); structured log `assistant.org_prompt_experiment.updated`.
- **GET org-prompt-template:** includes `experimentConfig`, `experimentsGloballyEnabled` (from env).

**Web:** Org assistant template page — **Staged template experiment** section (enable, template, cohort tiers, rollout %, key); banner when experiments globally disabled.

**Observability:** Logs and metrics remain prompt-free; selection source distinguishes `experiment`. Unknown experiment template ids are rejected at save; resolver ignores invalid experiment assignment.

**Tests:** `assistantPromptExperimentRollout.test.ts`, extended `assistantPromptTemplateResolve.test.ts`, `assistantOrgPromptAdminView.test.ts`.

**Verification:** `cd app && npx prisma migrate deploy` (or `db push`) · `cd app/apps/api && npx vitest run src/__tests__/assistantPromptExperimentRollout.test.ts src/__tests__/assistantPromptTemplateResolve.test.ts` · `cd app/apps/web && npm run type-check`

**Intentionally deferred:** Full experiment admin console, multi-template arms, impression-level analytics DB, dropzone-scoped experiments.

---

## 36. Phase 27 — One measured template experiment (operating + reporting) (2026-04-13)

**Goal:** Run a **single** narrow, reversible A/B-style comparison (baseline vs one alternate **registry** template) using Phase 26 machinery, without new providers, surfaces, or platform features.

**Recommended safe shape (ops):**

| Control | Suggestion |
| --- | --- |
| **Baseline** | Users in the **control** arm: `selectionSource` **`registry_default`** or **`environment`** (no org pin, not in experiment bucket). Default product template is **`portal_assistant@2026-04-13.v3`**. |
| **Experiment** | Users in the **treatment** arm: `selectionSource` **`experiment`**, alternate template from registry (e.g. **`portal_assistant@2026-04-13.v2`**). |
| **Scope** | **One** `organizationId`; **no org template pin** (pin overrides experiment). |
| **Rollout** | **10–20%** `rolloutPercent`; optional cohort tier filter if needed. |
| **Duration** | Short observational window (e.g. **7 days**); re-read metrics before expanding. |

**Who gets which arm (deterministic):**

- **Org pin** (`Organization.assistantPromptTemplateId` non-empty) → **always** `organization` — **not** part of the experiment split; do not use a pin while measuring staged template mix.
- **Staged experiment** (Phase 26 row enabled, tier match, bucket below rollout percent) → `experiment` + `assistantPromptExperimentKey` / id in governance logs.
- **Everyone else** in that org → `registry_default` or `environment` per existing resolution order.

**Reporting (Phase 27 implementation):**

- Every assistant metric row in `assistant_metric_events` carries **prompt-safe** `tags`: `promptSelectionSource`, `registryTemplateId`, and when applicable `assistantPromptExperimentId` / `assistantPromptExperimentKey` (no prompt bodies).
- **`GET /api/assistant/rollout/report?days=7&orgId=<id>`** returns existing totals **plus** **`byPromptSelection`**: same metric keys as `totals`, split by `organization` | `experiment` | `environment` | `registry_default` | **`unknown`** (events recorded before Phase 27 or missing tags). Compare **`experiment`** vs **`registry_default`** / **`environment`** for stream success, fallback, provider failures, blocked, truncation, aborts.
- **Prometheus** (`/api/metrics/prometheus`) is **unchanged** in Phase 27 — experiment slices use the rollout report API or DB queries on `assistant_metric_events.tags`, not new metric labels.

**Rollback (fast):**

1. **Disable** the org experiment row (`enabled: false`) via **`PUT /api/assistant/org-prompt-template/experiment`**, or set **`rolloutPercent`** to **0**, or set env **`ASSISTANT_PROMPT_EXPERIMENTS_ENABLED=false`** (disables all experiments).
2. Confirm **`assistant.message.governance`** / rollout report show no new **`experiment`** traffic.

**Success / failure (heuristic):**

- **Healthy:** Experiment arm roughly matches expected **traffic share** (stochastic at small N); stream success rate and provider failure rate **not worse** than control by more than noise; no spike in blocked / truncation / abort.
- **Stop early:** Sustained **higher** provider failures, **lower** stream success, or **higher** truncation vs control in the same window.

**Code:** `assistantMetricPromptTags.ts` (tag builder); `assistantRolloutReport.ts` (`byPromptSelection`); `assistantAdvanced.ts` merges prompt tags into all `recordAssistantMetricEvent` calls.

**Tests:** `assistantMetricPromptTags.test.ts`, extended `assistantRolloutReport.test.ts`.

**Verification:** `cd app/apps/api && npx vitest run src/__tests__/assistantMetricPromptTags.test.ts src/__tests__/assistantRolloutReport.test.ts`

**Intentionally deferred:** Second alternate template, multi-arm tests, Prometheus labels for `promptSelectionSource`, dashboard UI for `byPromptSelection` (API + docs only in Phase 27).

---

## 37. Phase 28 — Decision phase from experiment data (2026-04-13)

**Goal:** Read the **first** staged template experiment (when configured) and record a **decision** (continue, expand, pin, revert, or gather more data) using rollout metrics — **not** new platform features.

**Canonical memo:** `docs/SkyLara_Assistant_Experiment_Decision_Phase_28.md` — analysis methodology, comparison rubric, and **recommendation** for the environment analyzed at authoring time.

**Operational runbook (migrations, setup, rollback, reporting, checklist):** `docs/SkyLara_Assistant_Experiment_Runbook.md`.

**Verification:** Re-run analysis after **`GET /api/assistant/rollout/report?orgId=<id>&days=7`** returns non-empty **`byPromptSelection.experiment`** and baseline arms (`registry_default` / `environment`).

---

*End of audit.*
