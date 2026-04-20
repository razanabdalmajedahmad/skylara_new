# SkyLara Automated Meteorological Manifest Framework Master Spec

## Purpose
Define a production-grade deterministic subsystem that connects:
- weather
- manifest
- load booking eligibility
- waitlists
- special load rules
- mobile booking
- dashboard operations
- owner/admin policy control
- AI recommendation support

This framework turns weather policy from a manual, subjective process into an auditable, real-time operational gatekeeper.

## Product goals
SkyLara must:
- automatically determine if a jumper is eligible to join a load
- explain exactly why a user is blocked or allowed
- support live waitlisting and re-eligibility when weather improves
- support dynamic wind, gust, and crosswind logic
- support special policy types such as beach/demo loads
- support both DZ-level policy control and SkyLara-owner full access
- expose a fast operator workflow for holds, approvals, and mass actions
- preserve audit trails for every operationally meaningful decision

## Authority levels
This subsystem must support:
- SkyLara Owner / Platform Admin with full global visibility and override authority
- Dropzone Owner
- DZ Manager
- S&TA / Safety Lead
- Manifest Staff
- Pilot / Ops Lead where policy allows
- Jumper / Coach / Instructor / Organizer as eligibility-checked users

## Decision layers
The rules engine should evaluate in this order:

### 1. Facility policy
- absolute facility wind max
- gust peak max
- gust spread max
- max crosswind by tier
- landing area heading
- alternate landing area configuration if supported
- special load policies
- override mode settings

### 2. User profile
- license tier
- total jump count
- canopy / wing loading if available
- recent currency
- same-canopy/model currency if required
- water training if required
- special endorsement if required
- discipline if policy depends on it

### 3. Load type
- regular load
- student load
- tandem load
- coach load
- beach/demo load
- special event load

### 4. Live weather
- steady wind
- gust peak
- gust spread
- wind direction
- headwind component
- crosswind component
- confidence
- freshness
- trend direction

## Dynamic threshold matrix
The system must support configurable per-tier thresholds.

Minimum baseline fields:
- licenseTier
- minJumpCount
- maxSteadyWind
- maxGustPeak
- maxGustSpread
- maxCrosswind
- minCurrencyJumps12Months nullable
- minCurrencyJumps60Days nullable
- requiresWaterTraining
- requiresSameCanopyCurrency
- requiresSpecialEndorsement

## Example baseline tiers
- Student
- A
- B
- C
- D
- Tandem
- DZ custom tier

The system should not hardcode one universal global table forever.
The owner or DZ should be able to configure policy profiles safely.

## Weather vector model

### Inputs
- total wind speed
- wind direction
- landing area heading

### Derived values
- angular difference
- headwind component
- crosswind component

### Formula
The engine should compute exact headwind and crosswind components using standard trigonometric resolution.

## Gust logic
Steady wind alone is insufficient.

The system must maintain:
- rolling smoothed steady wind over configurable window
- max gust peak in the same rolling window
- gust spread = gust peak - steady wind

The system must support tier-based lockout when gust spread exceeds allowed policy.

## Operating modes

### Mode A: Fully autonomous
The system can:
- block ineligible users automatically
- prevent joining a load
- remove affected users from future loads if configured
- add users to waitlist
- notify users when conditions improve

### Mode B: S&TA approval mode
The system:
- calculates affected users and loads
- proposes restriction actions
- waits for explicit approval by authorized operator

This should likely be the safest initial production mode for many DZs.

## Eligibility outcomes
Every user-load decision should result in one of:
- ELIGIBLE
- WARNING
- BLOCKED
- WAITLISTED

Each result must include:
- blockingReasonCode
- blockingReasonPlainText
- failedMetric
- currentValue
- allowedValue
- suggestedActionLink if applicable
- policySource

## Mobile and manifest UX requirements

### For jumpers
Show:
- can join / cannot join
- exact reason
- waitlist option if enabled
- notification option
- recheck state
- confidence/freshness label where useful

### For manifest and dashboard
Show:
- who is blocked
- why
- by what metric
- who becomes eligible if weather improves
- active weather hold state
- active policy profile
- affected users by tier
- one-click mass action where authorized

## Special load type: Beach/Demo Load

### Purpose
Allow a designated load to switch from standard DZ weather rules to stricter specialized landing policy.

### Trigger
A load-level toggle:
- isBeachDemoLoad

### Beach/demo policy checks
- stricter license requirements
- water training requirement
- recent currency requirement
- same canopy/model currency if configured
- facility-specific minimum jump count
- special endorsement requirement if configured

### Example logic
When beach/demo toggle is on:
- Students blocked
- A blocked
- B blocked unless specific DZ policy permits and required proofs exist
- C conditionally allowed if all extra criteria pass
- D allowed if criteria pass
- premium coastal DZs may require higher jump counts or stricter endorsements

