# SkyLara AI Admin / Settings — Scope Spec

**Version:** 1.0
**Date:** 2026-04-19
**Status:** Draft for review
**Authors:** engineering + product

## 1. Purpose

Define the scope of the AI admin surface in SkyLara so that:

- the product has **one consistent assistant brand** (SkyLara Copilot) with clear contextual labels
- key management, reports, usage, quotas, and enablement all have **one owner page per concern** instead of being scattered
- the current `/dashboard/ai/*` surface is rationalized against what already exists in the backend
- net-new dashboard-managed key storage is deferred cleanly until the Anthropic-backed path is proven green end-to-end

This spec is scope-only. It does not include implementation, schema migrations, or UI mocks. Those follow after sign-off.

---

## 2. Current reality (grounded audit)

Short pointers to actual code so this doc stays honest.

### 2.1 Provider layer
- **Anthropic-only** in production code. URL is hardcoded at [apps/api/src/services/llm/anthropicClaudeProvider.ts:19](apps/api/src/services/llm/anthropicClaudeProvider.ts:19) (`https://api.anthropic.com/v1/messages`). `ANTHROPIC_BASE_URL` from shell env is NOT respected — safe.
- Provider config is assembled lazily in [apps/api/src/services/llm/index.ts:40](apps/api/src/services/llm/index.ts:40) from env: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_MAX_TOKENS`, `ANTHROPIC_TIMEOUT_MS`, `ANTHROPIC_API_VERSION`, `ANTHROPIC_MAX_RETRIES`, `ANTHROPIC_RETRY_BASE_MS`, `ANTHROPIC_RETRY_MAX_DELAY_MS`, plus `ASSISTANT_OUTPUT_MAX_TOKENS` cap.
- Env is loaded from **root `.env`** via `tsx watch --env-file=../../.env` in [apps/api/package.json](apps/api/package.json).
- `OPENAI_API_KEY` is not referenced anywhere in production code today.

### 2.2 Assistant backend services
Under [apps/api/src/services/ai/](apps/api/src/services/ai/):
- Prompt registry & template resolver: `assistantPromptRegistry.ts`, `assistantPromptTemplateResolve.ts`, `organizationAssistantPromptTemplateChange.ts`
- Experiment / rollout: `assistantPromptExperimentRollout.ts`, `assistantRolloutReport.ts`
- Shaping & context: `assistantContextAssembly.ts`, `assistantContextCache.ts`, `assistantShaping.ts`
- Usage & cost: `assistantUsageStore.ts`, `assistantUsagePersistentStore.ts`, `assistantUsageControl.ts`, `aiCostTracker.ts`
- Governance & metrics: `assistantGovernance.ts`, `assistantMetricEvents.ts`, `assistantMetricPromptTags.ts`, `assistantTenantPlan.ts`
- Export: `assistantPrometheusCache.ts`, `assistantPrometheusExport.ts`

### 2.3 Assistant routes
- [apps/api/src/routes/assistantAdvanced.ts](apps/api/src/routes/assistantAdvanced.ts) — `/assistant/message`, `/assistant/message/stream`, conversations, recommendations
- [apps/api/src/routes/assistantOrgRollout.ts](apps/api/src/routes/assistantOrgRollout.ts) — org prompt experiment + rollout admin
- [apps/api/src/routes/portalAssistant.ts](apps/api/src/routes/portalAssistant.ts) — the public/portal-facing assistant
- [apps/api/src/routes/assistantOrgRollout.ts](apps/api/src/routes/assistantOrgRollout.ts)

### 2.4 Existing dashboard pages
Under [apps/web/src/app/dashboard/](apps/web/src/app/dashboard/):
- `/dashboard/ai/` — hub (index)
- `/dashboard/ai/assistant` — chat interface
- `/dashboard/ai/settings` — **currently has a 500 bug separate from recommendations fix; see §8 follow-ups**
- `/dashboard/ai/recommendations` — ✅ fixed 2026-04-19, now renders seeded recs
- `/dashboard/ai/logs` — assistant log viewer
- `/dashboard/ai/history` — per-user conversation history (✅ verified)
- `/dashboard/ai/rollout` — org-scope experiment rollout admin
- `/dashboard/ai/org-prompt-template` — prompt template version pin
- `/dashboard/ai/prompts` — prompt registry browser
- `/dashboard/ai/knowledge` — knowledge base mgmt
- `/dashboard/ai/automations` — automation rules
- `/dashboard/assistant-chat` — another chat entrypoint
- `/dashboard/portal-assistant/*` — the PUBLIC assistant admin (distinct from the internal AI Hub)
- Manifest has its own inline "Ops Assistant" UI under [apps/web/src/app/dashboard/manifest/](apps/web/src/app/dashboard/manifest/) (naming unified below)

### 2.5 Seed + test pack
- 10 demo conversations + 6 recommendations + 2 weather holds seeded via [prisma/seed-assistant.ts](prisma/seed-assistant.ts)
- 25-question validation pack at [prisma/copilot-test-pack.json](prisma/copilot-test-pack.json) — gated on Anthropic billing.

---

## 3. Product naming model

### 3.1 Decision
**Product-wide brand:** `SkyLara Copilot`.

Use one product name in all marketing, onboarding, docs, and primary UI headings. Sub-label per surface to signal context.

### 3.2 Contextual labels

| Surface | Primary heading | Helper / subtitle |
|---|---|---|
| Web Dashboard — AI Hub | **SkyLara Copilot** | Platform Copilot |
| Web Dashboard — Manifest inline assistant | **SkyLara Copilot** | Ops Assistant — loads, holds, manifest blockers |
| Mobile app inline assistant | **SkyLara Copilot** | Mobile Copilot |
| Public/portal dropzone assistant | **SkyLara Copilot** | Dropzone Portal Copilot |
| Staff/DZ manager dashboard | **SkyLara Copilot** | DZ Management Copilot |

### 3.3 Rules
- Never use "Ops Assistant" as a standalone product name. It is always a **contextual subtitle** beneath `SkyLara Copilot`.
- Never use "AI Assistant" as the visible label — always "Copilot".
- Never use marketing phrasing that implies SkyLara approval or certification (see CLAUDE.md §4 language guardrail).
- Internal code can keep `assistant*` names. This is a UI-only rename, not a code rename.

### 3.4 Strings to change
Where to apply renames (non-exhaustive — an eng task will produce the exact list):
- Manifest inline component heading + helper
- `/dashboard/assistant-chat` page title
- `/dashboard/ai/*` page titles and tab labels
- `/dashboard/portal-assistant/*` page titles
- Tour / onboarding copy
- Email / notification templates that reference "AI assistant"

---

## 4. Key management

Three clearly separated phases. Phase A is what exists today. Phases B and C are scoped future features.

### 4.1 Phase A — env-only (current, keep through go-live)
**Where keys live:** root `.env` file, loaded via `tsx watch --env-file=../../.env`.

**What is visible in the dashboard:** nothing. Any UI that implies keys can be edited in-app must either be hidden or show a clear "managed via environment" read-only state.

**`/dashboard/ai/settings` treatment in Phase A:**
- Do NOT show input fields for keys.
- Show a **Provider Status** panel only (see §6.1):
  - Active provider: Anthropic
  - Model (from env): `claude-sonnet-4-5` (or whatever `ANTHROPIC_MODEL` resolves to)
  - Key present: yes/no (derived from whether `/api/assistant/message` returns provider-backed responses; never echo the key)
  - Last successful call: timestamp
  - Last failure: timestamp + failure category

### 4.2 Phase B — dashboard-managed encrypted keys (future)
Triggered only once Phase A is proven green end-to-end (including billing, logging, metrics).

**Requirements:**
- New Prisma model `ProviderCredential { id, organizationId, provider, encryptedKeySealed, keyFingerprint (last4 only), createdBy, createdAt, rotatedAt, deletedAt }`
- Encryption at rest with a KMS-managed data key. The app process never stores the plaintext — fetched, decrypted, and held in memory only for the duration of a single LLM call, then wiped.
- Access control: only `PLATFORM_ADMIN` or `DZ_OWNER` can create/rotate/delete; never `DZ_MANAGER`.
- Audit trail: every create, rotate, or delete writes a `PolicyAuditLog`-style row including actor, IP, and key fingerprint (never plaintext).
- Provider factory in [apps/api/src/services/llm/index.ts](apps/api/src/services/llm/index.ts) extended to resolve key in priority order: (1) org-scoped `ProviderCredential` if set and not expired, (2) env var.
- Hot rotation: cache is invalidated when a `ProviderCredential` row changes (`updatedAt` bump). Next LLM call picks up new key within ≤60s without API restart.

**Out of scope for Phase B:**
- Key quota enforcement (that is Phase C)
- Multi-provider routing (that is Phase C)

### 4.3 Phase C — multi-provider routing + quota enforcement (future)
Only if there is a product reason (cost routing, fallback, regional compliance). Adds:
- OpenAI provider via `ProviderCredential { provider: 'OPENAI' }`
- Provider selection rules per tenant (primary + fallback)
- Per-org token/cost quota with hard-cap rejection at the API layer
- Routing telemetry in usage reports

Do not build this before Phase B is live.

---

## 5. Reports & visibility

### 5.1 What already exists
Use before building anything new.

| Signal | Where it lives today |
|---|---|
| Per-conversation history | [assistant_conversations](prisma/schema.prisma:3620) table; rendered at `/dashboard/ai/history` |
| Per-request outcome | `llm.completion` event on `fastify.log` (logs show `outcome`, `httpStatus`, `requestId`, `attemptsUsed`, `failureCategory`) |
| Per-request governance | `assistant.message.governance` event (prompt template id, input tokens, budget, usage source, tenant tier) |
| Per-request fallback | `assistant.metric` event `metric: "assistant.json.fallback"` |
| Input/output tokens + estimated cost | `assistant.message.llm` event, plus `AssistantUsageDaily` rollup |
| Recommendations (persisted + live) | `AssistantRecommendation` model + `/api/assistant/recommendations` |
| Prometheus metrics | `assistantPrometheusExport.ts` (scrape endpoint) |

### 5.2 Where reports belong
Single principle: each report has **exactly one canonical page** in the dashboard.

| Report | Canonical page | Status |
|---|---|---|
| Conversation history (per-user) | `/dashboard/ai/history` | ✅ live |
| Recommendations queue | `/dashboard/ai/recommendations` | ✅ live (post-fix) |
| Provider request log (admin) | `/dashboard/ai/logs` | live but sparsely populated — confirm data |
| Usage & cost — per-org, per-DZ, per-user, per-day | **new panel inside `/dashboard/ai/settings`** (see §6) | not built |
| Prompt template rollout & experiment status | `/dashboard/ai/rollout` + `/dashboard/ai/org-prompt-template` | live |
| Knowledge base health | `/dashboard/ai/knowledge` | live |
| Automations | `/dashboard/ai/automations` | live |
| Prompt registry | `/dashboard/ai/prompts` | live |

### 5.3 Explicit split: Platform Copilot vs Portal Copilot
These are two different surfaces and their admin views must not be merged.

- `/dashboard/ai/*` — **Platform Copilot** admin (internal staff, DZ managers, platform admins). Covers every call made by staff in the dashboard or mobile app.
- `/dashboard/portal-assistant/*` — **Portal Copilot** admin (public-facing assistant embedded in dropzone landing pages).

Each has its own keys, its own prompt template(s), its own usage rollup, and its own access control. Reusing the same routes or data tables between them is not permitted.

---

## 6. `/dashboard/ai/settings` — what it should contain

Status today: page fetches `/ai/settings` and errors; see §8.

Target structure (Phase A — env-only):

### 6.1 Section — Provider status (read-only)
- Active provider: `Anthropic`
- Model: resolved from env (e.g. `claude-sonnet-4-5`)
- API key present: `Yes` / `No` (never echo the key; derive from env presence)
- Max tokens (effective): e.g. `1024` (with `ASSISTANT_OUTPUT_MAX_TOKENS` cap noted if applicable)
- Timeout: e.g. `60 000 ms`
- Retry policy: e.g. `2 attempts, 250–4000 ms backoff`
- Last provider success: timestamp + model + token summary
- Last provider failure: timestamp + `failureCategory` + HTTP status
- Banner when `credit_balance_too_low`: **"Anthropic billing is blocking live responses. Add credits at console.anthropic.com/settings/billing."**

Sourced from: env + most recent `llm.completion` log event + most recent `assistant.json.fallback` metric.

### 6.2 Section — Prompt configuration (read-only in Phase A)
- Current prompt template id resolved for this org (e.g. `skylara_platform_copilot@2026-04-19.v1`)
- Source: `registry_default` / `org_pin` / `experiment`
- Link to the active template in `/dashboard/ai/prompts/:id`
- Link to rollout dashboard `/dashboard/ai/rollout`

### 6.3 Section — Usage & cost (NEW — aggregated)
Replaces the "you'll need to build dashboard key mgmt first" gap — this section uses data the backend already produces.

- This week: N messages, X input tokens, Y output tokens, $Z estimated cost
- This month: same quartet
- Daily bar chart (last 30 days) with fallback vs success rate stacked
- Top 5 callers (users) — read from `AssistantMetricEvent` / `AssistantUsageDaily`
- Top 5 DZs by volume
- Fallback rate today — red if >5 %, amber if 1–5 %, green if <1 %

Sourced from: `AssistantUsageDaily` + recent `llm.completion` events.

### 6.4 Section — Access control (read-only in Phase A)
- Copilot enabled for this dropzone: `Yes` / `No` (the `{dropzoneCopilotEnabled}` context var from the copilot prompt spec)
- Scope: `{copilotAccessScope}` resolved
- User quota remaining: `{userQuotaRemaining}`
- Message budget remaining today: `{dailyMessageCount}` vs soft-cap

### 6.5 Section — Phase B placeholder (hidden until Phase B lands)
A disabled card labeled **"Manage keys from the dashboard (coming in Phase B)"** — this is explicit signposting so users stop expecting to find key fields here. Alternatively, hide entirely until Phase B ships.

### 6.6 Access model
- Readable by: `PLATFORM_ADMIN`, `DZ_OWNER`, `DZ_MANAGER`
- Nothing writable on this page in Phase A (reads + links out)

---

## 7. Manifest inline Copilot ("Ops Assistant")

### 7.1 Naming change
- Heading: `SkyLara Copilot`
- Subtitle / tagline: `Ops Assistant — loads, holds, manifest blockers, and operational questions`
- Drawer/button hover text: `Open SkyLara Copilot`
- Remove standalone "Ops Assistant" brand from any standalone marketing, help article, or first-run tour.

### 7.2 Behaviour (unchanged by this spec)
Same prompt template (`skylara_platform_copilot@...`) is used. Context pack includes `currentRoute: /dashboard/manifest/...`, `surfaceClass: web_manifest`, and `roleFocusTags` from the caller. No new backend routes.

### 7.3 Out of scope
- Changing tone or content of answers from the manifest surface
- Adding manifest-specific tools the assistant can call (separate spec if/when needed)

---

## 8. Known follow-ups to queue against this spec

| # | Item | Source | Priority |
|---|---|---|---|
| 1 | Fix the `/dashboard/ai/settings` page fetch error noted during Slice 3 smoke test — likely another `User.select` that references non-existent fields. Similar pattern to the recommendations bug fixed 2026-04-19. | [apps/web/src/app/dashboard/ai/settings/page.tsx:294](apps/web/src/app/dashboard/ai/settings/page.tsx:294) | HIGH |
| 2 | Add the Provider Status panel (§6.1) — uses data the backend already emits. | new work | HIGH |
| 3 | Add the Usage & Cost panel (§6.3) — uses `AssistantUsageDaily`. | new work | MEDIUM |
| 4 | Unified rename: "Ops Assistant" → "SkyLara Copilot" w/ subtitles. One PR touching manifest + help center + tour copy. | rename only | MEDIUM |
| 5 | Run the 25-question pack in [prisma/copilot-test-pack.json](prisma/copilot-test-pack.json) once Anthropic credits are active. | QA | HIGH (gated on billing) |
| 6 | Phase B scoping doc: dashboard-managed encrypted keys. Only start after Phase A fully green. | design | DEFERRED |
| 7 | Phase C scoping: multi-provider routing + quota enforcement. | design | DEFERRED |

---

## 9. Out of scope (explicit)

- Encrypted key storage design details (belongs to Phase B scoping doc)
- OpenAI provider implementation (belongs to Phase C)
- A "universal assistant" endpoint that merges Platform Copilot and Portal Copilot (explicitly prohibited — they stay separate per §5.3)
- Any automatic action the assistant can take on the user's behalf beyond producing text responses (no agentic behaviour without a separate spec)
- Re-skinning the Copilot widget visual design
- Any SLA commitments for provider uptime

---

## 10. Success criteria

This spec is considered fulfilled when:

1. Every SkyLara surface referring to the assistant uses **"SkyLara Copilot"** as the product name with one of the four sub-labels from §3.2.
2. `/dashboard/ai/settings` renders without error and surfaces at minimum the Provider Status, Prompt Configuration, and Usage & Cost sections (§6.1, 6.2, 6.3). Key fields are not exposed anywhere in Phase A.
3. The 25-question Copilot validation pack passes ≥22/25 (≤3 permitted edge-case misses) against the seeded world with Anthropic credits active.
4. No place in the UI implies keys can be edited in-app during Phase A.
5. Platform Copilot vs Portal Copilot stays split across admin pages and data tables.

---

## 11. References

- [prisma/copilot-test-pack.json](prisma/copilot-test-pack.json) — 25-question validation pack
- [prisma/seed-assistant.ts](prisma/seed-assistant.ts) — seeded conversations, recommendations, weather holds
- [apps/api/src/services/llm/index.ts](apps/api/src/services/llm/index.ts) — provider factory + env resolution
- [apps/api/src/services/llm/anthropicClaudeProvider.ts](apps/api/src/services/llm/anthropicClaudeProvider.ts) — hardcoded Anthropic URL
- [apps/api/src/routes/assistantAdvanced.ts](apps/api/src/routes/assistantAdvanced.ts) — main assistant routes
- [CLAUDE.md](CLAUDE.md) §4 — language guardrails (never "SkyLara approved", etc.)
- Earlier prompt spec turn: `skylara_platform_copilot@2026-04-19.v2` — defines the `{copilotAccessScope}`, `{dropzoneCopilotEnabled}`, `{userQuotaRemaining}`, `{contextFreshnessSummary}` placeholders used throughout this spec.
