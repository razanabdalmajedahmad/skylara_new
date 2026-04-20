# SkyLara Migration Map

**Status:** **Phase 2 complete** — target structure, doc consolidation rules, feature-flag strategy, rollback playbooks, and parity scaffolding documented. **No mass URL or API renames** are planned; future row-level migrations append here.  
**Rule:** No route, module, or doc removal until replacement + QA + rollback path + register update (`app/CLAUDE.md`).  
**Architecture lock:** `SkyLara_Final_Architecture_Decision_Document.md` v1.0.

---

## 1. Target repository layout (normative)

```
SkyLara/                          # repo root
├── CLAUDE.md                     # Short project instructions (merge later with app/CLAUDE.md — see §10)
├── docs/                         # CANONICAL knowledge base + phase artifacts (this folder)
├── app/                          # Implementation monorepo (npm workspaces + Turbo)
│   ├── CLAUDE.md                 # CLAUDE_FINAL full content — primary engineering law for /app
│   ├── Dockerfile                # Multi-stage API + web build
│   ├── package.json
│   ├── turbo.json
│   ├── prisma/                   # schema, migrations, seeds, scenarios
│   ├── apps/
│   │   ├── api/src/
│   │   │   ├── index.ts          # Fastify bootstrap
│   │   │   ├── routes/           # HTTP route modules (no renames without adapter)
│   │   │   ├── services/       # Domain logic
│   │   │   ├── plugins/
│   │   │   ├── middleware/
│   │   │   └── utils/
│   │   ├── web/src/
│   │   │   ├── app/              # Next.js App Router (dashboard, app, account, public)
│   │   │   ├── components/
│   │   │   ├── hooks/
│   │   │   └── lib/
│   │   └── mobile/src/
│   │       ├── app/              # Expo Router screens
│   │       ├── components/
│   │       ├── hooks/
│   │       ├── lib/
│   │       └── stores/
│   ├── packages/                 # @repo/ui, @repo/types, @repo/config, …
│   └── docs/                     # Secondary: duplicate core specs + onboarding-only MD (see §3)
└── .cursor/rules/                # Optional IDE agent context
```

**Conventions (new code):**

| Area | Convention |
|------|------------|
| API | One file per domain in `routes/`; shared logic in `services/`; no new cross-domain raw SQL outside reviewed patterns |
| Web | Pages under `src/app/`; shared UI from `@repo/ui`; data via TanStack Query |
| Mobile | Screens under `src/app/`; API via `lib/api.ts`; tenant-aware hooks |
| Env | Server secrets only in API process / server components — never `NEXT_PUBLIC_*` for secrets |

---

## 2. Instruction file mapping (canonical names)

| User-facing name | Canonical location | Migration note |
|------------------|---------------------|----------------|
| `CLAUDE_FINAL.md` | **`app/CLAUDE.md`** | Keep as legal H1; root `CLAUDE.md` should eventually **point here** (no deletion) |
| `00_Master_Index_FINAL.md` | **`docs/00_Master_Index.md`** | Single index; `app/docs/00_Master_Index.md` is duplicate — see §3 |
| Root `CLAUDE.md` | **`CLAUDE.md`** | **merge later** → add 5–10 line pointer to `app/CLAUDE.md` for full rules |

---

## 3. Documentation tree migration (Phase 2 inventory)

### 3.1 Canonical root

**`docs/`** (repo root) is the **canonical** home for:

- Numbered core docs (`01_` … `18_`), runbooks, module master specs, and **engineering phase artifacts** (`SkyLara_*` audit/AD/migration/PCI/phases).

### 3.2 Duplicate basenames (43 files)

The same **filename** exists under **`docs/`** and **`app/docs/`**. **Rule:** Treat **`docs/<filename>`** as authoritative for product/architecture. **`app/docs/<filename>`** is a **secondary copy** — **do not edit both** for the same change without syncing.

| Action | Detail |
|--------|--------|
| **Before editing** | Open `docs/` version first; if both must match, diff after edit (`diff -u docs/X app/docs/X`) |
| **CI (future)** | Optional: hash check or single-source symlink (OS-specific — prefer CI check) |
| **Archive** | Only after byte match or merge review — log in **File Disposition Register** |

**List (43 intersecting basenames):**  
`00_Master_Index.md`, `01_Product_Definition.md` … `18_Responsive_Design_Standard.md`, `98_Document_Cleanup_Decisions.md`, `99_Claude_Runbook.md`, `Building_SkyLara_AI_Agents_Master_Implementation.md`, mobile Figma/gap/plan/UI docs, all `SkyLara_*` master specs and competitive/workflow specs that appear in both trees (full list in **SkyLara_File_Disposition_Register.md**).

### 3.3 Unique to `docs/` only (9 files)

**keep** — canonical only here:

- Phase/engineering: `SkyLara_Codebase_Audit.md`, `SkyLara_Final_Architecture_Decision_Document.md`, `SkyLara_Migration_Map.md`, `SkyLara_Implementation_Phases.md`, `SkyLara_Module_Tech_Decisions.md`, `SkyLara_PCI_and_Security_Boundaries.md`, `SkyLara_File_Disposition_Register.md`
- Specs not copied under `app/docs/`: `SkyLara_Demo_Data_Import_Export_Master_Spec.md`, `SkyLara_Global_Platform_Control_Hospitality_Reputation_Master_Spec.md`

