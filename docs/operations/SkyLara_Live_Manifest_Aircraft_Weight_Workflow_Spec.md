# SkyLara Live Manifest, Aircraft, Weight, and Crew Workflow Spec

## Purpose
Define the connected live-operations workflow for:
- manifest quick actions
- hold and delay actions
- aircraft assignment
- pilot and second crew assignment
- jumper operational weight
- payload and seat margin logic
- flight hour logging
- live operational audit trail

## Product principle
A load card is an operational control unit, not just a display card.

## Core live dashboard structure

### Operations overview bar
Should show:
- DZ status
- weather state
- active holds
- active aircraft
- loads in progress
- next takeoff
- jumpers on site
- pilots on duty
- open operational issues

### Aircraft lane view
Each aircraft lane should show:
- aircraft tail / label
- assigned pilot
- second pilot or assistant if assigned
- aircraft status
- next load
- payload weight
- estimated departure
- flight hours today

### Load card grid
Each load card should show:
- load number
- aircraft
- pilot
- jumper count
- total payload estimate
- readiness state
- weather state
- boarding state
- hold/delay state

## Manifest quick actions
Every live manifest card should support:
- Hold load
- Delay 5 min
- Delay 10 min
- Delay 15 min
- Custom delay
- Resume
- Board now
- Close load
- Reopen load
- Move jumper
- Remove jumper
- Change aircraft
- Change pilot
- Add note

## Hold workflow
Hold is a structured operational action.

### Hold reasons
Support:
- Weather hold
- ATC hold
- Aircraft issue
- Pilot unavailable
- Refuel delay
- Jumper missing
- Gear check issue
- Safety review
- Runway / landing area issue
- Other

### Hold fields
- reason
- expected duration
- free note
- createdBy
- createdAt
- resolvedBy
- resolvedAt
- linked loads affected

## Delay workflow
Delay should be a fast action with minimal friction.

### Quick delay choices
- 5 min
- 10 min
- 15 min
- Custom

### Delay effects
- estimated departure updates
- downstream load projections update
- linked aircraft timing updates
- jumper wait state updates
- optional notifications trigger

## Load lifecycle
Recommended states:
- DRAFT
- OPEN
- FILLING
- READY
- BOARDING
- CLOSED
- TAXI
- AIRBORNE
- COMPLETED
- DELAYED
- HELD
- CANCELLED

Held and Delayed require:
- reason
- timestamp
- actor
- optional note

## Weight and balance logic

### Jumper operational weight
For every skydiver:
operational weight = body weight + equipment weight

Default equipment weight:
- 12 kg

Example:
- body weight = 80 kg
- equipment weight = 12 kg
- operational weight = 92 kg

This must be shown clearly in the UI and API.

### Included in payload
Payload should include:
- each jumper operational weight
- tandem student operational weight
- tandem instructor operational weight
- videographer operational weight
- coach operational weight
- pilot weight
- second pilot weight if present
- pilot assistant / crew weight if present

### Separate indicators
The system must show both:
- seats remaining
- weight margin remaining

A load may still have seats but no safe payload margin.

## Aircraft and pilot workflow

### Pilot profile operational fields
- body weight
- approved aircraft types
- duty status
- assigned aircraft
- flight hours today
- cycles today

### Aircraft assignment
Each active aircraft should support:
- one pilot
- second pilot nullable
- assistant crew nullable

When assigned, crew weight is included automatically in payload.

## Flight hour tracking
For each aircraft cycle, log:
- aircraftId
- loadId
- pilotId
- secondPilotId nullable
- assistantCrewId nullable
- takeoffAt
- landingAt
- blockDuration
- payloadEstimate
- jumperCount

### Derived pilot summaries
- hoursToday
- hoursWeek
- hoursMonth
- cyclesToday

### Derived aircraft summaries
- totalHoursToday
- totalTurnsToday
- maintenance progression later

## Required data at user level
To support manifesting safely, the system should know:
- body weight
- default operational equipment weight = 12 kg
- license/readiness state
- discipline
- jump type
- special restrictions if any

## Smart operational warnings
Support warnings for:
- load overweight
- weight margin low
- seats available but payload full
- pilot missing
- second pilot required but missing
- pilot not approved for aircraft
- held load unresolved too long
- delayed load creating aircraft conflict
- jumper missing readiness requirement

## Best placement in SkyLara

### Manifest dashboard
Primary home for:
- hold/delay actions
- load states
- pilot reassignment
- payload and seat summary
- boarding readiness

### Aircraft dashboard
Primary home for:
- aircraft lane view
- crew assignment
- flight hours
- payload by cycle
- operational status

### Jumper profile
Primary home for:
- body weight
- default gear allowance explanation
- readiness and manifest suitability

### Operational settings
Dropzone can define:
- default gear allowance weight (default 12 kg)
- tandem / special category overrides later
- payload warning thresholds
- hold reason taxonomy
- quick delay options

## Required models

### load_hold_events
- id
- loadId
- holdReason
- note
- expectedDurationMinutes
- createdByUserId
- createdAt
- resolvedByUserId
- resolvedAt

### aircraft_assignments
- id
- aircraftId
- pilotId
- secondPilotId nullable
- assistantCrewId nullable
- activeFrom
- activeTo nullable

### load_participant_weights
- id
- loadId
- userId
- bodyWeightKg
- equipmentWeightKg default 12
- operationalWeightKg
- roleOnLoad

### flight_cycles
- id
- aircraftId
- loadId
- pilotId
- secondPilotId nullable
- assistantCrewId nullable
- takeoffAt
- landingAt
- durationMinutes
- payloadKg
- jumperCount

## Required APIs

### Manifest actions
- POST /loads/:id/hold
- POST /loads/:id/resume
- POST /loads/:id/delay
- POST /loads/:id/board
- POST /loads/:id/change-aircraft
- POST /loads/:id/change-pilot
- POST /loads/:id/add-note

### Weight/payload
- GET /loads/:id/payload
- GET /aircraft/:id/payload-status

### Aircraft crew
- GET /aircraft/:id/assignment
- POST /aircraft/:id/assignment
- PATCH /aircraft/:id/assignment

### Flight cycles
- POST /aircraft/:id/flight-cycles/start
- POST /aircraft/:id/flight-cycles/complete
- GET /pilots/:id/flight-hours
- GET /aircraft/:id/flight-hours

## UX rule
The most frequent operational actions should be one tap or one fast action sheet away.

## Audit rule
All state-changing operations in this workflow must be auditable.
