# SkyLara Manifest Recovery & Re-Manifest PRD

## Product Name
SkyLara Manifest Recovery & Re-Manifest

## Purpose
Add a post-exit, post-aircraft-landing operational recovery layer that ensures SkyLara does not treat a load as truly closed until all manifested persons are accounted for and appropriately resolved.

This module must control when jumpers are eligible to manifest again after their previous load, based on real accountability and recovery status.

---

## Problem Statement
In many operations, manifest flow focuses heavily on:
- creating loads
- checking in jumpers
- boarding
- dispatch
- exit order
- load state transitions before jump run

But a strong manifest system also needs a structured flow **after exit** and **after aircraft landing**.

The current operational gap is:
- aircraft may land back at the DZ
- jumpers may still be under canopy, off-DZ, injured, delayed, or unresolved
- manifest may reopen jumpers too early
- there may be no explicit operator workflow confirming that everyone is safely landed and accounted for

SkyLara should close that gap.

---

## Operational Principle
A load is not operationally complete only because the aircraft landed.

A load should be considered fully closed only when:
- the aircraft has landed or the flight is otherwise operationally resolved
- every manifested jumper from that pass is accounted for
- any exception cases are recorded and resolved or actively held
- only then are jumpers automatically re-eligible for re-manifest

---

## Why this matters
This product aligns with real operational accountability.

Operational guidance used in the sport requires:
- manifest details to remain available on the ground
- descents to be monitored from the ground while skydiving is in progress
- a responsible senior operational person to account for all members of a pass after landing
- incident and exception cases such as reserve deployments, off-field landings, or medical attention to be explicitly reported and tracked

This means the product should not reopen jumpers casually just because a plane is back on the ground.

---

## Product Goal
Build a recovery and accountability layer inside manifest so SkyLara can:

- track post-exit jumper recovery status
- track aircraft landing separately from jumper landing/recovery
- prevent unsafe or premature re-manifest
- record incidents and operational exceptions
- make accountability visible to manifest, DZ control, and safety/ops staff
- close loads only when all jumpers are accounted for

---

## Primary Roles

### Manifest Staff
Can:
- see recovery board
- confirm recovery states
- hold or clear jumper re-manifest eligibility
- close load recovery when all jumpers are accounted for

### DZ Controller / Ground Control
Can:
- monitor descents
- mark landing status
- flag off-DZ landing
- flag incident or medical attention
- confirm recovery completion

### S&TA / Safety Role
Can:
- review exception cases
- apply or remove safety hold
- view incident-linked recovery history

### Instructor / Coach / Organizer
Can:
- view their jumper/group recovery state
- see whether participants are eligible to manifest again

### Jumper
Can optionally:
- see own post-load status
- receive notification when re-opened for manifest

---

## Scope

### In scope
- post-load recovery board
- aircraft landed status
- jumper landing/accountability statuses
- exception handling (off-DZ, medical, reserve ride, unresolved)
- re-manifest eligibility gate
- load closure based on accountability
- web dashboard support
- mobile support for quick field updates
- audit trail and notifications

### Out of scope for first slice
- fully automated geolocation landing confirmation
- hardware integration
- SAR workflow beyond ops notes and hold states
- legal/counsel policy wording certification

---

## Core Product Rules

1. Aircraft landing is not the same as jumper recovery completion.
2. A jumper cannot be automatically re-manifested until positively accounted for.
3. Exception cases must explicitly block re-manifest until cleared.
4. Load closure requires all manifested people to be resolved.
5. Every manual recovery action must be auditable.
6. The UI must explain why a jumper is or is not eligible to manifest again.

---

## State Model

## Load Recovery States
- `IN_AIR`
- `AIRCRAFT_LANDED`
- `CANOPY_RECOVERY_IN_PROGRESS`
- `ALL_JUMPERS_ACCOUNTED_FOR`
- `LOAD_EXCEPTION_OPEN`
- `LOAD_RECOVERY_CLOSED`

