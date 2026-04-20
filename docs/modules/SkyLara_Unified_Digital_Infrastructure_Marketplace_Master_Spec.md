# SkyLara Unified Digital Infrastructure for Skydiving Operations and Multi-Vendor E-Commerce Marketplaces

## Purpose
Define the full SkyLara operating model that unifies:
- dropzone management and manifesting
- online booking and scheduling
- instructor and coach calendars
- credential and currency verification
- centralized communications and marketing automation
- multi-vendor skydiving gear marketplace
- split payments, escrow, and inspection workflows
- PWA and dynamic social sharing
- regulatory, tax, and liability controls

This document translates fragmented industry workflows into one connected SkyLara system.

## Product thesis
The skydiving industry suffers from fragmented digital tools:
- legacy manifest systems
- manual check-in and credential verification
- ad hoc coaching scheduling
- informal gear sales via groups/forums
- scattered communications across email, WhatsApp, and staff chat
- weak payment protection and reconciliation
- poor public/product sharing experiences

SkyLara should replace that fragmentation with one integrated infrastructure where:
1. booking flows connect directly to manifest and load operations
2. instructors/coaches manage their own constrained calendars inside the same platform
3. credentials and currency are verified before operational access
4. communications are centrally managed with toggleable automation
5. marketplace transactions are secure, auditable, and escrow-driven
6. PWA/mobile/dashboard all resolve to one backend truth

## Core system pillars

### 1. Dropzone Operations Core
Must unify:
- tandem and student bookings
- licensed jumper load joining
- aircraft load organizing
- pilot and crew assignment
- weather and readiness gating
- payment/wallet state
- waivers and verification
- load manifests and live ops dashboards

### 2. Instructor and Coach Micro-Scheduling
Must support:
- one-on-one coaching
- small-group camps
- discipline-specific sessions
- date/time changes by user within policy
- cancellation and refund policy logic
- time-zone-safe scheduling
- instructor-facing dashboards

### 3. Credential and Currency Verification
Must support:
- license tier checks
- jump count visibility
- currency validation
- waiver validation
- reserve repack and related readiness checks where applicable
- coach/instructor credential validation
- integration-ready structure for external verification providers

### 4. Centralized Communications and Marketing Automation
Must support:
- transactional email templates
- WhatsApp automation
- modular on/off toggles per message type
- event-specific communication suppression or consolidation
- audience segmentation
- invoice, booking, onboarding, reminder, and recovery messages

### 5. Multi-Vendor Marketplace
Must support:
- C2C gear listings
- B2C gear inventory
- DZ/store/vendor dashboards
- structured category and filter system
- ratings and reviews
- secure checkout
- escrow/milestone-based transactions
- specialized skydiving equipment attributes

### 6. Financial Routing and Escrow
Must support:
- platform commissions
- split payments
- seller payouts
- escrow/milestone release
- 10 percent deposit / down payment style flows where configured
- refunds, credits, and inspection outcomes
- localized payment routing architecture

### 7. PWA and Dynamic Sharing
Must support:
- mobile-first PWA
- offline/resilient core flows
- push notifications
- dynamic product/page previews when shared
- server-rendered or edge-injected metadata for rich previews

## System architecture principles

### Unified truth
There must be one backend truth for:
- users
- roles
- bookings
- loads
- payments
- marketplace orders
- communications
- credentials
- dropzones
- vendors

### Modular boundaries
Keep SkyLara as a modular monolith in V1, but preserve strict domains:
- Auth / Identity
- Dropzone Ops / Manifest
- Weather and operational controls
- Scheduling / Coaching
- Payments / Wallet / Escrow
- Marketplace
- Communications / Marketing
- Compliance / Verification
- Reports / Analytics
- Owner / Admin Control

### Additive implementation
Do not attempt a full replacement of all existing subsystems at once.
Integrate and extend current SkyLara foundations in phased slices.

## Full workflow map

## A. Booking to manifest workflow

### Tandem / student booking
1. user books tandem or AFF/student product
2. system collects:
   - personal details
   - waiver state
   - preferred date/time
   - payment state
