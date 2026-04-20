# SkyLara Current Gap Checklist

**Status:** LIVE · current-state only (not a roadmap essay).  
**Last verified:** 2026-04-17 against repo paths below (`index.ts` register block + §4.1 / §4.2 reconciled).

---

## 1. Executive Summary

SkyLara’s **implementation** lives under `app/` (Fastify API, Prisma + **MySQL**, Next.js web, Expo mobile). The **largest honest gaps** today are: **mobile** offline depth (vs web), **GDPR data export** still treated as scaffold, and several **policy/meteo** items that exist in schema or side paths but are incomplete or off by default. **Beach/Demo** special-load rules are enforced on manifest after standard compliance when `Load.isBeachDemo` is set (see §4.2). **DOOH / physical advertising** and **NOTAM-grade airspace** are not first-class product surfaces in code. Some **older docs** still claim wrong DB, wrong “not shipped” modules, or pre-date **venue** APIs—see §9.

---

## 2. How this checklist is maintained

| Rule | Detail |
|------|--------|
| **Truth order** | 1) This file’s **Evidence** column paths · 2) `ARCHITECTURE_CURRENT_STATE.md` · 3) code + `schema.prisma` · 4) other docs only as pointers |
| **When to update** | After material changes: new `routes/*.ts` registered in `app/apps/api/src/index.ts` (keep §4.1 in registration order, including Readiness slices), Prisma models, mobile offline, manifest/meteo gates |
| **How to update** | Insert/reorder §4.1 rows to match `index.ts` registration order; move items in §4.2 / §5–§8; add **Changelog** line |
| **Out of scope** | Copying long architecture theory here; use links in §3 instead |

---

## 3. Source-of-truth docs used

| Doc | Path | Role |
|-----|------|------|
| Current-state architecture | `app/docs/ARCHITECTURE_CURRENT_STATE.md` | Primary narrative for live / partial / not-in-system / target-state |
| Master index (canonical list) | `docs/00_Master_Index.md` | Which numbered + module specs exist; not automatic truth for shipped code |
| Repo agent rules | `CLAUDE.md` (repo root) | Engineering boundaries; points at DZ rules engine spec |
| Mobile vs design coverage | `docs/Mobile_Gap_Analysis.md` | Figma vs mobile route coverage (supporting, not code truth) |
| Venue/ad gap (directional) | `docs/SkyLara_Venue_Ads_Gap_Map.md` | Useful for **DOOH** gaps; **partially stale** on venue tables/APIs—verify against §4 evidence |

**Not** used as implementation truth without code check: `docs/06_System_Architecture.md` (target-state), prompt-only files under `app/docs/archive/`, duplicate specs in `docs/` vs `app/docs/` unless reconciled to paths in §4.

---

## 4. Module-by-module checklist

**Granularity:** One row per **`app/apps/api/src/routes/*.ts`** file registered in `app/apps/api/src/index.ts` (order below follows the `api.register(...)` block ~L348–486). The support bundle is split into four rows (`supportIndex.ts` registers each file). **Client-only** surfaces (web/mobile) stay in §4.2.

**Legend:** **Live** = route module shipped · **Partial** = scaffold, flag-off, or incomplete vs intent · **Missing** / **Target** — see §4.2 and §8

**Default evidence for Live API rows:** file exists at `app/apps/api/src/routes/<name>` and is registered in `index.ts` (omit repeated “registered in index” unless useful).

### 4.1 API route modules (`routes/*.ts`)

