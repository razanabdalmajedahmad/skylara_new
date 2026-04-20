# SkyLara AI Adoption Strategy Master Spec

## Purpose
Define how SkyLara becomes an AI-first operations company with a selective trust and payments layer.

This document covers:
- AI operations copilot for dropzones
- AI recommendations for skydivers
- AI agent architecture
- AI-assisted manifesting and operations workflows
- portable identity and trust layer
- selected stablecoin and crypto payment capabilities
- cross-dropzone ticket portability rules

## Strategic positioning
SkyLara should be positioned primarily as:
- an AI operating system for dropzones and skydivers

Web3 or crypto should be used only where it adds clear trust or money movement value, such as:
- portable credentials
- gear/transaction provenance
- stablecoin settlement
- controlled crypto payment acceptance where allowed by the dropzone

Do not position SkyLara primarily as a blockchain startup.

## Core AI value pillars

### 1. DZ Operations Copilot
The AI layer should help operators with:
- load sequencing
- hold and delay recommendations
- pilot and aircraft utilization
- readiness bottlenecks
- weight and payload alerts
- weather-to-operations recommendations
- best next action for manifest
- underfilled load recommendations
- risk and bottleneck explanation

### 2. Skydiver Recommendation Engine
The AI layer should help skydivers answer:
- what is the best day for me to jump?
- which dropzone near me is best right now?
- which DZ is best for my level and jump count?
- which DZ in Italy or UAE is less busy and operating?
- which DZ has open jump windows and good wind today?
- which camp or coach is best for my current progression?

### 3. Owner and DZ Intelligence
The AI layer should help owners and managers with:
- why loads are delayed
- where operational bottlenecks happen
- best schedule adjustments
- best use of aircraft and pilots
- expected busy windows
- underperforming hours or days
- best next action for staff

## AI Agent System

## Agent 1 — Manifest Copilot
Purpose:
Real-time support for manifest and live load operations.

Inputs:
- load states
- jumper readiness
- jumper operational weight
- aircraft assignment
- pilot assignment
- weather state
- holds/delays
- queue state

Outputs:
- suggested load order
- delay recommendation
- hold reason suggestion
- overloaded / underfilled warning
- best next action
- who should be moved or delayed

Rules:
- AI recommends, deterministic business rules decide
- AI must never bypass compliance, safety, or payment gates

## Agent 2 — Jump Planning Agent
Purpose:
Advise skydivers on where and when to jump.

Inputs:
- user jump count
- license/experience level
- discipline
- home/current location
- DZ weather
- winds aloft
- operating status
- busyness score
- aircraft availability
- daily jump windows
- DZ policy restrictions

Outputs:
- best day to jump
- best DZ near me
- safest DZ for my level
- least busy active DZ
- next best time window

### Example rule
A skydiver with 50 jumps or below may be restricted from higher wind or tougher conditions according to dropzone policy. The recommendation engine must account for user level and DZ policy thresholds, not just generic weather.

## Agent 3 — DZ Discovery and Recommendation Agent
Purpose:
Rank dropzones by relevance.

Ranking inputs:
- distance
- weather suitability
- operating status
- open jump window
- busyness / open capacity
- user level suitability
- aircraft availability
- event/camp opportunities
- confidence/freshness of data

## Agent 4 — Revenue and Commercial Agent
Purpose:
Help monetize operations and improve fill rate.

Outputs:
- underfilled load suggestions
- recommended pricing windows later
- transferable ticket logic validation
- coach/organizer utilization suggestions
- upsell opportunities for camps/coaching/events

## AI-assisted user experiences

### For skydivers
- best day to jump recommendation
- nearest suitable DZ
- weather and busyness by level
- best window today
- transferable ticket eligibility
- crypto payment availability if DZ allows

### For manifest
- best next action
- readiness blockers
- who can move to another load
- whether to delay/hold
- payload warnings
- which fix action to take first

### For owners
- today operational outlook
- bottleneck analysis
- aircraft utilization
- pilot utilization
- delay reasons
- top issues hurting revenue or throughput

## Ticket portability

## Goal
Allow selected DZs to participate in controlled ticket portability.

## Rule
Ticket portability is not global by default.

It should only work when:
- the dropzone allows it
- the selected partner dropzones allow it
- the ticket type is eligible
- pricing/reconciliation rules are configured
- transfer windows and expiry rules are met

## Use cases
- reuse a jump credit at another approved DZ
- transfer a credit if original DZ policy allows
- apply portability only inside selected partner groups

## Required controls
Per dropzone:
- portability enabled yes/no
- partner dropzone list
- ticket types allowed
- conversion rules if values differ
- expiry rules
- audit trail

## Crypto payments

## Goal
Allow crypto payments only where a DZ explicitly enables them.

## Rule
Crypto should be optional, controlled, and practical.
Focus first on stablecoin acceptance where legal and operationally allowed.

## Allowed model
- dropzone chooses whether crypto is enabled
- accepted currency list configured per DZ
- settlement path defined
- reporting and audit preserved
- user experience stays simple

## Do not lead with
- token launch
- speculative rewards token
- forced wallet-first UX

## Better first use case
- stablecoin payment acceptance
- stablecoin payout rails
- cross-border coach/vendor payout support later

## Portable trust layer
Use a trust/credential layer for:
- skydiver credentials
- coach/instructor verification
- event participation proofs
- gear provenance later
- selective sharing across DZs

## Required data and model direction

### AI recommendation inputs
- user skill level
- jump count
- discipline
- DZ wind thresholds
- operating status
- busyness score
- aircraft availability
- manifest load volume
- weather confidence/freshness
- historical jump volume by day/time
- seasonality

### Suggested models
- ai_recommendation_logs
- ai_manifest_recommendations
- ai_dz_recommendation_snapshots
- dz_portability_rules
- ticket_portability_pairs
- dz_payment_method_configs
- crypto_payment_configs
- user_skill_profiles
- dz_operational_thresholds

## Suggested APIs
- GET /ai/manifest/recommendations
- GET /ai/jump-day/recommendation
- GET /ai/dropzones/near-me
- GET /ai/dropzones/by-country
- GET /ai/dropzones/least-busy
- GET /ai/user/best-day-to-jump
- GET /tickets/portability/options
- POST /tickets/portability/transfer
- GET /payments/crypto/options
- POST /payments/crypto/quote

## Implementation phases

### Phase 1 — AI Operations Foundation
Build:
- manifest copilot recommendations
- readiness bottleneck detection
- weight/payload alerts
- weather-to-operations suggestions
- best next action for manifest

### Phase 2 — Skydiver Recommendation Layer
Build:
- best day to jump
- best DZ near me
- user-level suitability
- least busy DZ query
- operating and open-window recommendation

### Phase 3 — DZ Discovery + Activity Intelligence
Build:
- nearest DZ by geolocation
- busyness scoring
- aircraft availability influence
- country/region queries like Italy and UAE

### Phase 4 — Ticket Portability
Build:
- DZ-configurable portability rules
- partner DZ relationships
- ticket eligibility rules
- transfer and reuse flows

### Phase 5 — Crypto and Stablecoin Payments
Build:
- DZ-configurable payment enablement
- stablecoin acceptance where allowed
- payout support later
- audit-safe reporting

### Phase 6 — Portable Credentials and Trust
Build:
- portable credential sharing
- verifiable coach/instructor identity
- trust and reputation portability
- gear provenance later

## First recommended implementation slice
Start with:
- AI manifest copilot
- best next action
- readiness bottlenecks
- weather-to-operations recommendations
- weight and payload alerts

Do not start with crypto or portability first.
