# SkyLara Readiness Calendar Execution Package

## Scope
This document converts the Readiness Calendar concept into:

1. an implementation-ready epic
2. a phased backlog
3. a database schema proposal
4. a screen-by-screen UX specification

---

# 1. Implementation-Ready Epic

## Epic Name
SkyLara Readiness Calendar

## Epic Goal
Build a connected calendar and operational readiness system inside SkyLara that manages camps, coaching sessions, teams, availability, bookings, payments, ticket readiness, manifest readiness, packer preferences, and reminder workflows in one operational layer.

## Problem Statement
Current booking and coaching workflows in dropzone operations are fragmented across email, spreadsheets, staff memory, payment windows, and manual manifest coordination. This creates operational friction, missed reminders, payment confusion, ticket shortfalls, poor visibility into camp readiness, and unnecessary staff workload.

## Desired Outcome
A coach, camp organizer, manifest operator, or skydiver can open SkyLara and instantly understand:

- what is booked
- who is in each camp or session
- who paid
- who still owes
- who has jump tickets
- who needs top-up
- who is arriving when
- who needs packers
- who is planning back-to-back jumps
- who is ready for manifest
- who needs reminders or follow-up

## Business Value
- higher booking conversion
- fewer no-shows and late arrivals
- reduced ops confusion
- fewer payment disputes
- better camp utilization
- better coach utilization
- faster manifest readiness checks
- better customer communication
- reusable templates across dropzones

## Success Metrics
- booking completion rate
- deposit-to-full-payment conversion rate
- no-show rate
- late-arrival rate
- percentage of bookings marked ready before day-of
- number of manual follow-ups reduced
- packer demand visibility accuracy
- reminder delivery rate
- reminder confirmation rate
- coach capacity utilization

## Non-Negotiable Product Rules
- calendar must support flexible booking types and ratios
- day start time must be configurable by dropzone, season, event type, and day
- arrival lead time must be configurable
- first jump may depend on first load, second load, or custom logic
- reminder profiles must be configurable without code
- booking types and coach formats must be configurable from dashboard
- manifest readiness must be explainable
- payment and ticket blockers must be visible in the readiness layer

---

# 2. Phased Backlog

## Phase 0 — Foundations and Design Lock
Goal: define flexible primitives before UI expansion

### Stories
- Create booking type framework for 1:1, 2:1, 3:1, 5:1, canopy, flocking, and custom formats
- Create policy profile model for cancellation, no-show, and refund rules
- Create reminder profile model for 48h, 24h, day-of, payment, weather, and open-slot reminders
- Create seasonal/day-start configuration model
- Define readiness scoring and blockers model
- Finalize terminology for coach, camp, booking, participant, roster, team, and readiness

### Deliverables
- schema foundations
- admin configuration screens wireframe
- event taxonomy and status model
- notification event map

### Exit Criteria
- product language approved
- schema foundations approved
- reminder and policy model approved

---

## Phase 1 — Booking Types, Camps, and Calendar Core
Goal: ship the core calendar structure and booking primitives

### Stories
- Build BookingType admin CRUD
- Build Camp CRUD
- Build CampDay structure with configurable day start and arrival lead
- Build base calendar views: month, week, day, agenda
- Build coach-linked and camp-linked event rendering
- Support flexible ratio types and custom coach formats
- Allow booking creation tied to camp or direct coach session
- Add first-jump mode: first load, second load, custom

### Deliverables
- admin Booking Types screen
- admin Camps screen
- calendar home screen
- coach calendar screen
- camp detail overview

### Exit Criteria
- a manager can create a new coaching format without code
- camps render on calendar
- day start and arrival rules work

---

## Phase 2 — Payments, Tickets, and Readiness
Goal: make bookings operationally meaningful

### Stories
- Add payment readiness object and balance tracking
- Add ticket readiness object and threshold logic
- Add packer preference support
- Add rental rig indicator
- Add readiness score calculation
- Add readiness board with explicit blockers
- Add participant cards with paid/unpaid, ticket-ready, packer mode, arrival confirmation
- Add booking detail page with readiness summary

### Deliverables
- readiness board
- participant readiness card
- payment summary on booking detail
- ticket summary on booking detail

### Exit Criteria
- each booking clearly shows ready / warning / blocked
- blockers are explainable
- ops can identify who is not manifest-ready

---

## Phase 3 — Reminders, Confirmations, and Notification Center
Goal: automate communication and reduce follow-up load

