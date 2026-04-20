# SkyLara Readiness Calendar PRD

## Product Name
SkyLara Readiness Calendar

## Product Summary
SkyLara Readiness Calendar is the operational planning and booking layer for coaches, camps, canopy courses, flocking groups, teams, manifest staff, packers, and dropzone managers.

It combines calendar scheduling, coach bookings, camp roster management, payment readiness, ticket readiness, manifest readiness, reminders, and operational preferences into one connected system.

This is not only a booking calendar. It is a readiness engine that shows whether each skydiver is actually prepared to jump, train, pay, pack, arrive on time, and enter manifest correctly.

---

## Core Goal

Create one flexible calendar system inside SkyLara where users can:

- view bookings, camps, coaching sessions, and team schedules
- manage one-to-one, two-to-one, three-to-one, five-to-one, canopy, flocking, and custom coaching formats
- see who booked a coach or camp
- see who is in each camp or team block
- see who paid coaching fees and who still owes
- see who has jump tickets and who needs top-up
- see who wants back-to-back jumps or delayed pacing
- see who self-packs and who needs packers
- automate reminders and confirmations by email, SMS, and WhatsApp
- connect the booking plan to manifest, payments, packers, weather, and notifications

---

## Key Product Principles

1. The calendar must be flexible.
2. Everything should be connected to operations, not isolated as separate booking pages.
3. A booking is not complete unless the participant is operationally ready.
4. Reminder and notification logic must be configurable per dropzone and per event type.
5. Camp structures and coach types must be editable from the dashboard without developer intervention.
6. Start-of-day and arrival windows must be configurable by season, weather, dropzone, and event type.
7. The system must support both commercial dropzone flows and high-performance coaching flows.

---

## Supported Booking Formats

The calendar must support all of the following as configurable formats:

- 1:1 coaching
- 2:1 coaching
- 3:1 coaching
- 5:1 coaching
- canopy course
- flocking course
- angle camp
- freefly camp
- AFF / student progression block
- tunnel coaching block
- custom coach-defined format

### Dashboard Configurability
DZ managers or authorized admins must be able to add and edit:

- coach type name
- group ratio
- session structure
- pricing rules
- included jumps or sessions
- payment rules
- ticket requirements
- arrival rules
- reminder rules
- cancellation policy
- packer/rental options
- manifest readiness requirements

Examples:

- Canopy Course
- Flocking Camp
- Dynamic 2-way Coaching
- Bigway Tracking Camp
- Mixed Skill Camp
- Tunnel + Skydive Progression Package

---

## Main User Roles

### Skydiver
Can:
- browse camps and coach availability
- book a camp or session
- choose preferences
- pay deposit or full amount
- choose reminder channels
- see readiness status
- manage own booking

### Coach
Can:
- create availability
- run 1:1 or group sessions
- create camps
- view roster
- view who paid
- view who is ticket-ready
- mark notes
- control pacing expectations

### Camp Organizer
Can:
- create and publish camps
- manage roster and waitlist
- set pricing and policies
- send reminders
- view readiness and exceptions

### Manifest Staff
Can:
- see camp-linked participants
- see manifest readiness flags
- see ticket/payment blockers if allowed
- see pace preferences and packer need

### Packer Coordinator / Ops
Can:
- see demand forecast
- see who requested packers
- see back-to-back packer demand clusters

### DZ Manager
Can:
- configure day start logic
- configure reminder templates
- configure booking types
- configure policies
- configure default arrival rules
- configure notification channels

---

## Core Views

## 1. My Calendar
For the athlete or coach.

Shows:
- my bookings
- my camps
- my sessions
- my next arrival times
- my open balances
- my jump ticket balance flags
- my reminders
- my assigned teams
- my travel or rest blocks if enabled later

Views:
- agenda
- day
- week
- month

---

## 2. Coach Calendar
Shows:
- sessions by time block
- camp blocks
- private clients
- ratios per block
- paid/unpaid status
- ticket-ready/not ready
- packer/self-pack status
- back-to-back preference
- no-show risk
- readiness score

---

## 3. Camp Calendar
Shows:
- all camps
- instructors/coaches
- teams
- participant count
- roster
- waitlist
- readiness status
- weather-sensitive events
- first-load vs second-load planning

---

## 4. Operations Calendar
Shows:
- all active camps on-site
- coach workload
- load pressure by hour
- packer demand by hour
- student/training overlap
- weather-sensitive scheduling clusters
- readiness alerts

---

