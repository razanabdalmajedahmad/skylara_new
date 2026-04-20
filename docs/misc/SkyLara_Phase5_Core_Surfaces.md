# SkyLara Phase 5 — Core surfaces

**Status:** Complete — 2026-04-12  
**Scope:** Home (dashboard), profile, weather, logbook / jump logging.

## What changed

### Logbook (staff dashboard + athlete app)

- **`GET /logbook`** now includes **`dropzone`** (`name`, `slug`) on each entry for correct labels.
- **Staff** (`app/apps/web/src/app/dashboard/logbook/page.tsx`): Removed static **mock stats**; loads **`/logbook`** + **`/logbook/stats`**; maps Prisma fields (freefall **seconds** → display **minutes**); loading and **`PageError`** / **`PageEmpty`** from `@repo/ui`.
- **Athlete** (`app/apps/web/src/app/app/logbook/page.tsx`): Replaced invalid **`/logbook/entries`** with **`/logbook`** + **`/logbook/stats`**; same empty/error patterns.

### Profile & weather

- **Profile** (`dashboard/profile/page.tsx`): Already used **`GET/PATCH /users/me`** — no change.
- **Weather** (`dashboard/weather/page.tsx`): Already server-backed with retry — no change.

### Dashboard home

- **Operational** fetches (`/loads`, `/queue`, `/weather`, …) unchanged; fallback arrays remain **empty** with existing “stale/fallback” messaging when APIs fail.

## QA

- [ ] Staff logbook shows real totals from **`/logbook/stats`** after seed data exists.
- [ ] Athlete logbook lists entries when **`GET /logbook`** returns data.
- [ ] Add Jump still **`POST /logbook`** (requires valid **`dropzoneId`** context in JWT where enforced).
