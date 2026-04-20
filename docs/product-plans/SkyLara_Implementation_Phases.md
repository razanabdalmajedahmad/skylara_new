# SkyLara Implementation Phases

**Status:** Phases 0–5 complete. **Phase 6** has an **operational dashboard checkpoint** (bookings, EOD, courses); broader Phase 6 scope continues. Phases 7–8 track execution; update this file as each phase completes.  
**Source alignment:** Phases mirror `app/CLAUDE.md` (CLAUDE_FINAL) Phase 0–8 definitions.

---

## AI infrastructure roadmap (documentation — 2026-04-12)

**Reference:** `SkyLara_AI_Infrastructure_V1_V2_Plan.md`, `SkyLara_AI_Infrastructure_Audit.md`.  
**Rule:** This section **does not** change Phase 0–8 completion status; it **adds** cross-cutting AI work as **documentation-first**, with implementation slices scheduled **after** architecture lock-in.

| Horizon | Scope (documentation) | Relationship to numbered phases |
| --- | --- | --- |
| **Phase 1 (AI — first implementation slice)** | LLM provider boundary / wrapper; context assembly; optional Redis cache flag; weather facts → AI context — **pick one slice** per sprint | Fits **Phase 6–7** execution window; does not replace core ops scope |
| **Phase 2 (AI — scale)** | Redis required for LLM dedupe/session; token budgets; mobile assistant parity | Aligns with **Phase 7** hardening + ongoing **Phase 6** mobile parity |
| **Later (V2)** | Optional extracted AI worker; ML forecast; policy engine product | Per **`SkyLara_Final_Architecture_Decision_Document.md`** V2 table |

**API lint policy:** Do **not** block on ~186 API ESLint warnings **globally**; fix warnings only in files touched during each implementation phase; dedicated cleanup pass **later** (Phase 7 or separate hardening).

---

## Phase 0 — Full audit ✅

**Scope:** Read `app/CLAUDE.md` and `docs/00_Master_Index.md`; inspect repo; produce audit artifacts; **no deletions**, no broad refactors.

**Deliverables created:**

- `docs/SkyLara_Codebase_Audit.md`
- `docs/SkyLara_Final_Architecture_Decision_Document.md` (v0.1 draft; superseded by v1.0 in Phase 1)
- `docs/SkyLara_Migration_Map.md` (framework)
- `docs/SkyLara_Implementation_Phases.md` (this file)
- `docs/SkyLara_Module_Tech_Decisions.md`
- `docs/SkyLara_PCI_and_Security_Boundaries.md`
- `docs/SkyLara_File_Disposition_Register.md`

---

## Phase 1 — Final architecture decision ✅

**Scope:** Lock V1 stack, V2 scaling path, security layers, PCI boundaries, module tech choices, build-first ordering; finalize AD document (exit “draft”).

**Prerequisites:** Phase 0 docs + `SkyLara_Compiled_Modern_Implementation_Gap_Spec.md` (canonical priorities) + `app/Dockerfile` / `utils/env.ts`.

**Exit criteria met:** `docs/SkyLara_Final_Architecture_Decision_Document.md` **v1.0 LOCKED**; CI/CD section filled (Dockerfile + staged pipeline; CI YAML TBD as implementation); V1 search strategy locked (DB-only); payments/PCI pointers resolved via `SkyLara_PCI_and_Security_Boundaries.md` update; `SkyLara_Module_Tech_Decisions.md` marked v1.0.

**Deliverables (Phase 1):**
- Updated `docs/SkyLara_Final_Architecture_Decision_Document.md` (v1.0)
- Updated `docs/SkyLara_PCI_and_Security_Boundaries.md` (production checklist)
- Updated `docs/SkyLara_Module_Tech_Decisions.md` (v1.0 banner + search row)

---

## Phase 2 — Target structure + migration map ✅

**Scope:** Folder conventions, old→new route/component mappings, adapters, feature-flag matrix, rollback playbooks; expand **Migration Map** and **File Disposition Register** with per-file rows.

**Exit criteria met:** Target layout documented; **no mass URL/API migrations** planned (additive-only policy); **43** duplicate doc basenames inventoried with canonical **`docs/`**; **9** docs-only + **16** `app/docs`-only files classified; feature-flag strategy + rollback playbooks; parity scaffolding table; **`SkyLara_Migration_Map.md` v1.0**, **`SkyLara_File_Disposition_Register.md`** Phase 2 expansion.