## 5. Team View
Shows:
- team name
- coach
- members
- camp or coaching block
- ratio type
- group pace plan
- arrival status
- payment and ticket summary

---

## Main Objects and Database Model

## A. BookingType
Defines flexible coaching or camp format.

Fields:
- id
- dropzoneId
- name
- code
- category
- ratioLabel
- minParticipants
- maxParticipants
- sessionUnitType
- defaultDurationMinutes
- isCamp
- isActive
- requiresCoachAssignment
- requiresTickets
- supportsPackerSelection
- supportsRentalRigSelection
- supportsBackToBackPreference
- defaultStartOfDayHour
- defaultArrivalLeadMinutes
- defaultCancellationPolicyId
- defaultReminderProfileId
- metadataJson
- createdAt
- updatedAt

Examples:
- 1:1 Coaching
- 2:1 Coaching
- 3:1 Coaching
- 5:1 Camp
- Canopy Course
- Flocking Camp

---

## B. CoachProfile
Fields:
- id
- userId
- dropzoneId
- displayName
- disciplines
- coachTypesSupported
- pricingProfileId
- active
- bio
- timezone

---

## C. Camp
Fields:
- id
- dropzoneId
- bookingTypeId
- title
- subtitle
- description
- coachLeadId
- assistantCoachIds
- startDate
- endDate
- published
- maxCapacity
- waitlistEnabled
- firstJumpMode
- firstJumpLoadNumber
- customArrivalTime
- dayStartMode
- cancellationPolicyId
- reminderProfileId
- weatherSensitivityLevel
- pricingProfileId
- notes
- createdAt
- updatedAt

---

## D. CampDay
Fields:
- id
- campId
- date
- operationalStartHour
- operationalStartMinute
- arrivalLeadMinutes
- expectedFirstLoadNumber
- expectedBriefingTime
- expectedEndTime
- seasonProfileId
- weatherOverrideId

This allows day start to be flexible:
- 6:00
- 7:00
- 8:00
- custom

and editable by season, weather, student ops, or dropzone configuration.

---

## E. Booking
Fields:
- id
- dropzoneId
- bookingTypeId
- campId nullable
- coachId nullable
- skydiverUserId
- participantNameSnapshot
- participantEmailSnapshot
- participantPhoneSnapshot
- bookingDate
- startDateTime
- endDateTime
- bookingStatus
- confirmationStatus
- readinessStatus
- ratioSlotNumber
- teamId nullable
- source
- notes
- createdAt
- updatedAt

---

## F. BookingParticipant
Used for group bookings and team structures.

Fields:
- id
- bookingId
- userId nullable
- participantName
- participantRole
- groupPosition
- ticketStatus
- coachingFeeStatus
- depositStatus
- balanceDue
- packerMode
- rentalRigRequired
- backToBackPreference
- preferredGapLoads
- arrivalConfirmed
- arrivedOnSite
- manifestReady
- readinessScore
- readinessBlockReason
- waiverStatus
- documentStatus
- gearStatus
- createdAt
- updatedAt

---

## G. Team
Fields:
- id
- dropzoneId
- campId nullable
- name
- coachId nullable
- captainId nullable
- ratioLabel
- notes

---

## H. TicketReadiness
Fields:
- id
- bookingId
- participantId
- ticketRequirementType
- requiredJumpCount
- currentTicketBalance
- walletBalance
- packageBalance
- status
- lastCheckedAt
- blockMode

---

## I. PaymentReadiness
Fields:
- id
- bookingId
- participantId
- coachingFeeAmount
- depositAmount
- paidAmount
- remainingAmount
- paymentStatus
- dueBeforeArrival
- noShowPenaltyAmount
- rentalRigFeeExpected
- createdAt
- updatedAt

---

## J. PackerPreference
Fields:
- id
- bookingId
- participantId
- mode
- preferredPackerId nullable
- turnaroundPriority
- notes

Modes:
- self_pack
- needs_packer
- undecided

---

## K. ReminderProfile
Fields:
- id
- dropzoneId
- name
- active
- send48hReminder
- send24hReminder
- sendDayOfReminder
- sendPaymentReminder
- sendOpenSlotReminder
- sendWeatherChangeReminder
- defaultChannelsJson
- defaultTemplateSetId
- createdAt
- updatedAt

---

## L. NotificationPreference
Fields:
- id
- userId
- bookingId nullable
- eventType
- emailEnabled
- smsEnabled
- whatsappEnabled
- pushEnabled
- consentEmail
- consentSms
- consentWhatsapp
- consentCapturedAt
- timezone

