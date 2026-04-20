# SkyLara Seed Data Testing Spec

Version: 2026-04-19.v1  
Owner: SkyLara Product / Platform / QA  
Status: Draft for implementation  
Purpose: Build a realistic, repeatable, end-to-end seed and test-data cycle for SkyLara across dashboard, mobile, manifest, events, waivers, check-in, gear, and Copilot.

## 1. Objective

Create a complete seeded world for SkyLara that allows the team to test real user journeys, staff workflows, operational dashboards, event flows, manifest readiness, waivers, rentals, and Copilot context quality.

This is not a random data dump. The seeded data must be coherent, realistic, and designed for product testing.

## 2. Core requirements

The seed/test-data implementation must:
- audit what already exists first
- be additive-first
- reuse existing schema, enums, relations, and patterns
- avoid breaking current dev and test flows
- be realistic for a skydiving platform
- create meaningful scenarios instead of empty placeholders
- support both dashboard and mobile testing
- improve Copilot context quality for operational and user-facing questions

## 3. Implementation prompt

Use the following prompt as the working implementation brief for Cursor, Claude Code, or Codex.

```text
You are working inside the SkyLara monorepo.

Task:
Design and implement a complete, realistic, repeatable seed/test-data cycle for SkyLara so the product can be tested end to end across dashboard and mobile.

Important rules:
- Audit existing schema, seeds, factories, fixtures, and existing data conventions first
- Do not break current dev/test flows
- Be additive-first
- Reuse existing enums, models, naming, and relations where possible
- If something already exists, extend it instead of rebuilding
- Keep seed data realistic for a skydiving platform
- Make the seeded world coherent, not random

Goal:
Create a full seed dataset and seed workflow that lets us test:
- authentication and roles
- dashboard pages
- mobile pages
- dropzone selection
- manifest and load flows
- check-in and waiver flows
- weather and hold flows
- events and boogies
- customers and staff management
- gear and rental workflows
- Copilot context quality
- reporting and analytics surfaces

Deliverables:
1. Audit report of what seed/test-data already exists
2. Seed design plan
3. Implemented seed/factory updates
4. Example test accounts
5. Clear rerun/reset instructions
6. Summary of what can now be tested end to end

Build a realistic seeded world with these areas:

1) Dropzones
Create multiple realistic dropzones with different profiles:
- one flagship busy DZ
- one medium regional DZ
- one event-heavy DZ
- one training-focused DZ
- one inactive or lightly configured DZ for edge cases

For each dropzone, seed:
- name
- location
- timezone
- aircraft
- landing areas
- operational status
- basic weather context if schema supports it
- manifest/ops settings if supported
- Copilot eligibility placeholder settings if supported

2) Users and roles
Seed a full user matrix with realistic roles:
- Platform Admin
- Dropzone Owner / Manager
- Manifest staff
- Operations staff
- Pilot
- Instructor / Coach
- Packer
- Gear / loft staff
- Customer support / admin staff
- Skydiver customers
- New user with incomplete profile
- Suspended / blocked user for edge-case testing

For each user, include where supported:
- name
- email
- role
- assigned dropzone
- JWT/login-compatible credentials if the project supports seeded passwords
- profile completeness differences
- jump count bands
- license bands
- disciplines
- waiver state
- check-in state
- account status

Create clear test credentials grouped by role.

3) Customers / skydivers
Seed skydivers with varied scenarios:
- fully ready to manifest
- missing waiver
- missing check-in
- expired or incomplete status if schema supports it
- beginner
- intermediate
- experienced angle / freefly flyer
- tandem or student-like record if supported
- user assigned to one DZ but visiting another DZ
- event participant
- gear renter

4) Events / boogies / camps
Seed multiple realistic events:
- boogie
- coaching camp
- canopy course
- tunnel camp
- seasonal fun-jump weekend
- invite-only advanced event if supported

For each event:
- host dropzone
- start/end dates
- visibility
- participant capacity
- organizer / coach
- participant list
- eligibility hints if supported
- status: upcoming, live, completed, cancelled edge case

5) Aircraft / loads / manifest
Seed operational manifest data:
- aircraft by dropzone
- active and inactive aircraft
- several loads in different statuses:
  - planned
  - boarding
  - in air
  - landed
  - delayed
  - held
  - completed
- varied slot fill states
- staff assignments
- customer assignments
- one load with a hold reason
- one load with missing requirements edge case
- one special/demo/training load if schema supports it

6) Weather / holds / ops alerts
Seed enough data to test:
- weather dashboard
- holds
- release status
- ops alerts
- manifest blockers
- active warning banner behavior

Include examples like:
- wind hold
- weather caution
- temporary operational delay
- released hold history if schema supports it

7) Waivers / check-in
Seed mixed readiness states:
- signed waiver
- unsigned waiver
- check-in complete
- check-in blocked
- user with all green
- user with one blocker
- event participant blocked by missing waiver

8) Gear / rentals / rig workflows
Seed realistic gear data if supported:
- rental rigs
- different canopy/container sizes
- gear availability states
- packed / unavailable / in loft / maintenance if schema supports it
- gear assigned to users
- user using rental gear
- coach/staff-owned gear examples if relevant

9) Staffing and operational relationships
Seed staff relationships where supported:
- instructors attached to DZs
- pilots attached to aircraft or DZs
- manifest staff scheduled
- coach assigned to event/camp
- packer/loft workflow examples if supported

10) Copilot usefulness
Seed data so Copilot can answer realistic questions such as:
- who is missing a waiver
- what loads are blocked
- what events are upcoming
- which DZ has the most active loads
- which users still need check-in
- which gear is available for rental
- which event participants are not ready

Implementation approach:
- First inspect current Prisma schema, existing seed files, fixtures, factories, and auth assumptions
- Then propose the minimum additive structure needed
- Prefer factories/helpers over one giant hardcoded file if the repo style supports that
- Make reruns deterministic where possible
- Avoid fragile references
- Keep IDs stable only if the project already relies on stable IDs
- If soft-delete exists, respect it
- If there are existing cleanup helpers, use them

Output required from you:
A. Audit of current seed situation
B. Proposed seed matrix
C. Implemented files changed
D. Seeded test accounts table
E. What pages/flows are now testable
F. Any schema gaps discovered that block realistic test data

Success criteria:
- app can boot against seeded data
- dashboard has meaningful content, not empty states everywhere
- mobile has meaningful test users and dropzone context
- manifest and event workflows are testable
- waiver/check-in edge cases are testable
- Copilot has rich enough data to answer contextual questions
- seeded dataset is coherent and realistic

Do not stop at vague suggestions.
Actually inspect the repo and implement the seed/test-data cycle.
If you hit a schema gap, document it clearly and continue with the maximum valid implementation.
```