### Stories
- Add reminder profiles by event type
- Add notification preferences by channel
- Add email templates
- Add SMS templates
- Add WhatsApp template mapping support
- Add booking confirmation flow
- Add 48h reminder automation
- Add 24h reminder automation
- Add day-of reminder automation
- Add payment-due reminder automation
- Add arrival confirmation action
- Add Notification Center with queued, sent, failed, retry states

### Deliverables
- reminder profile settings
- notification center
- event-trigger automation layer
- communication history on booking detail

### Exit Criteria
- reminders can be configured without code
- users can choose channels
- sent/failed state is visible

---

## Phase 4 — Team, Coach Day Board, and Ops Coordination
Goal: support real operational use on active days

### Stories
- Build coach day board by time block
- Build team view and camp roster view
- Add grouping and slot visibility
- Add back-to-back and preferred-gap planning fields to roster cards
- Add packer-demand forecasting by hour
- Add coach-capacity and conflict indicators
- Add live changes for payment, arrival, and readiness updates

### Deliverables
- coach day board
- team panel
- packer demand panel
- ops calendar enhancements

### Exit Criteria
- coaches can run the day from SkyLara
- manifest can see readiness-linked roster details

---

## Phase 5 — Manifest and Ops Integration
Goal: connect readiness to actual jumping operations

### Stories
- Link booking participant state into manifest-readiness checks
- Show first-jump load target on participant cards
- Push readiness status to manifest views
- Add manual override notes where policy allows
- Surface weather holds to booking cards
- Connect reschedule and re-notify flows

### Deliverables
- manifest-readiness bridge
- live readiness sync
- weather-sensitive booking status

### Exit Criteria
- staff can see who is operationally ready without checking multiple systems

---

## Phase 6 — Automation and Intelligence
Goal: reduce manual coordination

### Stories
- Auto-recommend reminders and follow-up queues
- Auto-detect low ticket balance before event day
- Auto-create packer-demand clusters
- Suggest slot rescheduling on weather delay
- Suggest coach utilization balancing
- Add analytics dashboards and admin reports

### Deliverables
- follow-up queue
- forecast dashboards
- operational analytics

### Exit Criteria
- managers can proactively act before the day becomes messy

---

# 3. Database Schema Proposal

## Guiding Principles
- additive and modular
- supports dropzone-specific configuration
- supports future automation
- avoids hardcoding coaching formats
- keeps booking facts, readiness facts, and notification facts separate

## Core Tables

### booking_types
Purpose: configurable coach/camp formats

Fields:
- id
- dropzone_id
- code
- name
- category
- ratio_label
- min_participants
- max_participants
- session_unit_type
- default_duration_minutes
- is_camp
- requires_coach_assignment
- requires_tickets
- supports_packer_selection
- supports_rental_rig
- supports_back_to_back_preference
- default_start_of_day_hour
- default_start_of_day_minute
- default_arrival_lead_minutes
- default_first_jump_mode
- default_first_jump_load_number nullable
- default_policy_profile_id nullable
- default_reminder_profile_id nullable
- active
- metadata_json
- created_at
- updated_at

Indexes:
- dropzone_id, active
- dropzone_id, category
- dropzone_id, code unique

---

### camps
Purpose: published camp or course record

Fields:
- id
- dropzone_id
- booking_type_id
- title
- subtitle nullable
- description nullable
- coach_lead_id nullable
- start_date
- end_date
- published
- capacity
- waitlist_enabled
- policy_profile_id nullable
- reminder_profile_id nullable
- pricing_profile_id nullable
- first_jump_mode
- first_jump_load_number nullable
- custom_arrival_time nullable
- day_start_mode
- notes nullable
- created_at
- updated_at

Indexes:
- dropzone_id, start_date
- coach_lead_id, start_date
- published, start_date

---

### camp_days
Purpose: per-day operating overrides

Fields:
- id
- camp_id
- date
- operational_start_hour
- operational_start_minute
- arrival_lead_minutes
- expected_first_load_number nullable
- expected_briefing_at nullable
- expected_end_at nullable
- weather_override_json nullable
- season_profile_id nullable
- created_at
- updated_at

Indexes:
- camp_id, date unique

---

### bookings
Purpose: booking header record

Fields:
- id
- dropzone_id
- booking_type_id
- camp_id nullable
- coach_id nullable
- booked_by_user_id nullable
- booking_reference
- booking_status
- confirmation_status
- readiness_status
- booking_source
- booking_date
- start_at
- end_at
- timezone
- first_jump_mode
- first_jump_load_number nullable
- arrival_time nullable
- notes nullable
- created_at
- updated_at

