# SkyLara AI Infrastructure — V1 vs V2 Plan

**Date:** 2026-04-12  
**Source of truth:** `docs/SkyLara_AI_Infrastructure_Audit.md` (code-evidence audit, 2026-04-12), reconciled with **`app/prisma/schema.prisma`** for database provider (see §0.1).  
**Status:** Architecture and roadmap documentation only — **no implementation** required by this document.

---

## 0. Reconciliation note (audit vs code)

| Topic | Audit statement | Code evidence (authoritative for this plan) |
| --- | --- | --- |
| **Database** | Audit text referred to “PostgreSQL” | **`datasource db { provider = "mysql" }`** in `app/prisma/schema.prisma` — V1 system of record is **MySQL** via Prisma. Assistant-related tables map there same as other domains. |

All other “implemented / not implemented” claims below trace to files listed in **`SkyLara_AI_Infrastructure_Audit.md`** unless marked **documented only**.

**Phase 1 (2026-04-12):** LLM wrapper hardening and `/api/assistant/message` verification — **`SkyLara_AI_Infrastructure_Audit.md`** §10.

**Phase 2 (2026-04-12):** Deterministic assistant context enrichment — Open-Meteo snapshot + `WeatherThresholdEngine` defaults + expanded ops counts (holds, incidents); bounded platform context — **audit §11**.

**Phase 3 (2026-04-12):** Redis-backed **assistant context slice** cache (`services/ai/assistantContextCache.ts`, `ioredis`) — optional optimization; **audit §12**. Session-wide memory and prompt budgets **deferred**.

**Phase 4 (2026-04-12):** Provider hardening — retries/backoff (safe failures only), `LlmFailureCategory` / `LlmCompletionOutcome` taxonomy, structured per-attempt + summary logs (prompt-safe, secret-safe); env-tunable retry caps — **audit §13**.

**Phase 5 (2026-04-12):** Streaming provider (`openCompletionStream`) + **`POST /api/assistant/message/stream`** (SSE) + fallback to `complete()` — **audit §14**. **No** dashboard/mobile UI in this phase.

**Phase 6 (2026-04-12):** Dashboard web consumer — `useAssistant` + `PortalAssistant` + portal **Ask** page use `/assistant/message/stream` with JSON + legacy query fallback — **audit §15**.

**Phase 7 (2026-04-13):** Prompt versioning + token budgets + usage metadata (logs) for assistant stack — additive, contract-stable; prepares for mobile reuse — **audit §16**.

**Phase 8 (2026-04-13):** Mobile consumer integration — one surface wired to SSE with JSON fallback (backend unchanged) — **audit §17**.

**Phase 9 (2026-04-13):** Usage controls + rollout guardrails (lightweight per-user primitives, streaming flags, safe metrics) — **audit §18**.

**Phase 10 (2026-04-13):** Admin/Ops assistant surface (Manifest Board) — streaming-first with JSON fallback, RBAC-gated — **audit §19**.

**Phase 11 (2026-04-13):** Persistent quota storage + tenant/plan enforcement (behind existing usage seam) — **audit §20**.

**Phase 12 (2026-04-13):** Observability dashboards / rollout reporting / alert readiness — **audit §21**.

**Phase 13 (2026-04-13):** External metrics export + alert/SLO wiring — **audit §22**.

**Phase 14 (2026-04-13):** Production hardening for metrics export + dashboard templates — **audit §23**.

**Phase 15 (2026-04-13):** Second high-value mobile assistant surface (Dropzone Detail) — **audit §24**.

**Phase 16 (2026-04-13):** Shared mobile assistant pattern (Chat + Dropzone Detail) — **audit §25**.

**Phase 17 (2026-04-13):** Third mobile assistant surface — Discover list (events & trips / boogies & camps planning); no dedicated Events/Camps screen in repo — **audit §26**.

**Phase 18 (2026-04-13):** Shared mobile assistant conversation hook (`useAssistantConversation`) — **audit §27**.