### 3.4 Unique to `app/docs/` only (16 files)

**keep** — supplementary **onboarding / UX flow** markdown (not duplicates of core specs):

- `00_Master_Index_PUBLIC_WEB_UPDATED.md`
- `01_Body_Entry.md` … `15_Main-6_OrganizerOpsProfile.md` (body/main/onboarding flows)

**Target (optional later):** Move to `docs/onboarding/` or `docs/mobile-onboarding/` **without deleting** old paths until redirects/imports updated — **Phase 8** disposition only.

---

## 4. API route map (stable)

No **old → new** path renames in Phase 2. Route files remain under `app/apps/api/src/routes/`.

**Additive pattern:** New endpoints get new paths or versioned prefixes (`/v2/...`) only if a breaking change is unavoidable; prefer **feature flags** inside existing handlers.

**Groups:** (unchanged from Phase 0) — Core: auth, identity, manifest, sync; Money: payments, giftCards; Ops: aircraft, gear, safety, weather, booking, waivers; Platform: platform, admin, featureFlags, dlq, dataManagement; etc.

---

## 5. Web route map (Next.js)

**Planned URL migrations:** **None** in Phase 2. New work uses **additive** routes under `app/apps/web/src/app/`.

**Redirects:** When a URL eventually changes, add **Next.js `redirect()`** or middleware map and record **old path → new path** in this section:

| Old path | New path | Status | Rollback |
|----------|----------|--------|----------|
| — | — | No entries yet | — |

---

## 6. Mobile route map (Expo Router)

**Planned path renames:** **None** in Phase 2.

---

## 7. Cross-client parity (operational truth)

| Domain | Mobile (expo-router) | Web | API (representative) | Parity rule |
|--------|----------------------|-----|----------------------|-------------|
| Manifest | `manifest/*`, `ops/*` | `dashboard/manifest/*`, `operator` | `/manifest`, manifest agent | Same load IDs; server FSM wins |
| Payments | `payments/*` | `dashboard/payments`, `wallet` | `/payments*` | Server-confirmed balances |
| Auth | `(auth)/*`, `stores/auth` | `login`, `register`, …; session via **`/jumpers/me`** | `/auth/*`, **`/jumpers/me`** | Same JWT claims; see **`SkyLara_Access_and_Onboarding.md`** |
| Logbook | `logbook/*` | `dashboard/logbook`, `app/logbook` | `/logbook` | Same entries per user |
| Bookings | `booking/*` | `dashboard/bookings` | `/booking` | Same booking IDs |
| Discover | `discover/*` | `(public)`, dashboard | `/identity`, `/public-portal` | Tenant-scoped data |
| Weather | `weather/*`, tabs | `dashboard/weather` | `/weather` | Same DZ scope |

Expand per feature during Phases 5–6.

---

## 8. Feature flag matrix (strategy)

| Flag key pattern | Owner | Typical use | Rollback |
|------------------|-------|-------------|----------|
| `dz.<domain>.<feature>` | DZ manager / platform | Per-dropzone rollout | `PUT /feature-flags/:key` → `isEnabled: false` |
| `platform.<feature>` | Platform admin | Global experiments | Same + `dropzoneId: null` row |
| `rolloutPercent` | Same | Gradual % | Set to `0` or disable |

**Implementation:** `featureFlag` Prisma model + `GET/PUT /feature-flags` (`app/apps/api/src/routes/featureFlags.ts`).

**New code:** Prefer **one flag per risky feature**; avoid long-lived `if (process.env.NODE_ENV)` for business behavior — use DB flags for prod toggles.

---

## 9. Rollback playbooks

### 9.1 Bad deploy (API / web)

1. **Redeploy** previous container/image or git tag (record in release notes).
2. **DB:** Forward-only migrations — if migration broke prod, **restore** from snapshot + deploy previous artifact (documented in runbook); avoid `migrate down` unless tested.
3. **Feature flag:** Disable affected `featureFlag` keys first for fastest mitigation.

### 9.2 Bad payment webhook / Stripe

1. **Disable** webhook processing via flag or temporary secret rotation (with Stripe dashboard pause).
2. **Replay** events from Stripe after fix (`SkyLara_PCI_and_Security_Boundaries.md`).

### 9.3 Doc edit that diverged two trees

1. **Revert** `app/docs/` copy or **sync** from `docs/` after canonical fix.
2. Update **File Disposition Register** if archive/delete.

---

## 10. Adapter / wrapper strategy (unchanged)

1. Adapter or wrapper calling existing API.  
2. Parallel old + new behind flag if needed.  
3. Deprecate only after register + QA.

---

## 11. Phase 2 closure

| Deliverable | Status |
|-------------|--------|
| Target folder structure | §1 |
| Doc duplicate inventory (43 + 9 + 16) | §3 |
| Feature-flag / rollback | §8–9 |
| Parity scaffolding | §7 |
| URL redirect table | §5–6 (empty; intentional) |

**Next:** Phase 3 — foundations (design system, shells, env doc, empty/error states).

---

## Document control

| Version | Date | Notes |
|---------|------|--------|
| 0.1 | 2026-04-12 | Phase 0 framework |
| **1.0** | **2026-04-12** | **Phase 2** — target structure, doc inventory, flags, rollback |
