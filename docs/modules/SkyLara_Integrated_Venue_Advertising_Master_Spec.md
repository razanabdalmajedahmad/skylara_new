# SkyLara Integrated Venue, Asset, and Advertising Platform Master Spec

## Document Purpose
This document is the final implementation-ready master specification for adding a full venue space management, equipment rental, physical advertising, digital signage, and DOOH monetization capability across the SkyLara platform.

It is written to be used by Cursor, Claude Code, or engineering teams as a coding and architecture source document.

This spec covers:
- dropzone management dashboard
- operator workflows
- advertising and media inventory workflows
- venue rental workflows
- physical asset and equipment rental workflows
- website/public booking surfaces
- mobile app surfaces
- API and data model implications
- operational automation
- reporting, verification, and monetization logic

This is intended to work across:
- admin and platform dashboard
- dropzone operator dashboard
- public website
- mobile application
- internal reporting and ad operations surfaces

## Absolute Non-Destructive Rule
Do not delete, rename, or replace any existing page, route, component, API, or workflow until:
1. the new implementation is complete
2. QA is passed
3. migration mapping is documented
4. rollback is possible
5. old dependencies are verified to be unused

New work must be additive first.

## Strategic Product Thesis
SkyLara should treat every dropzone and partner venue as three things at the same time:
1. an operations environment
2. a rentable physical venue
3. a monetizable media network

This means the system must let operators manage:
- space bookings
- event rentals
- equipment and asset rentals
- digital screens and content scheduling
- physical banner and branded placement inventory
- proof-of-performance for advertisers
- programmatic remnant inventory monetization
- internal operational content such as safety, weather, manifest, and event messaging

This expands SkyLara from a pure operational skydiving platform into a revenue operating system for experiential venues.

## Core Business Domains

### 1. Venue Space Management
The system must support rentable space inventory such as:
- hangars
- classrooms
- meeting rooms
- outdoor event pads
- VIP areas
- briefing rooms
- packing areas
- retail corners
- sponsor booths
- temporary activation zones
- hospitality spaces
- rooftop / viewing / spectator areas where relevant

Each space may be:
- operational only
- customer-rentable
- advertiser-rentable
- mixed-use

### 2. Asset and Equipment Rental
The system must support rental and operational tracking for:
- tandem/student rigs
- altimeters
- helmets
- jumpsuits
- radios
- training harnesses
- A/V equipment
- event furniture
- tents and branded installations
- modular staging
- digital display hardware
- portable media screens
- wayfinding stands
- promotional inventory

### 3. Digital Advertising / DOOH
The system must support:
- screen inventory
- digital signage playlists
- sponsor placements
- local ad campaigns
- internal venue messaging
- remnant fill logic
- programmatic ad serving integration
- campaign scheduling
- creative approval
- proof of play
- campaign analytics

### 4. Physical Advertising Inventory
The system must support:
- banner locations
- wall wraps
- fence wraps
- aircraft branding slots
- sky banner activations
- tent branding
- entry signage branding
- packing area branding
- sponsor booth zones
- event-specific branding packages

### 5. Operational Automation
The system must automate:
- booking confirmation flows
- calendar sync
- signage content changes based on bookings
- work orders for installations or equipment issues
- advertiser POP workflows
- asset check-in/check-out
- maintenance triggers
- screen offline alerts
- event prep workflows
- billing and invoicing triggers

## Product Surfaces

### A. Platform Dashboard
Used by:
- platform admin
- region managers
- multi-dropzone owners
- commercial leads
- ad ops leads

Main modules:
- Venues
- Spaces
- Assets
- Advertising inventory
- Campaigns
- POP verification
- Reporting
- Pricing rules
- Template management
- Tenant controls
- Revenue overview

### B. Dropzone Management Dashboard
Used by:
- DZ owner
- DZ manager
- manifest staff
- facility staff
- marketing lead
- ad ops staff
- maintenance staff

