# SkyLara Docs-Only Gap Audit Report

## What was audited
This report was produced from the uploaded archive only.

The archive contains documentation files but does not contain the actual application source tree (`apps/api`, `apps/web`, `apps/mobile`, `prisma/schema.prisma`, route files, page files, tests, CI workflow files, etc.).

Because of that, this report can:
- cross-check docs against other docs
- identify likely gaps and partial areas from the docs' own claims
- prioritize what should be verified in the real repo

This report cannot honestly confirm:
- which APIs currently exist in code
- whether localhost currently runs
- whether mobile screens compile
- whether web routes render
- whether docs match real source files today

---

## High-confidence findings from the docs themselves

### 1. Mobile is the largest honest implementation gap
Repeated across:
- `ARCHITECTURE_CURRENT_STATE.md`
- `SkyLara_Current_Gap_Checklist.md`
- `Mobile_Gap_Analysis.md`
- `Mobile_Implementation_Plan.md`

Main issues called out by the docs:
- mobile offline is partial, not equivalent to web
- mobile query-cache persistence is not wired
- WatermelonDB is scaffolded but inactive
- mobile uploads are not fully offline-safe
- persona-specific onboarding is largely incomplete
- event registration and booking/payment subflows are incomplete
- shop / marketplace mobile surfaces are missing
- booking payment completion is incomplete

### 2. Special-load meteo eligibility is not fully wired into manifest
Docs consistently say:
- evaluator exists
- dry-run endpoint exists
- main manifest gate chain wiring is still partial / not connected

### 3. Some platform surfaces exist in docs/specs but are still partial in product reality
Examples repeatedly flagged as partial or scaffolded:
- `/me/data-export`
- policy enforcement variants such as `DZ_BLOCK`
- meteo re-eligibility scheduler
- legacy meteo override coexistence
- policy templates still in draft state
- some marketplace / shop / venue-ad surfaces

### 4. OpenAPI / Swagger remains a recommended next slice
The docs point to API documentation as a high-value next step because there are many endpoints and developer friction remains high.

### 5. Readiness Calendar is still planning-stage in the archive
The Readiness Calendar docs are strong and well structured, but they remain design / execution-package material in this archive, not verified implementation evidence.

---

## Smart priority order based on the docs

### Priority 1 — Mobile parity and mobile truthfulness
Why:
- largest repeated gap
- affects real operator and athlete experience
- repeatedly called out as the biggest current truth-gap

Focus:
- query cache persistence
- upload queue / offline uploads
- WatermelonDB decision
- booking payment completion
- onboarding completion
- event registration/payment flows

### Priority 2 — Manifest + meteo hard wiring
Why:
- ops-critical
- safety-adjacent
- explicitly flagged as partial

Focus:
- special-load / beach-demo gating in real manifest path
- scheduler enablement decisions
- operator verification

### Priority 3 — API documentation and contract clarity
Why:
- helps web + mobile move faster together
- reduces drift between docs and implementation

Focus:
- OpenAPI / Swagger
- route-by-route contract verification
- typed client generation later

### Priority 4 — Readiness Calendar implementation
Why:
- strategically strong
- but should be built on top of verified schema/API/workflow truth

Focus first:
- BookingType
- Camp
- CampDay
- policy/reminder profiles
- then bookings/participants later

---

## What needs the real repo to verify next

To make this truly actionable, the next audit must run against the actual source code and localhost, not docs only.

Required inputs:
- full SkyLara repo or mounted project folder
- `apps/api`
- `apps/web`
- `apps/mobile`
- `prisma/schema.prisma`
- package.json scripts
- CI workflow files

Then the real cross-check can answer:
- which MD specs are already implemented
- which APIs are missing
- which web pages exist vs do not exist
- which mobile routes/screens exist vs do not exist
- which docs are stale
- which slices can be safely implemented next

---

## Recommended audit workflow on the real repo

### Step 1
Inventory docs by domain:
- architecture/current-state
- API
- mobile
- manifest/meteo
- readiness calendar
- safety/policies

### Step 2
Inventory real code by domain:
- Prisma models
- Fastify route modules
- service files
- web pages/components
- mobile screens/routes

### Step 3
Create a matrix:
- doc claims live
- actually live in code
- partial in code
- not implemented
- stale docs

### Step 4
Verify localhost:
- API boots
- web boots
- mobile typecheck passes
- major routes/pages load

### Step 5
Produce smart execution list:
- doc fixes
- missing APIs
- missing mobile screens
- missing web surfaces
- required tests

---

## Best next action

Run a code-backed implementation audit against the actual SkyLara repo.

This docs-only archive is good enough to rank priorities and expose likely gaps, but not good enough to honestly say “all APIs are created and updated and documented and pushed to localhost.”

