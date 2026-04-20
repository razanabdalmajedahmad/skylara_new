# SkyLara AI Architecture Gap Review

**Status:** LIVE · scoped to the AI layer only
**Refreshed:** 2026-04-17 (supersedes the 2026-04-14 draft)
**Verified against:** repo head at `/Users/start-tech/Documents/Claude/Projects/SkyLara/app`
**Reads with:** `ARCHITECTURE_CURRENT_STATE.md` (canonical current-state arch) and `SkyLara_DevOps_and_Platform_Recommendations.md`

---

## 1. Purpose & scope

This doc is about the **AI layer only**: LLM provider wiring, prompt registry, context assembly, cost + usage controls, experiments, metrics, governance, and the gap between implementation and the target agent framework. It does not duplicate the system-wide architecture doc.

Everything below is evidence-cited to a file path in the repo. Current-state is in the body; target-state is labeled in §9.

---

## 2. What changed since the 2026-04-14 draft — correction log

The earlier draft marks many items as "NOT IMPLEMENTED." **Most of those items have shipped since.** Three days of scanner/service evidence below. Items the old draft calls gaps that are in fact live:

| Old draft claim | 2026-04-17 reality | Source of truth |
|---|---|---|
| "Cost tracking — NOT IMPLEMENTED · No token usage logging" | **Live.** Per-request cost recorded; per-user daily aggregates; per-model pricing map (Claude 3.5 Sonnet / Haiku, Claude 4 Sonnet, Claude 3 Opus). | `apps/api/src/services/ai/aiCostTracker.ts` (142 LOC), migration `prisma/migrations/0008_ai_cost_tracking.sql`, models `AIUsageLog` + `AssistantUsageDaily` (schema lines 3179, 3237) |
| "Response caching — NOT IMPLEMENTED" | **Live (context cache).** Redis-backed assistant context cache with NoOp fallback; keys per-DZ (weather) and per-user-per-day (ops). | `apps/api/src/services/ai/assistantContextCache.ts` (125 LOC), env `ASSISTANT_CONTEXT_CACHE_TTL_WEATHER_SEC`, `ASSISTANT_CONTEXT_CACHE_TTL_OPS_SEC` |
| "Prompt versioning — NOT IMPLEMENTED · No A/B testing of prompts" | **Live.** Versioned template registry + org-level overrides + experiment rollout. | `apps/api/src/services/ai/assistantPromptRegistry.ts` (261 LOC), `assistantPromptExperimentRollout.ts` (80 LOC), `assistantPromptTemplateResolve.ts`, migrations `0004_org_assistant_prompt_template.sql`, `0005_organization_assistant_prompt_template_changes.sql`, `0006_organization_assistant_prompt_experiments.sql`, env `ASSISTANT_PROMPT_VERSION`, `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED` |
| "Conversation memory management — NOT IMPLEMENTED · Full conversation history grows unbounded" | **Partial.** Input-token budget with oldest-first message dropping + system-prompt clamp; summarisation of dropped content is still not in. | `apps/api/src/services/ai/assistantGovernance.ts` (83 LOC), env `ASSISTANT_INPUT_TOKEN_BUDGET`, `ASSISTANT_OUTPUT_MAX_TOKENS` |
| "Per-organisation AI usage tracking · No budget limits" | **Live.** Soft / hard daily limits, tier overrides via JSON env, `log_only` vs `block` modes. | `apps/api/src/services/ai/assistantUsageControl.ts` (108 LOC), envs `ASSISTANT_USAGE_SOFT_LIMIT_PER_DAY`, `ASSISTANT_USAGE_HARD_LIMIT_PER_DAY`, `ASSISTANT_USAGE_SOFT_LIMIT_MODE`, `ASSISTANT_USAGE_LIMITS_BY_TIER_JSON` |
| "No AI action audit trail" | **Partial.** AIUsageLog captures per-request metadata (user, org, model, transport, input/output tokens, estimated cost USD, duration, outcome, cost basis, requestId). Suggested-action approval flow still not modeled. | `aiCostTracker.ts` §68-80; `AIUsageLog` model |
| "Prompts hardcoded · No versioning" | **Live.** Canonical template id `portal_assistant@2026-04-13.v3`, prior versions pinned as `v1` (no shaping) and `v2` (Phase 19 shaping). Override order: org pin > env pin > default > experiment. | `assistantPromptRegistry.ts` §10-16, `assistantPromptTemplateResolve.ts` |
| "Prompt engineering metrics — MEDIUM at scale gap" | **Live.** Prometheus series with per-prompt-version tagging. | `apps/api/src/services/ai/assistantMetricEvents.ts`, `assistantMetricPromptTags.ts`, `assistantPrometheusExport.ts` |

