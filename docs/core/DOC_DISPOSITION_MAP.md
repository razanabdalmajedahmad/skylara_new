# SkyLara — Doc Disposition Map

> **Status:** LIVE · classification layer for the architecture / implementation / infra / audit / policy / meteo / mobile doc set.
> **Verified:** 2026-04-17 against the `docs/` folder.
> Updated 2026-04-17 (archive pass): files marked "moved → `docs/archive/...`" have been physically relocated.

---

## 1. Purpose

One place that tells a reader (human or agent) which docs to trust, which describe future state, which are historical, and which duplicate each other.

The repo — not any doc — remains the ultimate source of truth (per `CLAUDE.md`). This file sits on top of the doc set and sorts it into primary references vs supporting vs stale.

Out-of-scope for this map: pure product definition, UX flows, marketplace feature specs (venue ads, F&B, rentals, careers, learning, marketing, reputation, social booking, public web portal). Those are feature specs, not architecture truth.

## 2. Classification rules

Only these six statuses are used:

| Status | Meaning |
|---|---|
| **CURRENT_STATE** | Describes what the system actually is today. One file only: `ARCHITECTURE_CURRENT_STATE.md`. |
| **ACTIVE** | Still useful as a primary reference for its narrow scope, aligns with the repo. |
| **TARGET_STATE** | Aspirational or V2. Kept for roadmap context; must never be read as current. |
| **SUPPORTING** | Module or domain spec that supports a primary doc. Worth keeping, not primary on its own. |
| **SUPERSEDED** | Replaced by a newer doc or by shipped code. Retain for history only; banner required. |
| **ARCHIVE** | Historical artifact (old audits, old prompt/update blocks). Retain; physically moved to `docs/archive/` in the 2026-04-17 archive pass. |

A doc lands in at most one status per this pass.

## 3. Core docs that must stay primary

The minimal set. If this list grows much beyond ~6 entries, the cleanup has drifted.

