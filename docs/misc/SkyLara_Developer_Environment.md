# SkyLara Developer Environment

**Status:** Phase 3 — local development reference. **Canonical** for web + API env naming; server validation lives in `app/apps/api/src/utils/env.ts`.

---

## Monorepo root

All install and DB commands run from **`app/`**:

```bash
cd app
npm install
cp apps/web/.env.example apps/web/.env.local
# Create API .env with DATABASE_URL, JWT_SECRET (≥32 chars), etc.
npm run db:generate && npm run db:push && npm run db:seed:all
```

---

## API (`app/apps/api`)

| Variable | Required (local) | Notes |
|----------|-------------------|--------|
| `DATABASE_URL` | Yes | MySQL connection string |
| `JWT_SECRET` | Yes (prod rules stricter) | Min 32 chars; no `change-me` in production |
| `PORT` | No | Default `3001` |
| `CORS_ORIGIN` | Recommended | e.g. `http://localhost:3000` |
| `STRIPE_SECRET_KEY` | No (payments dev) | Required for real payment flows in production |
| `REDIS_URL` | No | Realtime/cache when set; enables **assistant** weather/ops context cache (optional) |
| `ASSISTANT_CONTEXT_CACHE_TTL_WEATHER_SEC` | No | Default `90` — assembled weather context slice TTL (seconds, max 3600) |
| `ASSISTANT_CONTEXT_CACHE_TTL_OPS_SEC` | No | Default `45` — assembled ops context slice TTL (seconds, max 3600) |
| `S3_*` | No | File uploads |
| `ANTHROPIC_API_KEY` | No | Portal assistant — if unset, KB fallback only (see `services/llm`) |
| `ANTHROPIC_MODEL` | No | Default: `claude-sonnet-4-20250514` |
| `ANTHROPIC_MAX_TOKENS` | No | Default: `1024` |
| `ANTHROPIC_TIMEOUT_MS` | No | Default: `60000` |
| `ANTHROPIC_API_VERSION` | No | Default: `2023-06-01` (Anthropic Messages API) |
| `ANTHROPIC_MAX_RETRIES` | No | Extra attempts after the first HTTP try (0–8); default **2** (up to 3 calls). Retries only safe cases (429, selected 5xx, timeout, network throw). |
| `ANTHROPIC_RETRY_BASE_MS` | No | Backoff base in ms (1–10000); default **250** |
| `ANTHROPIC_RETRY_MAX_DELAY_MS` | No | Backoff cap in ms (1–60000); default **4000** |
| `ASSISTANT_PROMPT_VERSION` | No | Deployment-wide **registry template id** when the org has **no** DB pin **and** no active staged experiment assignment for the user. **Resolution order:** (1) org pin `organizations.assistantPromptTemplateId`, (2) **Phase 26** staged experiment (enabled row + cohort + deterministic % bucket; see `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED`), (3) this env var, (4) default template from `assistantPromptRegistry.ts` (**v3**). Registry ids: **`portal_assistant@2026-04-13.v3`** (default), **v2** Phase-19-only shaping, **v1** no shaping block. Unknown ids normalize to **v3**. No prompt bodies logged. |
| `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED` | No | **`false`** disables **all** org staged experiment assignments (org pin and env/default unchanged). **`true`** or unset: experiments may apply when configured per org. |
| `ASSISTANT_INPUT_TOKEN_BUDGET` | No | Approx input token budget (system + messages). Default **6500**. Enforced by dropping oldest chat turns and clamping system prompt if needed. |
| `ASSISTANT_OUTPUT_MAX_TOKENS` | No | Optional cap on max output tokens; effective max is `min(ANTHROPIC_MAX_TOKENS, ASSISTANT_OUTPUT_MAX_TOKENS)` |
| `ASSISTANT_STREAMING_ENABLED` | No | `"true"` (default) enables upstream streaming attempts in `/assistant/message/stream`; `"false"` forces JSON-only mode inside the SSE route (still returns SSE). |
| `ASSISTANT_JSON_ONLY_MODE` | No | `"true"` forces JSON-only mode even if streaming is enabled (rollout guardrail). |
| `ASSISTANT_USAGE_SOFT_LIMIT_PER_DAY` | No | Soft per-user limit (requests/day). Default behavior: log only. |
| `ASSISTANT_USAGE_HARD_LIMIT_PER_DAY` | No | Hard per-user limit (requests/day). When exceeded, assistant returns a controlled “limit reached” response (no contract change). |
| `ASSISTANT_USAGE_SOFT_LIMIT_MODE` | No | `log_only` (default) or `block` when soft limit exceeded. |
| `ASSISTANT_USAGE_LIMITS_BY_TIER_JSON` | No | Optional JSON overrides keyed by `Organization.subscriptionTier` for plan-aware limits (prompt-safe; no billing secrets). |
| `METRICS_BEARER_TOKEN` | No | Optional bearer token to protect `GET /api/metrics/prometheus` scrape endpoint. |
| `METRICS_PROMETHEUS_CACHE_TTL_MS` | No | Cache TTL for Prometheus output. Default **10000**. |
| `METRICS_PROMETHEUS_RATE_LIMIT_MAX` | No | Scrape protection: max requests per window. Default **60**. |
| `METRICS_PROMETHEUS_RATE_LIMIT_WINDOW_MS` | No | Scrape protection window (ms). Default **60000**. |

Full list: **`utils/env.ts`** (Zod schema). **Secrets:** Anthropic key is **server-only** — never expose via `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*`.