**Phase 19 (2026-04-13):** Role- and surface-aware assistant shaping (backend + logs; clients unchanged) — **audit §28**.

**Phase 20 (2026-04-13):** Prompt registry + versioned templates (`assistantPromptRegistry.ts`; v1 pin without shaping, v2/v3 registry keys) — **audit §29**.

**Phase 21 (2026-04-13):** Dedicated mobile **Events & Camps** route (`/events`) + detail + `AssistantModal`; public events API — **audit §30**.

**Phase 22 (2026-04-13):** Richer athlete/profile shaping from real DB + JWT instructional hint; default template **v3**; governance metadata for bands — **audit §31**.

**Phase 23 (2026-04-13):** Per-organization assistant prompt template pin (`Organization.assistantPromptTemplateId`) + env fallback + registry default; governance metadata — **audit §32**.

**Phase 24 (2026-04-13):** Dashboard admin UI + API to set/clear org template pin (registry-validated); metadata-only effective preview — **audit §33**.

**Phase 25 (2026-04-13):** Durable org-scoped `OrganizationAssistantPromptTemplateChange` table + transactional PUT + optional history GET/UI — **audit §34**.

**Phase 26 (2026-04-13):** Staged prompt-template experiments per org — cohort tier + deterministic percentage rollout, env kill-switch, org pin precedence; minimal dashboard config + `PUT .../experiment` — **audit §35**.

**Phase 27 (2026-04-13):** One measured template experiment — prompt-selection tags on assistant metric events + **`byPromptSelection`** on rollout report API; operating steps and rollback in audit — **audit §36**.

**Phase 28 (2026-04-13):** Decision phase from experiment data — analysis memo and rubric (**`docs/SkyLara_Assistant_Experiment_Decision_Phase_28.md`**), audit **§37** — no assistant contract changes.

**Operational readiness (2026-04-13):** **`docs/SkyLara_Assistant_Experiment_Runbook.md`** — migrations, first live experiment setup, rollback, reporting, checklist (not a product phase).

---

## 1. Current state summary (from audit)

- **Monolith API (Fastify)** hosts assistant routes, prediction routes, notifications, payments, weather, and deterministic services (`validationGates`, `loadFsm`, etc.).
- **Claude:** `getDefaultLlmChatProvider()` → `services/llm/anthropicClaudeProvider.ts` (Anthropic Messages API) when `ANTHROPIC_API_KEY` is set; **JSON** `POST /api/assistant/message` and **SSE** `POST /api/assistant/message/stream` with fallback to non-streaming `complete()` — **evidence:** `assistantAdvanced.ts`, **audit §14**.
- **Persistence:** Prisma models `AssistantConversation`, `AssistantQuery`, `AssistantFeedback`, `AssistantSuggestion`, `AssistantRecommendation` — **evidence:** `app/prisma/schema.prisma` (see audit §3.1).
- **Redis:** Not used as LLM context store or AI response cache in application code; `/health` may TCP-check `REDIS_URL`; response cache plugin is **in-memory** with comment about future Redis — **evidence:** `index.ts`, `plugins/responseCache.ts`.
- **Forecast / predictions:** `PredictionEngine` service + routes under assistant advanced; **heuristic**, not a separate ML platform — **evidence:** `predictionEngine.ts`, `assistantAdvanced.ts`.
- **Weather:** Open-Meteo HTTP in `routes/weather.ts` and `routes/publicPortal.ts` — **evidence in code**.
- **Web AI UX:** `PortalAssistant`, `useAssistant` — **evidence in code**. Mobile: **no** `/assistant` usage found in mobile grep at audit time — treat as **gap**, not implemented parity.
- **Documentation-only (not proof of code):** `docs/04_Platform_Blueprint.md` (Redis TTLs for AI, token budgets, model naming) — **aspirational** until implemented; **`Building_SkyLara_AI_Agents_Master_Implementation.md`** — design reference.

