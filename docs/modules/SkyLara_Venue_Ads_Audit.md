# SkyLara Integrated Venue & Advertising — Audit

**Source of truth:** `docs/SkyLara_Integrated_Venue_Advertising_Master_Spec.md`  
**Audit date:** 2026-04-13  
**Scope:** Implementation under `app/` (API, web, mobile, Prisma) plus cross-reference to existing docs modules.

## Executive summary

SkyLara today has **strong** coverage for: dropzone operations, **property/accommodation rentals** (separate marketplace spec), **gear rentals** (operational), **boogies/events**, **marketing engagement** (email, surveys, gamification—not DOOH), **public website** builder, **reports**, **payments/wallet**, and **mobile** browse for stays.

The integrated venue/advertising spec adds **first-class venue space** (hangars, classrooms, sponsor zones, etc.), **generic asset/equipment rental** beyond skydiving gear, **digital signage / DOOH**, **physical advertising inventory**, **POP / proof-of-performance**, and **unified sponsor/event monetization** tied to those surfaces. **Those domains are largely absent** as named models, APIs, and dedicated dashboards; some adjacent features exist and can be extended **additively** per the spec’s non-destructive rule.

---

## 1. Platform dashboard

| Spec module | Finding |
|-------------|---------|
| Venues, Spaces, Advertising inventory, Campaigns (ad ops), POP verification, Tenant controls, Revenue overview | **No** dedicated platform routes under `/dashboard/platform/*` matching this inventory (screens, physical placements, venue yield). Existing platform areas: regions, facilities, customers, wallets, reputation, intelligence, impersonation (`platformRoutes`, `platformAdvancedRoutes`). |
| Template management | Website templates exist (`WebsiteSettings`, `WebsitePage`); not venue/ad **creative** templates. |
| Reporting (venue/ad yield) | Platform-level metrics exist in `platformAdvanced` / reporting patterns; **not** spec-specific venue/ad sell-through. |

**Classification:** **Documented only** for this spec; **partially implemented** for generic platform governance and reporting primitives.

---

## 2. Dropzone dashboard

| Spec module | Finding |
|-------------|---------|
| Space calendar, booking requests (venue) | **Booking** exists for jumps/packages (`Booking`, `BookingRequest`); **boogie** flows include venue-ish details. **No** unified `VenueSpace` / `VenueBooking` calendar for rentable facility spaces per spec. |
| Asset rentals, equipment availability | **Gear** module: `GearItem`, `GearRental`, dashboard gear page, APIs (`/gear/rentals`, etc.). **Strong** for rigs/operational gear; **not** full generic asset catalog (A/V, tents, displays) from spec. |
| Screen network, physical ad placements, POP capture | **Missing** first-class UI/APIs for DOOH screens and physical placement inventory. |
| Sponsor management | **Boogie** packages/registrations; **marketing** campaigns—not consolidated “sponsor packages” per spec. |
| Venue automation | **AutomationRule**, notifications, tasks exist; **not** wired to venue/signage/POP as specified. |
| Reports | `reports`, `reportBuilder`, end-of-day revenue—**operational**, not venue/ad yield dashboards. |

**Classification:** **Partially implemented** (gear, bookings, boogies, rentals overview for **property** stays); **missing** for venue-space and advertising operations.

---

## 3. Public website

| Spec surface | Finding |
|--------------|---------|
| Venue listing, event space marketplace, equipment rental pages, sponsor opportunities, DOOH inventory, quote/booking | **Stays** public page (`/stays`) uses `GET /public/stays`—**accommodation** aligned with **Property Rentals** spec, not generic venue-space marketplace. **Website** publishing for dropzones exists (`publicPortal`, website settings/pages). |
| Advertiser inquiry forms | Partially via **marketing**, **contact**, **careers**—not a unified “advertiser” funnel per spec. |

**Classification:** **Partially implemented** (stays, public home/events/courses/jobs patterns); **missing** venue-space and advertising-specific public flows.

---

## 4. Mobile app

| Spec capability | Finding |
|-----------------|--------|
| Browse venues / rentable spaces | **Stays** screen (`/stays`) uses `/rentals/search`—**accommodation** near dropzone, not `VenueSpace`. |
| Book/request space, rent equipment | Booking flows exist for core product; **not** spec venue booking states. |
| QR/NFC, POP capture, staff tasks | **QrToken** exists; rig/gear ops; **no** POP verification model for advertisers. |
| Assistant guidance | Assistant routes exist; **not** venue/ad inventory-aware per spec. |

**Classification:** **Partially implemented** (stays, discover, operational surfaces); **missing** for DOOH, physical ads, POP workflows.

---

## 5. APIs

| Area | Existing | Gap vs spec |
|------|----------|----------------|
| Venue booking | Indirect: `Booking`, boogies, rental property bookings | **Missing** list/get/approve/reject/venue-state APIs for `VenueSpace`/`VenueBooking`. |
| Asset rental | `/gear/*`, gear rentals | **Missing** generic asset APIs (reserve, check-out, return, damage, maintenance) for non-gear inventory. |
| Screen/ad | — | **Missing** screens, creative approval, schedule, proof-of-play, programmatic. |
| Physical ad | — | **Missing** placements, campaign assignment, POP upload/approve. |
| Reporting | `/reports/*`, report builder, analytics | **Missing** venue utilization, screen fill, POP completion, sponsor package delivery per spec. |