Items still missing — see §6.

---

## 3. Current AI implementation inventory

The AI layer is now ~3 500 LOC across 21 service files and 7 LLM provider files, plus two assistant route surfaces.

### 3.1 LLM provider layer

`apps/api/src/services/llm/` — 948 LOC total:

| File | LOC | Role |
|---|---|---|
| `anthropicClaudeProvider.ts` | 423 | Direct HTTP to Anthropic Messages API. API version `2024-12-18.acacia` (per old draft, verify on next run). SSE + JSON transports. Retry policy driven by `llmRetryPolicy.ts`. Configurable model, max tokens, timeout. |
| `anthropicSseParser.ts` | 186 | Server-Sent Events parser for streaming. |
| `llmStructuredLog.ts` | 78 | Structured logs — no prompt bodies, metadata only. |
| `types.ts` | 127 | LLM chat message + stream types. |
| `index.ts` | 70 | Public module surface. |
| `llmStreamTypes.ts` | 42 | Stream contract types. |
| `llmRetryPolicy.ts` | 22 | Retry policy with exponential backoff (envs `ANTHROPIC_MAX_RETRIES` 0-8, `ANTHROPIC_RETRY_BASE_MS`, `ANTHROPIC_RETRY_MAX_DELAY_MS`). |

### 3.2 Assistant services

`apps/api/src/services/ai/` — 2 519 LOC total across 21 files:

| File | LOC | Role |
|---|---|---|
| `assistantContextAssembly.ts` | 569 | Builds per-request system-prompt context (weather + operational state + role + location). |
| `assistantPromptRegistry.ts` | 261 | Versioned prompt registry. Default `portal_assistant@2026-04-13.v3`. |
| `assistantShaping.ts` | 187 | Role / surface / jump-band shaping of prompts. |
| `assistantRolloutReport.ts` | 173 | Per-phase rollout reporting (phase 23+). |
| `aiCostTracker.ts` | 142 | Cost calculation + persistence (`AIUsageLog`, `AssistantUsageDaily`). |
| `assistantAthleteSignals.ts` | 134 | Athlete-specific shaping inputs (jumps, licence band, stage). |
| `assistantContextCache.ts` | 125 | Redis cache with NoOp fallback. |
| `assistantUsageControl.ts` | 108 | Soft / hard daily limits, tier overrides. |
| `assistantPrometheusExport.ts` | 107 | Prometheus text-format metrics builder. |
| `assistantPromptTemplateResolve.ts` | 100 | Override order: org pin > env pin > default > experiment. |
| `assistantTenantPlan.ts` | 87 | Tenant subscription tier plan awareness. |
| `assistantGovernance.ts` | 83 | Token-budget enforcement (drop oldest, clamp system). |
| `assistantPromptExperimentRollout.ts` | 80 | A/B experiment framework. |
| `assistantPrometheusCache.ts` | 60 | Metrics response cache (absorbs scrape bursts). |
| `organizationAssistantPromptTemplateChange.ts` | 57 | Org-level prompt template change workflow. |
| `assistantOrgPromptAdminView.ts` | 54 | Admin view of org prompt overrides. |
| `assistantMetricPromptTags.ts` | 53 | Prompt-version tagging for metrics. |
| `assistantMetricEvents.ts` | 45 | Metric event recording. |
| `assistantUsagePersistentStore.ts` | 41 | Usage persistence layer. |
| `assistantUsageStore.ts` | 34 | Usage in-memory store. |
| `assistantContextTypes.ts` | 19 | Shared TS types. |

### 3.3 Assistant route surfaces

- `apps/api/src/routes/assistantAdvanced.ts` — registered early in `app.ts` (`apps/api/src/index.ts` §349-351), before generic routes so it takes precedence.
- `apps/api/src/routes/assistantOrgRollout.ts` — per-org rollout control + experiment admin.
- `apps/api/src/routes/portalAssistant.ts` — registered via `supportRoutes` (public-facing help assistant).
- `apps/api/src/routes/manifestAgent.ts` — AI-assisted load building suggestions.