---

## 2. What is already implemented (code-evidence bound)

| Area | Evidence |
| --- | --- |
| Anthropic HTTP integration + fallback | `services/llm/*`, `assistantAdvanced.ts` — JSON + SSE assistant routes, KB search, `AssistantConversation` updates |
| Assistant query / feedback models | `schema.prisma` — assistant-related models |
| Heuristic prediction + revenue forecast endpoints | `predictionEngine.ts`, routes in `assistantAdvanced.ts` |
| Deterministic load / validation | `loadFsm.ts`, `validationGates.ts` (see audit for partial/ dead-import lint notes) |
| Weather (Open-Meteo) | `weather.ts`, `publicPortal.ts` |
| Notifications (multi-channel) | `notifications*.ts`, `notificationService.ts`, channel services |
| Payments (Stripe) + wallet routes | `paymentService.ts`, `payments.ts`, `paymentsAdvanced.ts` |
| Web assistant UI | `PortalAssistant.tsx`, `useAssistant.ts` |

---

## 3. What is partial

| Area | Evidence / gap |
| --- | --- |
| Claude integration | **Phases 4–5:** non-stream retries, taxonomy, logs, SSE provider + route + fallback — **audit §13–§14**. **Deferred:** streaming UI consumers (Phase 6), strict JSON schema validation |
| Redis | Env + health; **no** ioredis-backed AI cache or session store in app code |
| Response cache | In-memory LRU/TTL; **planned** Redis swap per comment in `responseCache.ts` |
| Onboarding “rules engine” | Code-level checks; **not** a user-editable rules product |
| Mobile assistant | Operational app exists; **no** assistant client usage found in audit grep |
| API lint hygiene | ~186 ESLint **warnings** (API) — **policy:** fix only in touched files until dedicated hardening pass |

---

## 4. What is only documented (not proven by code)

| Item | Notes |
| --- | --- |
| Redis TTL for AI insights/cache | `docs/04_Platform_Blueprint.md` — not implemented as Redis in `responseCache.ts` |
| Per-tenant token budgets for LLM | Described in blueprint; **not** evidenced as enforced middleware/tables in audit |
| Structured JSON output mode for Claude | Blueprint — **not** evidenced in `services/llm` |
| Advanced ML / 4D weather | Narrative / long-form docs — **not** in `predictionEngine` as ML |

---

## 5. What is missing or placeholder

| Item | Evidence |
| --- | --- |
| Redis-backed AI context / prompt cache | Missing; in-memory only |
| Mobile parity for assistant | Missing per audit |
| Policy DSL / visual rules engine | Not in API as product |
| Aviation-grade second weather provider | Not in code paths reviewed |
| LLM hardening beyond Phase 5 (SSE UI, token budgets, prompt versioning) | Phase 5: streaming API — **audit §14**; first consumer, budgets, versioning still open |

---

## 6. Recommended V1 AI infrastructure for production

**Principles:** Modular monolith; **deterministic gates** remain authoritative; AI **recommends and explains**, never overrides safety, compliance, or payment settlement without human/system rules enforced in services.

| Layer | V1 recommendation |
| --- | --- |
| **Runtime** | Single Fastify process; Prisma; **MySQL** as system of record |
| **LLM** | Anthropic Messages API via **`services/llm`** (single HTTP boundary; `assistantAdvanced` orchestrates prompts + persistence) |
| **Persistence** | Existing assistant tables + audit patterns; no PAN in LLM prompts |
| **Cache** | Short-TTL **optional** Redis for prompt/response deduplication **after** operational validation; until then, accept in-memory limits or no cache |
| **Rules** | `validationGates`, `loadFsm`, payment/weather gates — **deterministic**; no LLM as gate |
| **Forecast** | Keep heuristic `PredictionEngine`; label outputs as **insights** in product copy |
| **Weather** | Open-Meteo as baseline; abstract provider interface **before** adding paid aviation feeds |
| **Notifications** | AI may **suggest**; sends go through existing notification + audit paths |
| **Payments** | Stripe-only orchestration; **no** LLM with raw payment payloads; **no** card data in prompts/logs |

