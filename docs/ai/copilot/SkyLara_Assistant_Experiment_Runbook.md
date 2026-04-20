# SkyLara — Assistant prompt experiment: operational runbook

**Purpose:** Execute and observe the **first** live staged template experiment safely, with correct migrations, configuration, rollback, and measurement. This is **operational** documentation — not a product phase.

**Related docs:** `docs/SkyLara_AI_Infrastructure_Audit.md` §§35–37, `docs/SkyLara_Assistant_Experiment_Decision_Phase_28.md`, `docs/SkyLara_Developer_Environment.md`.

---

## 1. Prerequisites

| Requirement | Notes |
| --- | --- |
| **Database** | MySQL; `DATABASE_URL` valid for the target environment. |
| **Migrations through `0005`** | Org template pin (`0004`) and durable pin history (`0005`) must already be applied so `organizations` and related assistant flows are consistent. |
| **Code / Prisma client** | From monorepo root **`app/`**: `npm install` and `npm run db:generate` after pulling code that includes `OrganizationAssistantPromptExperiment`. |
| **API running** | Assistant routes mounted (e.g. `npm run dev:api` or production deployment). |
| **Auth for admin actions** | User with **`PLATFORM_ADMIN`**, **`DZ_OWNER`**, or **`DZ_MANAGER`** and a session whose tenant resolves to an **organization** (`getAssistantTenantPlanContext` — home dropzone or org-scoped role). |
| **Anthropic (optional for smoke)** | Assistant returns fallback without key; for real LLM behavior, `ANTHROPIC_API_KEY` set server-side. |

**Environment variables (assistant experiment):**

| Variable | Role |
| --- | --- |
| `ASSISTANT_PROMPT_EXPERIMENTS_ENABLED` | If set to **`false`**, all org experiments are ignored (instant global off). Omit or `true` to allow configured experiments. |
| `ASSISTANT_PROMPT_VERSION` | Deployment default when **no** org pin and **no** experiment assignment; document if you change it mid-window. |

---

## 2. Migrations to apply

**Target for this runbook:** **`0006_organization_assistant_prompt_experiments.sql`** — creates `organization_assistant_prompt_experiments` (one row per org, FK to `organizations`).

### 2.1 Order

Apply Prisma migrations in order (`0001` … `0006`). **`0006` must not be skipped** if the API is expected to call `organizationAssistantPromptExperiment.findUnique`.

### 2.2 Exact commands (from `app/`)

Production-like / CI:

```bash
cd app
npm run db:generate
npm run db:migrate:deploy
```

Local dev (creates migration history interactively if needed — use only when appropriate):

```bash
cd app
npm run db:migrate
```

**Note:** The root `setup` script uses **`db:push`**, which syncs schema but does **not** replace a disciplined migration history in all environments. For **staging/production**, prefer **`db:migrate:deploy`** so `0006` is recorded and repeatable.

### 2.3 Verify migration

**Option A — Prisma:**

```bash
cd app
npx prisma migrate status --schema=prisma/schema.prisma
```

**Option B — SQL (MySQL):**

```sql
SHOW TABLES LIKE 'organization_assistant_prompt_experiments';
DESCRIBE organization_assistant_prompt_experiments;
```

**Option C — Application:** Call `GET /api/assistant/org-prompt-template` with a valid staff token. If `0006` is missing, the server may error when loading experiment data — **fix by deploying migration**, not by code workaround.

---

## 3. Experiment configuration (exact steps)

### 3.1 Preconditions

1. **`0006` applied** (see §2).
2. **No org template pin** for the test, **or** accept that **pin wins** over experiment — for a clean A/B, **`assistantPromptTemplateId` should be `null`** for the org during the measurement window.
3. **`ASSISTANT_PROMPT_EXPERIMENTS_ENABLED`** is not `false`.

### 3.2 Choose parameters (first live experiment)

| Field | Recommended first value |
| --- | --- |
| **Baseline (implicit)** | Registry default **`portal_assistant@2026-04-13.v3`** (when no pin / no experiment arm). |
| **`experimentTemplateId`** | One other **registered** id, e.g. **`portal_assistant@2026-04-13.v2`** (must exist in `assistantPromptRegistry`). |
| **`rolloutPercent`** | **10–20** (low risk). |
| **`cohortTiers`** | Omit or **`[]`** for all tiers; or a JSON array of tier strings matching `Organization.subscriptionTier` (comparison is case-insensitive). |
| **`experimentKey`** | Stable label, e.g. **`first_live_v2_vs_v3`** (appears in logs/metrics tags; not a secret). |
| **`enabled`** | **`true`** when ready to start traffic. |