Indexes:
- dropzone_id, start_at
- camp_id, start_at
- coach_id, start_at
- booking_status, start_at
- readiness_status, start_at
- booking_reference unique

---

### booking_participants
Purpose: participants under a booking, including group and team support

Fields:
- id
- booking_id
- user_id nullable
- team_id nullable
- participant_name
- participant_email nullable
- participant_phone nullable
- participant_role
- group_position nullable
- ticket_status
- coaching_fee_status
- deposit_status
- balance_due_minor
- packer_mode
- rental_rig_required
- back_to_back_preference
- preferred_gap_loads nullable
- arrival_confirmed
- arrived_on_site
- manifest_ready
- readiness_score nullable
- readiness_block_reason nullable
- waiver_status nullable
- document_status nullable
- gear_status nullable
- created_at
- updated_at

Indexes:
- booking_id
- booking_id, ticket_status
- booking_id, coaching_fee_status
- booking_id, manifest_ready
- user_id, created_at

---

### teams
Purpose: grouping structure for camps and bookings

Fields:
- id
- dropzone_id
- camp_id nullable
- name
- coach_id nullable
- captain_user_id nullable
- ratio_label nullable
- notes nullable
- created_at
- updated_at

Indexes:
- dropzone_id, name
- camp_id

---

### payment_readiness
Purpose: booking/participant payment state

Fields:
- id
- booking_id
- booking_participant_id
- coaching_fee_amount_minor
- deposit_amount_minor
- paid_amount_minor
- remaining_amount_minor
- payment_status
- due_before_arrival
- no_show_fee_amount_minor nullable
- rental_rig_fee_expected_minor nullable
- last_checked_at nullable
- created_at
- updated_at

Indexes:
- booking_id
- booking_participant_id
- payment_status

---

### ticket_readiness
Purpose: ticket sufficiency state

Fields:
- id
- booking_id
- booking_participant_id
- ticket_requirement_type
- required_jump_count nullable
- current_ticket_balance nullable
- wallet_balance_minor nullable
- package_balance nullable
- status
- block_mode
- last_checked_at nullable
- created_at
- updated_at

Indexes:
- booking_participant_id
- status

---

### packer_preferences
Purpose: participant packing choice

Fields:
- id
- booking_id
- booking_participant_id
- mode
- preferred_packer_id nullable
- turnaround_priority nullable
- notes nullable
- created_at
- updated_at

Indexes:
- booking_participant_id
- mode

---

### reminder_profiles
Purpose: reusable reminder logic

Fields:
- id
- dropzone_id
- name
- active
- send_48h_reminder
- send_24h_reminder
- send_day_of_reminder
- send_payment_reminder
- send_weather_change_reminder
- send_open_slot_reminder
- channel_defaults_json
- template_set_id nullable
- created_at
- updated_at

Indexes:
- dropzone_id, active

---

### notification_preferences
Purpose: channel and consent preferences

Fields:
- id
- user_id
- booking_id nullable
- event_type
- email_enabled
- sms_enabled
- whatsapp_enabled
- push_enabled
- consent_email
- consent_sms
- consent_whatsapp
- consent_captured_at nullable
- timezone nullable
- created_at
- updated_at

Indexes:
- user_id
- booking_id
- user_id, event_type

---

### notification_templates
Purpose: templated messages by channel and event type

Fields:
- id
- dropzone_id
- channel
- event_type
- locale
- subject nullable
- body
- button_config_json nullable
- approval_status nullable
- active
- created_at
- updated_at

Indexes:
- dropzone_id, channel, event_type, locale

---

### booking_policies
Purpose: reusable cancellation/reschedule rules

Fields:
- id
- dropzone_id
- name
- reschedule_cutoff_hours
- refund_cutoff_hours
- no_show_fee_amount_minor nullable
- late_arrival_rule nullable
- missed_jump_charge_rule nullable
- rental_rig_payment_rule nullable
- active
- created_at
- updated_at

Indexes:
- dropzone_id, active

---

### readiness_audits
Purpose: track changes in readiness-relevant fields

Fields:
- id
- booking_id
- booking_participant_id nullable
- changed_by_user_id nullable
- field_name
- old_value nullable
- new_value nullable
- reason nullable
- created_at

Indexes:
- booking_id
- booking_participant_id
- changed_by_user_id

---