| Domain (short) | File | Status | Notes / evidence |
|----------------|------|--------|------------------|
| Auth | `auth.ts` | Live | — |
| Assistant | `assistantAdvanced.ts` | Live | — |
| Assistant org rollout | `assistantOrgRollout.ts` | Live | — |
| Identity | `identity.ts` | Live | — |
| Manifest | `manifest.ts` | Live | Beach/Demo: `runSpecialLoadManifestGate` after `checkCompliance` when `Load.isBeachDemo` |
| Owner registry | `ownerRegistry.ts` | Live | — |
| Platform reports | `platformReports.ts` | Live | — |
| Payments | `payments.ts` | Live | — |
| Gear (ops) | `gear.ts` | Live | — |
| Safety | `safety.ts` | Live | — |
| Notifications | `notifications.ts` | Live | — |
| Admin | `admin.ts` | Live | — |
| Sync + mobile bootstrap | `sync.ts` | Live | Exports `syncRoutes` and `mobileBootstrapRoutes` |
| Help center | `helpCenter.ts` | Live | Via `supportIndex.ts` |
| Portal assistant | `portalAssistant.ts` | Live | Via `supportIndex.ts` |
| Ideas & notes | `ideasNotes.ts` | Live | Via `supportIndex.ts` |
| Walkthroughs | `walkthroughs.ts` | Live | Via `supportIndex.ts` |
| Weather | `weather.ts` | Live | — |
| Meteo policy | `meteoPolicy.ts` | Live | — |
| Meteo manifest | `meteoManifest.ts` | Live | Includes `special-load-eligibility` dry-run; live manifest enforces the same evaluator in `manifest.ts` when `Load.isBeachDemo` (§4.2) |
| Manifest print profiles | `manifestPrintProfiles.ts` | Live | — |
| Bulk manifest | `bulkManifest.ts` | Live | — |
| Reconciliation | `reconciliation.ts` | Live | — |
| Operational rules | `operationalRules.ts` | Live | — |
| DZ policies | `dzPolicies.ts` | Live | — |
| Platform policies | `platformPolicies.ts` | Live | — |
| Policy versions | `policyVersions.ts` | Live | — |
| Policy attachments | `policyAttachments.ts` | Live | — |
| Policy display | `policyDisplay.ts` | Live | — |
| Me / policies | `mePolicies.ts` | Live | — |
| GDPR data export | `dataExport.ts` | Partial | Scaffold: `ARCHITECTURE_CURRENT_STATE.md` §5 |
| Equipment brands | `equipmentBrands.ts` | Live | — |
| Equipment models | `equipmentModels.ts` | Live | — |
| Equipment model specs | `equipmentModelSpecs.ts` | Live | — |
| Equipment maintenance rules | `equipmentMaintenanceRules.ts` | Live | — |
| My gear | `myGear.ts` | Live | — |
| Equipment approvals | `equipmentApprovals.ts` | Live | — |
| User gear setups | `userGearSetups.ts` | Live | — |
| Equipment I/O | `equipmentIO.ts` | Live | — |
| Equipment user admin | `equipmentUserAdmin.ts` | Live | — |
| Manifest eligibility | `manifestEligibility.ts` | Live | — |
| Equipment admin ops | `equipmentAdminOps.ts` | Live | — |
| User search | `userSearch.ts` | Live | — |
| Needs attention | `needsAttention.ts` | Live | — |
| AFF exceptions | `affExceptions.ts` | Live | — |
| Marketplace | `marketplace.ts` | Partial | `index.ts` comment: read-only slice; write/escrow path gated separately |
| Reports | `reports.ts` | Live | — |
| Auth advanced (WebAuthn, etc.) | `authAdvanced.ts` | Live | — |
| Onboarding | `onboarding.ts` | Live | — |
| Notifications advanced | `notificationsAdvanced.ts` | Live | — |
| Payments advanced | `paymentsAdvanced.ts` | Live | — |
| Report builder | `reportBuilder.ts` | Live | — |
| Aircraft | `aircraft.ts` | Live | — |
| Instructors | `instructors.ts` | Live | — |
| Training | `training.ts` | Live | — |
| Booking | `booking.ts` | Live | — |
| Waivers | `waivers.ts` | Live | — |
| Waiver center | `waiverCenter.ts` | Live | — |
| Onboarding center | `onboardingCenter.ts` | Live | — |
| Notification center | `notificationCenter.ts` | Live | — |
| Coaching | `coaching.ts` | Live | — |
| Branding | `branding.ts` | Live | — |
| Boogies / events | `boogies.ts` | Live | — |
| Partner onboarding | `partnerOnboarding.ts` | Live | — |
| Logbook | `logbook.ts` | Live | — |
| Chat | `chat.ts` | Live | — |
| Rig maintenance | `rig-maintenance.ts` | Live | — |
| Social | `social.ts` | Live | — |
| Shop | `shop.ts` | Live | — |
| Localization | `localization.ts` | Live | — |
| Policies (legacy policy defs) | `policies.ts` | Live | — |
| Verifications | `verifications.ts` | Live | — |
| Careers | `careers.ts` | Live | — |
| Learning | `learning.ts` | Live | — |
| Feature flags | `featureFlags.ts` | Live | — |
| Uploads | `uploads.ts` | Live | — |
| Ops messaging | `opsMessaging.ts` | Live | — |
| DLQ | `dlq.ts` | Live | — |
| Migration | `migration.ts` | Live | — |
| Data management | `dataManagement.ts` | Live | — |
| Manifest agent | `manifestAgent.ts` | Live | — |
| Federation | `federation.ts` | Live | — |
| Gift cards | `giftCards.ts` | Live | — |
| Marketing | `marketing.ts` | Live | — |
| Rentals | `rentals.ts` | Live | — |
| Venue commercial | `venueCommercial.ts` | Live | — |
| Commercial assets | `commercialAssets.ts` | Live | — |
| Public portal | `publicPortal.ts` | Live | — |
| Public venue | `publicVenue.ts` | Live | — |
| Platform | `platform.ts` | Live | — |
| Platform advanced | `platformAdvanced.ts` | Live | — |
| Bug reports | `bugReports.ts` | Live | — |
| Readiness Calendar — booking types | `bookingTypes.ts` | Live | Tenant-scoped admin config; registered after `bugReportsRoutes` in `index.ts` |
| Readiness Calendar — booking policies | `bookingPolicies.ts` | Live | — |
| Readiness Calendar — reminder profiles | `reminderProfiles.ts` | Live | — |
| Readiness Calendar — camps + camp days | `camps.ts` | Live | `Camp` / `CampDay` in schema; camp booking UX follow-up per `index.ts` comment |

