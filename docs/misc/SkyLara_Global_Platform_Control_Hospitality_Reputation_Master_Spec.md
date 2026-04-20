# SkyLara Global Platform Control, Hospitality, and Reputation Engine Master Spec

## Purpose
This file is the single source of truth for expanding SkyLara from a dropzone operating system into a multi-asset global platform with:
- global super-owner control
- hierarchical multi-tenant management
- integrated hospitality assets
- integrated retail and food and beverage assets
- unified customer wallet and account experience
- multi-directional 360-degree reputation and safety feedback
- platform-wide entitlement and feature control
- secure impersonation and support tooling
- AI-driven operational intelligence

This module must work with all existing SkyLara domains and must not conflict with the current modular monolith architecture.

This is not a separate product.
It is a platform-level expansion of the existing SkyLara operating system.

---

## 1. Canonical product position

SkyLara is no longer only a dropzone software stack.
It is the operating system for a global flying and destination ecosystem.

That means the platform must support not only:
- manifest
- aircraft operations
- jumpers
- coaches
- gear
- learning
- careers
- marketing
- rentals
- public website
- demo data

It must also support:
- on-site hotels
- serviced apartments
- bunkhouses
- cafes
- retail shops
- multi-asset resorts
- cross-facility wallet use
- global facility oversight
- cross-role reputation
- platform command center controls

---

## 2. Core strategic recommendation

### 2.1 Architecture direction
Keep V1 as a modular monolith with strict internal boundaries.

Do not split into microservices for this expansion right now.

Add bounded modules or subdomains for:
- Hospitality
- Retail and F&B
- Reputation
- Platform Control
- Global Entitlements
- Support Impersonation
- Cross-Facility Wallet
- Facility Registry

### 2.2 Why this is the right path
SkyLara already needs strong consistency, low latency, one backend truth, and safe state transitions.
This expansion increases complexity, which makes deployment simplicity and shared transactional integrity even more important.

### 2.3 Product direction
Treat dropzones, hotels, apartments, cafes, shops, and future venues as different facility categories within one global platform rather than disconnected systems.

---

## 3. Expanded platform scope

The platform must support five major control layers:

1. Global platform
2. Region
3. Organization
4. Facility group or site cluster if needed
5. Facility

And must support facility categories such as:
- AVIATION
- LODGING
- RETAIL
- FOOD_BEVERAGE
- MIXED_USE
- TRAINING_CENTER
- EVENT_VENUE

---

## 4. Multi-tenant and facility hierarchy model

### 4.1 Required identity hierarchy
SkyLara must separate:
- platform identity
- tenant identity
- facility identity

### 4.2 Required keys
Use:
- `platform_user_id`
- `tenant_id`
- `facility_id`
- `region_id`
- `organization_id`

### 4.3 Product rule
Do not use only `dropzone_id` for all future expansion.
Hospitality, retail, and auxiliary assets must be first-class facilities.

### 4.4 Recommended structure
- Global platform owns regions
- Regions group organizations or territory clusters
- Organizations own one or more facilities
- Facilities represent the real operational branch or asset

### 4.5 Facility metadata
Each facility should support:
- category
- operational status
- location
- timezone
- public visibility
- brand linkage
- compliance rules
- domain metadata
- supported modules
- entitlement state

### 4.6 Metadata model
Use structured columns for core cross-facility fields and JSONB for domain-specific metadata.

Examples:
- aviation facility metadata for aircraft, wind limits, loading parameters
- lodging metadata for rooms, beds, check-in windows, amenities
- retail metadata for terminals, categories, menu/stock patterns

---

## 5. New facility categories and modules

### 5.1 Hospitality module
Support:
- hotels
- serviced apartments
- hostels
- bunkhouses
- event stays
- long-stay athlete housing

### 5.2 Retail and cafe module
Support:
- cafe orders
- restaurant or snack counters
- jump store / retail shop
- POS integrations
- inventory
- order workflows
- receipts
- wallet spend

### 5.3 Mixed-use facility support
Allow one organization to operate:
- a dropzone
- a hotel
- a cafe
- a store
- an event venue
under one shared tenant but with facility-specific controls.

---

## 6. Unified customer 360 model

### 6.1 Platform account
Each user should have one platform identity that can interact across:
- bookings
- manifest
- rentals
- learning
- careers
- stays
- retail
- food and beverage
- events
- wallet
- support
- reputation

### 6.2 Unified profile
The system should unify:
- customer identity
- transaction history
- booking history
- event attendance
- learning record
- wallet usage
- facility interactions
- reputation history
- support history