**Deliverables (Phase 2):**
- Updated `docs/SkyLara_Migration_Map.md` (v1.0)
- Updated `docs/SkyLara_File_Disposition_Register.md` (duplicate + unique inventory)

---

## Phase 3 — Foundations ✅

**Scope:** Design system consistency, shared shells, navigation, analytics helpers, loading/empty/error states, env documentation.

**Exit criteria met:** `@repo/ui` ships real **Spinner**, **PageLoading**, **PageEmpty**, **PageError** + **tokens**; dashboard layout uses **PageLoading**; **analytics** facade (`trackEvent` / `trackPageView`); **`app/apps/web/.env.example`** + **`docs/SkyLara_Developer_Environment.md`**; **`packages/ui/tsconfig.json`** isolates UI typecheck; onboarding pages **useRouter** import fix.

**Deliverables (Phase 3):**
- `app/packages/ui/src/*` — foundation components (replaces null stub)
- `app/apps/web/src/lib/analytics.ts`
- `app/apps/web/.env.example`
- `docs/SkyLara_Developer_Environment.md`

---

## Phase 4 — Access and onboarding ✅

**Scope:** Auth flows, onboarding, role branching, persistence; **preserve** legacy flows until parity.

**Exit criteria met:** Web session hydration uses **`GET /jumpers/me`** (same as mobile); **`mapSessionUser`** normalizes roles/DZ; **audit** `CREATE` (register), `LOGIN`, `LOGOUT` on **`auth.ts`**; web `clearAuthToken` clears **refresh** token; analytics hooks on auth events; **`docs/SkyLara_Access_and_Onboarding.md`**.

**Deliverables (Phase 4):**
- `app/apps/api/src/routes/auth.ts` — audit logging
- `app/apps/web/src/lib/sessionUser.ts` — session normalization
- `app/apps/web/src/hooks/useAuth.ts` — `/jumpers/me` + analytics
- `app/apps/web/src/lib/api.ts` — clear refresh on logout
- `docs/SkyLara_Access_and_Onboarding.md`

---

## Phase 5 — Core surfaces ✅

**Scope:** Home, profile, weather, logbook / jump logging (per CLAUDE_FINAL phase list).

**Exit criteria met:** Logbook UIs use **`/logbook`** + **`/logbook/stats`** (no mock stat cards); API lists include **dropzone**; athlete app fixed invalid route; profile/weather unchanged (already API-backed); **`docs/SkyLara_Phase5_Core_Surfaces.md`**.

**Deliverables (Phase 5):**
- `app/apps/api/src/routes/logbook.ts` — include `dropzone` on list
- `app/apps/web/src/app/dashboard/logbook/page.tsx` — server-backed stats + UX
- `app/apps/web/src/app/app/logbook/page.tsx` — correct endpoints
- `docs/SkyLara_Phase5_Core_Surfaces.md`

---

## Phase 6 — Marketplace and operations (in progress)

**Scope:** Dropzone ops, manifest, events, experts, jobs, learning, shop, gear, accommodation.

**Checkpoint:** Dashboard **bookings**, **end-of-day**, and **courses** wired to real APIs; **manifest load detail** add-jumper uses **`GET /users`** + **`POST /loads/:id/slots`** (hook fixes + no fake names). See **`SkyLara_Phase6_Operational_Surfaces.md`**.

**Exit criteria (full phase):** Operational truth consistent across clients; safety/payment gates enforced server-side; remaining surfaces in scope list implemented or explicitly deferred with docs.

---

## Phase 7 — Hardening

**Scope:** QA expansion, analytics, error handling, security review, migration review, performance, load testing plan.

**Exit criteria:** Release checklist; monitoring/alerts for critical paths.

---

## Phase 8 — Safe cleanup

**Scope:** Archive proven legacy only; delete **only** disposition-register entries with proof; update docs.

**Exit criteria:** No orphaned imports; rollback artifacts retained per policy.

---

## Phase tracking table

| Phase | Status | Last update |
|-------|--------|-------------|
| 0 | Complete | 2026-04-12 |
| 1 | Complete | 2026-04-12 |
| 2 | Complete | 2026-04-12 |
| 3 | Complete | 2026-04-12 |
| 4 | Complete | 2026-04-12 |
| 5 | Complete | 2026-04-12 |
| 6 | In progress (ops + manifest add-jumper) | 2026-04-12 |
| 7 | Not started | — |
| 8 | Not started | — |
