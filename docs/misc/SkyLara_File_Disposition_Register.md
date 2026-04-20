# SkyLara File Disposition Register

**Status:** **Phase 2 expanded** — duplicate doc inventory completed; **no files deleted**.  
**Rule:** No deletion without **proof** column + QA sign-off (`app/CLAUDE.md`).  
**Classifications:** `keep` | `keep for migration` | `merge later` | `archive candidate` | `delete candidate only after proof`

---

## 1. Engineering / agent entry points

| Filepath | Status | Classification | Reason | Replacement | Proof notes |
|----------|--------|----------------|--------|--------------|-------------|
| `app/CLAUDE.md` | Active | **keep** | Canonical **CLAUDE_FINAL** (H1) | — | Primary law for `/app` work |
| `CLAUDE.md` (repo root) | Active | **merge later** | Overlaps `app/CLAUDE.md` | Add short pointer block to `app/CLAUDE.md` | Avoid contradictory edits |
| `.cursor/rules/skylara-project-context.mdc` | Active | **keep** | Cursor always-on context | — | — |

---

## 2. Documentation: canonical vs duplicate (43 shared basenames)

For each row, **`docs/<file>`** is **canonical** for product/architecture. **`app/docs/<file>`** is **keep for migration** (secondary copy) until merged or proven identical.

**Rule:** Edits go to **`docs/`** first; sync to `app/docs/` only if dual-tree maintenance is still required.

| Basename | Canonical path | `app/docs/` copy | Classification | Action |
|----------|----------------|------------------|----------------|--------|
| `00_Master_Index.md` | `docs/00_Master_Index.md` | `app/docs/00_Master_Index.md` | merge later | Diff before releases; eventual single source |
| `01_Product_Definition.md` | `docs/` | `app/docs/` | merge later | Same |
| `02_UX_Design_System.md` | `docs/` | `app/docs/` | merge later | Same |
| `03_DMS_System_Design.md` | `docs/` | `app/docs/` | merge later | Same |
| `04_Platform_Blueprint.md` | `docs/` | `app/docs/` | merge later | Same |
| `05_Production_Blueprint.md` | `docs/` | `app/docs/` | merge later | Same |
| `06_System_Architecture.md` | `docs/` | `app/docs/` | merge later | Same |
| `07_Schema_Reference.md` | `docs/` | `app/docs/` | merge later | Same |
| `08_Operational_System.md` | `docs/` | `app/docs/` | merge later | Same |
| `09_Systems_Design.md` | `docs/` | `app/docs/` | merge later | Same |
| `10_Platform_Strategy.md` | `docs/` | `app/docs/` | merge later | Same |
| `11_Infrastructure.md` | `docs/` | `app/docs/` | merge later | Same |
| `12_Reporting_Intelligence.md` | `docs/` | `app/docs/` | merge later | Same |
| `13_Advanced_Operations.md` | `docs/` | `app/docs/` | merge later | Same |
| `14_Aviation_Equipment_Events.md` | `docs/` | `app/docs/` | merge later | Same |
| `15_Compliance_Operations.md` | `docs/` | `app/docs/` | merge later | Same |
| `16_Engineering_Foundation.md` | `docs/` | `app/docs/` | merge later | Same |
| `17_Production_Scale.md` | `docs/` | `app/docs/` | merge later | Same |
| `18_Responsive_Design_Standard.md` | `docs/` | `app/docs/` | merge later | Same |
| `98_Document_Cleanup_Decisions.md` | `docs/` | `app/docs/` | merge later | Same |
| `99_Claude_Runbook.md` | `docs/` | `app/docs/` | merge later | Same |
| `Building_SkyLara_AI_Agents_Master_Implementation.md` | `docs/` | `app/docs/` | merge later | Same |
| `Mobile_Design_System_Figma.md` | `docs/` | `app/docs/` | merge later | Same |
| `Mobile_Gap_Analysis.md` | `docs/` | `app/docs/` | merge later | Same |
| `Mobile_Implementation_Plan.md` | `docs/` | `app/docs/` | merge later | Same |
| `Mobile_UI_Match_Figma.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Careers_Recruitment_Module_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Competitive_Audit_Complete.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Compiled_Modern_Implementation_Gap_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Expert_Feedback_Integrated_Implementation_Update.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Final_Implementation_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Functional_Workflows.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Integrated_Food_and_Beverage_Module_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Learning_Subscriptions_Module_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Marketing_Engagement_Module_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Mobile_Implementation.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Mobile_Master_Build_Process.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_ProductionSystems_v1.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Property_Rentals_Accommodation_Marketplace_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Public_Web_Portal_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Rig_Maintenance_Complete_Master_File.md` | `docs/` | `app/docs/` | merge later | Same |
| `SkyLara_Safety_Module_Master_Spec.md` | `docs/` | `app/docs/` | merge later | Same |
| `Skydive_Dropzone_System_Features.md` | `docs/` | `app/docs/` | merge later | Same |