Main modules:
- Space calendar
- Booking requests
- Asset rentals
- Equipment availability
- Screen network
- Physical ad placements
- Installation workflow
- POP capture
- Sponsor management
- Venue automation
- Reports

### C. Public Website
Used by:
- corporate clients
- event planners
- sponsors
- skydivers
- local partners
- media buyers

Main surfaces:
- venue listing pages
- event space marketplace
- equipment rental pages
- sponsor opportunities pages
- digital signage inventory pages
- request quote flow
- direct booking flow
- availability calendar
- advertiser inquiry forms
- event package pages
- branded experience pages

### D. Mobile App
Used by:
- skydivers
- visiting teams
- coaches
- event planners
- operators in the field
- installation/maintenance staff

Mobile capabilities:
- browse venues and rentable spaces
- browse camps/events
- book or request space
- rent equipment
- scan QR/NFC assets
- check in/check out assets
- capture POP photos
- verify installations
- receive task alerts
- view event schedule and signage plan
- ask assistant for venue/event/business guidance

## Primary Workflows

### 1. Space Booking Workflow
1. User browses space inventory on website or mobile.
2. User filters by location, date, capacity, price, indoor/outdoor, amenities, and relevance.
3. User opens detail page.
4. User sees images, dimensions, allowed use cases, restrictions, availability, add-ons, and related ad options.
5. User chooses direct booking or quote request.
6. System captures date/time, organizer info, business info, documents, and add-ons.
7. Payment or deposit is collected if required.
8. Space is reserved in central calendar.
9. Event operations workflow is triggered.
10. Screens and staff notifications are updated if configured.

Required states:
- draft inquiry
- awaiting approval
- approved
- quoted
- confirmed
- paid / partially paid
- cancelled
- completed
- blocked / rejected

### 2. Asset Rental Workflow
1. User browses rentable assets.
2. System shows availability by time window and venue.
3. User reserves item(s).
4. Staff confirms fit/compliance where needed.
5. QR/NFC based handover occurs.
6. Asset status changes to checked-out.
7. Return inspection occurs.
8. Damage/maintenance workflow is triggered if needed.
9. Invoice/deposit adjustments are applied.

Required statuses:
- available
- reserved
- checked-out
- in-use
- overdue
- maintenance_hold
- damaged
- retired

### 3. Digital Screen Advertising Workflow
Each digital screen must support:
- venue association
- space association
- screen type
- indoor/outdoor
- resolution
- orientation
- brightness
- player type
- health status
- CMS state
- ad eligibility
- category restrictions
- proof-of-play logs

Campaign flow:
1. Operator defines screen inventory.
2. Inventory is grouped into packages or zones.
3. Advertiser or internal user submits campaign.
4. Creative is reviewed and approved.
5. Schedule is assigned.
6. Direct campaigns get guaranteed placement.
7. Unsold windows may be offered to SSP/programmatic fill.
8. Proof-of-play events are recorded.
9. Performance reports are generated.

### 4. Physical Advertising Workflow
1. Operator creates physical inventory location.
2. Inventory is sold directly or packaged with an event/space booking.
3. Installation task is generated.
4. Staff scans location QR or asset QR.
5. Staff captures POP images.
6. GPS/time metadata are stored.
7. Advertiser sees proof in dashboard/report.
8. Removal/expiry tasks are scheduled.

POP requirements:
- close photo
- context photo
- timestamp
- geolocation where possible
- installer identity
- campaign association
- quality review state

### 5. Event + Sponsorship Workflow
1. Corporate client or organizer books venue/event.
2. System offers upgrades:
   - sponsor screens
   - event signage
   - branded dropzone content
   - promotional booth areas
   - aircraft branding
3. Operator assigns ad and physical placements.
4. Screens switch to event messaging automatically.
5. Physical installation tasks are created.
6. Event completion produces bundled report with booking summary, screen play summary, POP verification, asset usage, and sponsor delivery report.

