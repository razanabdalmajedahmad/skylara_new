# SkyLara Readiness Calendar Migration Plan

## Goal
Apply the Readiness Calendar safely in small, testable, additive migrations.

This plan assumes Prisma Migrate is the preferred route for schema changes.

---

## Migration Strategy

Use a staged rollout:

1. foundation schema
2. booking and camp objects
3. readiness objects
4. notifications objects
5. UI and API activation by feature flag or partial rollout

Do not try to ship everything in one migration.

---

## Migration 01 — Foundations
### Scope
- enums
- BookingPolicy
- ReminderProfile
- BookingType

### Why first
These are low-risk config objects and unlock admin setup without touching live booking records yet.

### Verification
- prisma migrate dev applies cleanly
- prisma generate runs cleanly
- admin CRUD can be scaffolded immediately after

---

## Migration 02 — Camps and Days
### Scope
- Camp
- CampDay
- relations to Dropzone and User

### Why second
Camps and operational day config can be tested before participant readiness complexity is added.

### Verification
- create camp
- create multi-day camp
- apply per-day start times and arrival lead
- verify day start logic in API output

---

## Migration 03 — Bookings and Participants
### Scope
- Booking
- BookingParticipant
- Team
- relations to User, Dropzone, Camp, BookingType

### Why third
This is the core operational slice and should come after config foundations are stable.

### Verification
- create booking
- create group booking
- assign team
- assign booking type
- confirm indexes and queries are healthy

---

## Migration 04 — Readiness
### Scope
- PaymentReadiness
- TicketReadiness
- PackerPreference
- ReadinessAudit

### Why fourth
This adds the operational readiness layer after the booking structure exists.

### Verification
- payment status can be attached to participant
- ticket status can be attached to participant
- packer mode can be attached to participant
- readiness audit entries can be written

---

## Migration 05 — Notifications
### Scope
- NotificationPreference
- NotificationTemplate
- NotificationDelivery

### Why fifth
Queueing and tracking reminders should be added before real sending is switched on.

### Verification
- queue records can be created
- template selection works
- delivery state changes work
- payload snapshot persists

---

## Development workflow

### 1. Edit schema
Update `prisma/schema.prisma` with only one migration slice at a time.

### 2. Create migration
Example:

```bash
npx prisma migrate dev --name readiness_calendar_foundations
```

### 3. Generate client
If not triggered automatically in your setup:

```bash
npx prisma generate
```

### 4. Typecheck
Run workspace checks before continuing.

### 5. Build API endpoints only for migrated tables
Do not expose unfinished objects in UI until their migration is stable.

---

## Rollout recommendation

### Local
- apply each migration with `migrate dev`
- seed minimal sample records
- verify API and UI

### Staging
- apply pending migrations
- seed test data for demo camps, booking types, and bookings
- verify read/write flows

### Production
- apply pending migrations only after Phase 1 UI is ready
- enable only configuration screens first if needed
- then enable booking screens
- then enable readiness screens

---

## Rollback approach

Because Prisma migrations should be additive here, rollback should prefer:
- feature flag off
- code rollback
- migration follow-up patch

Avoid destructive rollback unless absolutely necessary.

---

## Suggested migration names
- readiness_calendar_foundations
- readiness_calendar_camps
- readiness_calendar_bookings
- readiness_calendar_readiness
- readiness_calendar_notifications

---

## Seed data recommendation
Create a small staging seed with:
- 3 booking types
  - 1:1 Coaching
  - 5:1 Flocking Camp
  - Canopy Course
- 1 reminder profile
- 1 booking policy
- 2 camps
- 1 coach
- 4 participants
- 1 group booking with mixed readiness states

This makes UI verification much easier.