## Waitlist and re-eligibility
When a user is blocked due to weather:
- optionally auto-add to waitlist
- store reason and time
- re-run eligibility checks periodically or on new weather observations
- notify when eligible again

The system must support:
- per-user waitlist
- per-load waitlist
- recheck-all affected users

## Audit and compliance
All meaningful actions must be auditable:
- weather observation ingestion
- computed vector results
- eligibility decisions
- waitlist additions
- automatic blocks
- automatic removals from load
- approval-mode confirmations
- manual overrides
- special policy activations
- notifications sent

## Manual override protocol
Authorized users must be able to override an otherwise blocked user.

Overrides must include:
- overriddenByUserId
- targetUserId
- targetLoadId or day scope
- reason
- createdAt
- expiresAt optional
- audit trail entry

## Suggested data model

### dz_weather_policy_profiles
- id
- dropzoneId nullable for global owner templates
- profileName
- isDefault
- absoluteFacilityWindMax
- gustPeakMax
- gustSpreadMax
- landingAreaHeading
- mode (AUTONOMOUS / APPROVAL)
- isActive

### dz_weather_threshold_rules
- id
- policyProfileId
- licenseTier
- minJumpCount
- maxSteadyWind
- maxGustPeak
- maxGustSpread
- maxCrosswind
- minCurrencyJumps12Months nullable
- minCurrencyJumps60Days nullable
- requiresWaterTraining
- requiresSameCanopyCurrency
- requiresSpecialEndorsement

### weather_observations_live
- id
- dropzoneId
- observedAt
- steadyWind
- gustPeak
- gustSpread
- windDirection
- source
- confidence
- freshnessLabel

### weather_vector_calculations
- id
- observationId
- landingAreaHeading
- angleDelta
- headwindComponent
- crosswindComponent

### jumper_weather_eligibility
- id
- userId
- dropzoneId
- loadId nullable
- policyProfileId
- result
- blockingReasonCode nullable
- blockingReasonPlainText nullable
- failedMetric nullable
- currentValue nullable
- allowedValue nullable
- checkedAt

### weather_waitlists
- id
- userId
- dropzoneId
- loadId nullable
- reasonCode
- createdAt
- lastRecheckedAt
- notifiedEligibleAt nullable
- status

### load_special_policy_flags
- id
- loadId
- policyType
- isActive
- activatedByUserId
- activatedAt

### manual_weather_overrides
- id
- targetUserId
- targetLoadId nullable
- dropzoneId
- reason
- createdByUserId
- createdAt
- expiresAt nullable

## Suggested APIs

### Policy
- GET /weather/policies
- POST /weather/policies
- PATCH /weather/policies/:id
- GET /weather/policies/:id/thresholds
- PATCH /weather/policies/:id/thresholds

### Observations and calculations
- GET /weather/observations/live
- GET /weather/vectors/live

### Eligibility
- GET /weather/eligibility/:userId
- GET /weather/eligibility/load/:loadId
- POST /weather/recheck-eligibility
- POST /weather/recheck-eligibility/load/:loadId

### Waitlist
- GET /weather/waitlist
- POST /weather/waitlist/:userId
- POST /weather/waitlist/recheck-all

### Holds and actions
- POST /loads/:id/apply-weather-hold
- POST /loads/:id/clear-weather-hold
- POST /loads/:id/set-special-policy
- POST /loads/:id/recalculate-eligibility

### Overrides
- POST /weather/overrides
- POST /weather/overrides/:id/revoke

## Dashboard surfaces
Add or extend:
- weather ops panel
- tier impact summary
- blocked/eligible list
- special-load policy toggle
- active waitlist panel
- approval queue if approval mode is enabled
- override panel
- live landing-area heading / vector summary

## Mobile surfaces
Add or extend:
- join load gating result
- exact reason message
- waitlist state
- notify-me-when-eligible action
- policy explanation
- special beach/demo eligibility explanation if relevant

## AI support layer
AI may:
- explain main blocker
- recommend delay vs hold
- forecast who becomes eligible if conditions improve
- summarize tier impact
- recommend best next manifest action

AI may not:
- override deterministic rules
- directly allow blocked users without explicit authorized override flow

## Recommended implementation phases

### Phase 1
Policy and vector foundation
- policy profiles
- thresholds
- vector calculations
- eligibility engine

### Phase 2
Manifest integration
- join-load gating
- blocked reason messaging
- waitlist
- re-eligibility

### Phase 3
Beach/demo policy
- load toggle
- extra requirements
- approval flow

### Phase 4
Mobile and notification flow
- user messages
- waitlist notifications
- re-open notices

### Phase 5
AI operational explanation layer
- bottleneck explanation
- delay/hold recommendation
- eligibility recovery forecasting