---

## 7. Recommended V2 scaling path

**Trigger:** Traffic, team boundaries, compliance, or cost isolation — per `SkyLara_Final_Architecture_Decision_Document.md` V2 table (read replicas, Redis required, workers, extracted services).

| Step | Direction |
| --- | --- |
| **Optional service extraction** | Dedicated **AI worker** or **webhook ingress** only if SLO/cost requires it; **core REST + FSM stay in monolith** until metrics justify |
| **Redis required** | Clustered rate limits, fan-out, **and** LLM prompt cache / session context at scale |
| **Search / analytics** | OpenSearch or warehouse for assistant analytics — **not** in V1 scope |
| **ML forecast** | Replace heuristics behind **same** API contracts when data science pipeline exists |
| **Rules product** | Optional policy engine **if** product sells configurable policies — separate from V1 “rules = code in services” |

---

## 8. AI service boundaries (V1 monolith)

| Boundary | Inside monolith | Must not do |
| --- | --- | --- |
| **Routes** | `assistantAdvanced.ts` (and thin helpers) | Embed raw SQL crossing module boundaries where a service already exists |
| **Services** | `predictionEngine.ts`; future `llmClient.ts` | Call Stripe or move money from LLM tool code |
| **Clients** | Web: `useAssistant` + `PortalAssistant` | Send secrets to browser |
| **Persistence** | Prisma models only | Store PAN/CVC in assistant tables |

**V2:** Extract **only** if observability/cost isolation requires; preserve **same** API contracts and audit events.

---

## 9. Rules engine boundaries

| Concept | V1 | V2 |
| --- | --- | --- |
| **Safety / compliance** | `validationGates`, `loadFsm`, payment/weather gates — **code** | Same logic may move to shared library or worker; **truth** stays server-side |
| **Business policy** | TypeScript + Prisma | Optional external policy engine **if** product requires user-editable rules |
| **LLM** | Explains and routes to help; **no** override of gate outcome | Sandboxed tools with explicit allowlists |

---

## 10. Forecast engine boundaries

| Layer | V1 | V2 |
| --- | --- | --- |
| **Operational predictions** | `PredictionEngine` heuristics + DB reads | ML models behind same interfaces |
| **Weather** | Open-Meteo + derived jumpability fields | Multi-provider fusion; optional hold automation |
| **Revenue forecast** | `forecastRevenue` heuristic | Data warehouse + statistical models |
| **UI honesty** | “Insights” / “estimates” **not** certified meteorology | Same principle |

---

## 11. Redis / context-store decision

| Decision | Rationale |
| --- | --- |
| **V1 default** | **Not required** for correctness; MySQL + in-process cache is acceptable for early production scale if SLOs met |
| **V1 when to add Redis** | Rate-limit clustering, WS fan-out at scale, **or** LLM cost control via prompt deduplication — **after** baseline observability |
| **Context store** | **Ephemeral** conversation context may live in Redis **short TTL**; **authoritative** state remains MySQL |
| **Never** | Redis as **sole** source of truth for money, manifest FSM, or waiver state |

---

## 12. PostgreSQL / MySQL role in AI workflows

**Code fact:** V1 datasource is **MySQL** (Prisma).  
**Role:** System of record for conversations, queries, feedback, recommendations, audit — same as non-AI domains. LLM **does not** replace transactional writes.

---

## 13. Weather, notification, and payments boundaries

| Domain | AI may | AI must not |
| --- | --- | --- |
| **Weather** | Summarize Open-Meteo-backed facts; **suggest** operational focus | Invent readings; bypass weather gates |
| **Notifications** | Propose message text or recipients (human-approved) | Send without going through notification service + audit |
| **Payments** | Explain balances, point to Stripe flows | Receive PAN; trigger settlement without server-side Stripe rules |