## Jumper Recovery States
- `EXITED`
- `UNDER_CANOPY`
- `LANDED_ON_DZ`
- `LANDED_OFF_DZ`
- `RETURNED_TO_DZ`
- `RECOVERED`
- `MEDICAL_ATTENTION`
- `CUTAWAY_EVENT`
- `NOT_ACCOUNTED_FOR`
- `ACCOUNTED_FOR`
- `HELD_FROM_REMANIFEST`
- `ELIGIBLE_FOR_REMANIFEST`

## Exception Types
- `OFF_DZ_LANDING`
- `RESERVE_DEPLOYMENT`
- `AAD_FIRE`
- `CUTAWAY`
- `MEDICAL`
- `MISSING_CANOPY_CONFIRMATION`
- `DELAYED_PICKUP`
- `OTHER_SAFETY_HOLD`

---

## Main Workflow

## 1. Load exits complete
When the last jumper exits:
- load enters `IN_AIR`
- all slots become `EXITED`
- manifest enters recovery tracking mode

## 2. Aircraft lands
When the aircraft returns:
- operator marks `AIRCRAFT_LANDED`
- this updates aircraft turnaround state only
- jumpers are not yet auto-cleared

## 3. Ground monitoring and landing confirmation
DZ control or manifest tracks each manifested person:
- landed on DZ
- landed off DZ
- not yet seen
- reserve ride
- injury or medical
- already returned / recovered

## 4. Exception handling
If a jumper is off-DZ, injured, on reserve, delayed, or unresolved:
- create exception record
- mark jumper not eligible to re-manifest
- notify relevant ops / safety role

## 5. Accountability completion
When a jumper is resolved:
- set `ACCOUNTED_FOR`
- set `ELIGIBLE_FOR_REMANIFEST` only if no hold remains

## 6. Load closure
When every slot is either:
- accounted for and clear
- accounted for but held
- accounted for and exception recorded

then the load can move to:
- `ALL_JUMPERS_ACCOUNTED_FOR`
- then `LOAD_RECOVERY_CLOSED`

---

## Re-Manifest Gate Logic

A jumper may re-manifest only when:
- previous load slot is accounted for
- no active recovery hold exists
- no open medical or safety exception exists
- no unresolved off-DZ recovery exists
- no reserve/cutaway hold remains uncleared

A jumper must be blocked from re-manifest when their last active slot is any of:
- `EXITED`
- `UNDER_CANOPY`
- `LANDED_OFF_DZ`
- `NOT_ACCOUNTED_FOR`
- `MEDICAL_ATTENTION`
- `CUTAWAY_EVENT`
- `HELD_FROM_REMANIFEST`

---

## UI / UX

## A. Recovery Board
A live board for each active/recent load.

### Summary header
Show:
- load number
- aircraft landed yes/no
- total manifested
- landed on DZ count
- landed off DZ count
- unresolved count
- held count
- all accounted for yes/no

### Jumper rows/cards
Each row/card shows:
- jumper name
- slot number / group
- last seen state
- landing state
- exception badge if any
- accounted-for state
- re-manifest eligibility
- last update time
- updated by

### Quick actions
- Mark landed on DZ
- Mark landed off DZ
- Mark returned
- Mark recovered
- Mark medical attention
- Mark reserve ride
- Hold from re-manifest
- Clear for re-manifest

---

## B. Jumper Detail Drawer
When opened, show:
- last load
- exit time
- landing time
- landing outcome
- off-DZ notes
- incident notes
- gear / cutaway note
- who confirmed accountability
- re-manifest decision
- audit timeline

---

## C. Manifest Board Integration
If a jumper tries to manifest again while unresolved, show:
- "Cannot manifest: previous load recovery not closed"
- exact blocker reason
- who can override if policy allows

---

## D. Mobile Recovery Flow
Fast-tap field UI for DZ control / manifest / ops roles:
- list of active load jumpers
- one-tap landed on DZ
- one-tap landed off DZ
- one-tap returned
- one-tap hold from re-manifest
- one-tap clear when safe

This is important because recovery updates often happen away from desks.

---

## Data Model Proposal

## load_recoveries
Fields:
- id
- load_id
- aircraft_landed_at
- recovery_status
- all_jumpers_accounted_for_at nullable
- recovery_closed_at nullable
- recovery_closed_by_user_id nullable
- notes nullable
- created_at
- updated_at

