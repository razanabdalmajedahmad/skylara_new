# SkyLara Workflows, Database, and API Expansion Map

## Principle
Every new idea should map to:
- workflow
- database objects
- APIs
- role visibility
- audit trail
- notification triggers

## 1. Operations intelligence center

### Main workflow
1. ingest weather + manifest + aircraft + booking data
2. calculate operational window
3. detect bottlenecks
4. score disruption risk
5. recommend actions
6. surface to owner / manager dashboard
7. trigger optional alerts

### Database additions
- operational_decisions
- operational_alerts
- operational_snapshots
- disruption_events
- decision_recommendations

### APIs
- GET /ops/intelligence/summary
- GET /ops/intelligence/alerts
- GET /ops/intelligence/recommendations
- POST /ops/intelligence/acknowledge/:id
- POST /ops/intelligence/resolve/:id

## 2. Disruption management

### Main workflow
1. detect weather hold or aircraft issue
2. calculate revised operating capacity
3. identify affected loads / customers
4. create disruption plan
5. notify staff/customers
6. reschedule or waitlist
7. record outcome

### Database additions
- disruption_plans
- disruption_impacts
- reschedule_actions
- disruption_notifications

### APIs
- POST /ops/disruptions/simulate
- POST /ops/disruptions/create
- GET /ops/disruptions/:id
- POST /ops/disruptions/:id/apply
- POST /ops/disruptions/:id/cancel

## 3. Event operations module

### Main workflow
1. create event
2. attach packages / coaches / capacity
3. register attendees
4. validate readiness
5. monitor event check-in and weather fit
6. manage comms and partner promos
7. close event and analyze results

### Database additions
- event_operational_boards
- event_attendee_status
- event_coach_assignments
- event_partner_placements
- event_weather_summaries

### APIs
- GET /events/:id/ops-board
- GET /events/:id/readiness
- POST /events/:id/coach-assignments
- POST /events/:id/partner-placements
- GET /events/:id/weather-summary

## 4. Personalized recommendation engine

### Main workflow
1. read user profile, discipline, license, history
2. match against events, coaches, offers, gear
3. rank recommendations
4. display in mobile and dashboard
5. track engagement

### Database additions
- recommendation_candidates
- recommendation_impressions
- recommendation_actions
- user_interest_profiles

### APIs
- GET /recommendations/me
- GET /recommendations/events
- GET /recommendations/coaches
- GET /recommendations/gear
- POST /recommendations/:id/interact

## 5. Official transfer / resale flow

### Main workflow
1. attendee requests transfer
2. system validates event rules
3. new buyer selected or matched
4. qualification checks run
5. payment held / transferred
6. seat reassigned
7. audit trail recorded

### Database additions
- transfer_requests
- transfer_rules
- transfer_eligibility_checks
- transfer_payments
- transfer_audit_logs

### APIs
- POST /events/:id/transfers/request
- GET /events/:id/transfers
- POST /transfers/:id/approve
- POST /transfers/:id/reject
- POST /transfers/:id/complete

## 6. Equipment provenance

### Main workflow
1. create gear asset
2. bind serial and owner
3. log inspection / repack / maintenance
4. log transfer or sale
5. expose verified history to allowed users

### Database additions
- equipment_assets
- equipment_lifecycle_events
- equipment_ownership_history
- equipment_verification_tokens

### APIs
- POST /equipment/assets
- GET /equipment/assets/:id
- POST /equipment/assets/:id/lifecycle-event
- POST /equipment/assets/:id/transfer
- GET /equipment/assets/:id/history

## 7. Risk and fraud scoring

### Main workflow
1. evaluate booking / payment / transfer event
2. assign risk score
3. require step-up review if needed
4. approve, hold, or deny
5. log final outcome

### Database additions
- risk_scores
- fraud_signals
- trust_profiles
- review_holds

### APIs
- GET /risk/:entityType/:entityId
- POST /risk/review/:id/approve
- POST /risk/review/:id/reject
- GET /risk/reviews/pending

## 8. Embedded fintech readiness

### Main workflow
1. collect booking/event/payment funds
2. route deposits and balances
3. split revenue where needed
4. support future partner payouts and event settlements
5. later support multi-currency vaulting

### Database additions
- settlement_groups
- payout_instructions
- payout_runs
- revenue_split_rules
- currency_balances

### APIs
- POST /payments/settlements/create
- GET /payments/settlements/:id
- POST /payments/payout-runs
- GET /payments/payout-runs/:id

## Role mapping
### Dropzone owners / managers
Need:
- ops intelligence
- disruption plans
- event boards
- revenue cockpit
- payout and settlement views

### Manifest / front desk
Need:
- disruption application tools
- readiness and transfer visibility
- customer communication controls

### Safety / riggers
Need:
- equipment provenance
- eligibility and trust checks
- compliance block details

### Coaches / organizers
Need:
- event operational board
- athlete recommendation views
- coach assignment and attendance

### Skydivers
Need:
- recommendations
- transfer requests
- verified event eligibility
- gear history visibility where appropriate
