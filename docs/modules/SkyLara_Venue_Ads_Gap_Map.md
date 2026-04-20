# SkyLara Integrated Venue & Advertising — Gap Map

**Source of truth:** `docs/SkyLara_Integrated_Venue_Advertising_Master_Spec.md`  
**Companion:** `docs/SkyLara_Venue_Ads_Audit.md`

Legend for **Status**:  
`IMPL` = already implemented · `PART` = partially implemented · `DOC` = documented only · `MISS` = missing · `FAKE` = placeholder/fake (none confidently flagged in audit; treat UI-only stubs as `PART` until verified) · `REUSE` = reusable as-is · `REFAC` = reusable with refactor · `LATER` = should be added later (Phase “Later” or post-MVP)

---

## A. Data model & admin foundations

| Item | Status | Notes |
|------|--------|-------|
| `VenueSpace` + availability | MISS / REFAC | Extend from patterns used in `RentalListing` + calendar concepts; new tables. |
| `VenueBooking` (quote/approve lifecycle) | MISS | Distinguish from `RentalBooking` (lodging) and jump `Booking`. |
| Generic `Asset` + `AssetRental` | MISS / REFAC | `GearItem`/`GearRental` is the closest operational pattern. |
| `AdvertisingScreen`, player, health | MISS | |
| `AdCreative`, `AdCampaign`, `AdSchedule` | PART | `MarketingCampaign` exists but is **not** DOOH/creative approval; treat as separate domain or careful extension. |
| `PhysicalAdPlacement` | MISS | |
| `PopVerification` | MISS | |
| `WorkOrder` (ad ops) | PART | `Task` exists; may map or extend. |
| `SponsorPackage` (unified) | MISS / PART | Boogie packages exist; not cross-surface sponsor bundles. |
| `CalendarSyncRule`, facility automation | MISS / PART | Automation primitives exist elsewhere; not venue-specific. |
| RBAC roles (COMMERCIAL_ADMIN, …) | DOC / PART | `Role` is string-based; seed new roles—no blocker. |

---

## B. Platform dashboard

| Item | Status | Notes |
|------|--------|-------|
| Venue & advertising inventory overview | MISS | |
| Screen network / placement map | MISS | |
| Campaign oversight (ad ops) | PART | Marketing admin ≠ DOOH. |
| POP verification queue | MISS | |
| Tenant controls (yield, approvals) | PART | Platform modules exist; not spec metrics. |

---

## C. Dropzone dashboard

| Item | Status | Notes |
|------|--------|-------|
| Space calendar & booking pipeline | MISS | |
| Asset rental desk | PART | Gear desk exists. |
| Screen status / playlist (local) | MISS | |
| Physical placement install workflow | MISS | |
| Sponsor packages (local) | PART | Boogie + marketing. |

---

## D. Public website

| Item | Status | Notes |
|------|--------|-------|
| Venue/space discovery & booking | MISS | `/stays` = accommodation only. |
| Equipment rental catalog | PART | N/A on public web for generic assets; gear is in-app. |
| Sponsor / advertising inquiry | PART | Contact/marketing forms—not unified. |
| DOOH / placement “marketplace” | MISS | |

---

## E. Mobile

| Item | Status | Notes |
|------|--------|-------|
| Browse/request venue space | MISS | Stays browse only. |
| POP capture (staff) | MISS | QR exists for other flows. |
| Offline-safe venue state | MISS | Sync patterns exist for other domains. |

---

## F. APIs

| Item | Status | Notes |
|------|--------|-------|
| Venue CRUD + booking APIs | MISS | |
| Asset rental APIs (non-gear) | MISS | |
| Screen + schedule + playback events | MISS | |
| Physical placement + POP APIs | MISS | |
| Reporting APIs (venue/ad KPIs) | MISS | `/reports` is generic. |

---

## G. Automation & integrations

| Item | Status | Notes |
|------|--------|-------|
| Booking → signage / tasks / billing | MISS | |
| Weather suppression for outdoor placements | MISS | Weather exists for ops; not tied to ads. |
| Calendar sync (Google/Outlook) | MISS / LATER | Spec Phase G. |
| SSP / programmatic | LATER | Spec explicitly later phase. |

---

## H. Reporting & analytics

| Item | Status | Notes |
|------|--------|-------|
| Venue utilization / yield | MISS | |
| Screen fill / health | MISS | |
| POP completion | MISS | |
| Sponsor package delivery report | MISS | |

---

## Conflicts & clarifications

1. **Property rentals vs venue spaces:** Same codebase must keep **lodging marketplace** (`RentalListing`, `/public/stays`, mobile stays) **separate** in product terms; spec venue spaces are **facility/event** inventory—avoid overloading `RentalListing` without an explicit migration design.
2. **Marketing campaigns vs ad campaigns:** Reuse naming carefully in UI/API to avoid conflating **email/journey** campaigns with **DOOH/physical** campaigns.
3. **Gear vs generic assets:** Extending `GearItem` for non-skydiving inventory would blur domains; prefer **parallel** `Asset` model per spec unless a deliberate consolidation is designed and migrated.

---

## Summary matrix

| Domain | Overall |
|--------|---------|
| Schema (venue/ad/DOOH/POP) | **MISS** (majority), **REFAC** from rentals/gear/boogie |
| Platform UI | **MISS** |
| DZ UI | **PART** (gear, rentals overview, boogies) |
| Public web | **PART** (stays, website builder) |
| Mobile | **PART** (stays) |
| APIs | **MISS** for spec endpoints |
| Automation | **PART** generic, **MISS** venue/ad |
| Reporting | **PART** infra, **MISS** KPIs |