### 6.3 Product rule
Do not force separate local profiles for each facility if the user is a platform-level member.

---

## 7. Unified wallet and ledger model

### 7.1 Wallet purpose
Users should be able to use one SkyLara wallet or account ledger across:
- jump tickets
- hotel stays
- cafe spend
- retail purchases
- event purchases
- coaching
- rentals
- subscriptions

### 7.2 Ledger rule
Use append-only financial ledger principles.
Do not overwrite transactional history.

### 7.3 Wallet capabilities
Support:
- top-up
- spend
- refund
- transfer by system rule
- escrow hold where needed
- facility-specific settlement routing
- promotional credits
- loyalty credits

### 7.4 Facility consumption examples
A user can:
- load funds once
- pay for a jump
- buy food
- pay for accommodation
- buy gear
- register for an event
all within one financial ecosystem.

---

## 8. Cross-facility event choreography

The platform should support event-driven automation across modules.

Examples:
- when a jumper lands from a final flight, hospitality may release a late checkout extension or housekeeping trigger
- when an event attendee checks in, their stay and event entitlements can activate
- when a wallet is insufficient, booking or POS actions can fail safely
- when a safety hold is applied, certain services may be restricted automatically

This must be implemented with internal domain events and safe orchestration, not cross-module direct queries.

---

## 9. 360-degree multi-directional reputation engine

### 9.1 Core purpose
SkyLara must support platform-wide, multi-directional feedback and reputation.

Examples:
- student rates instructor
- instructor rates student
- coach rates athlete
- athlete rates coach
- customer rates facility
- customer rates hotel
- customer rates cafe
- local admin rates contractor reliability
- peer rates peer professionalism
- facility rates external operator relationship where appropriate

### 9.2 Why this matters
This is not only a review system.
It is a safety, professionalism, trust, and quality signal layer.

### 9.3 Review target model
Every review must include:
- author
- author type
- target
- target type
- facility context
- tenant context
- review category
- score
- rubric dimensions
- text if allowed
- moderation status
- visibility level

### 9.4 Polymorphic review model
Use a single reputation/review engine with typed target references rather than separate tables for every relationship.

Possible target types:
- USER
- INSTRUCTOR
- COACH
- STUDENT
- FACILITY
- HOTEL
- CAFE
- EVENT
- PROGRAM
- DROPZONE
- ORGANIZER

### 9.5 Grading rubric
Support structured rubric payloads with context-specific dimensions.

Examples:
- instructor rubric: clarity, safety, communication, professionalism
- student rubric: preparedness, attitude, safety compliance
- hotel rubric: cleanliness, convenience, service
- cafe rubric: speed, quality, staff service

---

## 10. Reputation privacy, anonymity, and moderation

### 10.1 Privacy rules
The platform must support:
- anonymous by default in sensitive safety contexts
- masked identities where needed
- visible identities where appropriate for commercial reviews
- role-based visibility of raw feedback

### 10.2 Safety-sensitive anonymity
In safety-sensitive reviews, local operators may see the feedback content and rating impact without seeing the real author identity by default.

### 10.3 Break-glass review access
Only a tightly controlled global role should be able to unmask protected authorship in severe cases.

This must require:
- elevated privilege
- MFA
- justification entry
- full audit logging
- break-glass workflow

### 10.4 Bias mitigation
The system should support:
- outlier detection
- abuse/spam flags
- repeated extreme-score detection
- time decay
- rubric normalization
- minimum sample thresholds before public display

---

## 11. Reputation-linked operational governance

### 11.1 Operational consequences
Reputation is not only informational.
It can drive governance and safety workflows.

Examples:
- repeated poor safety ratings for an instructor can trigger review or hold
- repeated poor conduct ratings for a user can trigger check-in review or restricted status
- repeated poor facility reviews can create global QA tasks

### 11.2 Governance rule
No automated irreversible punishment.
High-severity actions must move through review states and auditable decision workflows.

### 11.3 Suggested states
- CLEAR
- WATCH
- REVIEW_REQUIRED
- ON_HOLD
- RESTRICTED
- CLEARED_AFTER_REVIEW

---

## 12. Global super-owner command center

### 12.1 Main purpose
The platform needs a true global command center for platform operators.

This command center should allow:
- global health monitoring
- region and facility drill-down
- module provisioning
- feature activation
- hold/freeze/suspend operations
- support impersonation
- compliance and safety escalations
- global notifications
- revenue and usage oversight
- global reputation monitoring