## load_recovery_slots
Fields:
- id
- load_recovery_id
- slot_id
- user_id nullable
- recovery_state
- landing_outcome nullable
- landed_at nullable
- accounted_for_at nullable
- accounted_for_by_user_id nullable
- re_manifest_eligible_at nullable
- held_from_remanifest boolean
- hold_reason nullable
- created_at
- updated_at

## load_recovery_exceptions
Fields:
- id
- load_recovery_slot_id
- exception_type
- severity
- active
- occurred_at
- resolved_at nullable
- resolved_by_user_id nullable
- notes nullable
- created_at
- updated_at

## load_recovery_audits
Fields:
- id
- load_recovery_slot_id nullable
- load_recovery_id nullable
- changed_by_user_id nullable
- action
- old_value nullable
- new_value nullable
- reason nullable
- created_at

---

## API Proposal

## Recovery endpoints
- `POST /loads/:id/aircraft-landed`
- `GET /loads/:id/recovery-board`
- `POST /loads/:id/close-recovery`

## Slot recovery endpoints
- `POST /loads/:id/slots/:slotId/landed-on-dz`
- `POST /loads/:id/slots/:slotId/landed-off-dz`
- `POST /loads/:id/slots/:slotId/returned`
- `POST /loads/:id/slots/:slotId/recovered`
- `POST /loads/:id/slots/:slotId/incident`
- `POST /loads/:id/slots/:slotId/hold-remanifest`
- `POST /loads/:id/slots/:slotId/clear-remanifest`

## Eligibility endpoint / service
- `GET /manifest/re-manifest-eligibility/:userId`
or internal service call used by the existing self-manifest / add-to-load flow.

---

## Notification Rules

### Notify manifest when:
- all jumpers from a load are accounted for
- a jumper is still unresolved after aircraft landed
- a jumper is held from re-manifest

### Notify safety/ops when:
- medical attention is logged
- reserve/cutaway is logged
- off-DZ recovery remains open

### Notify jumper optionally when:
- they are held from re-manifest
- they are cleared for re-manifest again

---

## Audit Requirements
Every recovery change must log:
- who changed it
- when
- previous state
- new state
- exception type if relevant
- hold applied or removed
- note/reason where applicable

---

## Permissions

### Manifest Staff
Can:
- mark landings
- mark returned/recovered
- apply hold
- clear for re-manifest if policy allows

### DZ Control / Ground Control
Can:
- update live landing/recovery states
- flag unresolved cases

### Safety role / S&TA
Can:
- review and close incident-related holds
- resolve reserve/cutaway or medical-related restrictions

### Regular jumper
Cannot directly clear themselves for re-manifest.

---

## Reporting / Analytics
Useful metrics:
- average recovery closure time per load
- unresolved jumper incidents per month
- off-DZ landing count
- reserve/cutaway recovery count
- re-manifest holds by reason
- time from aircraft landing to all-jumpers-accounted-for

---

## Implementation Phases

## Phase 1
- recovery data model
- recovery board web UI
- aircraft landed action
- jumper landing status actions
- re-manifest gate in manifest service
- audit trail

## Phase 2
- mobile quick-action support
- notifications
- exception analytics
- richer operator dashboard summaries

## Phase 3
- tighter manifest/live-board integration
- optional geolocation/landing confirmation aids
- automated unresolved-jumper escalation rules

---

## Definition of Done
This module is only complete when:
- aircraft landing can be marked separately from jumper recovery
- every jumper from a load can be tracked through recovery states
- jumpers are blocked from re-manifest until accounted for
- exceptions create explicit holds
- all accountability actions are auditable
- load closure reflects actual jumper accountability, not only aircraft state
- web UI works for manifest/DZ control
- mobile support exists for fast field updates

---

## Final Product Statement
SkyLara Manifest Recovery & Re-Manifest should ensure that after each load:

- the aircraft is operationally recovered
- every manifested jumper is accounted for
- exceptions are explicitly handled
- only then are jumpers reopened for manifest

This turns post-landing accountability into a first-class operational workflow instead of an informal manual habit.