### notification_deliveries
Purpose: track queued, sent, failed, delivered states

Fields:
- id
- booking_id nullable
- booking_participant_id nullable
- event_type
- channel
- recipient
- template_id nullable
- status
- provider_message_id nullable
- scheduled_for nullable
- sent_at nullable
- delivered_at nullable
- failed_at nullable
- failure_reason nullable
- payload_snapshot_json nullable
- created_at
- updated_at

Indexes:
- booking_id
- booking_participant_id
- status, scheduled_for
- channel, event_type

---

## Recommended Enums
- booking_status
- confirmation_status
- readiness_status
- payment_status
- ticket_status
- packer_mode
- channel_type
- first_jump_mode
- day_start_mode
- booking_type_category
- delivery_status

---

# 4. Screen-by-Screen UX Spec

## Screen 1 — Calendar Home
### Purpose
Primary entry point for all users.

### Main zones
- top bar with date nav, filters, create button
- view switcher: agenda, day, week, month
- left filters rail
- center calendar grid
- right insights panel

### Filters
- dropzone
- coach
- camp
- booking type
- payment status
- ticket status
- readiness status
- packer mode
- team

### Key actions
- create camp
- create booking
- create booking type
- send reminder
- export calendar

### Cards and badges
Each event chip/card should optionally show:
- coach name
- ratio label
- participant count
- readiness badge
- payment/ticket warning badge
- packer badge

---

## Screen 2 — Booking Types Dashboard
### Purpose
Admin-configure coach/camp formats without code.

### Layout
- table/list of booking types
- create/edit drawer or page
- preview panel

### Fields shown in list
- name
- category
- ratio
- duration
- active
- supports packers
- supports back-to-back
- default day start
- default arrival lead

### Create/Edit form sections
1. basic info
2. format and ratio
3. operations rules
4. payment and ticket rules
5. reminders and policies
6. preview

### UX rules
- must allow easy creation of custom coach types
- must not require developer change for new camp format

---

## Screen 3 — Camps List
### Purpose
Quick view of all camps and courses.

### Layout
- filter bar
- status tabs: upcoming, active, completed, cancelled
- card grid or table toggle

### Camp card fields
- title
- coach lead
- booking type
- date range
- capacity / booked count
- readiness summary
- paid/unpaid summary
- ticket risk summary
- quick actions

### Quick actions
- open detail
- edit
- publish/unpublish
- send reminder
- duplicate camp

---

## Screen 4 — Camp Detail
### Purpose
Operational control center for a single camp.

### Tabs
- Overview
- Schedule
- Roster
- Payments
- Tickets
- Readiness
- Notifications
- Policies
- Notes

### Overview tab
Show:
- title
- coach lead
- ratio
- date range
- capacity
- start-of-day rule
- arrival rule
- first-jump rule
- cancellation policy summary
- reminder profile summary

### Schedule tab
Show:
- camp days
- start hour
- expected first load
- arrival lead
- briefing blocks
- weather override state

### Roster tab
Columns:
- name
- team
- paid status
- ticket status
- packer mode
- back-to-back preference
- arrival confirmed
- readiness
- actions

### Payments tab
- totals
- unpaid balances
- deposit-only list
- payment actions or links

### Tickets tab
- current ticket sufficiency
- shortfall list
- top-up shortcut

### Readiness tab
- ready count
- warning count
- blocked count
- blocker reasons grouped

### Notifications tab
- reminders queued
- reminders sent
- failures
- retry actions

---

## Screen 5 — Booking Detail
### Purpose
Single-booking source of truth.

### Header
- booking reference
- booking type
- coach or camp
- status
- confirmation
- readiness

### Sections
1. summary
2. participants
3. payment
4. tickets
5. reminders
6. policy and change rules
7. notes and audit

### Participant mini-cards
Each participant card shows:
- name
- role/team
- payment state
- ticket state
- packer mode
- rental rig requirement
- back-to-back preference
- arrival confirmation
- readiness

### Actions
- resend reminder
- confirm arrival
- update packer mode
- update gap preference
- mark payment note
- add ops note

---

## Screen 6 — Coach Calendar
### Purpose
Coach-centric planning view.

### Views
- day
- week
- agenda

### Event cards should show
- session type
- ratio
- participant names or count
- arrival window
- paid/unpaid badge
- readiness badge
- packer demand badge

### Side panel
- today’s clients
- unpaid balances
- ticket shortfalls
- confirmations needed

---