### 12.2 Dashboard routes
Create:
- `/dashboard/platform`
- `/dashboard/platform/overview`
- `/dashboard/platform/regions`
- `/dashboard/platform/organizations`
- `/dashboard/platform/facilities`
- `/dashboard/platform/entitlements`
- `/dashboard/platform/reputation`
- `/dashboard/platform/wallet`
- `/dashboard/platform/compliance`
- `/dashboard/platform/impersonation`
- `/dashboard/platform/notifications`
- `/dashboard/platform/incidents`
- `/dashboard/platform/analytics`
- `/dashboard/platform/settings`

### 12.3 UI pattern
Use:
- progressive disclosure
- global metrics first
- drill-down to region > organization > facility
- command palette support
- strong filtering and saved views
- high-signal alerting
- cross-facility activity visualizations

---

## 13. Entitlements and feature governance

### 13.1 Feature control
The super-owner must be able to:
- add
- approve
- freeze
- hold
- move
- suspend
- remove
modules, features, facilities, or access states.

### 13.2 Required entitlement states
Support:
- PROVISIONED
- VALIDATED
- READ_ONLY
- SUSPENDED
- MIGRATED
- DEPRECATED

### 13.3 Product rule
Use feature flags and entitlements, not branch-specific code forks.

### 13.4 Scope model
Entitlements should be applicable at:
- platform
- region
- organization
- facility
- module
- user-role
scope where needed

---

## 14. Advanced RBAC and secure impersonation

### 14.1 Global role matrix
Support distinct global roles such as:
- SUPER_OWNER
- GLOBAL_PLATFORM_ADMIN
- GLOBAL_OPS_ADMIN
- GLOBAL_FINANCE_ADMIN
- GLOBAL_REPUTATION_ADMIN
- GLOBAL_SUPPORT_ADMIN
- SYSTEM_INTEGRATIONS_ADMIN

### 14.2 Product rule
No single admin role should receive unrestricted access by default if a narrower role is enough.

### 14.3 Secure impersonation
Support a controlled act-as flow for debugging and support.

Requirements:
- MFA challenge
- short-lived impersonation token
- explicit impersonation banner
- full immutable audit logging
- reason entry
- ability to restrict financial and destructive actions during impersonation

---

## 15. AI intelligence and analytics layer

### 15.1 Global operational intelligence
The platform should correlate:
- manifest performance
- weather disruption
- hospitality occupancy
- retail/cafe demand
- customer behavior
- reputation trends
- safety patterns

### 15.2 Example intelligence outputs
- facility bottleneck alerts
- safety divergence alerts
- low-performing facility warnings
- cross-sell opportunity suggestions
- churn risk by facility or region
- operational readiness risk summaries

### 15.3 Product rule
AI insights should assist decisions, not bypass hard platform controls.

---

## 16. Offline-first and compliance considerations

### 16.1 Offline rule
Offline-first support remains important for local operational facilities such as remote dropzones.

### 16.2 Safety override rule
If the platform reconnects after a super-owner freeze/hold/suspend action, the server truth must win for safety and entitlement conflicts.

### 16.3 Regional data controls
Support region-aware routing and compliance configuration for:
- data residency
- regulatory policy
- safety standards
- local privacy settings

---

## 17. Core schema additions

Likely new entities or major expansions:
- platform_regions
- organizations
- facilities
- facility_modules
- facility_metadata
- hospitality_listings or hospitality_inventory
- retail_locations
- pos_terminals
- customer_wallet_ledgers
- facility_wallet_settlements
- reputation_reviews
- reputation_rubrics
- reputation_flags
- reputation_state_transitions
- global_entitlements
- impersonation_sessions
- platform_notifications
- support_break_glass_audit
- facility_operational_events

---

## 18. Core API groups

### Platform control APIs
- GET /api/v1/platform/overview
- GET /api/v1/platform/regions
- GET /api/v1/platform/organizations
- GET /api/v1/platform/facilities
- PATCH /api/v1/platform/facilities/:id/status
- PATCH /api/v1/platform/entitlements/:id

### Reputation APIs
- POST /api/v1/reputation/reviews
- GET /api/v1/reputation/target/:type/:id
- GET /api/v1/reputation/moderation
- POST /api/v1/reputation/flags/:id/review
- POST /api/v1/reputation/holds/:targetId

### Wallet and settlement APIs
- GET /api/v1/platform/wallet/overview
- GET /api/v1/account/wallet
- POST /api/v1/account/wallet/topup
- POST /api/v1/account/wallet/spend
- GET /api/v1/platform/settlements

### Impersonation APIs
- POST /api/v1/platform/impersonation/start
- POST /api/v1/platform/impersonation/end
- GET /api/v1/platform/impersonation/audit