**Archive candidate:** `app/docs` copy of any row above — **only after** `shasum` match or reviewed merge + no tooling references `app/docs` path.

---

## 3. Documentation: only in `docs/` (9 files)

| Filepath | Classification | Reason |
|----------|----------------|--------|
| `docs/SkyLara_Codebase_Audit.md` | **keep** | Phase 0 audit |
| `docs/SkyLara_Final_Architecture_Decision_Document.md` | **keep** | AD v1.0 |
| `docs/SkyLara_Migration_Map.md` | **keep** | Phase 2 map |
| `docs/SkyLara_Implementation_Phases.md` | **keep** | Phase tracker |
| `docs/SkyLara_Module_Tech_Decisions.md` | **keep** | Module table |
| `docs/SkyLara_PCI_and_Security_Boundaries.md` | **keep** | PCI |
| `docs/SkyLara_File_Disposition_Register.md` | **keep** | This file |
| `docs/SkyLara_Developer_Environment.md` | **keep** | Phase 3 — local env reference |
| `docs/SkyLara_Access_and_Onboarding.md` | **keep** | Phase 4 — auth parity + audit QA |
| `docs/SkyLara_Phase5_Core_Surfaces.md` | **keep** | Phase 5 — logbook + core surfaces |
| `app/apps/web/.env.example` | **keep** | Web public env template (no secrets) |
| `docs/SkyLara_Demo_Data_Import_Export_Master_Spec.md` | **keep** | Not duplicated under `app/docs/` |
| `docs/SkyLara_Global_Platform_Control_Hospitality_Reputation_Master_Spec.md` | **keep** | Not duplicated under `app/docs/` |

---

## 4. Documentation: only in `app/docs/` (16 files — onboarding UX)

| Filepath | Classification | Reason |
|----------|----------------|--------|
| `app/docs/00_Master_Index_PUBLIC_WEB_UPDATED.md` | **keep** | Public web index variant; **merge later** vs `docs/00_Master_Index.md` if redundant |
| `app/docs/01_Body_Entry.md` … `app/docs/15_Main-6_OrganizerOpsProfile.md` | **keep** | Onboarding/body flow specs — **not** duplicates of numbered core docs |

**Optional future:** Move to `docs/onboarding/` (additive); **do not delete** `app/docs` paths until imports updated.

---

## 5. Application code (unchanged classifications)

| Glob | Classification | Notes |
|------|----------------|-------|
| `app/apps/api/src/routes/*.ts` | **keep** | No renames without migration map |
| `app/apps/web/src/app/**/page.tsx` | **keep** | Mock fallbacks — see audit |
| `app/apps/mobile/src/**/*.{ts,tsx}` | **keep** | Parity via migration map §7 |
| `app/prisma/schema.prisma` | **keep** | Additive migrations |

---

## 6. Known high-risk UI surfaces (not delete)

| File | Classification | Notes |
|------|----------------|-------|
| `app/apps/web/.../dashboard/roles/page.tsx` | **keep** | Mock fallback when API fails — refine, don’t delete |
| `app/apps/web/.../dashboard/ai/assistant/page.tsx` | **merge later** | Dev mock path — gate with flag/env |

---

## 7. Cleanup strategy

1. `rg` / IDE references before any delete.  
2. Classify in this register.  
3. Archive under `docs/_archive/` or git tag — **never silent delete**.  
4. Delete only with proof column + QA.

---

## Version

| Date | Change |
|------|--------|
| 2026-04-12 | Phase 0 initial |
| **2026-04-12** | **Phase 2** — 43 duplicate basenames, 9 + 16 unique lists |