## Screen 7 — Coach Day Board
### Purpose
Run-the-day view for active operation.

### Layout
- vertical time blocks from configurable day start
- cards for each session/camp block
- quick readiness chips

### Card fields
- coach name
- event name
- participant count
- ratio
- first-jump rule
- ready/warning/blocked summary
- back-to-back count
- needs packer count

### Actions
- mark arrived
- confirm coach present
- send reminder now
- open booking detail

---

## Screen 8 — Team View
### Purpose
Group-based operational management for camps and teams.

### Layout
- roster grouped by team
- team card header with coach and ratio

### Team card fields
- team name
- coach
- members
- payment summary
- ticket summary
- readiness summary
- pace plan

### Actions
- move participant between teams
- bulk send reminder
- open team schedule

---

## Screen 9 — Manifest Readiness Board
### Purpose
Ops view to see who can actually move toward manifest.

### Columns
- ready
- warning
- blocked

### Card fields
- participant name
- coach/camp
- booking time
- first-jump mode
- payment badge
- ticket badge
- packer mode
- readiness blocker

### Filters
- by camp
- by coach
- by day
- by blocker reason

### UX rule
Every blocked card must show a plain-language reason.

---

## Screen 10 — Reminder Profiles Settings
### Purpose
Configurable reminder logic without code.

### List columns
- name
- active
- 48h
- 24h
- day-of
- payment reminder
- weather reminder
- channels

### Edit sections
1. trigger timing
2. channels
3. enabled event types
4. linked templates
5. preview

---

## Screen 11 — Notification Center
### Purpose
Track message lifecycle.

### Tabs
- queued
- scheduled
- sent
- delivered
- failed
- opted out

### Fields
- recipient
- event type
- channel
- booking/camp
- scheduled time
- current status
- failure reason

### Actions
- retry
- cancel scheduled
- open booking
- inspect payload

---

## Screen 12 — Policies & Cancellation Settings
### Purpose
Reusable booking policy management.

### Fields
- name
- reschedule cutoff
- refund cutoff
- no-show fee
- late-arrival behavior
- rental rig payment rule
- missed-jump charge rule

### Attachments
Can be linked to:
- booking type
- camp
- dropzone default

---

## Screen 13 — My Calendar
### Purpose
User-facing planning view for skydivers and coaches.

### Show
- my bookings
- my camps
- my arrival times
- my payment status
- my ticket status
- my reminder settings

### Actions
- view booking
- confirm arrival
- pay now
- update packer choice
- reschedule request
- add to external calendar

---

## Screen 14 — Booking Checkout / Booking Form
### Purpose
Collect operational preferences during booking.

### Sections
1. choose camp or coach session
2. choose participant(s)
3. choose packer mode
4. choose back-to-back or relaxed pace
5. choose reminder channels
6. payment step
7. confirmation

### Important UX rule
Do not hide ops-critical fields until later. Gather them during booking when possible.

---

# 5. Engineering Ticket Seed List

## Backend
- Create booking_types schema and CRUD
- Create camps and camp_days schema and CRUD
- Create bookings and booking_participants schema
- Create readiness-related tables
- Create reminder profiles, templates, preferences, deliveries tables
- Add booking reference generation
- Add readiness calculation service
- Add arrival-time calculation service
- Add first-jump target logic service
- Add reminder scheduler service

## Web
- Calendar home
- Booking Types admin screen
- Camps list and detail
- Booking detail
- Coach calendar
- Coach day board
- Team view
- Readiness board
- Reminder profile settings
- Notification center
- Policy settings
- My Calendar
- Booking form/checkout

## Integrations
- Email delivery integration
- SMS delivery integration
- WhatsApp template mapping integration
- External calendar export integration
- Manifest readiness bridge
- Wallet/tickets bridge
- Payment bridge

---

# 6. Recommended Build Order

1. schema foundations
2. booking types
3. camps and camp_days
4. bookings and participants
5. calendar home and camp detail
6. readiness, payment, ticket status
7. notifications and reminders
8. coach day board and team view
9. manifest bridge
10. analytics and intelligence

---

# 7. Definition of Done

This initiative is not done unless:
- admins can create new booking/coaching formats without code
- camps and coach sessions render in calendar views
- day start and arrival rules are configurable and working
- readiness is visible and explainable
- payment and ticket blockers are shown clearly
- reminder profiles are configurable
- booking confirmations and reminders work end to end
- coaches and ops can run the day from the platform
- manifest-relevant readiness is visible without leaving the workflow