## Data Model Requirements

Core models:
- Organization
- Dropzone
- VenueSpace
- VenueSpaceAvailability
- VenueBooking
- VenueBookingAddon
- Asset
- AssetCategory
- AssetAvailability
- AssetRental
- AssetMaintenanceRecord
- AdvertisingScreen
- ScreenPlayer
- ScreenPlacementZone
- AdCampaign
- AdCreative
- AdSchedule
- AdPlaybackEvent
- PhysicalAdPlacement
- PhysicalAdCampaignAssignment
- PopVerification
- WorkOrder
- Sponsor
- SponsorPackage
- Event
- EventSponsorAssignment
- CalendarSyncRule
- FacilityAutomationRule
- PricingRule
- QuoteRequest
- Invoice / Payment object references
- AuditLog

Supporting models:
- QRTag
- NFCTag
- MediaAsset
- ComplianceDocument
- ApprovalDecision
- CategoryRestriction
- UsageAnalyticsSnapshot
- AudienceEstimateSnapshot

## Required Role Model

Platform roles:
- PLATFORM_ADMIN
- REGION_MANAGER
- COMMERCIAL_ADMIN
- AD_OPS_ADMIN

Dropzone roles:
- DZ_OWNER
- DZ_MANAGER
- MANIFEST_STAFF
- FACILITY_MANAGER
- MAINTENANCE_STAFF
- MARKETING_MANAGER
- AD_OPS_STAFF

External roles:
- BUSINESS_CUSTOMER
- EVENT_ORGANIZER
- SPONSOR
- MEDIA_BUYER
- SKYDIVER
- COACH

Every important action must be role-gated and audited.

## API Requirements

Venue booking APIs:
- list spaces
- get space details
- get availability
- create quote request
- create booking
- approve/reject booking
- update booking state
- list venue calendar

Asset rental APIs:
- list assets
- get asset details
- reserve asset
- check out asset
- return asset
- flag damage
- create maintenance record

Screen/ad APIs:
- list screens
- health and player status
- upload creative
- approve creative
- create campaign
- schedule campaign
- proof-of-play logs
- category control rules
- inventory packages

Physical ad APIs:
- list placements
- assign campaign to placement
- upload POP
- approve POP
- installation task management

Reporting APIs:
- booking revenue
- asset utilization
- screen fill rate
- playback counts
- POP completion rate
- campaign delivery
- sponsor package performance
- venue yield by square meter / space / zone

## Automation Rules

Booking-triggered:
- reserve calendar slot
- notify staff
- update signage schedule if configured
- create prep checklist
- create installation tasks for branding if included
- create invoice/deposit tasks
- lock out double booking

Asset-triggered:
- update availability
- set return deadline
- attach renter identity
- trigger overdue alerts if needed

Screen-triggered:
- push to CMS / media player schedule
- enforce venue restrictions
- track playback start and stop
- create proof-of-play logs

POP-triggered:
- attach to campaign
- run review workflow
- update advertiser delivery state

Weather-triggered for dropzones:
- optionally suppress some advertising or event messaging
- surface weather advisory content
- trigger event or campaign rescheduling suggestions where relevant

## UX and UI Requirements

Dashboard UX must include:
- role-based views
- modular cards/widgets
- calendar views
- map or spatial views
- list + detail + timeline patterns
- ad campaign planner
- POP review queue
- work order panel
- asset status board
- revenue summary cards

Recommended dashboard sections:
- Overview
- Space bookings
- Assets
- Screens
- Physical ads
- Campaigns
- Events
- Sponsors
- Tasks / Work orders
- Reports
- Settings / pricing / automation

Public website UX must include:
- venue search
- filters
- list and map modes
- rich space detail pages
- transparent pricing
- inquiry forms
- advertiser/sponsor opportunities pages
- testimonial and POP showcase pages

Mobile UX must include:
- fast browse and search
- venue detail pages
- booking request flows
- QR scanning
- POP capture
- staff task views
- assistant guidance
- offline-tolerant operational actions where appropriate