**Per-org template pin and experiments (Phase 23–27):** `organizations.assistantPromptTemplateId` (nullable) stores a **registry template id** for users whose tenant resolves to that org (`getAssistantTenantPlanContext`). Staged experiments use **`organization_assistant_prompt_experiments`** (migration **`0006_organization_assistant_prompt_experiments.sql`**). Apply migrations **`0004`**, **`0005`**, **`0006`** (or `prisma db push`). **Dashboard:** AI Hub → **Org assistant template** (`/dashboard/ai/org-prompt-template`) for `PLATFORM_ADMIN`, `DZ_OWNER`, `DZ_MANAGER` — org pin, **Staged template experiment**, and change history. **API:** `GET` / `PUT` `/api/assistant/org-prompt-template`, `PUT /api/assistant/org-prompt-template/experiment`, `GET /api/assistant/org-prompt-template/history` (metadata only; pin PUT uses a DB **transaction** with durable audit).

**Measured template experiment (Phase 27):** Run **one** alternate registry template vs baseline for a **single org** (no pin): e.g. **`experimentTemplateId`** = `portal_assistant@2026-04-13.v2`, **`rolloutPercent`** 10–20, stable **`experimentKey`**, cohort empty or narrow. **Compare** arms via **`GET /api/assistant/rollout/report?days=7&orgId=<id>`** — response includes **`byPromptSelection`** (metrics split by `promptSelectionSource` on each event). Baseline traffic is typically **`registry_default`** and/or **`environment`**; treatment is **`experiment`**. **Rollback:** disable experiment row, set rollout to 0, or `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED=false`. See **`docs/SkyLara_AI_Infrastructure_Audit.md` §36**.

**First live experiment (operational):** Step-by-step checklist, exact API examples, migration **`0006`**, and go/no-go list — **`docs/SkyLara_Assistant_Experiment_Runbook.md`**.

**Assistant routes (no real Anthropic key):** from `app/apps/api`, run:

- `npx vitest run src/__tests__/assistantMessage.integration.test.ts` — `POST /api/assistant/message` (JSON)
- `npx vitest run src/__tests__/assistantMessageStream.integration.test.ts` — `POST /api/assistant/message/stream` (SSE; mocked upstream)
- `npx vitest run src/__tests__/assistantShaping.test.ts` — role/surface shaping helpers (no DB)
- `npx vitest run src/__tests__/assistantPromptRegistry.test.ts` — versioned prompt template composition (no DB)
- `npx vitest run src/__tests__/assistantPromptTemplateResolve.test.ts` — org vs experiment vs env vs default template resolution (no DB)
- `npx vitest run src/__tests__/assistantPromptExperimentRollout.test.ts` — cohort + deterministic rollout bucket (no DB)
- `npx vitest run src/__tests__/assistantOrgPromptAdminView.test.ts` — org prompt admin view model (mocked env)
- `npx vitest run src/__tests__/organizationAssistantPromptTemplateChange.test.ts` — transactional org pin + audit (mocked prisma)
- `npx vitest run src/__tests__/assistantRolloutReport.test.ts` — rollout report + `byPromptSelection` split (mocked prisma)
- `npx vitest run src/__tests__/assistantMetricPromptTags.test.ts` — prompt-safe tags on metric events
- `GET /api/assistant/rollout/report?days=7` — rollout reporting (admin roles; prompt-safe counters only). Optional **`&orgId=`** filters to one org; **`byPromptSelection`** compares baseline vs experiment arms.
- `GET /api/metrics/prometheus` — Prometheus text export (optional bearer token via `METRICS_BEARER_TOKEN`)

**SSE contract (additive):** same JSON body as `/assistant/message`; response `Content-Type: text/event-stream`. Events include `delta` (`{ c }` text chunk), optional `replace` (`{ mode: 'full' }` before fallback replay), `done` (`conversationId`, `sources`, `usedLlmText`, `streamFallback`), `error` (`{ code }`).

**Dashboard web (Phase 6):** `useAssistant` uses `assistantMessageClient.ts` for SSE, then JSON fallback. Vitest: `cd app/apps/web && npx vitest run src/lib/assistantMessageClient.test.ts`.

---

## Web (`app/apps/web`)

| Variable | Required | Notes |
|----------|----------|--------|
| `NEXT_PUBLIC_API_URL` | Recommended | Default in code: `http://localhost:3001/api` |
| `NEXT_PUBLIC_WS_URL` | Recommended | Default: `ws://localhost:3001` |
| `NEXT_PUBLIC_ANALYTICS_ENABLED` | No | `"true"` only when analytics wired |

**Never** put Stripe secrets, JWT secrets, or `DATABASE_URL` in `NEXT_PUBLIC_*`.

Template: **`app/apps/web/.env.example`**.

---

## Mobile (`app/apps/mobile`)

| Variable | Notes |
|----------|--------|
| `EXPO_PUBLIC_API_URL` | Same logical URL as web API (see `src/lib/api.ts`) |

---

## Running apps

```bash
# From app/
npm run dev:api    # API :3001
npm run dev:web    # Next :3000
npm run dev:mobile # Expo
```

---

## Docker

See **`app/Dockerfile`**. Default container CMD runs **API only**; run **Next** as a second process or separate service in compose.

---

## Related docs

- `SkyLara_PCI_and_Security_Boundaries.md` — production payment/env rules  
- `SkyLara_Final_Architecture_Decision_Document.md` v1.0 — CI/CD stages  