3. booking enters operational queue
4. manifest/dashboard sees upcoming booked users
5. weather/readiness/ops rules affect actual load assignment
6. staff can confirm, delay, reschedule, or hold

### Licensed jumper booking / join load
1. jumper logs in
2. system validates:
   - credential state
   - waiver state
   - payment/wallet state
   - weather eligibility
   - operational status
3. user joins queue or load
4. manifest sees user in real time
5. blocked users see exact issue and fix path

## B. Coach / instructor workflow
1. instructor creates availability
2. user books session/camp
3. system captures:
   - user level
   - discipline
   - goals
   - jump numbers
4. session appears in instructor calendar
5. reminders and updates trigger automatically
6. cancellation / modification rules apply
7. operational or weather conflicts can cascade into rebooking

## C. Credential verification workflow
1. user signs up / edits profile
2. system stores central profile and readiness data
3. optional external verification provider integration validates:
   - membership
   - ratings
   - qualifications
   - recent activity
4. operational screens consume verified data rather than manual re-entry
5. manifest/booking engine gates access accordingly

## D. Communications workflow
Every major operational or commercial event can map to a template.

### Message types
- signup / welcome
- sign-in security alert
- forgot password
- invoice / receipt
- tandem booking confirmation
- coaching booking confirmation
- event / boogie registration
- load or boarding notifications
- weather hold / delay
- waitlist opened
- marketplace purchase updates
- escrow milestone updates
- payout notifications

### Toggle logic
Each template should support:
- enabled / disabled
- email on/off
- WhatsApp on/off
- event-specific overrides
- consolidated vs per-transaction mode
- sender / reply-to configuration

## E. Marketplace workflow

### Seller types
- individual skydiver seller
- dropzone seller
- commercial gear vendor
- coach/instructor service seller later if needed

### Listing workflow
1. seller creates listing
2. uploads images
3. enters structured data such as:
   - manufacturer
   - model
   - canopy size
   - DOM
   - jump count on item
   - reserve repack / service notes
   - AAD status where relevant
   - location
4. platform validates category requirements
5. listing becomes public/private/pending moderation

### Buyer workflow
1. buyer searches with structured filters
2. opens listing page
3. shares listing via rich PWA link if desired
4. commits to purchase
5. pays deposit/down payment if that policy is enabled
6. remaining payment enters escrow or authorization flow
7. item ships to inspection/rigger location if required
8. milestone decision:
   - approve and release
   - reject and return
   - partial repair/renegotiation path later if needed
9. payout / refund logic completes

## F. Escrow and inspection workflow
SkyLara should support milestone-based high-trust transactions.

### Base flow
1. buyer places order
2. deposit or initial payment captured
3. escrow state created
4. seller ships item
5. inspection actor receives item
6. inspection outcome recorded
7. funds released or returned based on outcome
8. platform commissions and fees routed automatically
9. audit trail preserved

### Inspection types
- certified rigger inspection
- DZ inspection point
- direct-ship simplified flow for low-risk items if allowed

## G. Owner and admin workflow
SkyLara owner / platform admin should be able to:
- manage dropzones
- manage vendor states
- manage marketplace policies
- manage communication toggles
- manage escrow/payment routing configuration
- generate operational and marketplace reports
- view signup funnel and credential states
- hide/freeze/archive dropzones or vendors
- enable/disable modules per dropzone

## Functional modules required

## 1. Booking and manifest
- booking catalog
- load assignment
- queueing
- payment gating
- weather/readiness gating
- live updates

## 2. Coaching scheduler
- individual calendars
- time slots
- booking changes
- intake forms
- reminder logic
- cancellation/refund rules

## 3. Verification hub
- central credential record
- waiver state
- rating/instructor checks
- operational readiness flags
- integration adapter for external providers

## 4. Communications hub
- template management
- event trigger mapping
- email channel
- WhatsApp channel
- toggle matrix
- suppression rules
- delivery logging

## 5. Marketplace
- listing management
- vendor dashboard
- buyer search and filters
- order management
- escrow milestones
- payout tracking
- reviews and ratings