---

## M. NotificationTemplate
Fields:
- id
- dropzoneId
- channel
- eventType
- locale
- subject nullable
- body
- buttonConfigJson nullable
- active
- approvalStatus nullable

---

## N. BookingPolicy
Fields:
- id
- dropzoneId
- name
- rescheduleCutoffHours
- refundCutoffHours
- noShowFeeAmount
- lateArrivalRule
- missedJumpChargeRule
- rentalRigPaymentRule
- active

---

## O. ReadinessAudit
Fields:
- id
- bookingId
- participantId
- changedByUserId nullable
- fieldName
- oldValue
- newValue
- reason
- createdAt

---

## Main Statuses

## BookingStatus
- draft
- reserved
- deposit_paid
- confirmed
- checked_in
- in_progress
- completed
- cancelled
- refunded
- no_show

## ConfirmationStatus
- unconfirmed
- reminder_sent
- confirmed_by_user
- declined
- needs_followup

## ReadinessStatus
- ready
- warning
- blocked
- awaiting_payment
- awaiting_tickets
- awaiting_documents
- awaiting_arrival_confirmation
- awaiting_gear
- weather_hold

## TicketStatus
- sufficient
- low_balance
- insufficient
- exempt
- manual_review

## CoachingFeeStatus
- unpaid
- deposit_only
- partially_paid
- paid
- waived

## PackerMode
- self_pack
- needs_packer
- undecided

---

## Flexible Scheduling Rules

The calendar must not assume a fixed start time.

### Required configurability
Admin must be able to configure:
- default operational day start time by dropzone
- seasonal day start profile
- per-camp day start override
- per-course day start override
- weather-day override
- student-day override
- first jump linked to first load, second load, or custom load number
- participant arrival lead time, default 30 minutes but editable

### Example configuration
- Winter coaching day starts at 7:00
- Summer coaching day starts at 6:00
- Student days start at 8:00
- Canopy courses start at 7:30
- Flocking camp first jump on second load
- Arrival required 30 minutes before operational start

### Derived arrival rule
If:
- camp day starts at 7:00
- arrival lead is 30 minutes
Then participant arrival time shown is 6:30

If first jump is set to second load and second load estimate is 8:00, then arrival can be configured based on:
- day start rule
- first jump load rule
- coach override

---

## Core User Flows

## Flow 1. Create Booking Type
Admin opens Dashboard > Booking Types and creates a new type.

Example:
- Name: Flocking Camp
- Ratio: 5:1
- Duration: Full Day
- Requires tickets: Yes
- Supports packers: Yes
- Back-to-back preference: Yes
- Arrival lead: 30 min
- Default day start: 7:00
- Reminder profile: Camp Standard 48h/24h

---

## Flow 2. Create Camp
Coach or organizer opens Dashboard > Camps > Create Camp.

Inputs:
- title
- coach
- booking type
- start/end date
- capacity
- ratio structure
- first jump mode
- day start time
- cancellation policy
- reminder profile
- pricing
- ticket requirement
- rental rig option
- packer option

Outputs:
- public booking page
- internal ops calendar block
- roster shell
- reminder queue seed

---

## Flow 3. Book a Session or Camp
Skydiver books and chooses:
- date
- camp/session
- coach
- reminder channels
- back-to-back or relaxed pace
- self-pack or packer
- rental rig yes/no

System calculates:
- booking status
- amount due
- deposit or full payment
- ticket readiness
- manifest readiness estimate
- arrival time

---

## Flow 4. Pre-Day Reminders
### 48 hours before
Send preparation message with:
- booking summary
- arrival time
- rest/sleep tips
- gear preparation checklist
- rental rig reminder
- payment reminder if balance remains
- link to booking details

### 24 hours before
Send final reminder with:
- exact arrival time
- coach/camp name
- what remains unpaid
- packer status
- weather note if needed
- link to reschedule policy

### Day-of reminder
Optional if enabled:
- your day starts at X
- arrival time is Y
- do not be late
- open directions / map / check-in

---

## Flow 5. Live Operations Day
On the day, booking card shows:
- arrived or not
- confirmed or not
- paid or not
- ticket-ready or not
- packer or self-pack
- rental rig required
- first jump target load
- coach assigned
- manifest-ready or blocked

Changes sync to:
- coach calendar
- camp roster
- ops view
- manifest-readiness view
- reminder queue

---

## Flow 6. Manifest Readiness
A participant is marked manifest-ready only if rules pass.

