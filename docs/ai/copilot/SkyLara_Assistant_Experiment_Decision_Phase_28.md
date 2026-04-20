# SkyLara — Assistant prompt experiment: Phase 28 decision memo

**Status:** Decision and validation phase (no assistant contract changes).  
**Date:** 2026-04-13  
**Related:** `docs/SkyLara_AI_Infrastructure_Audit.md` §§35–37, Phase 27 (`byPromptSelection` on rollout report).

**Operational execution (migrations, first live experiment, rollback, reporting):** `docs/SkyLara_Assistant_Experiment_Runbook.md`.

---

## 1. Scope analyzed

| Field | Value |
| --- | --- |
| **Organization** | *Not applicable — no active staged experiment configuration was present in the database queried for this memo.* |
| **Experiment DB row id** | *N/A (table `organization_assistant_prompt_experiments` not deployed in analyzed environment, or no row configured.)* |
| **`experimentKey`** | *N/A* |
| **Window** | *Recommended for first read: **7 days** (`days=7`) UTC day keys from rollout report `window.fromDayKey`–`window.toDayKey`.* |

**Evidence at memo time (development DB sample):** `assistant_metric_events` contained only **legacy** rows (no `promptSelectionSource` in `tags`). Therefore **no experiment vs baseline split** was available for statistical comparison in that environment. **Conclusion:** treat this memo as the **decision framework** and **repeat** after Phase 27 tagging + Phase 26 experiment row exist and traffic has accrued.

---

## 2. Templates (intended first experiment shape)

Per Phase 27 runbook, a typical **first** comparison is:

| Arm | Registry template id | `selectionSource` in metrics |
| --- | --- | --- |
| **Baseline** | `portal_assistant@2026-04-13.v3` (default) | `registry_default` and/or `environment` |
| **Experiment** | e.g. `portal_assistant@2026-04-13.v2` | `experiment` |

Org **pin** overrides both (`organization`) and must remain **cleared** while measuring staged rollout.

---

## 3. Metrics summary (how to read real data)

Use **`GET /api/assistant/rollout/report?days=7&orgId=<ORG_ID>`** (staff JWT). Response fields:

- **`totals`** — org-filtered rollup.
- **`byPromptSelection`** — same metric keys, split by `organization` | `experiment` | `environment` | `registry_default` | `unknown`.

**Baseline bucket for comparison:** sum **`registry_default`** + **`environment`** (and **`organization`** only if you intentionally pinned; usually exclude for A/B).  
**Treatment bucket:** **`experiment`**.

### 3.1 Metrics to compare

| Metric key | Interpretation |
| --- | --- |
| `assistant.stream.success` | SSE path delivered streamed LLM text |
| `assistant.stream.fallback` | Fell back to non-streaming or replay |
| `assistant.json.success` / `assistant.json.fallback` | JSON route outcomes |
| `assistant.provider.failure` | Provider-side failures |
| `assistant.usage.blocked` | Hard/soft policy block |
| `assistant.budget.truncation` | Input budget truncation |
| `assistant.stream.aborted` | Client disconnect before completion |

**Rates (per arm):** For arm `A`, define  
`stream_attempts = assistant.stream.success + assistant.stream.fallback`  
`stream_success_rate = assistant.stream.success / stream_attempts` (if `stream_attempts > 0`).

**Traffic volume:** Sum relevant metrics or use **`usageByOrg`** for request counts (persistent daily store; aligns with org, not necessarily with selection split — use for sanity checks only).

---

## 4. Quantitative snapshot (this environment)

| Arm | Stream success | Stream fallback | Provider failures | Blocked | Truncation | Aborts | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Experiment** | — | — | — | — | — | — | No `experiment`-tagged events in sample DB. |
| **Baseline** | — | — | — | — | — | — | Legacy tags only → classified as **`unknown`** in `byPromptSelection`. |

**Fill this table** after migrations (`0006`), experiment config, and **≥7 days** of tagged traffic.

---

## 5. Confidence notes

- **Low N:** At 10–20% rollout in one org, experiment arm counts may be **dozens or fewer**; wide credible intervals.
- **Unknown bucket:** Events **before Phase 27** or without `promptSelectionSource` inflate **`unknown`** — do not treat as baseline or experiment.
- **External factors:** deploys, `ASSISTANT_PROMPT_VERSION` changes, rollout flags, or provider outages can skew one arm.
- **Deterministic assignment:** Same user stays in/out of experiment bucket unless `rolloutPercent` or tier list changes — document any config change during the window.

---

## 6. Risks / caveats

| Risk | Mitigation |
| --- | --- |
| **Premature promotion** | Require minimum event counts per arm (e.g. ≥50 stream attempts combined) before **pin** or **default** promotion. |
| **Confounding** | Hold env and org pin stable; note incidents in memo. |
| **Regression on v3** | If experiment wins on one metric but loses on safety-related signals (blocks, truncations), favor **revert** or **more data**. |

---

## 7. Recommendation (2026-04-13)

**Primary recommendation:** **`collect_more_data`**

**Rationale:** The analyzed database did **not** have a deployed experiment table and did **not** have Phase 27 prompt-selection tags on historical metric rows. **No defensible** expand / pin / revert decision can be made from that dataset.

**Actions before re-running Phase 28:**

1. Apply migrations through **`0006`** (`organization_assistant_prompt_experiments`).
2. Configure **one** org experiment per Phase 27 (alternate template, 10–20% rollout, stable `experimentKey`, **no** org pin).
3. Run a **7–14 day** window with normal traffic.
4. Re-fetch **`GET /api/assistant/rollout/report?orgId=<id>&days=7`** and populate §4.
5. Apply the **decision rubric** below.

### 7.1 Decision rubric (after data exists)

| Outcome | Suggested action |
| --- | --- |
| Experiment arm **not worse** on stream success / provider failures vs baseline; volume sufficient | **`continue`** or **`expand`** rollout (e.g. 15% → 30–40%). |
| Experiment **clearly better** and stable | Consider **`pin`** winner for that org (`PUT /api/assistant/org-prompt-template`), then **disable** staged experiment row. |
| Experiment **worse** on failures or materially worse UX signals | **`revert`** — disable experiment, `rolloutPercent=0`, or `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED=false`. |
| Ambiguous or low counts | **`collect_more_data`** — extend window or slightly raise rollout with monitoring. |

---

## 8. Auditability

- **Config changes:** `PUT /api/assistant/org-prompt-template/experiment` (logged).  
- **Pin changes:** `OrganizationAssistantPromptTemplateChange` (Phase 25).  
- **Metrics:** `assistant_metric_events.tags` (prompt-safe; no prompt bodies).

---

## 9. Phase 29 (do not start until this memo is updated with real numbers)

Pick **one** based on §7.1:

- **Promote** — pin template for one org after win.  
- **Expand** — increase `rolloutPercent` with same key.  
- **Disable** — revert experiment.  
- **Reporting** — if arms remain unreadable, add minimal UI or API hints (only if needed).

**Rule:** Do not choose Phase 29 until this document reflects **actual** `byPromptSelection` figures for the target org and window.