### 3.3 UI path (dashboard)

1. Sign in as **`PLATFORM_ADMIN`**, **`DZ_OWNER`**, or **`DZ_MANAGER`** with org context.
2. Open **AI Hub** → **Org assistant template**:  
   **`/dashboard/ai/org-prompt-template`**
3. Confirm **`experimentsGloballyEnabled`** is not blocked (banner if env disables all experiments).
4. In **Staged template experiment**: set template, rollout %, optional cohort tiers, experiment key, **enable** — save via the page’s experiment action (calls API below).

### 3.4 API (exact contract)

**`PUT /api/assistant/org-prompt-template/experiment`**  
Headers: `Authorization: Bearer <JWT>`, `Content-Type: application/json`

**Body (required fields):**

```json
{
  "enabled": true,
  "experimentTemplateId": "portal_assistant@2026-04-13.v2",
  "rolloutPercent": 15,
  "experimentKey": "first_live_v2_vs_v3",
  "cohortTiers": null
}
```

- **`cohortTiers`:** JSON array of strings (e.g. `["starter"]`) or `null` / omit for all tiers.
- **`experimentTemplateId`:** must pass **`isRegisteredAssistantTemplateId`** (400 if unknown).

**Success:** `200` with `success: true`, `data` including `experimentConfig` and `experimentsGloballyEnabled`.

**Structured log (server):** `assistant.org_prompt_experiment.updated` — includes `orgId`, `enabled`, `experimentTemplateId`, `rolloutPercent`, `experimentKey` (no prompt bodies).

### 3.5 Validation after setup

1. **`GET /api/assistant/org-prompt-template`** — confirm `experimentConfig` matches intent.
2. Send a test **`POST /api/assistant/message`** (or stream) as a user in that org; check server log **`assistant.message.governance`**:  
   - **`assistantPromptTemplateSource`**: `experiment` vs `registry_default` / `environment`  
   - **`assistantPromptExperimentId` / `assistantPromptExperimentKey`** when in experiment arm  
3. After Phase 27, metric rows should include **`tags.promptSelectionSource`** on new events.

---

## 4. Rollback (exact steps)

Use **one** of these (fastest first for “stop everything”):

| Action | How |
| --- | --- |
| **Global kill-switch** | Set **`ASSISTANT_PROMPT_EXPERIMENTS_ENABLED=false`**, redeploy/restart API. All experiment assignments stop; pins and env default unchanged. |
| **Disable org experiment** | `PUT .../experiment` with **`"enabled": false`** (keep or clear other fields as needed). |
| **Zero rollout** | Same `PUT` with **`"rolloutPercent": 0`** and **`enabled`: true** — effectively no users in experiment arm (deterministic bucket never below 0%). Prefer **`enabled: false`** for clarity. |
| **Restore org pin** | `PUT /api/assistant/org-prompt-template` with a **registry** `assistantPromptTemplateId` — **pin overrides experiment** for all users in that org. |

**Verify rollback:** `GET /api/assistant/org-prompt-template` → experiment disabled; governance logs show no new `experiment` assignments; rollout report shows no growth in **`byPromptSelection.experiment`** for new days.

---

## 5. Reporting (exact steps)

### 5.1 Endpoint

**`GET /api/assistant/rollout/report?days=7&orgId=<ORG_ID>`**

- **Auth:** Staff roles: **`DZ_MANAGER`**, **`DZ_OWNER`**, **`PLATFORM_ADMIN`**.
- **`days`:** `1`–`30` (clamped server-side); use **7** or **14** for the measurement window.
- **`orgId`:** **Required for org-scoped comparison** — filters metric events and usage to that organization.

### 5.2 What to read in the JSON

| Field | Use |
| --- | --- |
| **`window`** | UTC date range for rows. |
| **`totals`** | Overall counts for filtered org. |
| **`byPromptSelection`** | Split by **`experiment`**, **`registry_default`**, **`environment`**, **`organization`**, **`unknown`**. Compare **`experiment`** vs baseline (**`registry_default` + `environment`**) for the same metrics. |
| **`usageByOrg`** | Sanity-check request volume (persistent daily store). |