Rules can include:
- booking confirmed
- required payment status valid
- ticket status sufficient
- documents valid if required
- gear / rental rig ready if required
- arrival confirmed if policy enabled

If not ready, show exact blocker reason.

---

## UI Screens

## 1. Calendar Home
Widgets:
- today’s camps
- today’s sessions
- readiness alerts
- unpaid balances
- low ticket alerts
- packer demand

Views:
- agenda
- day
- week
- month

---

## 2. Camps Board
Cards show:
- title
- coach
- dates
- format
- capacity
- paid/unpaid count
- ready/blocked count
- first jump rule
- quick actions

---

## 3. Camp Detail
Sections:
- overview
- schedule
- roster
- payments
- tickets
- readiness
- reminders
- notes
- policies

Roster table columns:
- skydiver
- team
- slot ratio
- paid status
- ticket status
- packer mode
- back-to-back preference
- arrival confirmed
- readiness
- actions

---

## 4. Coach Day Board
Time-block cards show:
- time
- event
- ratio
- participants
- readiness
- payment summary
- packer demand
- coach notes

---

## 5. Booking Detail
Shows:
- booking info
- confirmation
- coach
- camp
- arrival time
- payment summary
- ticket summary
- reminders sent
- policies
- links

---

## 6. Booking Types Dashboard
Manage:
- names
- ratios
- rules
- reminders
- day start defaults
- arrival lead defaults
- visibility

---

## 7. Notification Center
Views:
- queued
- sent
- delivered
- failed
- needs retry
- opted out

---

## 8. Manifest Readiness Board
Shows all bookings or participants that are:
- ready
- warning
- blocked

Reasons:
- no tickets
- unpaid balance
- no documents
- no arrival confirmation
- missing rental rig status

---

## Dashboard Configuration

### Settings > Calendar & Booking Rules
Must be editable from dashboard.

Configurable items:
- operational day start default
- seasonal profile selection
- arrival lead default in minutes
- first jump load default
- reminder timing
- policy profile
- coach type list
- pace preference options
- packer mode options
- payment enforcement mode
- readiness rules
- event colors and categories

---

## Automation Rules

## A. Arrival Time Calculation
Inputs:
- day start time
- first jump mode
- first load estimate
- arrival lead minutes
- event override

Output:
- arrival time shown in booking and reminders

## B. Readiness Score
Suggested weighted score:
- payment complete
- ticket sufficient
- confirmation done
- documents valid
- gear ready
- packer decision made
- coach assigned

Result:
- green ready
- yellow warning
- red blocked

## C. Payment Reminder Trigger
Trigger when:
- deposit only and remaining amount due on-site
- booking approaching with unpaid balance
- no-show fee risk window approaching

## D. Ticket Reminder Trigger
Trigger when:
- ticket balance below required threshold
- package exhausted
- wallet insufficient

## E. Packer Demand Trigger
Trigger when:
- participant selected needs_packer
- many back-to-back participants cluster on same time block

## F. Weather / Reschedule Trigger
If weather affects day start or first-load structure:
- adjust event time if allowed
- notify affected participants
- move readiness to warning or weather_hold

---

## Notification Events

- booking_confirmation
- booking_reminder_48h
- booking_reminder_24h
- booking_reminder_day_of
- payment_balance_due
- low_ticket_balance
- arrival_confirmation_request
- weather_change
- time_change
- coach_change
- open_slot_available
- cancellation_confirmed
- reschedule_confirmed
- no_show_policy_warning

---

## Notification Template Strategy

Channels:
- email
- SMS
- WhatsApp
- push

Each event supports:
- default template
- dropzone override
- locale version
- coach/camp personalization

---

## Email Templates

## 1. Booking Confirmation — Camp
Subject:
Congratulations {{first_name}}. Your booking with {{coach_name}} at {{dropzone_name}} is confirmed.

Body:
Hi {{first_name}},

Congratulations on booking for {{camp_name}} with {{coach_name}} at {{dropzone_name}}.

Your arrival time is {{arrival_time}} on {{arrival_date}}.

Your booking format: {{booking_type_name}}
Your current payment status: {{payment_status}}
Your jump ticket status: {{ticket_status}}
Your packer option: {{packer_mode}}
Your rental rig option: {{rental_rig_status}}

{{rental_rig_note}}
{{late_arrival_note}}
{{missed_jump_note}}

To view your reservation details please visit:
{{booking_link}}

To make changes to your reservation:
{{change_instructions}}