---

## 19. Dashboard and UX additions

### 19.1 New dashboard tab recommendation
Main top-level tab:
- Platform

Sub-areas:
- Global overview
- Regions
- Organizations
- Facilities
- Hospitality
- Retail
- Wallet
- Reputation
- Entitlements
- Compliance
- Support / impersonation
- Analytics

### 19.2 Cross-platform publishing
Relevant public-facing parts of this system may later appear in:
- public facility pages
- hotel pages
- retail and cafe discovery pages
- reputation summaries
- customer wallet and account pages

But internal administrative controls must remain inside dashboard.

---

## 20. Best phased implementation

### Phase 1 — facility and hierarchy foundation
Build:
- region, organization, facility hierarchy
- facility categories
- facility metadata
- platform routes
- entitlement foundation

### Phase 2 — hospitality and retail integration
Build:
- hotel/apartment/bunkhouse inventory
- cafe/retail facility layer
- wallet consumption and settlement
- facility-specific booking and POS foundations

### Phase 3 — reputation engine
Build:
- polymorphic reviews
- rubric system
- moderation
- reputation scoring
- privacy and break-glass workflow

### Phase 4 — command center and governance
Build:
- global platform dashboard
- holds/freeze/suspend flows
- impersonation
- global notifications
- operational intelligence dashboards

### Phase 5 — AI and predictive safety correlation
Build:
- cross-domain correlations
- risk alerts
- performance anomalies
- facility efficiency and safety insight layer

---

## 21. Final recommendation

The best way to extend SkyLara is:
- keep one modular monolith
- expand the tenant model into organization + facility hierarchy
- treat hospitality and retail as first-class facilities
- create one global wallet and customer 360 layer
- build one polymorphic reputation engine for people and facilities
- add a real super-owner command center
- use auditable entitlements and secure impersonation
- preserve safety-first, compliance-first, and one-backend-truth principles

---

## 22. Claude Code prompt

```text
Act as the owner-level CEO, CTO, CPO, Principal Systems Architect, Principal Aviation Operations Product Architect, Principal Full-Stack Engineer, Principal Data Architect, Principal DevOps Lead, Principal Security Architect, Principal QA Lead, Principal Global Platform Architect, Principal Hospitality Systems Architect, Principal Retail/POS Architect, and Principal Reputation Engine Architect for SkyLara.

Read:
- CLAUDE.md
- docs/00_Master_Index.md
- docs/SkyLara_Final_Implementation_Spec.md
- docs/SkyLara_ProductionSystems_v1.md
- docs/SkyLara_Property_Rentals_Accommodation_Marketplace_Master_Spec.md
- docs/SkyLara_Public_Web_Portal_Master_Spec.md
- docs/SkyLara_Global_Platform_Control_Hospitality_Reputation_Master_Spec.md
- docs/SkyLara_Compiled_Modern_Implementation_Gap_Spec.md
- docs/SkyLara_Expert_Feedback_Integrated_Implementation_Update.md

Then identify the minimum relevant docs from /docs for this task before coding.

Mission:
Extend SkyLara into a production-grade global multi-asset operating system with platform-level hierarchy, hospitality and retail facility support, a unified wallet/customer layer, a multi-directional 360-degree reputation engine, and a secure super-owner command center.

Non-negotiable rules:
1. Keep V1 as a modular monolith with strict service boundaries.
2. Build one backend truth for dashboard, web, PWA, and mobile.
3. Do not replace existing dropzone architecture; expand it cleanly.
4. Do not use only dropzone_id for future isolation. Support tenant + facility hierarchy.
5. Treat hotels, apartments, cafes, shops, and future assets as first-class facilities.
6. Use feature flags and entitlements instead of code forks.
7. Reputation must support polymorphic targets, privacy controls, moderation, and auditable governance.
8. Secure impersonation must require MFA, short-lived sessions, and immutable audit trails.
9. Unified wallet and settlement behavior must remain auditable and append-only.
10. Do not mark it complete unless hierarchy, facilities, platform controls, wallet, reputation, and governance flows actually work together.

Start with audit only, no coding.

Return:
1. selected docs
2. reusable models, APIs, event hooks, wallet systems, entitlement systems, and support tooling already in the repo
3. missing work needed for global platform control, hospitality, retail, and reputation
4. exact files to create or edit
5. schema changes needed
6. API groups to add
7. dashboard routes and command center UI to add
8. implementation risks
9. recommended Phase 1
```

---

## 23. Suggested repo filename
Use:
`docs/SkyLara_Global_Platform_Control_Hospitality_Reputation_Master_Spec.md`