**Example curl:**

```bash
curl -sS -H "Authorization: Bearer $JWT" \
  "https://<API_HOST>/api/assistant/rollout/report?days=7&orgId=123" | jq .
```

### 5.3 Daily metrics to watch

For **each** arm (at minimum **`experiment`** vs combined baseline), track:

| Metric key | Meaning |
| --- | --- |
| `assistant.stream.success` | Stream path succeeded |
| `assistant.stream.fallback` | Fallback path used |
| `assistant.provider.failure` | Provider failures |
| `assistant.usage.blocked` | Usage policy blocked |
| `assistant.budget.truncation` | Input truncation |
| `assistant.stream.aborted` | Client aborted stream |

**Rates:** e.g. stream success rate = `assistant.stream.success / (assistant.stream.success + assistant.stream.fallback)` when the denominator is positive.

### 5.4 Minimum window before decision

- **7 days** minimum for a first read; **14 days** preferred if volume is low.
- Require enough events per arm that rates are not noise-only (see Phase 28 memo — e.g. on the order of **tens+** of stream attempts combined, depending on rollout %).

### 5.5 After the window

Update **`docs/SkyLara_Assistant_Experiment_Decision_Phase_28.md`** with real numbers and rerun the Phase 28 decision pass (no new product build required).

---

## 6. Common failure cases

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| API errors on org-prompt-template with Prisma error about missing table | **`0006` not applied** | Run **`db:migrate:deploy`**, verify §2.3. |
| Experiment never assigns (`selectionSource` never `experiment`) | **`ASSISTANT_PROMPT_EXPERIMENTS_ENABLED=false`** | Set env off `false` or unset. |
| | **Org has template pin** | Clear pin for A/B, or accept pin behavior. |
| | **`enabled: false`** or **`rolloutPercent: 0`** | Re-`PUT` experiment config. |
| | **Cohort mismatch** | Empty `cohortTiers` or fix tier strings vs `subscriptionTier`. |
| | User outside rollout bucket | Expected — only ~`rolloutPercent`% of users (deterministic). |
| **`byPromptSelection` all `unknown`** | Events from **before Phase 27** tagging, or old rows | Wait for new traffic after Phase 27 deployed; ignore old bucket for arm comparison. |
| **400 on experiment PUT** | Invalid **`experimentTemplateId`** | Use a registry id from `assistantPromptRegistry` / admin list. |

---

## 7. Go / no-go checklist (before enabling traffic)

- [ ] **`0004`–`0006` migrations applied** in target DB; **`db:generate`** run for deploys.
- [ ] **`ASSISTANT_PROMPT_EXPERIMENTS_ENABLED`** is not accidentally `false` in prod.
- [ ] **Org** for the test identified; **pin cleared** if you want staged experiment to apply.
- [ ] **`experimentTemplateId`** and **`rolloutPercent`** (10–20) set; **`experimentKey`** set for audit trail.
- [ ] **Smoke test:** one assistant message; governance log shows expected **`assistantPromptTemplateSource`**.
- [ ] **Reporting path verified:** `GET .../rollout/report?days=7&orgId=<id>` returns 200 and **`byPromptSelection`** structure (may be sparse on day one).
- [ ] **Rollback owner** knows: disable experiment or global flag (§4).

---

## 8. Risks / blockers

| Risk | Notes |
| --- | --- |
| **Low traffic org** | May not reach statistical confidence in 7 days — extend window or accept “collect more data.” |
| **`db:push` vs migrate** | Teams using only `db:push` may have schema drift vs migration history — align on **`migrate deploy`** for prod. |
| **Tier string typos** | `cohortTiers` must match org subscription tier labels. |

---

## 9. Recommended next action (outside Cursor)

1. Apply **`0006`** in the target environment (`§2`).
2. Configure **one** org experiment (`§3`).
3. Let it run **7–14 days** with normal usage.
4. Collect **`byPromptSelection`** via **`GET /api/assistant/rollout/report?orgId=...`** (`§5`).
5. Update **`docs/SkyLara_Assistant_Experiment_Decision_Phase_28.md`** and execute the Phase 28 decision rubric.

**Rule:** **Measure mode** — do not start Phase 29 (expand / pin / revert) until the decision memo reflects real metrics.
