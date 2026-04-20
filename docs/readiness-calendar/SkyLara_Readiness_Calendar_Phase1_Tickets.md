# SkyLara Readiness Calendar Phase 1 Tickets

## Phase 1 Goal
Ship the first usable version of Readiness Calendar with:
- configurable booking types
- camp creation
- day start and arrival logic
- bookings
- participant roster
- basic readiness badges
- calendar views

Do not include full reminder sending, live ops intelligence, or deep manifest coupling yet.

---

## Ticket RC-01 — Add schema foundations
### Scope
- BookingType
- BookingPolicy
- ReminderProfile
- enums
- Dropzone and User back-relations

### Acceptance Criteria
- prisma migrate dev succeeds
- prisma generate succeeds
- typecheck clean
- no unrelated schema regressions

---

## Ticket RC-02 — Add camp schema
### Scope
- Camp
- CampDay
- coach lead relation
- day start config
- arrival lead config
- first jump mode fields

### Acceptance Criteria
- can create camp in DB
- can create multi-day camp
- can store per-day operational start
- can store arrival lead and first jump mode

---

## Ticket RC-03 — Add booking schema
### Scope
- Booking
- BookingParticipant
- Team

### Acceptance Criteria
- can create direct booking
- can create camp-linked booking
- can create group booking
- can assign team and participant position

---

## Ticket RC-04 — Add readiness schema
### Scope
- PaymentReadiness
- TicketReadiness
- PackerPreference
- ReadinessAudit

### Acceptance Criteria
- participant can have paid/unpaid state
- participant can have ticket state
- participant can have self-pack / needs-packer / undecided state
- audit row can be recorded

---

## Ticket RC-05 — Admin Booking Types API
### Scope
- create booking type
- list booking types
- update booking type
- deactivate booking type

### Acceptance Criteria
- CRUD works for dropzone-scoped booking types
- ratio and default ops fields are editable

---

## Ticket RC-06 — Camps API
### Scope
- create camp
- list camps
- get camp detail
- update camp
- publish/unpublish camp
- create/edit camp days

### Acceptance Criteria
- camp can be created with coach lead and booking type
- camp days can override operational start and arrival lead

---

## Ticket RC-07 — Bookings API
### Scope
- create booking
- list bookings
- get booking detail
- update booking
- attach participants

### Acceptance Criteria
- booking reference generated
- booking status and readiness status returned
- booking linked to camp or direct coach session

---

## Ticket RC-08 — Calendar query API
### Scope
- calendar range query
- support day/week/month views
- filters for coach, camp, booking type, readiness, payment, ticket

### Acceptance Criteria
- returns compact event shape for UI
- supports time-range filtering
- supports filter combinations

---

## Ticket RC-09 — Booking Types Dashboard UI
### Scope
- admin page for booking types
- create/edit form
- list table

### Acceptance Criteria
- admin can add new custom coach/camp format without code
- form supports ratio, defaults, policy, reminder references

---

## Ticket RC-10 — Camps List UI
### Scope
- upcoming/active/completed tabs
- card or table view
- quick status summaries

### Acceptance Criteria
- camps display coach, dates, ratio, readiness summary, capacity

---

## Ticket RC-11 — Camp Detail UI
### Scope
- overview tab
- schedule tab
- roster tab
- payments summary block
- tickets summary block
- readiness summary block

### Acceptance Criteria
- per-day start and arrival settings visible
- roster shows participant operational fields

---

## Ticket RC-12 — Calendar Home UI
### Scope
- agenda/day/week/month views
- filter rail
- event chips/cards
- right-side summary panel

### Acceptance Criteria
- renders bookings and camps from API
- supports navigation and filters
- does not need full live sync in Phase 1

---

## Ticket RC-13 — Booking Detail UI
### Scope
- header
- participant cards
- payment status block
- ticket status block
- packer mode block
- readiness badge block

### Acceptance Criteria
- a staff user can open one booking and understand readiness quickly

---

## Ticket RC-14 — Readiness badge rules
### Scope
- compute basic badge state from existing fields
- Ready
- Warning
- Blocked

### Suggested v1 logic
Ready:
- paid or allowed by policy
- tickets sufficient or exempt
- no manual block reason

Warning:
- deposit only
- low ticket balance
- undecided packer mode

Blocked:
- insufficient tickets
- unpaid where payment is required
- explicit manual block reason

### Acceptance Criteria
- badge visible in booking cards, roster, and calendar detail

---

## Ticket RC-15 — Seed data and QA fixtures
### Scope
- create demo booking types
- create demo camps
- create demo bookings
- create mixed readiness participant states

### Acceptance Criteria
- demo data supports UI walkthrough immediately after migration

---

## Ticket RC-16 — Phase 1 QA script
### Scope
- create booking type
- create camp
- add camp day
- create booking
- add participant
- set paid/unpaid
- set ticket state
- set packer mode
- verify readiness badges
- verify calendar rendering

### Acceptance Criteria
- written QA checklist exists
- staging walkthrough can be completed by product/ops

---

## Recommended coding order
1. RC-01
2. RC-02
3. RC-03
4. RC-04
5. RC-15
6. RC-05
7. RC-06
8. RC-07
9. RC-08
10. RC-09
11. RC-10
12. RC-11
13. RC-12
14. RC-13
15. RC-14
16. RC-16

---

## Definition of Done for Phase 1
Phase 1 is done when:
- admin can create booking types without code
- admin can create camps and camp days
- bookings can be created and linked to camps or coaches
- roster shows participant operational fields
- calendar shows camps and bookings
- readiness badges appear consistently
- sample data exists for walkthrough
- schema, API, and web typechecks are clean

