# SkyLara Integrated Venue & Advertising — Implementation Plan

**Source of truth:** `docs/SkyLara_Integrated_Venue_Advertising_Master_Spec.md`  
**Inputs:** `docs/SkyLara_Venue_Ads_Audit.md`, `docs/SkyLara_Venue_Ads_Gap_Map.md`

**Rules:** Additive changes only until replacement surfaces are built, QA’d, migration/rollback documented, and references verified. Do **not** delete or rename working routes, pages, or APIs prematurely.

---

## Phase 1 — Must build first

**Goal:** Foundational **data model**, **RBAC seeds**, **minimal admin CRUD** for `VenueSpace` and `VenueBooking` (or equivalent first slice), scoped to `Organization`/`Dropzone`, with **audit fields** and **API** behind existing auth/tenant middleware.

**Deliverables:**

1. Prisma models aligned with spec §5 (minimum: `VenueSpace`, `VenueSpaceAvailability` or embedded rules, `VenueBooking` with status enum matching spec).
2. Migrations; no removal of `Rental*` or `Gear*` tables.
3. API routes: create/list/update **venue spaces**; create/list/update **venue bookings** (quote → approve/reject path stub acceptable if states are persisted).
4. Seed roles: `COMMERCIAL_ADMIN`, `FACILITY_MANAGER`, `AD_OPS_ADMIN`, `MARKETING_MANAGER` (or spec-accurate set) via `Role` table—additive.
5. Dropzone dashboard **new** section (e.g. `/dashboard/commercial/venue-spaces` or under existing nav without removing `rentals` gear/stays)—read-only or CRUD per Phase 1 scope.

**Dependencies:** Existing `authenticate`, `tenantScope`, `Organization`, `Dropzone`, audit logging patterns.

**Out of scope for Phase 1:** DOOH, physical placements, POP, programmatic, public website venue marketplace, mobile beyond API contract notes.

---

## Phase 2 — Next core dependencies

**Goal:** **Generic asset** model and **rental lifecycle** (parallel to `GearRental`, not replacing it); link **venue bookings** to billing hooks (invoice line items / wallet) using existing payment primitives.

**Deliverables:**

1. `Asset`, `AssetCategory`, `AssetRental` (or spec names) with check-out/return/damage states.
2. APIs for asset catalog and rental operations at DZ scope.
3. DZ UI: asset inventory + rental queue (additive routes).
4. Optional: link `VenueBooking` to `Task` or introduce `WorkOrder` table for install/strike—additive.

**Dependencies:** Phase 1 bookings; `Payment`, `WalletTransaction` patterns from schema.

---

## Phase 3 — Public & mobile extensions

**Goal:** **Discoverability** and **self-service** without breaking `/stays` (accommodation).

**Deliverables:**

1. Public API + pages for **venue space** discovery (new routes, e.g. `/venues` or dropzone-branded subpaths)—do not repurpose `/stays` for facility space without migration doc.
2. Mobile: browse + create booking request against Phase 1 APIs.
3. Advertiser **inquiry** form tied to `Organization`/`Dropzone` (reuse contact/marketing patterns).

**Dependencies:** Phase 1–2 stable APIs.

---

## Phase 4 — Advertising operations

**Goal:** **DOOH** and **physical placements** + **creatives** + **schedules** + **POP**.

**Deliverables:**

1. Schema: `AdvertisingScreen`, `PhysicalAdPlacement`, `AdCreative`, `AdCampaign`, `AdSchedule`, `PopVerification` (per spec).
2. APIs: screen CRUD, placement assignment, creative upload (`MediaUpload` reuse), schedule, POP submit/review.
3. DZ UI: screen health, placement map/list, POP queue; platform UI: oversight (read-only first acceptable).
4. Player integration: contract for **playback events** (append-only)—implementation may start with **manual** or **simulated** player before hardware.

**Dependencies:** Phase 1–3 for venue context; media storage patterns.

---

## Phase 5 — Automation, reporting & optimization

**Goal:** **Triggers** (booking → signage update, task creation, billing), **KPI dashboards**, **export**.

**Deliverables:**

1. Automation rules scoped to venue/ad (extend or parallel `AutomationRule`).
2. Reports: venue utilization, screen fill, POP completion, sponsor package summary—new report definitions or builder templates.
3. Notifications for stakeholders (reuse notification service).

**Dependencies:** Phases 1–4 data.

---

## Later — Advanced monetization, programmatic, analytics

**Goal:** Per spec Phase G: **SSP**, **programmatic**, **calendar sync**, **advanced analytics**, **AI** placement suggestions.

**Deliverables:** Integration contracts, feature flags, rate limits; **no** blocking dependency for Phases 1–5 MVP.

---

## Cross-cutting: QA, migration, rollback

Each phase requires:

- **Migration scripts** with backward compatibility.
- **Rollback** procedure (revert migration + feature flag off).
- **Import/reference audit** (grep for route names before deprecating anything).
- **Audit log** entries for commercial/safety-sensitive state changes.

---

## Mapping to spec phases (A–G)

| Spec phase | This plan |
|------------|-----------|
| A — Data model & admin | **Phase 1** (+ seeds) |
| B — Venue booking engine | **Phase 1–2** |
| C — Asset & equipment rental | **Phase 2** |
| D — Digital signage & DOOH | **Phase 4** |
| E — Physical advertising & POP | **Phase 4** |
| F — Sponsor & event monetization | **Phase 2** (hooks) + **Phase 4–5** (reporting) |
| G — Automation & integrations | **Phase 5** + **Later** |

---

## Recommended sequencing note

**Phase 1** is the **only** gate for all downstream work: without persisted `VenueSpace`/`VenueBooking` and scoped APIs, public/mobile and DOOH layers will duplicate logic or attach to the wrong domain (e.g. property rentals).
