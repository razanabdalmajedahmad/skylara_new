# Phase 6 — Operational dashboard surfaces (checkpoint)

**Date:** 2026-04-12  
**Scope:** First slice of Phase 6 (“marketplace and operations”): remove mock-only behavior on selected **dashboard** pages and align with existing API routes.

## Bookings (`apps/web/.../dashboard/bookings/page.tsx`)

- **`GET /bookings`**: list is always applied from the response when `data` is an array, including **empty** results (no stale non-empty UI).
- Removed unused mock placeholder array.

## End of day (`.../dashboard/end-of-day/page.tsx`)

- **`GET /loads?status=COMPLETE&limit=50`**: completed loads table (empty allowed).
- **`GET /reconciliation/daily`**: **net revenue** (from `netRevenueCents`), **revenue breakdown** from `byActivityType`, optional **wallet top-ups** line, **jump count** from EOD `slotCount` when present.
- Removed `mockRevenue` / mock load arrays.

## Courses & training (`.../dashboard/courses/page.tsx`)

- **`GET /training/aff/students`**: AFF table with normalized status; empty list shows enroll CTA (no mock students).
- **`GET /learning/courses?limit=50`**: learning catalog cards mapped from Prisma-backed courses; empty state explains catalog.
- **Coach ratings** tab: honest empty state (no aggregate API yet); per-session ratings exist elsewhere in the API.

## Manifest load detail — add jumper (`.../dashboard/manifest/[loadId]/page.tsx`)

- **Removed** hardcoded “John Doe / Jane Smith” list and random `JMP-*` IDs.
- **Search** uses **`GET /users`** (debounced; optional `search` query) for dropzone-scoped users.
- **`useAddJumperToSlot`** now calls **`POST /loads/:loadId/slots`** with `{ userId, weight, slotType }` (matches Fastify `addSlotSchema`), not the non-existent `/loads/.../manifest` path.
- **`useRemoveJumperFromSlot`** now uses **`DELETE /loads/:loadId/slots/:slotId`**.
- **Identity:** **`GET /users`** authorize list extended with **`DZ_MANAGER`**, **`DZ_OWNER`**, **`PLATFORM_ADMIN`** so manifest and managers can search users consistently.

## Check-in queue (`.../dashboard/checkin/page.tsx`)

- **`GET /users?limit=50`** — uses the real identity list shape (`totalJumps`, `licenseType`); removed invalid `include=athlete,licenses` (not supported by the route).
- **No silent empty “demo” queue** — failures show a clear banner; success with zero users shows an honest empty state.
- Loading states for the queue list and right panel when the list is hydrating.

## Roles & permissions (`.../dashboard/roles/page.tsx`)

- **`/admin/roles`** and **`/admin/roles/users`** — empty arrays are treated as **valid** (no “fallback to mock” when the org has no rows).
- **Partial failures** — amber banner with **Retry** instead of silent empty lists or fake success.
- **Save permissions** — API errors surface as **error** toasts (no “saved locally” when the API is down).

## Gear (`.../dashboard/gear/page.tsx`)

- **`GET /gear`**, **`POST /gear`**, **`POST /gear/:gearId/rent`**, **`GET /gear/rentals`**: list/detail/rental flows aligned with Prisma (`GearItem`, `GearRental`); rental pool via **`isRental`**; UI uses server truth (no optimistic fake saves on failure).

## Onboarding Center (`.../dashboard/onboarding/*`)

- Overview, templates list, reports, notifications, approvals, staff: **no mock fallbacks** on API failure (empty states + banners).
- **Template detail** (`.../onboarding/templates/[templateId]/page.tsx`): **`GET /onboarding/templates/:id`** resolves by **template UUID** or numeric id, **scoped to tenant `dropzoneId`**; response includes **`applicationsCount`**, **`completionRate`**, **`steps`**, recent **`applications`** with **`user`**; UI maps steps and applicants from the API (no `mock-data`).

## Not in this checkpoint

Broader Phase 6 items (events, experts, jobs, shop, accommodation, deeper manifest UX) remain as listed in `SkyLara_Implementation_Phases.md`.