Your cancellation / reschedule policy:
{{policy_summary}}

Blue Skies,
{{dropzone_name}}

---

## 2. 48-Hour Reminder
Subject:
Reminder: Your booking with {{coach_name}} is in 48 hours

Body:
Hi {{first_name}},

This is a preparation reminder for your upcoming booking with {{coach_name}} at {{dropzone_name}}.

Arrival time: {{arrival_time}} on {{arrival_date}}
Booking type: {{booking_type_name}}

Please prepare:
- enough sleep and rest
- full equipment check
- license / documents if required
- remaining payment if applicable
- jump tickets if applicable

Your current payment status: {{payment_status}}
Your current ticket status: {{ticket_status}}
Your packer choice: {{packer_mode}}

View booking:
{{booking_link}}

Blue Skies,
{{dropzone_name}}

---

## 3. 24-Hour Reminder
Subject:
Reminder: You are booked tomorrow at {{dropzone_name}}

Body:
Hi {{first_name}},

This is a quick reminder of your booking with us.

Your arrival time is {{arrival_time}} on {{arrival_date}}.

{{payment_balance_note}}
{{rental_rig_note}}
{{late_arrival_note}}
{{policy_note}}

View your booking details:
{{booking_link}}

To reschedule or make changes:
{{change_instructions}}

We look forward to jumping with you.

Blue Skies,
{{dropzone_name}}

---

## SMS Templates

### 48h reminder
Hi {{first_name}}, reminder for {{camp_name}} with {{coach_name}} at {{dropzone_name}}. Arrival: {{arrival_time}} {{arrival_date}}. Check sleep, gear, payment and tickets. View: {{short_link}}

### 24h reminder
Hi {{first_name}}, your booking is tomorrow. Arrival: {{arrival_time}} {{arrival_date}}. Payment: {{payment_status}}. Tickets: {{ticket_status}}. View: {{short_link}}

### Day-of reminder
Hi {{first_name}}, today is your booking with {{coach_name}}. Arrival: {{arrival_time}}. Please be on time. {{short_link}}

---

## WhatsApp Template Concepts

### Confirmation template
Hi {{1}}, your booking for {{2}} with {{3}} at {{4}} is confirmed. Arrival time: {{5}} on {{6}}. View booking: {{7}}

### 48h reminder template
Hi {{1}}, reminder for your booking with {{2}} at {{3}} in 48 hours. Arrival time: {{4}} on {{5}}. Please prepare rest, gear, payment and tickets. View: {{6}}

### 24h reminder template
Hi {{1}}, this is your final reminder for {{2}} at {{3}}. Arrival time: {{4}} on {{5}}. View details: {{6}}

Suggested buttons:
- View Booking
- Confirm Arrival
- Need Help

---

## Readiness Rules to connect with SkyLara

This module should connect to:

### Manifest
- participant ready or blocked
- first jump load intent
- group/coach/team visibility
- pace preference visibility

### Wallet / Tickets
- check ticket sufficiency
- top-up path
- package priority rules

### Payments
- deposit only vs fully paid
- due-on-arrival logic
- no-show fee rules

### Packer operations
- self-pack vs needs packer
- demand forecast
- cluster warnings

### Documents / Identity
- license / documents if needed
- medical if required later

### Notifications
- reminders
- time changes
- payment alerts
- weather alerts

---

## Reporting and Analytics

Metrics to show:
- bookings by type
- coach utilization
- camp fill rate
- unpaid balances
- ticket shortfall count
- reminder delivery rate
- reminder confirmation rate
- no-show rate
- late-arrival rate
- packer demand by hour
- readiness blocked reasons

---

## MVP Recommendation

## Phase 1
- BookingType
- Camp
- Booking
- BookingParticipant
- Calendar views
- flexible day start and arrival rules
- payment status
- ticket status
- self-pack / packer choice
- back-to-back preference
- email templates
- SMS templates
- 48h and 24h reminders
- readiness board

## Phase 2
- coach day board
- full team view
- weather-aware adjustments
- WhatsApp templates
- open-slot notifications
- richer analytics

## Phase 3
- predictive load pressure
- automatic rescheduling recommendations
- dynamic ops optimization with manifest

---

## Final Product Statement

SkyLara Readiness Calendar should become the booking, camp, coaching, and operational planning layer that connects:

- who booked
- who paid
- who has tickets
- who needs packers
- who wants back-to-back jumps
- who is arriving when
- who is actually ready for manifest

The calendar should not only show time.
It should show readiness.