### 4.2 Cross-cutting & non-API (no single `routes/` owner)

| Item | Status | Evidence |
|------|--------|----------|
| API shell, plugins, `/health`, `/api` prefix | Live | `app/apps/api/src/index.ts` |
| MySQL + Prisma schema | Live | `app/prisma/schema.prisma` (`provider = "mysql"`) |
| BullMQ worker (notifications, etc.) | Live | `app/apps/api/src/workers/index.ts`; optional Redis per `ARCHITECTURE_CURRENT_STATE.md` §3 |
| Beach/Demo **special load** in **manifest** gate chain | Live | `evaluateLoadForUser` / `runSpecialLoadManifestGate` in `app/apps/api/src/routes/manifest.ts` (after `checkCompliance`); staff set flag via PATCH `isBeachDemo`; `app/apps/api/src/services/weather/specialLoadGate.ts`; tests `app/apps/api/src/__tests__/specialLoadManifestGate.test.ts` |
| Meteo re-eligibility scheduler | Partial | `MeteoReEligibilityScheduler`; off unless `METEO_SCHEDULER_ENABLED=true` (`ARCHITECTURE_CURRENT_STATE.md` §5) |
| `PolicyEnforcementMode.DZ_BLOCK` | Partial | Schema/value only; no full flow (`ARCHITECTURE_CURRENT_STATE.md` §5) |
| Legacy `MeteoPolicyOverride` | Partial | Coexists with tier policy (`ARCHITECTURE_CURRENT_STATE.md` §5); model in `schema.prisma` |
| Policy templates DRAFT | Partial | All templates `publishedAt = null` (`ARCHITECTURE_CURRENT_STATE.md` §4) |
| Web offline (IndexedDB + sync) | Live | `app/apps/web/src/lib/offlineStore.ts`, `syncEngine.ts` |
| Mobile offline queue | Partial | `app/apps/mobile/src/lib/offline-queue.ts`; limited actions (`ARCHITECTURE_CURRENT_STATE.md` §9) |
| Mobile WatermelonDB | Partial | `app/apps/mobile/src/lib/watermelon/*`; package not in `app/apps/mobile/package.json` |
| NOTAM / airspace product | Missing | No dedicated NOTAM API domain under `routes/` |
| DOOH / signage / physical ads | Missing | No matching models in `schema.prisma` |
| Dedicated search tier (ES, etc.) | Target | §8 |
| Supabase / PowerSync / Flutter / Appsmith | Target / absent | `ARCHITECTURE_CURRENT_STATE.md` §6 |

---

## 5. Confirmed live items

Evidence-first list (non-exhaustive; mirrors §4.1 **Live** rows plus §4.2 rows marked **Live**).

- **Stack:** MySQL via Prisma (`app/prisma/schema.prisma`).
- **API:** Route modules listed in §4.1; registration order = `app/apps/api/src/index.ts` `api.register` block (~L355–498).
- **Web PWA + offline:** `app/apps/web/src/lib/offlineStore.ts`, `syncEngine.ts`.
- **Meteo:** Tier policies + manifest meteo routes; `app/apps/api/src/routes/meteoManifest.ts` includes `special-load-eligibility` **dry-run**; Beach/Demo loads use the same evaluator on manifest (§4.2).
- **Rules engine:** `operationalRulesRoutes` + `OperationalRule` model.
- **CI:** GitHub Actions referenced in `ARCHITECTURE_CURRENT_STATE.md` §3 (workflow path there).

---

## 6. Partial / scaffolded items