| File | Role | Status |
|---|---|---|
| [`ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md) | Current-state source of truth across all layers. | **CURRENT_STATE** |
| [`CLAUDE.md`](../CLAUDE.md) (repo root) | Agent operating rules. Sole authoritative Claude file. | **ACTIVE** |
| [`CANONICAL_IMPLEMENTATION_TRUTH_V2.md`](./CANONICAL_IMPLEMENTATION_TRUTH_V2.md) | Canonical implementation truth per module; companion to `ARCHITECTURE_CURRENT_STATE.md`. | **ACTIVE** |
| [`SkyLara_Final_Architecture_Decision_Document.md`](./SkyLara_Final_Architecture_Decision_Document.md) | V1 decision record. One stale section (CI) already bannered. | **ACTIVE** |
| [`SkyLara_Module_Tech_Decisions.md`](./SkyLara_Module_Tech_Decisions.md) | Per-module technology decisions. | **ACTIVE** |
| [`DOC_DISPOSITION_MAP.md`](./DOC_DISPOSITION_MAP.md) (this file) | Classification layer. | **ACTIVE** |
| [`DOC_STATUS_BANNER_GUIDE.md`](./DOC_STATUS_BANNER_GUIDE.md) | Banner convention (the "how"; this file is the "what"). | **ACTIVE** |

`CANONICAL_TRUTH.md` is retained as v1 of `CANONICAL_IMPLEMENTATION_TRUTH_V2.md`; physically moved to `docs/archive/CANONICAL_TRUTH.md` in the 2026-04-17 archive pass.

**Note on `docs/CLAUDE.md`:** absent by design. The repo-root `CLAUDE.md` is the only authoritative Claude file. If a `docs/CLAUDE.md` is restored, it must be a pointer stub only.

## 4. File-by-file disposition table

Grouped by category. Banners noted in the Action column apply only when not already present.

### 4.1 Architecture core

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `ARCHITECTURE_CURRENT_STATE.md` | architecture | CURRENT_STATE | Single current-state source of truth. | keep as primary |
| `ARCHITECTURE.md` | architecture | ACTIVE | One-line redirect to the canonical file. Preserves inbound links. | keep as supporting |
| `SkyLara_Final_Architecture_Decision_Document.md` | architecture | ACTIVE | V1 decision record; banner already notes CI section is stale. | keep as primary |
| `SkyLara_Module_Tech_Decisions.md` | architecture | ACTIVE | Per-module decisions still match the code. | keep as primary |
| `06_System_Architecture.md` | architecture | TARGET_STATE | Grand aspirational system-architecture doc (event backbone, read replicas, search tier). Banner already in place. | keep as supporting |
| `SkyLara_Architecture_Deep_Audit.md` | architecture/audit | SUPERSEDED | Banner in place. Claims "no queue system"; contradicted by live BullMQ worker. | **moved → `archive/architecture-historical/`** |
| `SkyLara_Architecture_Recommendations.md` | architecture | SUPERSEDED | Banner in place. Most recommendations now implemented. | **moved → `archive/architecture-historical/`** |
| `SkyLara_Architecture_Action_Plan.md` | architecture | SUPERSEDED | Banner in place. Several NOW-items shipped. | **moved → `archive/architecture-historical/`** |
| `SkyLara_AI_Architecture_Gap_Review.md` | architecture (AI) | ACTIVE (scoped) | AI-layer scope only. Banner in place. | keep as supporting |

### 4.2 Implementation truth / blueprints

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `CANONICAL_IMPLEMENTATION_TRUTH_V2.md` | truth | ACTIVE | Companion to `ARCHITECTURE_CURRENT_STATE.md` for per-module truth. | keep as primary |
| `CANONICAL_TRUTH.md` | truth | SUPERSEDED | Replaced by V2. | **moved → `archive/CANONICAL_TRUTH.md`** |
| `SkyLara_Final_Implementation_Spec.md` | implementation | ACTIVE | High-level implementation spec; still referenced. | keep as supporting |
| `SkyLara_Implementation_Phases.md` | implementation | SUPPORTING | Phase timeline; may drift over time. | keep as supporting |
| `SkyLara_Implementation_Truth_Map.md` | implementation | SUPPORTING | Cross-module implementation map. | keep as supporting |
| `SkyLara_Compiled_Modern_Implementation_Gap_Spec.md` | implementation | SUPPORTING | Compiled gap spec. Verify alignment with current-state before relying on any specific claim. | keep as supporting |
| `SkyLara_Phase5_Core_Surfaces.md` | implementation | SUPPORTING | Phase-5 surface list; now mostly shipped. | keep as supporting |
| `SkyLara_Phase6_Operational_Surfaces.md` | implementation | SUPPORTING | Phase-6 surface list. | keep as supporting |
| `SkyLara_Expert_Feedback_Integrated_Implementation_Update.md` | implementation | SUPPORTING | Integrated feedback items; check for items already shipped. | keep as supporting |
| `05_Production_Blueprint.md` | implementation | SUPPORTING | Production blueprint; part of numbered doc series. | keep as supporting |
| `04_Platform_Blueprint.md` | implementation | SUPPORTING | Platform blueprint. | keep as supporting |
| `SkyLara_ProductionSystems_v1.md` | implementation | SUPPORTING | Production systems snapshot. | keep as supporting |
| `SkyLara_Brainstorming_Prioritized_Backlog.md` | implementation | SUPPORTING | Backlog; treat as living roadmap, not truth. | keep as supporting |
| `SkyLara_Next_Best_Slice_Recommendation.md` | implementation | SUPPORTING | Planning guide; not authoritative. | keep as supporting |
| `SkyLara_Operational_Readiness_Execution_Plan.md` | implementation | SUPPORTING | Readiness plan; check against current-state. | keep as supporting |
| `SkyLara_Next_Gen_Module_Translation.md` | implementation | TARGET_STATE | Future module translation plan. | keep as supporting |
| `SkyLara_Workflows_DB_API_Expansion_Map.md` | implementation | SUPPORTING | Cross-cutting API/DB expansion map. | keep as supporting |

### 4.3 Infrastructure / DevOps / security

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `11_Infrastructure.md` | infra | SUPPORTING | Numbered infra doc; verify vs current-state. | keep as supporting |
| `16_Engineering_Foundation.md` | infra | SUPPORTING | Engineering foundation; verify vs current-state. | keep as supporting |
| `17_Production_Scale.md` | infra | TARGET_STATE | Scale plans incl. future Flutter token targets. Explicitly target. | keep as supporting |
| `SkyLara_DevOps_and_Platform_Recommendations.md` | infra | SUPPORTING | DevOps recs; check for items already implemented. | keep as supporting |
| `SkyLara_PCI_and_Security_Boundaries.md` | security | ACTIVE | PCI boundary doc; aligns with repo (Stripe-only, no card storage). | keep as primary |
| `SkyLara_Secrets_Rotation_Runbook.md` | security | ACTIVE | Runbook; narrow scope, operational. | keep as supporting |
| `SkyLara_Developer_Environment.md` | infra | ACTIVE | Dev env setup. | keep as supporting |
| `DEPLOYMENT.md` | infra | ACTIVE | Deployment doc — verify against `.github/workflows/ci.yml` + Dockerfile. | keep as primary |
| `RUNBOOK.md` | infra | ACTIVE | Operational runbook. | keep as primary |
| `API.md` | infra | SUPPORTING | API overview; verify vs current routes. | keep as supporting |
| `INTEGRATIONS.md` | infra | SUPPORTING | Integrations overview. | keep as supporting |
| `README.md` | infra | ACTIVE | Repo docs landing. | keep as primary |
| `observability/` (dir) | infra | SUPPORTING | Alert + observability specs. | keep as supporting |

### 4.4 Audits / QA / migrations

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `QA_AUDIT_REPORT_2026-04-17.md` | audit | ACTIVE | Most recent QA audit; referenced by this map. | keep as primary |
| `QA_Checklist_Per_Screen.md` | audit | SUPPORTING | Per-screen QA checklist; living. | keep as supporting |
| `SkyLara_Codebase_Audit.md` | audit | ACTIVE | Codebase audit; may need a refresh pass but still useful. | keep as supporting |
| `PHASE_0_AUDIT_REPORT.md` | audit | ARCHIVE | Phase-0 completed. | **moved → `archive/historical-audits/`** |
| `PHASE_1_COMPLETION_REPORT.md` | audit | ARCHIVE | Phase-1 completed. | **moved → `archive/historical-audits/`** |
| `PHASE1_AUDIT.md` | audit | ARCHIVE | Phase-1 audit; superseded by completion report + newer QA. | **moved → `archive/historical-audits/`** |
| `PHASE1_CANONICAL_AUDIT_V3.md` | audit | ARCHIVE | Phase-1 canonical audit, V3. Historical. | **moved → `archive/historical-audits/`** |
| `PHASE1_PILOT_AUDIT.md` | audit | ARCHIVE | Pilot audit, completed. | **moved → `archive/historical-audits/`** |
| `SkyLara_Migration_Map.md` | migration | ACTIVE | Living migration map. Keep current. | keep as primary |
| `SkyLara_File_Disposition_Register.md` | migration | SUPERSEDED | Older file-disposition register. Overlaps with **this doc**. Decide one canonical: keep `DOC_DISPOSITION_MAP.md`, banner the Register. | add superseded banner → merge into another doc |
| `98_Document_Cleanup_Decisions.md` | migration | SUPPORTING | Historical cleanup decisions; keep as reference. | keep as supporting |
| `SkyLara_Demo_Readiness_Checklist.md` | audit | SUPPORTING | Demo readiness. | keep as supporting |
| `SkyLara_RC1_Go_Live_Checklist.md` | audit | SUPPORTING | RC1 go-live. | keep as supporting |
| `SkyLara_Demo_Release_Candidate_Plan.md` | audit | SUPPORTING | Release candidate plan. | keep as supporting |
| `0023_userprofile_sex_height_backfill.md` | migration | SUPPORTING | Specific backfill doc. | keep as supporting |

### 4.5 CLAUDE / prompt / update blocks

Per `CLAUDE.md` §2: *"Prompt docs are not primary truth."* All of these are operational aids, not architecture truth.

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `CLAUDE.md` (repo root) | claude-ops | ACTIVE | Sole authoritative Claude file. | keep as primary |
| `docs/CLAUDE.md` | claude-ops | *absent by design* | Intentionally not restored; root `CLAUDE.md` is the only authority. If ever restored it must be a pointer stub. | do not restore as second source |
| `CLAUDE_master_ultra_strengthened.md` | claude-ops | SUPERSEDED | Earlier iteration of CLAUDE.md. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_Unified_Digital_Infrastructure_Update_Block.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_Owner_Manifest_Update_Block.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_Identity_Onboarding_Update_Block.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_updated_for_geo_weather.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_with_AI_Adoption.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_AI_Adoption_Update_Block.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |
| `CLAUDE_SMS_SECTION.md` | claude-ops | ARCHIVE | Section-specific instructions; roll into main CLAUDE.md if still needed. | **moved → `archive/prompt-artifacts/`** |
| `Final_Claude_Prompt_SkyLara_Safety_SMS_Module.md` | claude-ops | ARCHIVE | Historical prompt, module shipped. | **moved → `archive/prompt-artifacts/`** |
| `Final_Claude_Prompt_SkyLara_Policies_Terms_Module.md` | claude-ops | ARCHIVE | Historical prompt, module shipped. | **moved → `archive/prompt-artifacts/`** |
| `SkyLara_Cursor_Agent_Routine_Skill.md` | claude-ops | ARCHIVE | Cursor-specific prompt file. | **moved → `archive/prompt-artifacts/`** |
| `SkyLara_Cursor_Task_Prompt_Template.md` | claude-ops | ARCHIVE | Cursor-specific template. | **moved → `archive/prompt-artifacts/`** |
| `99_Claude_Runbook.md` | claude-ops | SUPPORTING | Claude runbook; verify against current `CLAUDE.md`, merge if duplicated. | keep as supporting |
| `SkyLara_Geo_Weather_Claude_Update_Block.md` | claude-ops | ARCHIVE | Past update block. | **moved → `archive/prompt-artifacts/`** |

### 4.6 Meteo / weather module specs

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_Automated_Meteorological_Manifest_Framework_Master_Spec.md` | meteo | ACTIVE | Master spec for the meteo-manifest framework. Still referenced. | keep as primary |
| `SkyTribe_Weather_Backend_API_Spec.md` | meteo | ACTIVE | Backend API spec. | keep as supporting |
| `SkyTribe_Weather_Operational_Control_Spec.md` | meteo | ACTIVE | Operational-control spec. | keep as supporting |
| `SkyTribe_Weather_Dashboard_Spec.md` | meteo | ACTIVE | Dashboard spec. | keep as supporting |
| `SkyTribe_Weather_Mobile_Spec.md` | meteo | ACTIVE | Mobile spec. | keep as supporting |
| `SkyTribe_Weather_Feature_Review.md` | meteo | SUPPORTING | Feature review. | keep as supporting |
| `SkyTribe_Weather_Implementation_Plan.md` | meteo | SUPPORTING | Implementation plan; largely shipped. | keep as supporting |
| `SkyTribe_Weather_System_Audit.md` | meteo | SUPPORTING | System audit. | keep as supporting |
| `SkyLara_DZ_Day_Planning_Weather_Product_Map.md` | meteo | SUPPORTING | DZ-day-planning map. | keep as supporting |
| `SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md` | meteo / manifest | ACTIVE | Live manifest + aircraft weight workflow. | keep as supporting |
| `SkyLara_Jump_Run_Movement_Canopy_Workflow_Spec.md` | meteo | SUPPORTING | Jump-run workflow spec. | keep as supporting |
| `SkyTribe_Jump_Run_Drift_Landing_Map_Spec.md` | meteo | SUPPORTING | Drift + landing-map spec. | keep as supporting |
| `SkyLara_Video_Extracted_Weather_Features.md` | meteo | SUPPORTING | Feature list extracted from video review. | keep as supporting |

### 4.7 Policy / safety / legal templates

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_Policies_Terms_Module_Final.md` | policy | ACTIVE | Master spec for the policies module; referenced in repo-root `CLAUDE.md`. | keep as primary |
| `SkyLara_Safety_Reporting_SMS_Design.md` | safety | ACTIVE | Design doc for the SMS module (build frozen pending counsel). | keep as supporting |
| `SkyLara_Safety_SMS_Module_Final.md` | safety | ACTIVE | Safety SMS module final spec. | keep as supporting |
| `SkyLara_Safety_Module_Master_Spec.md` | safety | SUPPORTING | Older safety module master spec; verify vs `Safety_SMS_Module_Final`. | keep as supporting |
| `SkyLara_Safety_SMS_Notice_Text.md` | safety | SUPPORTING | Safety-notice copy draft. | keep as supporting |
| `SkyLara_DZ_Manager_Rules_Manifest_Fatigue_Config.md` | policy | ACTIVE | Manifest / fatigue config spec; maps to `OperationalRule` + meteo. | keep as supporting |
| `skylara-platform-terms.md` | legal | SUPPORTING | Platform terms draft; DRAFT-only pending counsel. | keep as supporting |
| `skylara-privacy-policy.md` | legal | SUPPORTING | Privacy policy draft; DRAFT-only pending counsel. | keep as supporting |
| `dropzone-terms-template.md` | legal | SUPPORTING | DZ terms template. | keep as supporting |
| `dropzone-safety-template.md` | legal | SUPPORTING | DZ safety template. | keep as supporting |
| `dropzone-medical-template.md` | legal | SUPPORTING | DZ medical template. | keep as supporting |
| `dropzone-equipment-template.md` | legal | SUPPORTING | DZ equipment template. | keep as supporting |
| `dropzone-downsizing-template.md` | legal | SUPPORTING | DZ downsizing template. | keep as supporting |
| `dropzone-manifest-template.md` | legal | SUPPORTING | DZ manifest template. | keep as supporting |
| `legal/` (dir) | legal | SUPPORTING | Legal content source-of-truth folder per repo-root `CLAUDE.md`. | keep as supporting |

### 4.8 Equipment

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_Equipment_Module_Blueprint.md` | equipment | ACTIVE | Equipment module blueprint; still referenced. | keep as supporting |
| `SkyLara_Rig_Maintenance_Complete_Master_File.md` | equipment | ACTIVE | Rig maintenance master. | keep as supporting |
| `equipment-staging-validation.md` | equipment | SUPPORTING | Staging validation doc. | keep as supporting |
| `equipment-staging-observer-log.md` | equipment | SUPPORTING | Observer log. | keep as supporting |

### 4.9 Identity / onboarding

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_Identity_Auth_Onboarding_Master_Spec.md` | identity | ACTIVE | Master spec. | keep as supporting |
| `SkyLara_Identity_Auth_Onboarding_Implementation_Plan.md` | identity | SUPPORTING | Implementation plan; verify shipped items. | keep as supporting |
| `SkyLara_Identity_Auth_Onboarding_Doc_Update_Map.md` | identity | SUPPORTING | Doc-update map. | keep as supporting |
| `SkyLara_Access_and_Onboarding.md` | identity | SUPPORTING | Access + onboarding overview. | keep as supporting |

### 4.10 Mobile

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_Mobile_Master_Build_Process.md` | mobile | SUPPORTING | Master build process. | keep as supporting |
| `SkyLara_Mobile_Implementation.md` | mobile | SUPPORTING | Implementation overview; verify vs current-state. | keep as supporting |
| `SkyLara_Mobile_Onboarding_CheckIn_Gear_UX_Master_Spec.md` | mobile | SUPPORTING | Master UX spec. | keep as supporting |
| `Mobile_Gap_Analysis.md` | mobile | ACTIVE | Gap analysis — aligns with `ARCHITECTURE_CURRENT_STATE.md` §9 "Current-state mobile truth". | keep as primary |
| `Mobile_Implementation_Plan.md` | mobile | SUPPORTING | Implementation plan. | keep as supporting |
| `Mobile_UI_Match_Figma.md` | mobile | SUPPORTING | UI/Figma mapping. | keep as supporting |
| `Mobile_Design_System_Figma.md` | mobile | SUPPORTING | Design system. | keep as supporting |

### 4.11 AI

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_AI_Adoption_Strategy_Master_Spec.md` | ai | ACTIVE | AI adoption strategy. | keep as primary |
| `SkyLara_AI_Infrastructure_Audit.md` | ai | ACTIVE | AI infra audit. | keep as supporting |
| `SkyLara_AI_Infrastructure_V1_V2_Plan.md` | ai | ACTIVE | V1 vs V2 plan; preserves the advisory-AI boundary. | keep as supporting |
| `Building_SkyLara_AI_Agents_Master_Implementation.md` | ai | SUPPORTING | Agent build implementation notes. | keep as supporting |
| `SkyLara_Assistant_Experiment_Decision_Phase_28.md` | ai | SUPPORTING | Experiment decision log. | keep as supporting |
| `SkyLara_Assistant_Experiment_Runbook.md` | ai | SUPPORTING | Experiment runbook. | keep as supporting |

### 4.12 Schema / API technical reference

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `07_Schema_Reference.md` | schema | SUPPORTING | Schema reference; verify vs current Prisma schema. | keep as supporting |
| `08_Operational_System.md` | systems | SUPPORTING | Operational system doc. | keep as supporting |
| `09_Systems_Design.md` | systems | SUPPORTING | Systems design. | keep as supporting |
| `03_DMS_System_Design.md` | systems | SUPPORTING | DMS system design. | keep as supporting |

### 4.13 Indexes

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `00_Master_Index.md` | index | ACTIVE | Master index — keep in sync with this map. | keep as primary |
| `00_Master_Index_PUBLIC_WEB_UPDATED.md` | index | SUPERSEDED | Narrowly-scoped update to the master index. Roll its changes into `00_Master_Index.md`. | merge into another doc |

### 4.14 Competitive / misc

| File | Category | Recommended status | Reason | Suggested action |
|---|---|---|---|---|
| `SkyLara_Competitive_Audit_Complete.md` | competitive | SUPPORTING | Competitive audit; mentions Flutter in a competitor context. Label non-truth. | keep as supporting |

## 5. Suggested action values (enum)

- **keep as primary** — referenced directly; top of doc-set hierarchy.
- **keep as supporting** — retained as reference, not primary.
- **add superseded banner** — banner at top pointing to canonical replacement.
- **moved → `archive/...`** — physically relocated to `docs/archive/` in the 2026-04-17 archive pass.
- **merge into another doc** — content absorbed into the canonical doc.
- **rename for clarity** — file name misleading vs content.

## 6. Special conflicts to call out

- **Two canonical-truth files.** `CANONICAL_IMPLEMENTATION_TRUTH_V2.md` is current; `CANONICAL_TRUTH.md` is the older v1 and has been moved to `archive/CANONICAL_TRUTH.md`.
- **CLAUDE.md authority.** Repo-root `CLAUDE.md` is the only authoritative Claude file. `docs/CLAUDE.md` is intentionally absent. Historical prompts and update-block files have been moved under `archive/prompt-artifacts/`.
- **Two disposition registers.** `SkyLara_File_Disposition_Register.md` exists and is older. `DOC_DISPOSITION_MAP.md` (this file) is newer and architecture/implementation-focused. The former is bannered SUPERSEDED; left in place for now pending a merge pass.
- **Two master indexes.** `00_Master_Index.md` is primary; `00_Master_Index_PUBLIC_WEB_UPDATED.md` is a narrower update. Merge and retire the second in a future pass.
- **Architecture doc proliferation.** `06_System_Architecture.md` (TARGET_STATE), `SkyLara_Final_Architecture_Decision_Document.md` (ACTIVE V1), the three superseded architecture docs moved to `archive/architecture-historical/`, plus `SkyLara_AI_Architecture_Gap_Review.md` (scoped). `ARCHITECTURE_CURRENT_STATE.md` is the single current-state doc.
- **Target-state mentions of Supabase / PowerSync / Flutter / Appsmith.** These appear only in target-state or competitive docs (`17_Production_Scale.md`, `SkyLara_Competitive_Audit_Complete.md`, `06_System_Architecture.md`). Any reader should treat them as target/comparison, not as SkyLara's stack.

## 7. Final recommendation

**Minimal clean primary doc set** after classification:

1. `README.md` (repo-root docs landing)
2. `CLAUDE.md` (repo root) — agent operating rules (**only authoritative Claude file**)
3. `00_Master_Index.md` — master index of all docs
4. `ARCHITECTURE_CURRENT_STATE.md` — current-state source of truth
5. `ARCHITECTURE.md` — pointer stub redirecting readers to the canonical file
6. `CANONICAL_IMPLEMENTATION_TRUTH_V2.md` — per-module implementation truth
7. `SkyLara_Final_Architecture_Decision_Document.md` — V1 decision record
8. `SkyLara_Module_Tech_Decisions.md` — per-module tech decisions
9. `DOC_DISPOSITION_MAP.md` (this file) — classification layer
10. `DOC_STATUS_BANNER_GUIDE.md` — banner convention
11. `SkyLara_Migration_Map.md` — living migration state
12. `SkyLara_PCI_and_Security_Boundaries.md` — PCI posture
13. `DEPLOYMENT.md`, `RUNBOOK.md`, `API.md`, `INTEGRATIONS.md` — operational refs
14. `QA_AUDIT_REPORT_2026-04-17.md` — latest QA audit
15. One master spec per live module (policies, safety SMS, meteo-manifest framework, identity/auth, equipment, mobile, AI adoption)

**Directory tree after the 2026-04-17 archive pass:**
```
docs/
├── ARCHITECTURE_CURRENT_STATE.md        # primary
├── ARCHITECTURE.md                      # redirect stub
├── DOC_DISPOSITION_MAP.md               # primary
├── DOC_STATUS_BANNER_GUIDE.md           # primary
├── 00_Master_Index.md                   # primary
├── CANONICAL_IMPLEMENTATION_TRUTH_V2.md  # primary
├── SkyLara_Final_Architecture_Decision_Document.md  # primary
├── SkyLara_Module_Tech_Decisions.md      # primary
├── SkyLara_Migration_Map.md              # primary
├── SkyLara_PCI_and_Security_Boundaries.md # primary
├── DEPLOYMENT.md, RUNBOOK.md, API.md, INTEGRATIONS.md
├── QA_AUDIT_REPORT_2026-04-17.md
├── [module master specs]                 # supporting
├── legal/                                # supporting
├── observability/                        # supporting
├── backfills/                            # supporting
└── archive/
    ├── ARCHIVE_MOVE_REPORT.md            # physical-move log
    ├── CANONICAL_TRUTH.md                # v1
    ├── architecture-historical/
    │   ├── SkyLara_Architecture_Deep_Audit.md
    │   ├── SkyLara_Architecture_Recommendations.md
    │   └── SkyLara_Architecture_Action_Plan.md
    ├── historical-audits/
    │   ├── PHASE_0_AUDIT_REPORT.md
    │   ├── PHASE_1_COMPLETION_REPORT.md
    │   ├── PHASE1_AUDIT.md
    │   ├── PHASE1_CANONICAL_AUDIT_V3.md
    │   └── PHASE1_PILOT_AUDIT.md
    └── prompt-artifacts/
        ├── CLAUDE_master_ultra_strengthened.md
        ├── CLAUDE_Unified_Digital_Infrastructure_Update_Block.md
        ├── CLAUDE_Owner_Manifest_Update_Block.md
        ├── CLAUDE_Identity_Onboarding_Update_Block.md
        ├── CLAUDE_updated_for_geo_weather.md
        ├── CLAUDE_with_AI_Adoption.md
        ├── CLAUDE_AI_Adoption_Update_Block.md
        ├── CLAUDE_SMS_SECTION.md
        ├── Final_Claude_Prompt_SkyLara_Safety_SMS_Module.md
        ├── Final_Claude_Prompt_SkyLara_Policies_Terms_Module.md
        ├── SkyLara_Cursor_Agent_Routine_Skill.md
        ├── SkyLara_Cursor_Task_Prompt_Template.md
        └── SkyLara_Geo_Weather_Claude_Update_Block.md
```

---

**This file is a classification layer, not a decision record.** The 2026-04-17 archive pass has been executed against the moves marked in §4. Further moves (e.g. `SkyLara_File_Disposition_Register.md`, `00_Master_Index_PUBLIC_WEB_UPDATED.md`) are flagged "merge" rather than "archive" and remain in place.