## 6. Payment infrastructure
- cards / wallet
- split commissions
- connected payouts
- credits/refunds
- local gateway support
- escrow support
- optional future stablecoin path only if later approved

## 7. PWA and metadata layer
- installable web app
- offline-safe base flows
- push notifications
- rich OG previews
- server-side metadata rendering for listings/events/products

## Data model direction

### Core operational models
- bookings
- booking_products
- loads
- load_participants
- aircraft_assignments
- instructor_calendars
- instructor_sessions
- user_credentials
- readiness_flags
- communication_templates
- communication_events
- communication_deliveries

### Marketplace models
- marketplace_vendors
- marketplace_listings
- listing_media
- listing_attributes
- marketplace_orders
- escrow_cases
- escrow_milestones
- inspection_reports
- seller_payouts
- marketplace_reviews

### Payments models
- payment_intents
- transfers
- commissions
- refunds
- credits
- payout_accounts
- gateway_configs

### Governance and owner models
- dropzone_module_visibility
- vendor_states
- owner_reports
- moderation_actions
- import_jobs
- export_jobs

## API direction

### Booking / ops
- GET /booking/products
- POST /bookings
- PATCH /bookings/:id
- GET /loads
- POST /loads/:id/join
- GET /manifest/queue

### Coaching
- GET /coaches/:id/availability
- POST /coach-sessions
- PATCH /coach-sessions/:id
- POST /coach-sessions/:id/cancel

### Verification
- GET /me/credentials
- PATCH /me/credentials
- POST /verification/sync
- GET /users/:id/readiness

### Communications
- GET /communications/templates
- PATCH /communications/templates/:id
- GET /communications/events
- POST /communications/test-send

### Marketplace
- GET /marketplace/listings
- POST /marketplace/listings
- PATCH /marketplace/listings/:id
- POST /marketplace/orders
- GET /marketplace/orders/:id
- POST /marketplace/orders/:id/inspection-complete
- POST /marketplace/orders/:id/release
- POST /marketplace/orders/:id/reject

### Owner/admin
- GET /owner/dropzones
- PATCH /owner/dropzones/:id/modules
- GET /owner/vendors
- PATCH /owner/vendors/:id
- GET /owner/reports/marketplace
- GET /owner/reports/operations

## Communications and deliverability rules
- transactional and promotional traffic should be logically separable
- reply-to should be configurable by context
- plain-text and responsive HTML versions should exist
- audit and delivery status should be visible
- WhatsApp usage should follow approved template and trigger rules

## Marketplace trust and safety rules
- high-value gear should support milestone/inspection flow
- seller identity should be attributable
- reviews should be attached to completed transactions
- listing moderation should be available
- hidden/frozen seller states should be owner-controlled
- shipping and customs metadata should be configurable later

## Reporting requirements
The unified system should support reporting across:
- bookings and load fill
- weather/ops effects on throughput
- instructor utilization
- credential bottlenecks
- communications volume and delivery
- marketplace GMV
- escrow conversion
- payout timing
- vendor performance
- dropzone performance
- module usage

## Recommended phased implementation

### Phase 1
Booking + coaching + credential workflow audit and unification
- identify existing reusable SkyLara modules
- define the single backend truth
- unify data contracts across mobile/dashboard/API

### Phase 2
Communications and template toggle hub
- transactional templates
- WhatsApp/event triggers
- admin toggles and suppression logic

### Phase 3
Marketplace foundation
- vendors
- listings
- search/filter
- buyer/seller dashboards

### Phase 4
Escrow and payment routing
- split payments
- milestone escrow
- inspection flow
- payout routing

### Phase 5
PWA and social sharing layer
- rich previews
- push notifications
- resilient mobile-first browsing

### Phase 6
Advanced reporting and owner controls
- owner dashboards
- module visibility
- vendor and dropzone governance
- financial and operational intelligence

## Implementation guidance
Start with reuse-first audit.
Do not rebuild existing manifest, weather, payment, or auth systems if they already solve part of the requirement.
Integrate them into the unified workflow.