## Assistant and AI Expectations
The assistant should support:
- which venue space fits an event
- what equipment is needed
- what ad inventory fits a sponsor goal
- what to prepare for a camp or event
- what screens or physical placements are best
- how weather may affect scheduling
- what documents/compliance may be needed

Assistant must remain:
- prompt-safe
- audit-safe
- role-aware
- surface-aware
- athlete/business-context-aware where supported
- deterministic where safety/compliance is involved

No AI output should bypass operational rules, billing rules, or compliance logic.

## Reporting Requirements

Operator reporting:
- venue utilization
- occupancy / booking rates
- asset utilization
- maintenance load
- event conversion
- average booking value
- sponsor revenue
- screen revenue
- physical ad revenue
- combined venue yield

Advertiser reporting:
- booked placements
- proof-of-play / proof-of-performance
- campaign delivery
- screen schedule
- POP photos
- QR scan or CTA conversion where applicable

Platform reporting:
- venue performance by tenant
- ad sell-through
- sponsorship package performance
- top performing screens
- top performing spaces
- utilization vs idle capacity
- revenue mix by bookings / assets / ads

## Security and Compliance
- all booking, pricing, and ad changes must be auditable
- all role-gated actions must be permission-checked
- no raw payment data stored outside provider boundaries
- POP and operational uploads must be authenticated
- advertiser creatives require approval workflow
- competitor/category restrictions must be enforceable
- staff-only operational screens must be protected
- QR/NFC workflows must not allow unauthorized asset state changes

## V1 Build Priority

Must build first:
1. venue spaces model and dashboard
2. booking workflow
3. asset rental workflow
4. physical ad placement inventory
5. digital screen inventory
6. campaign scheduling basics
7. POP capture and approval
8. website listing/detail pages
9. mobile browse + request flow
10. reporting basics

Build next:
1. programmatic SSP integration
2. advanced pricing/yield rules
3. facility automation hooks
4. QR/NFC deep workflows
5. sponsor packages and bundled event logic
6. richer audience analytics

Later:
1. advanced RMN monetization logic
2. audience estimation integrations
3. camera/computer-vision analytics
4. advanced dynamic pricing
5. external ad exchange optimization
6. predictive yield recommendations

## Cursor / Engineering Execution Rules
- preserve current Skylara modules where possible
- extend existing booking, event, gear, operations, and AI systems before inventing new modules
- keep V1 as modular monolith
- use additive schema changes first
- avoid UI-only completion claims
- wire backend persistence before marking a feature complete
- preserve mobile/web/dashboard backend truth
- do not delete legacy features before parity and migration sign-off
- write phase-by-phase implementation notes
- use shared components and patterns
- make all major actions testable and auditable

## Recommended Phase-by-Phase Build Order

### Phase A
Data model, APIs, and admin surfaces for:
- VenueSpace
- VenueBooking
- Asset
- AssetRental
- PhysicalAdPlacement

### Phase B
Dashboard flows:
- booking management
- asset management
- POP workflow
- basic reports

### Phase C
Public website:
- venue discovery
- detail pages
- inquiry/booking
- sponsor opportunities

### Phase D
Mobile:
- venue browse
- detail pages
- booking request
- asset scan/check workflows
- POP capture

### Phase E
Digital screens and campaign scheduler

### Phase F
Programmatic / SSP and advanced monetization

### Phase G
Optimization, analytics, AI recommendations, advanced automation

## Final Product Outcome
When this spec is fully implemented, SkyLara should be able to operate as:
- a skydiving operations platform
- a dropzone and venue commercial management system
- an equipment rental management system
- a DOOH and physical ad inventory platform
- a sponsor and event monetization platform
- a public booking marketplace
- a mobile operational and commercial workflow app

The system should maximize operational clarity, commercial yield, and advertiser accountability across the full venue lifecycle.