| Item | Evidence |
|------|----------|
| Mobile: query cache persistence, upload queue, offline auth grace | `ARCHITECTURE_CURRENT_STATE.md` §5, §9; `offline-queue.ts` scope |
| WatermelonDB inactive | `app/apps/mobile/src/lib/watermelon/` exists; no `watermelondb` in `app/apps/mobile/package.json` |
| ~~Beach/Demo gate not in manifest chain~~ | **Resolved:** wired in `manifest.ts` (see §4.2); keep older docs in sync when editing |
| Meteo re-eligibility scheduler default off | `ARCHITECTURE_CURRENT_STATE.md` §5 |
| `/me/data-export` scaffold | `dataExportRoutes` in `index.ts`; `ARCHITECTURE_CURRENT_STATE.md` §5 |
| `DZ_BLOCK` policy mode | `ARCHITECTURE_CURRENT_STATE.md` §5 |
| `MeteoPolicyOverride` legacy | `ARCHITECTURE_CURRENT_STATE.md` §5; model in `schema.prisma` |
| Marketplace write-path / escrow depth | `index.ts` comment on `marketplaceRoutes` (read-focused slice) |
| Policy templates DRAFT | `ARCHITECTURE_CURRENT_STATE.md` §4 (`publishedAt = null`) |
| Mobile UI vs Figma | `docs/Mobile_Gap_Analysis.md` (~32% coverage claim—verify periodically) |

---

## 7. Missing items

**First-class product / integration not present** (as of last verification):

- **NOTAM** or **airspace** as operational data objects wired through API + UI (distinct from help/marketing copy).
- **DOOH / screen network / physical placement / POP verification** as in `docs/SkyLara_Integrated_Venue_Advertising_Master_Spec.md`—not represented as models in `schema.prisma` or routes in `index.ts`.

**Note:** “Missing” here means **not implemented as a domain in this repo**. It does **not** mean “bad”; some items are **Target** (§8).

---

## 8. Target-state only items

From `ARCHITECTURE_CURRENT_STATE.md` §6 and §11 (not current commitments):

- Elasticsearch / OpenSearch / dedicated search tier  
- Kubernetes manifests in-repo  
- Read replicas, horizontal worker tiers, regional data residency  
- Cross-DZ analytics / platform safety trending  
- Full mobile offline-first (relational local DB + generalized queue + auth grace)  
- Richer policy editors; mobile checkpoint prompting for acceptance  
- Supabase, PowerSync, Flutter, Appsmith — **rejected / absent** for V1 per §6  

---

## 9. Stale docs / stale claims to ignore

| Stale claim | Why ignore / replace |
|-------------|----------------------|
| **Postgres** as production DB | `app/prisma/schema.prisma` uses **mysql** |
| Shop / marketplace “not implemented” (post-MVP) | `shopRoutes`, `marketplaceRoutes` registered in `app/apps/api/src/index.ts` — update `app/docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md` when editing that file |
| `VenueSpace` / venue APIs entirely absent | `VenueSpace`, `VenueBooking` in schema; `venueCommercialRoutes`, `publicVenueRoutes` in `index.ts` — `docs/SkyLara_Venue_Ads_Gap_Map.md` predates/partially overlaps |
| “Full offline-first mobile” | Contradicted by `ARCHITECTURE_CURRENT_STATE.md` §9 |
| Grand architecture doc as “what we run today” | `docs/06_System_Architecture.md` = target-state per `ARCHITECTURE_CURRENT_STATE.md` §12 |
| QA audit DB line | `app/docs/QA_AUDIT_REPORT_2026-04-17.md` §3 mentions Postgres — inconsistent with schema |

**Process:** If a doc disagrees with §4 **Evidence**, trust paths + `ARCHITECTURE_CURRENT_STATE.md`, then fix the stale doc in a separate edit.

---

## 10. Recommended next implementation priorities

Practical order (from `ARCHITECTURE_CURRENT_STATE.md` §10 **Fix next** + gap severity):

1. **Mobile offline**: persistence + upload queue + offline auth behavior (product honesty).  
2. **Decide WatermelonDB** install vs remove scaffold (`app/apps/mobile/src/lib/watermelon/`).  
3. **Finalize `/me/data-export`** scope/format after counsel.  
4. **`METEO_SCHEDULER_ENABLED`** operational decision + enablement when ready.  
5. **`MeteoPolicyOverride` sunset** plan.  
6. **Relabel or archive** stale claims in §9 source files when touching those docs.

---

## Changelog

| Date | Change |
|------|--------|
| 2026-04-17 | Initial checklist; §4 = one row per `routes/*.ts` (matches `index.ts` order), support bundle split, §4.2 cross-cutting. Same-day follow-ups: Beach/Demo gate **Live** in §4.2 / §6 / §10; `SPECIAL_LOAD_INELIGIBLE` test + Prisma teardown note in `CLAUDE.md`. |
| 2026-04-18 | §4.1: add `bookingTypes`, `bookingPolicies`, `reminderProfiles`, `camps`; fix `index.ts` line ref in §5 (~L355–498). Truth audit reconciliation. |