## 4. Test coverage goals

The seeded world should let the team validate:

### Dashboard
- admin dashboard cards and tables
- platform management views
- manifest and load state visibility
- weather and holds
- staffing and user views
- settings and feature-gated areas
- AI/Copilot surfaces with meaningful data

### Mobile
- login and role-based behavior
- discover and dropzone selection
- waiver status
- check-in readiness
- event discovery and participation
- user-specific manifest readiness guidance
- dropzone-specific Copilot behavior

### Operational flows
- active vs inactive aircraft
- load lifecycle transitions
- hold and release visibility
- blocked users
- missing waiver scenarios
- incomplete check-in scenarios
- rental and gear availability

### Copilot
- operations questions
- readiness questions
- event questions
- staff and dropzone awareness questions
- route and workflow questions
- edge cases where live context is missing or stale

## 5. Seed design principles

The implementation should follow these principles:
- coherent world-building
- realistic roles and relationships
- mixed good and bad states for edge-case testing
- enough volume to make reports and dashboards useful
- deterministic reruns where practical
- explicit documentation of test accounts and supported flows

## 6. Recommended output package

The final implementation should ideally produce:
- updated seed files or factories
- reset/reseed command documentation
- test accounts list
- scenario matrix for QA
- notes on schema gaps and deferred items

## 7. Suggested follow-up docs

After implementation, create or update:
- `SkyLara_Test_Accounts_and_Scenarios.md`
- `SkyLara_Seed_Runbook.md`
- `SkyLara_Copilot_Test_Questions.md`

## 8. Definition of done

This seed-data scope is done when:
- the app boots with seeded data
- the seeded dataset is realistic and coherent
- core dashboard pages have meaningful records
- mobile flows can be tested with multiple user states
- manifest and event journeys are testable end to end
- waiver and check-in blockers can be tested deliberately
- gear/rental data exists if supported by schema
- Copilot can answer meaningful contextual questions from the seeded world