**Classification:** **Reusable as-is** for auth, tenant scope, audit, payments patterns; **new routes** needed for venue/ad domains.

---

## 6. Prisma / data model

Spec **core models** (abbreviated): `VenueSpace`, `VenueBooking`, `Asset` (generic), `AdvertisingScreen`, `AdCampaign`, `PhysicalAdPlacement`, `PopVerification`, `WorkOrder` (ad ops), etc.

**Present with overlap:**

- `RentalListing`, `RentalBooking`, … — **accommodation/property** marketplace (`docs/SkyLara_Property_Rentals_Accommodation_Marketplace_Master_Spec.md`).
- `GearItem`, `GearRental` — **skydive gear** operations.
- `Boogie`, `BoogiePackage`, … — **events**; can inform **event + sponsorship** workflow but not full ad inventory.
- `MarketingCampaign`, … — **engagement** marketing, not DOOH.
- `Task` — generic tasks; **could** evolve toward work orders with **additive** fields/relations.
- `WebsiteSettings`, `WebsitePage` — public site.
- `MediaUpload`, `QrToken` — partial reuse for creatives/POP.

**Absent (or not found as first-class tables):**  
`VenueSpace`, `VenueSpaceAvailability`, `VenueBooking` (as spec), generic `Asset`/`AssetRental` for non-gear, `AdvertisingScreen`, `ScreenPlayer`, `AdCreative`, `AdSchedule`, `AdPlaybackEvent`, `PhysicalAdPlacement`, `PopVerification`, `SponsorPackage` (as spec), `CalendarSyncRule`, `FacilityAutomationRule` for venue/ad.

**Classification:** **Missing** for most spec-named entities; **reusable with refactor** to link new models to `Dropzone`, `Organization`, `Organization`/`RentalHost` where appropriate.

---

## 7. Automation / workflows

- **Event outbox**, **notifications**, **AutomationRule** (marketing), **Task** — exist.
- Spec **booking-triggered** signage, installation tasks, billing triggers — **not** implemented for venue/ad.
- **Weather-triggered** ad suppression — **not** tied to campaigns.

**Classification:** **Partially implemented** (generic automation); **missing** venue/ad-specific rules.

---

## 8. Reporting

- Operator and platform reports: loads, revenue, incidents, **report builder** dashboards.
- Spec: **venue yield**, **screen fill**, **POP completion**, **sponsor delivery** — **not** present as dedicated metrics.

**Classification:** **Partially implemented** (infrastructure); **missing** spec KPIs.

---

## 9. Asset / equipment rental

- **Implemented:** Gear inventory and rentals (DZ operational).
- **Spec gap:** Altimeters, A/V, event furniture, tents, **digital display hardware** as unified catalog—**missing**.

**Classification:** **Partially implemented** (gear); **missing** generalized asset rental.

---

## 10. Venue / space booking

- **Property rentals** = **stays** near DZ; **not** same product as **hangar/classroom/meeting room** space booking in spec.
- **Missing:** `VenueSpace` inventory, mixed-use flags, quote vs direct booking states per spec.

**Classification:** **Documented only** for true venue-space; **partially implemented** only if interpreting “space” as accommodation listings.

---

## 11. Digital signage / DOOH

- **Missing:** Screen inventory, playlists, player health, proof-of-play, SSP/programmatic.

**Classification:** **Missing** (no schema + no API surface identified).

---

## 12. Physical advertising inventory & POP

- **Missing:** Placement locations, installation workflow, POP photos/metadata, review queue.

**Classification:** **Missing**.

---

## 13. Sponsor & event monetization

- **Boogie** packages and registrations; **marketing** campaigns; **wallet/payments**.
- **Missing:** Bundled sponsor packages tying **venue + screens + physical placements** with **single delivery report** per spec.

**Classification:** **Partially implemented** (events + payments); **missing** integrated monetization layer.

---

## Non-destructive compliance note

Per spec and project rules: **do not remove** existing rentals, gear, boogies, marketing, or website modules. New work should be **additive** (new tables, routes, optional links) until migration and QA are complete.

---

## Files inspected (representative)

- `docs/SkyLara_Integrated_Venue_Advertising_Master_Spec.md`
- `docs/SkyLara_Property_Rentals_Accommodation_Marketplace_Master_Spec.md` (cross-reference)
- `app/prisma/schema.prisma` (models: Rental*, Gear*, Boogie*, Marketing*, Task, Website*, …)
- `app/apps/api/src/routes/rentals.ts`, `gear.ts`, `marketing.ts`, `publicPortal.ts`, `reports.ts`, `platform.ts`, `platformAdvanced.ts`
- `app/apps/web/src/app/dashboard/rentals/**/*.tsx`, `(public)/stays/page.tsx`
- `app/apps/mobile/src/app/stays/**/*.tsx`