### 3.4 Tests

Under `apps/api/src/__tests__/`:

- `aiCostTracker.test.ts`
- `anthropicClaudeProvider.test.ts`
- `anthropicSseParser.test.ts`
- `assistantAthleteSignals.test.ts`
- `assistantContextAssembly.test.ts`
- `assistantContextCache.test.ts`
- `assistantGovernance.test.ts`
- `assistantMessage.integration.test.ts`
- `assistantMessageStream.integration.test.ts`
- `assistantMetricPromptTags.test.ts`
- `assistantOrgPromptAdminView.test.ts`
- `assistantPrometheusCache.test.ts`
- `assistantPrometheusExport.test.ts`
- `assistantPromptExperimentRollout.test.ts`
- `assistantPromptRegistry.test.ts`
- `assistantPromptTemplateResolve.test.ts`
- `assistantRolloutReport.test.ts`
- `assistantShaping.test.ts`
- `assistantUsageControl.test.ts`
- `assistantUsageControlTierPolicy.test.ts`
- `e2e-assistant-governance.test.ts`
- `llmRetryPolicy.test.ts`
- `llmStructuredLog.test.ts`
- `organizationAssistantPromptTemplateChange.test.ts`

25 AI-related test files. This is strong coverage for the service layer.

### 3.5 Observability wiring

- Prometheus export at `GET /api/metrics/prometheus` (see DevOps doc §3.6).
- Series: `skylara_assistant_events_total{window,metric,transport,failure_category,tier}`, `skylara_ai_cost_usd_total{window}`, `skylara_ai_tokens_total{window,direction}`.
- Response cached 10 s to absorb Prometheus scrape bursts.
- Grafana dashboard JSON at `docs/observability/grafana/assistant_rollout_slos_dashboard.json`.
- Alert starter PromQL at `docs/observability/assistant_rollout_alerts.md`.
- Bearer token required in production (`METRICS_BEARER_TOKEN`).

### 3.6 Env surface (AI-related)

`apps/api/src/utils/env.ts` defines ~20 AI-specific envs:

- Provider: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_MAX_TOKENS`, `ANTHROPIC_TIMEOUT_MS`, `ANTHROPIC_API_VERSION`, `ANTHROPIC_MAX_RETRIES`, `ANTHROPIC_RETRY_BASE_MS`, `ANTHROPIC_RETRY_MAX_DELAY_MS`.
- Caching: `ASSISTANT_CONTEXT_CACHE_TTL_WEATHER_SEC`, `ASSISTANT_CONTEXT_CACHE_TTL_OPS_SEC`.
- Governance: `ASSISTANT_PROMPT_VERSION`, `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED`, `ASSISTANT_INPUT_TOKEN_BUDGET`, `ASSISTANT_OUTPUT_MAX_TOKENS`.
- Usage control: `ASSISTANT_STREAMING_ENABLED`, `ASSISTANT_JSON_ONLY_MODE`, `ASSISTANT_USAGE_SOFT_LIMIT_PER_DAY`, `ASSISTANT_USAGE_HARD_LIMIT_PER_DAY`, `ASSISTANT_USAGE_SOFT_LIMIT_MODE`, `ASSISTANT_USAGE_LIMITS_BY_TIER_JSON`.
- Metrics: `METRICS_BEARER_TOKEN`, `METRICS_PROMETHEUS_RATE_LIMIT_MAX`, `METRICS_PROMETHEUS_RATE_LIMIT_WINDOW_MS`, `METRICS_PROMETHEUS_CACHE_TTL_MS`.

Every AI integration is **env-optional** — no key = no AI (not a crash).

---

## 4. Three-layer AI assessment — refreshed

### 4.1 Layer 1 — Assistant (user-facing conversational AI)

| Feature | Status | Evidence |
|---|---|---|
| Multi-turn conversation with full history | **Implemented** | `Conversation` + `Message` models; `assistantAdvanced.ts` routes |
| Context assembly (ops + weather + role) | **Implemented** | `assistantContextAssembly.ts` (569 LOC) |
| Role-aware responses (per userRole + surface) | **Implemented** | `assistantShaping.ts` (187 LOC), `assistantAthleteSignals.ts` |
| SSE streaming | **Implemented** | `anthropicSseParser.ts`, `assistantMessageStream.integration.test.ts` |
| Portal assistant (public, unauthenticated) | **Implemented** | `portalAssistant.ts`, registered via `supportRoutes` |
| Cost tracking | **Implemented** | `aiCostTracker.ts`, migration 0008, `AIUsageLog` + `AssistantUsageDaily` |
| Response context caching (weather + ops) | **Implemented** | `assistantContextCache.ts` with Redis / NoOp fallback |
| Prompt versioning | **Implemented** | `assistantPromptRegistry.ts`, canonical `portal_assistant@2026-04-13.v3` |
| Prompt A/B experiments (org-scoped) | **Implemented** | `assistantPromptExperimentRollout.ts`, migration 0006, env flag |
| Token budget + context truncation | **Implemented** | `assistantGovernance.ts`, envs `ASSISTANT_INPUT_TOKEN_BUDGET` / `ASSISTANT_OUTPUT_MAX_TOKENS` |
| Daily usage limits per tenant tier | **Implemented** | `assistantUsageControl.ts`, 108 LOC |
| Prometheus metrics + Grafana dashboard | **Implemented** | `assistantPrometheusExport.ts` + `grafana/assistant_rollout_slos_dashboard.json` |
| Rollout reporting (phase-level) | **Implemented** | `assistantRolloutReport.ts`, 173 LOC |
| Conversation **summarisation** (not just truncation) | **Not implemented** | No summariser service; old messages are dropped, not compressed |
| Multi-modal (image input) | **Not implemented** | Text only; Claude supports vision via `image` content blocks — wiring not present |
| Response **caching** (identical-query dedup) | **Not implemented** | Context is cached; LLM response itself is not. Every question hits Anthropic |

### 4.2 Layer 2 — Agent (autonomous operational AI)

| Feature | Status | Evidence |
|---|---|---|
| Manifest agent | **Implemented** | `manifestAgent.ts` route, `manifestAgent.ts` service |
| Weather-aware advisory | **Partial** | Deterministic `weatherThresholdEngine.ts` + `meteoEligibility.ts` authoritative; AI gives natural-language explanations but cannot override |
| Prediction engine (rules-driven) | **Implemented** | `services/predictionEngine.ts` — rules, not an LLM-backed agent |
| General agent framework (multi-agent) | **Not implemented** | No `AgentAction` model; no approval workflow |
| Safety risk scorer | **Not implemented** | Rules-only today (non-negotiable — see §5) |
| Scheduling optimiser | **Not implemented** | Manual scheduling |
| Revenue / pricing agent | **Not implemented** | Not present |
| Predictive maintenance agent (rig / aircraft) | **Not implemented** | `rigMaintenanceEngine.ts` is deterministic, not AI |

### 4.3 Layer 3 — Rules (deterministic safety / compliance)

| Feature | Status | Evidence |
|---|---|---|
| Safety rules engine | **Implemented (authoritative)** | `services/validationGates.ts`, `manifestEligibilityService.ts`; AI cannot override |
| CG / weight-balance gate | **Implemented** | `cgCalculator.ts` + tests |
| Compliance validation (waiver, licence, currency, medical, AAD) | **Implemented** | `services/safety.*`, `services/policyEngine.ts`, `services/currencyEngine.ts` |
| Meteo eligibility deterministic | **Implemented** | `services/weather/meteoEligibility.ts` pure evaluator; 15 `/meteo-manifest/*` endpoints |
| Financial validation (outbox + reconciliation) | **Implemented** | `services/eventOutboxRelay.ts`, `services/eodReconciliation.ts` |
| Equipment validation (rig + AAD currency) | **Implemented** | `services/aadMaintenanceService.ts`, `services/rigMaintenanceEngine.ts` |

**Assessment.** Layer 3 remains the strongest and still authoritative. AI never overrides Layer 3. The Apr 14 draft called this out and it still holds.

---

## 5. Safety boundary

- **Deterministic gates are authoritative.** Confirmed in `ARCHITECTURE_CURRENT_STATE.md` §7 and by the route shape: manifest, meteo eligibility, payments, compliance all evaluate gates before any AI call.
- **AI is advisory.** Prompt v2 section (`assistantPromptRegistry.ts` §54-59) explicitly instructs the model: *"Pilot is the final authority for aircraft weight, balance, fuel, and suitability — never auto-approve. Weather suggestions are advisory — always flag 'human review required'. Every recommendation must be explainable."*
- **Banned UI wordings** (per root `CLAUDE.md` §4) remain absent from the codebase: *SkyLara approved / certified / resolved safety / recommends this canopy / confirms this is safe.*

This is a durable property of the architecture, not a one-time review item.

---

## 6. Remaining gaps (real, not stale)

### G1. LLM-response caching (dedup identical questions)
Context is cached; the LLM response to identical `(context hash + question)` pairs is not. Portal assistant common-answer FAQ is a good first target.
- **Impact:** Medium at scale — every repeat question hits Anthropic.
- **Shape of fix:** add a response-cache wrapper in `anthropicClaudeProvider.ts` with a 1-h TTL key of `sha256(systemPrompt + messages + model + maxTokens)`.

### G2. Conversation summarisation
`assistantGovernance.ts` drops oldest messages when the input-token budget is exceeded. It does not **summarise** them.
- **Impact:** Medium — long conversations lose context cliff-edge rather than graduation.
- **Shape of fix:** after N messages dropped, replace the dropped block with a lightweight summary turn (could itself be Claude Haiku to keep cost low).

### G3. Multi-modal (image input)
Text only today. Prime use cases: rig inspection photos, incident scene documentation, licence OCR, weather imagery.
- **Impact:** High for specific flows, low for current surface area.
- **Shape of fix:** extend `LlmChatMessage.content` to accept `{ type: "image", source }` blocks; add `/uploads/presign` integration for direct-to-S3 image path; thread through `assistantContextAssembly`.

### G4. Agent framework beyond manifest
`manifestAgent` is a one-off, not a template.
- **Impact:** Medium — caps the AI's operational value.
- **Shape of fix:** generalise. New `AgentAction` model (`agentType`, `action`, `params JSON`, `status`, `approvedBy`, `executedAt`, `auditHash`). Approval workflow: agent suggests → human reviews → human approves → deterministic executor runs. Start with SafetyAgent (incident triage summarisation) because the deterministic layer already handles the hard decisions.

### G5. Prompt-injection hardening
Input validation is Zod-shape only. No filter for known injection patterns (`ignore previous instructions`, role-switching probes, tool-leak attempts).
- **Impact:** Medium — public portal assistant is the exposure surface.
- **Shape of fix:** add an input-scan step before `assistantContextAssembly`. Score + block or log. Allow `log_only` mode first.

### G6. Output PII filter
No post-response PII scan. Low risk today (context is tenant-scoped), material at V2 when cross-DZ insights appear.
- **Impact:** Low now.
- **Shape of fix:** regex + entity scan of outgoing text; redact before send. Can run in-process.

### G7. Model access controls by role
All users currently use the same default model via `ANTHROPIC_MODEL` env.
- **Impact:** Low. Medium if enterprise DZs want to pin to Haiku for cost.
- **Shape of fix:** `AssistantTenantPlan` already exists (`assistantTenantPlan.ts` 87 LOC) — extend to carry `allowedModels` + `defaultModel`.

### G8. AI-suggested-action audit trail
AIUsageLog captures request metadata. It does not capture *what the AI suggested doing* and *whether a human accepted it*. Relevant once Agent framework (G4) is live.
- **Impact:** Medium when agents act.
- **Shape of fix:** ties in with G4 — the `AgentAction` model is the action trail.

### G9. Prompt-body PII / secret scan in logs
`llmStructuredLog.ts` already states "no prompt bodies, metadata only." Enforce with a test that greps structured log output for `content:` / message bodies.
- **Impact:** Low — already the documented posture.
- **Shape of fix:** add a unit test that passes a known secret through a log path and asserts it never appears.

### G10. Response-caching semantic keys
If G1 is shipped, prefer **deterministic** keys (hash) over semantic (embedding) to avoid a cost-for-cost trade. Semantic caching is a V2 optimisation.

---

## 7. AI security assessment — refreshed

| Protection | Status (2026-04-17) | Source of truth |
|---|---|---|
| API key in env vars | **Good** | `utils/env.ts` — `ANTHROPIC_API_KEY` optional |
| Auth required for AI endpoints | **Good** | `assistantAdvanced.ts` registered after `authRoutes`; middleware chain |
| Rate limiting on AI routes | **Good** | Global rate limit with three-tier keying; `/metrics/prometheus` separately rate-limited |
| Deterministic rules override AI | **Excellent** | Gate evaluation precedes every AI call |
| Input shape validation (Zod) | **Good** | TypeBox schemas per route |
| Prompt-safe logging (no bodies) | **Good** | `llmStructuredLog.ts` explicit; add a negative-case test (G9) |
| No secrets / prompt bodies in metrics | **Good** | Prometheus labels use counts + categories only (`assistant_rollout_alerts.md`) |
| Per-tenant cost ceiling | **Good** | Hard / soft limits, tier overrides |
| Prompt-injection filter | **Gap** | Not implemented (G5) |
| Output PII filter | **Gap** | Not implemented (G6) |
| Per-role model access | **Gap** | Not enforced (G7) |
| AI-action approval audit | **Gap** | No `AgentAction` model (G4/G8) |
| Content moderation classifier | **Gap** | Not implemented |

---

## 8. Recommended roadmap — refreshed

### 8.1 Now (Q2 closeout)
1. **G5** — prompt-injection input filter in `log_only` mode. Two weeks.
2. **G1** — response-cache wrapper with deterministic key. One week; single file.
3. **G9** — negative-case log test to assert prompt bodies never leak. Half a day.
4. Wire the PromQL alert starters in `docs/observability/assistant_rollout_alerts.md` to Slack (already covered in DevOps doc §N4).

### 8.2 Next quarter
1. **G2** — conversation summarisation path (optional Haiku call, auto-trigger at N dropped messages).
2. **G4** — generalise manifest agent into `AgentAction` framework; SafetyAgent first.
3. **G6** — output PII filter (log_only → block).
4. **G7** — per-role / per-tier model pinning via `AssistantTenantPlan`.

### 8.3 Q3–Q4
1. **G3** — multi-modal (rig inspection photo analysis, incident photo, licence OCR, weather imagery).
2. Second and third agents (SchedulerAgent, RevenueAgent) following the G4 framework.
3. Natural-language reporting against the read-replica ("show me last week's revenue by jump type").

### 8.4 V2 (after Q4)
1. Model routing (Haiku for cheap, Sonnet for heavy, Opus for rare specialised tasks) driven by `AssistantTenantPlan`.
2. Fine-tuning evaluation (likely not needed; prompt engineering + tool use will carry V2).
3. Cross-org anonymised aggregates for platform-level safety trending.
4. Edge AI for offline safety checks on mobile (Watermelon + a small local model) — only if the mobile-offline gap is closed first.

---

## 9. Target-state items (labeled, not committed)

- Multi-modal content blocks across Assistant and Agent layers.
- Full Agent framework with approval workflow and audit-linked execution.
- Semantic response caching (embedding-based), if the deterministic-key cache proves insufficient.
- Per-role model pinning enforced at the provider layer.
- Output PII filter with redaction policy per tenant.
- Prompt-injection scoring with ML classifier (not pattern match).
- Content moderation classifier for user-facing chat surfaces.
- Fine-tuned domain model (parachute rig taxonomy, USPA / EASA reg language).

---

## 10. Related docs

- `ARCHITECTURE_CURRENT_STATE.md` — canonical current-state architecture.
- `SkyLara_DevOps_and_Platform_Recommendations.md` — DevOps / infra companion to this doc.
- `CANONICAL_IMPLEMENTATION_TRUTH_V2.md` — module-level truth table.
- `SkyLara_AI_Infrastructure_Audit.md` — separate audit scoped to the broader AI *infrastructure* story.
- `SkyLara_AI_Infrastructure_V1_V2_Plan.md` — V1→V2 plan memo.
- `SkyLara_AI_Adoption_Strategy_Master_Spec.md` — adoption strategy.
- `SkyLara_Assistant_Experiment_Decision_Phase_28.md` — Phase 28 experiment decision record.
- `SkyLara_Assistant_Experiment_Runbook.md` — runbook for experiment rollouts.
- `Building_SkyLara_AI_Agents_Master_Implementation.md` — target-state agent framework spec.
- `docs/observability/assistant_rollout_alerts.md` — PromQL alert starters.
- `docs/observability/grafana/assistant_rollout_slos_dashboard.json` — Grafana dashboard.

---

**Last verified:** 2026-04-17. Next review should re-check §3 LOC + file list, §2 correction log (should shrink), and §6 gap list against repo head.