---

## 14. Security layers (AI-specific)

| Layer | Control |
| --- | --- |
| **Secrets** | `ANTHROPIC_API_KEY` server-only; never `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` |
| **Tenant** | Assistant routes must respect JWT + `tenantScope` where applicable |
| **Logging** | Redact PII in prompts/responses in centralized logs (Phase 7 hardening) |
| **Output** | Treat LLM output as **untrusted**; validate any structured JSON before side effects |

---

## 15. PCI scope boundaries around AI and payments

| Rule | Detail |
| --- | --- |
| **CHD** | No cardholder data in LLM prompts, RAG chunks, or assistant conversation storage |
| **Stripe** | All payment instruments via Stripe UIs/SDK; server stores Stripe IDs only (existing PCI doc) |
| **Webhooks** | Unchanged; AI does not verify webhooks |
| **Audit** | Financial actions remain **deterministic** audit trail; AI “suggestions” are not payment authorization |

Formal SAQ / PCI level remains per **`SkyLara_PCI_and_Security_Boundaries.md`** — business + QSA.

---

## 16. What to build first (recommended slices)

### Slice 1 — **implemented (2026-04-12)**

| Deliverable | Location |
| --- | --- |
| LLM provider wrapper (Anthropic Messages only; no raw `fetch` in routes) | `app/apps/api/src/services/llm/` (`types.ts`, `anthropicClaudeProvider.ts`, `index.ts` → `getDefaultLlmChatProvider`) |
| Context assembly (system prompt + ops snapshot + PII mask) | `app/apps/api/src/services/ai/assistantContextAssembly.ts`, `assistantContextTypes.ts` |
| Route wiring | `assistantAdvanced.ts` → uses `getDefaultLlmChatProvider().complete()` + context assembly |
| Env (optional) | `utils/env.ts` — `ANTHROPIC_*` optional keys |
| Tests | `__tests__/anthropicClaudeProvider.test.ts`, `__tests__/assistantContextAssembly.test.ts` |

**Not in this slice:** Redis cache, mobile/dashboard UI, multi-route migration beyond existing `/assistant/message` behavior.

---

## 16b. Remaining recommended order (after slice 1)

| Priority | Slice | Rationale |
| --- | --- | --- |
| **1** | **Redis-backed cache** (optional flag) — prompt dedupe / short session context | Cost + latency at scale |
| **2** | **Weather → AI context** pipeline — structured facts from same APIs as ops | Prevents hallucinated weather |
| **3** | **Rules engine cleanup** — consolidate dead imports / clarify `validationGates` vs product “rules” | Reduce confusion, not a new product |
| **4** | **Further LLM hardening** — structured JSON validation, prompt versioning tables | Blueprint parity |
| **5** | **Mobile assistant client** | Parity with web |

**Defer:** ML forecast replacement, external policy engine, multi-region AI, until V2 triggers.

---

## 17. What to defer

- User-editable policy DSL
- Dedicated ML training pipeline for predictions
- Full blueprint token budgets without metering infrastructure
- Extracting AI to separate microservice **until** cost/SLO proves need

---

## 18. Risks and assumptions

| Risk | Assumption / mitigation |
| --- | --- |
| LLM hallucination | Ground with KB + **server facts**; never trust LLM for gates |
| Cost overrun | Budgets + caching (when implemented); monitor tokens |
| Audit doc drift | Re-run audit when major assistant changes ship |
| Mobile parity gap | Explicit backlog for assistant client |

---

## 19. Document control

| Version | Date | Notes |
| --- | --- | --- |
| 1.0 | 2026-04-12 | Initial V1/V2 plan from audit |
| 1.1 | 2026-04-12 | Slice 1 implemented — LLM module + context assembly (see §16) |

---

*End of plan — implementation tracked separately.*
