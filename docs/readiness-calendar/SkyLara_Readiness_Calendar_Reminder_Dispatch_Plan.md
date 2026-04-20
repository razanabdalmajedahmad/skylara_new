# Reminder Dispatch — Implementation Plan

**Status:** Plan only. **No worker wiring.** **No code.**
**Date:** 2026-04-18
**Purpose:** Specify how Readiness Calendar reminders move from "preview-only" (shipped) to actually-sending, by plugging into the existing SkyLara notification pipeline rather than introducing parallel infrastructure.

Predecessor: [`SkyLara_Readiness_Calendar_PR_Summary.md`](SkyLara_Readiness_Calendar_PR_Summary.md) — reminder preview endpoint, `computeReminderSchedule`, reminder profiles, and per-booking reminder-profile resolution are live and unit-tested (13 tests).

---

## 1. Non-goals — what this plan does NOT propose

- **No new delivery tables.** `NotificationTemplate` and `NotificationDelivery` already exist with shapes that fit — we plug in, don't parallel.
- **No new BullMQ queues.** The existing `email` / `push` / `sms` / `whatsapp` / `escalation` queues (in `apps/api/src/services/jobQueue.ts`) are the transport. Reminders flow through the same queues every other notification already uses.
- **No new worker process.** The existing worker at `apps/api/src/workers/index.ts` is already consuming the five queues from a dedicated container.
- **No template system redesign.** Existing `NotificationTemplate` is keyed `(eventType, channel, locale)` — reminders register new `eventType` values and reuse the same lookup path.
- **No mobile-side changes** in this plan. Push reminders reach mobile via the existing `expo-server-sdk` provider.
- **No new user-opt-out UI** in this plan. If per-user opt-out is required, it rides on `NotificationPreference` (already in the schema) — scope a separate PR.
- **No change to the preview-first contract.** `GET /camp-bookings/:id/reminder-preview` remains write-free forever.

---

## 2. What actually runs where

### 2.1 Scheduled reminders (time-based)

These fire at a computed offset before `booking.startAt`:

| Reminder | Offset | Source of truth |
|---|---|---|
| `REMIND_48H` | T-48 h | `ReminderProfile.send48hReminder` |
| `REMIND_24H` | T-24 h | `ReminderProfile.send24hReminder` |
| `REMIND_DAY_OF` | T-3 h | `ReminderProfile.sendDayOfReminder` |
| `REMIND_PAYMENT_BALANCE_DUE` | T-72 h, iff any participant has an outstanding balance | `ReminderProfile.sendPaymentReminder` + runtime check |
| `REMIND_OPEN_SLOT` | T-96 h, iff `camp.capacity - participants.length > 0` | `ReminderProfile.sendOpenSlotReminder` + runtime check |

**Who drives these:** a new in-process scheduler (`CampBookingReminderScheduler`) that runs every 5 minutes by default, exactly matching the `MeteoReEligibilityScheduler` pattern already in the repo.

### 2.2 Event-driven reminders (non-time-based)

| Reminder | Trigger | Source of truth |
|---|---|---|
| `BOOKING_CONFIRMATION` | `POST /camp-bookings` or manual status change to `RESERVED` / `CONFIRMED` | Route handler emits an event |
| `BOOKING_RESCHEDULED` | `PATCH /camp-bookings/:id` with `startAt` / `endAt` changed | Route handler emits an event |
| `BOOKING_CANCELLED` | `POST /camp-bookings/:id/status` to `CANCELLED` | Route handler emits an event |
| `WEATHER_CHANGE` | Meteo pipeline sets a booking's `readinessStatus` to `WEATHER_HOLD` | Meteo service emits an event |

**Who drives these:** the same route handlers and services that already exist — they invoke `notificationDispatcher.dispatch()` inline, one call per event. No scheduler polling.

### 2.3 Where BullMQ enters and where it does not

| Boundary | Uses BullMQ? |
|---|---|
| Scheduler `tick()` loop | **No.** The scheduler is a plain `setInterval` / `setTimeout` inside the API process, identical to `MeteoReEligibilityScheduler`. It reads "due reminders" from the DB and calls the dispatcher. |
| "What reminders are due right now?" DB query | **No.** Direct Prisma query. |
| Template resolution + channel decision | **No.** Pure, in-memory. |
| Per-channel actual delivery (email / push / SMS) | **Yes.** `notificationDispatcher.dispatch()` already enqueues onto the five existing queues. No new queue, no new producer. |
| Event-driven reminders from route handlers | **Yes** (via `notificationDispatcher.dispatch()` → BullMQ). |

**Bottom line:** BullMQ enters exactly where it enters today. We don't touch the worker.

---

## 3. Duplicate-send prevention

### 3.1 Idempotency key shape

For every reminder attempt, derive a stable key:

```
reminderKey = sha256(
  `rc:rmnd:${bookingId}:${reminderKind}:${scheduledForMinute}`
)
```

- `bookingId` — numeric primary key (stable).
- `reminderKind` — one of the 8 enum values (5 scheduled + 3 event-driven).
- `scheduledForMinute` — the computed scheduledAt rounded to whole minutes (`Math.floor(ts / 60_000) * 60_000`) so scheduler drift within a 5-minute tick doesn't produce a new key.
- Event-driven reminders substitute the event timestamp rounded to the minute.

### 3.2 Three layers of dedup

1. **BullMQ `jobId`.** When the dispatcher enqueues on email / push / SMS, it passes `jobId: reminderKey + ':' + channel` so BullMQ rejects a second enqueue within the queue's retention window. This is the first and cheapest guard.
2. **DB uniqueness check.** A small, new lookup table `CampBookingReminderAttempt(bookingId, reminderKind, scheduledForMinute)` with a **unique index**. The scheduler `INSERT OR FAIL`s before enqueueing; a duplicate insert means "someone already scheduled this" and we skip. This survives BullMQ retention eviction and process restart.
3. **Per-Notification row.** The existing `NotificationDelivery` status (`PENDING` → `SENT` → `DELIVERED` | `FAILED`) prevents the dispatcher from re-queuing after a terminal state.

### 3.3 Why a new table?

This is the only new table the plan proposes. It is **not** a parallel to `NotificationDelivery` — that's per-channel delivery attempt. This is per-reminder-schedule attempt, upstream of channels. Layering them keeps each table's semantics clean.

> **See also:** [`SkyLara_Readiness_Calendar_Migration_0032_Decision.md`](SkyLara_Readiness_Calendar_Migration_0032_Decision.md) §3 trigger conditions. Adding a sidecar was explicitly flagged as the right call only when a trigger makes it load-bearing. Duplicate-prevention across process restarts **is** a load-bearing trigger.

Proposed shape (migration 0033 if approved):

```sql
CREATE TABLE camp_booking_reminder_attempts (
  id INT NOT NULL AUTO_INCREMENT,
  booking_id INT NOT NULL,
  reminder_kind VARCHAR(40) NOT NULL,
  scheduled_for_minute BIGINT NOT NULL,    -- epoch minutes (UTC)
  notification_id INT NULL,                -- FK back to notifications(id) once enqueued
  status ENUM('PLANNED','ENQUEUED','SKIPPED','FAILED') NOT NULL DEFAULT 'PLANNED',
  skip_reason VARCHAR(120) NULL,           -- why we skipped if status=SKIPPED
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_booking_kind_minute (booking_id, reminder_kind, scheduled_for_minute),
  KEY idx_booking (booking_id),
  KEY idx_status_scheduled (status, scheduled_for_minute),
  CONSTRAINT fk_cbra_booking FOREIGN KEY (booking_id) REFERENCES camp_bookings(id) ON DELETE CASCADE
);
```

---

## 4. Template resolution — reuse, don't rebuild

### 4.1 Resolution order

Already implemented inline in the preview endpoint. Extract to `campBookingReminderService::resolveReminderProfile(booking)` as a shared helper:

1. `booking.camp.reminderProfileId` → wins if set and the profile is active.
2. `booking.bookingType.defaultReminderProfileId` → fallback.
3. `null` → no reminders for this booking.

### 4.2 Template lookup

Existing `NotificationTemplate(eventType, channel, locale)` table. Reminder event types land as new string values; no schema change:

- `rc.reminder.48h`
- `rc.reminder.24h`
- `rc.reminder.day_of`
- `rc.reminder.payment_balance_due`
- `rc.reminder.open_slot`
- `rc.booking.confirmation`
- `rc.booking.rescheduled`
- `rc.booking.cancelled`
- `rc.weather.change`

Channel lookup per event:

1. Per-dropzone override row if present (`eventType`, `channel`, `locale`, tenant scope via `dropzoneId` filter — currently `NotificationTemplate` has no `dropzoneId` column; see §12 known gaps).
2. Global row with `eventType`, `channel`, `locale='en'`.
3. Missing template → skip that channel + log warning + emit Prometheus counter `skylara_rc_reminder_template_missing_total`. Do not fail the whole dispatch.

### 4.3 Variable substitution

Existing templates store a `variables` array. We populate the standard set:

```
{{first_name}}, {{dropzone_name}}, {{coach_name}}, {{booking_type_name}},
{{ratio_label}}, {{arrival_date}}, {{arrival_time}}, {{payment_status}},
{{ticket_status}}, {{packer_mode}}, {{booking_link}}, {{change_instructions}},
{{policy_summary}}, {{short_link}}
```

Substitution happens in the dispatcher helper, not in any new renderer. **The PRD-attached email/SMS copy in `SkyLara_Readiness_Calendar_PRD.md` §Email Templates and §SMS Templates is the source of truth** — seeded into `NotificationTemplate` in Phase 0 below. Counsel must sign off on the copy (§5).

---

## 5. Human + policy dependencies — every one of them

No code in this plan ships until all of these clear.

| # | Dependency | Decider | Gates which phase |
|---|---|---|---|
| H1 | **Reminder offsets** (48 h / 24 h / 3 h day-of / 72 h payment / 96 h open-slot) are correct for SkyLara's pilot DZs | Product + pilot DZ operator | Phase 0 |
| H2 | **Default channels per reminder kind** — e.g. `rc.reminder.48h → email + push`, `rc.reminder.day_of → push + sms`. Encoded either hardcoded or via `OperationalRule` rows | Product | Phase 0 |
| H3 | **Template copy sign-off** — English versions of all 9 event types across email + SMS + push. The PRD has first drafts. | Counsel (legal language) + Product (tone) | Phase 0 |
| H4 | **WhatsApp template approvals** — Meta requires pre-approved template payloads. Out of scope until English email + SMS + push is proven. | WhatsApp Business admin | Phase 6+ |
| H5 | **SMS / WhatsApp consent policy** — operator-initiated messaging in many jurisdictions requires affirmative consent. Booking form may need a consent checkbox. | Counsel + DZ compliance | Phase 0 (blocks SMS) |
| H6 | **Tenant tier caps** — how many reminders per day per user before rate-limiting kicks in? Flag + ceiling should be tier-bound | Product + finance (provider cost) | Phase 5 |
| H7 | **Weather-change trigger source** — does `WEATHER_HOLD` transition fire a reminder, or is it only operator-invoked? | Ops + product | Phase 6 |
| H8 | **Per-user opt-out UI** — is this Phase 1 or deferred? | Product | Decides whether Phase 6 includes UI |
| H9 | **Paging target for failure alerts** — Slack / PagerDuty / email distribution list | Ops / oncall owner | Phase 7 |
| H10 | **Tie-in with D9 (migration workflow)** — migration 0033 (reminder-attempts table) follows the repo's current `db push` convention unless D9 flips to `prisma migrate` first | Owner | Phase 1 |

---

## 6. Failure modes + retry rules

| Failure | Detection | Handling | Retry |
|---|---|---|---|
| **Provider down** (SMTP, Twilio, Expo) | Dispatcher catches exception per channel | Per-channel `NotificationDelivery` row marked `FAILED`; other channels continue | BullMQ's existing 3× exponential retry (2 s / 4 s / 8 s); captured by Sentry |
| **Redis unavailable** | `fastify.redis === null` at boot or ping fails at tick time | Scheduler logs `[RC-Reminder] Redis unavailable — skipping tick`. Dispatcher degrades to synchronous per-channel attempt (existing behaviour). No queue job created. | Next tick |
| **Booking cancelled** between schedule and dispatch | Dispatcher re-reads booking before sending; if `bookingStatus === 'CANCELLED'` → skip | `CampBookingReminderAttempt.status = SKIPPED`, `skip_reason = 'booking cancelled'` | No retry |
| **Participant removed** between schedule and dispatch | Dispatcher re-resolves recipients each tick | Recipients list is empty → skip with reason `no active recipients` | No retry |
| **Reminder profile deactivated** between schedule and dispatch | Dispatcher re-reads profile | Skip with reason `profile deactivated` | No retry |
| **Template missing for (eventType, channel, locale)** | Lookup returns null | Skip that channel, log, emit `skylara_rc_reminder_template_missing_total` Prometheus counter | Do not retry template lookup; counsel / product fix the seed |
| **Scheduler process crash mid-sweep** | Process restart; `CampBookingReminderAttempt.status=PLANNED` rows survive | Next tick re-evaluates; unique index prevents duplicate enqueue | Automatic on restart |
| **Clock skew — sweep runs late** | `scheduledForMinute < now - drift_threshold` | Fire on next tick; late by ≤ tick interval is tolerable. Log warning if ≥ 30 min late. | Automatic |
| **Reminder fires before operator intended** | Sweeper reads the reminder profile at tick time, not at schedule time | If operator turned the flag OFF since planning, skip | — |
| **Rate limit per-user** | Pre-dispatch check against daily counter (Redis `INCR` + TTL) | Skip with reason `user daily cap reached`; log | — |
| **Unknown recipient email / phone** | Provider rejects | `NotificationDelivery.status = FAILED`; do not retry past BullMQ's 3 attempts | — |

### 6.1 The scheduler's own retry model

The scheduler tick itself is not retried — if tick N fails, tick N+1 will pick up the same rows. There's no separate retry queue for the scheduler. Idempotency covers the gap.

### 6.2 Acceptable vs unacceptable failure rate

- `skylara_rc_reminder_dispatch_failed_total` / `skylara_rc_reminder_dispatch_attempted_total` > 5 % over 1 h → page.
- Missing templates → alert, not page (product / counsel fix).

---

## 7. Preview-first "no-write" safeguards

**Contract:** `GET /camp-bookings/:id/reminder-preview` is write-free forever. The dispatch slice must not change this.

### 7.1 Implementation discipline

- The preview route handler and the dispatch path live in **different call paths**. Preview calls a pure function (`computeReminderSchedule`); dispatch calls a separate `scheduleAndEnqueueDueReminders` function that is the only thing allowed to write.
- Preview never imports `notificationDispatcher.dispatch`.
- Preview never imports the new `CampBookingReminderAttempt` Prisma model.
- Preview never imports `fastify.jobQueue`.

### 7.2 Tests that lock this in

Required before dispatch goes live:

1. Route test: `GET /camp-bookings/:id/reminder-preview` is wrapped in a transaction that is rolled back — assert zero rows written in `camp_booking_reminder_attempts`, `notifications`, `notification_deliveries`.
2. Unit test: import the preview endpoint module and assert that `jobQueue.add`, `prisma.notification.create`, `prisma.notificationDelivery.create`, `prisma.campBookingReminderAttempt.create` are not referenced anywhere in the module.
3. Static test (optional, lint rule): forbid `import.*notificationDispatcher` from `routes/campBookings.ts` in lines that are reachable from the preview handler. If this is too brittle, the unit test in (2) is sufficient.

### 7.3 Naming hygiene

Any new helper that writes state gets `dispatch`, `enqueue`, or `schedule` in its name. Any new helper that only reads gets `compute`, `resolve`, or `preview`. Reviewer heuristic: if a function name starts with `compute` or `resolve`, it must not write. Enforced in PR review.

---

## 8. Data model — reuse table

| Model | Status | Role |
|---|---|---|
| `Notification` (existing, `schema.prisma:2172`) | **Reuse as-is** | Per-user notification record. One row per reminder-fired. |
| `NotificationTemplate` (existing, `schema.prisma:3527`) | **Reuse as-is** | Template lookup by `(eventType, channel, locale)`. New event types seeded; no schema change. |
| `NotificationDelivery` (existing, `schema.prisma:3544`) | **Reuse as-is** | Per-channel attempt + provider message id + status. Dispatcher already writes these. |
| `ReminderProfile` (from Migration 0030) | **Reuse as-is** | Per-DZ reminder-timing config. |
| `CampBooking` + `CampBookingParticipant` (from Migration 0031) | **Reuse as-is** | Source of bookingStartAt, participants, profile id resolution. |
| `OperationalRule` (existing, `schema.prisma:~`) | **Reuse** | Channel-resolution rule (already used by `notificationDispatcher.resolveChannelsForRule`). |
| **BullMQ queues** `email` / `push` / `sms` / `whatsapp` / `escalation` | **Reuse as-is** | Transport. |
| `NotificationPreference` (in schema, currently unused) | Reuse if Phase 6 opt-out UI lands | User-level opt-out toggles. |
| `CampBookingReminderAttempt` | **NEW in migration 0033** (only if approved) | Upstream idempotency guard. Survives BullMQ retention eviction and process restart. |

---

## 9. Tests required before real dispatch is allowed

All tests must be written and green before the env flag that enables dispatch is flipped in any environment beyond dev.

### 9.1 Unit

- `computeReminderSchedule` — **done** (13 tests in `campBookingReminderService.test.ts`).
- `resolveReminderProfile(booking)` — precedence camp → bookingType → null.
- `deriveReminderKey(bookingId, kind, scheduledForMs)` — stable under minute rounding; different for different kinds; different for different bookings.
- `selectDueReminders(now, lookbackMs, lookaheadMs)` — returns the right set given a fixed DB state (mock).
- `renderTemplate(template, variables)` — missing variable renders `{{unknown}}` as empty string or preserves the literal; decision in Phase 0.
- `CampBookingReminderAttempt` unique constraint: inserting the same `(bookingId, kind, scheduledForMinute)` twice throws `P2002`.

### 9.2 Integration (API workspace)

- Scheduler tick: seed a booking whose 48h reminder is due now, run one tick, assert one `CampBookingReminderAttempt` row + `Notification` row + BullMQ `add` call.
- Scheduler tick idempotency: run tick twice back-to-back, assert same rows + exactly one enqueue.
- Scheduler tick with cancelled booking: assert no enqueue, one `SKIPPED` row with `skip_reason`.
- Scheduler tick with deactivated profile: same.
- Dispatcher skips a channel when template is missing: assert `skylara_rc_reminder_template_missing_total` counter increments and other channels still send.
- Preview endpoint zero-write: call preview 100 times, assert 0 rows in `camp_booking_reminder_attempts`, `notifications`, `notification_deliveries`.

### 9.3 Contract

- Reminder event types `rc.reminder.48h` / `24h` / `day_of` / `payment_balance_due` / `open_slot` / `booking.confirmation` / `booking.rescheduled` / `booking.cancelled` / `weather.change` each have a template row for `(channel='EMAIL', locale='en')` and `(channel='SMS', locale='en')` and `(channel='PUSH', locale='en')` **before** the env flag flips.
- Pre-seed assertion: a boot-time migration or seed script verifies all 27 template rows exist (9 events × 3 channels) OR logs the missing ones as a startup warning.

### 9.4 End-to-end dry run

- In staging, with env flag on but provider configs pointed at a sandbox / test inbox:
  - Create a test booking 2 h in the future (or mock time).
  - Let scheduler run 1 tick.
  - Verify: 1 Notification row, 3 NotificationDelivery rows (EMAIL / PUSH / SMS), `CampBookingReminderAttempt` row with `status=ENQUEUED`.
  - Verify: test inbox received the email; sandbox SMS log shows send; push sandbox shows receipt.

### 9.5 Load

- Synthetic: 10 000 bookings across a 30-day window with all 5 reminder kinds active. Single tick should complete in ≤ 10 s. Memory use bounded (query is paginated if > 500 due reminders in one tick).
- Acceptance: p99 tick duration under 15 s.

---

## 10. Phased build order

Each phase is a separate PR. Each has explicit acceptance criteria.

### Phase 0 — Product + counsel sign-off (no code)
**Blocks all subsequent phases.**

| Deliverable | Owner |
|---|---|
| Offsets signed off (H1) | Product |
| Default channels per event (H2) | Product |
| Template copy locked — English first (H3) | Counsel + product |
| SMS / WhatsApp consent policy locked (H5) | Counsel |

**Acceptance:** a single memo doc at `docs/SkyLara_Readiness_Calendar_Reminder_Product_Spec.md` with each of the above decisions written down, dated, and signed off.

### Phase 1 — Migration 0033: idempotency table (if approved)
Schema-only PR. Adds `camp_booking_reminder_attempts` + index. Prisma client regenerated. No other code change.

**Acceptance:** table exists; `db push` clean; Prisma client regenerates; no regressions.

### Phase 2 — Shared helpers + tests
Pure functions only, no wiring:

- Extract `resolveReminderProfile(booking)` from the existing preview route into `campBookingReminderService`.
- Add `deriveReminderKey`, `selectDueReminders(now, ...)` as pure / Prisma-read-only functions.
- Add `renderTemplate` helper (reads existing `NotificationTemplate`; no write path).
- Unit tests for all four.

**Acceptance:** all §9.1 unit tests green. Preview endpoint regression test still passes.

### Phase 3 — Template + channel-rule seed
Seed script that inserts the 27 `NotificationTemplate` rows (9 event types × 3 channels). Idempotent — won't duplicate on re-run.

**Acceptance:** `npm run db:seed` adds 27 rows, a second run is a no-op. `OperationalRule` rows for `notification.rc.reminder.channel` present per §4.2.

### Phase 4 — Scheduler class (OFF by default)
Create `apps/api/src/schedulers/campBookingReminderScheduler.ts` exactly mirroring the `MeteoReEligibilityScheduler` pattern:

- `start()` / `stop()` lifecycle.
- 5-minute tick interval by default; configurable via env `CAMP_REMINDER_TICK_MS`.
- Gate: only runs if `CAMP_REMINDER_SCHEDULER_ENABLED=true` (default false).
- On tick: calls `selectDueReminders(now)` → for each, insert `CampBookingReminderAttempt` with `status=PLANNED` (unique-index gate ensures dedup) → call `notificationDispatcher.dispatch()` → update row to `ENQUEUED` or `SKIPPED`.
- Registered in `apps/api/src/index.ts` alongside the other schedulers (same lifecycle hooks).

**Acceptance:** §9.2 integration tests green with scheduler enabled. Default-off verified.

### Phase 5 — Rate limiting + observability
Pre-dispatch rate-limit check against a Redis counter keyed by `(userId, dateUtc)`. Per-tenant-tier ceiling read from env JSON or a new `CampReminderPolicy` row (scope TBD).

Prometheus metrics:

- `skylara_rc_reminder_due_total{kind}` — counter of due reminders selected per tick
- `skylara_rc_reminder_enqueued_total{kind, channel}`
- `skylara_rc_reminder_skipped_total{kind, reason}` where `reason` ∈ {cancelled, profile_inactive, rate_limited, no_recipients, template_missing}
- `skylara_rc_reminder_dispatch_failed_total{kind, channel}`
- `skylara_rc_reminder_tick_duration_seconds` (histogram)

Grafana dashboard JSON committed at `docs/observability/grafana/rc_reminder_dispatch_dashboard.json`.

**Acceptance:** counters increment in staging under synthetic load; Grafana panels render.

### Phase 6 — Event-driven reminders + opt-out (if in scope)
Wire the four non-scheduled triggers (`booking.confirmation`, `booking.rescheduled`, `booking.cancelled`, `weather.change`) into the existing route handlers and the meteo event bus. Each call goes directly through `notificationDispatcher.dispatch()` without touching the scheduler.

If H8 says "opt-out in scope": `/dashboard/calendar/my-reminders` or settings page gated to the reporter, reading / writing `NotificationPreference` rows with `eventType='rc.reminder.*'`.

**Acceptance:** creating a camp booking fires a confirmation notification within 2 s. Cancelling fires the cancelled notification. Opt-out (if shipped) suppresses subsequent reminders.

### Phase 7 — Alerts + runbook
Wire the § 5 failure-rate alert to the paging target (H9). Write a one-page runbook at `docs/SkyLara_Readiness_Calendar_Reminder_Runbook.md` covering: scheduler down, provider down, template missing, mass-skip incident, manual replay steps.

**Acceptance:** test alert fires end-to-end to the paging target during a staged failure injection.

### Phase 8 — Staging flip + 1-week watch
Flip `CAMP_REMINDER_SCHEDULER_ENABLED=true` in staging. Let real staging bookings fire real reminders to test inboxes. Watch dashboard, alerts, logs for 7 days. Any P0 → revert.

**Acceptance:** 7 days, 0 P0s, failure rate < 2 %.

### Phase 9 — Production rollout
Flip the env flag in production. Watch for 72 h under heightened alerting.

**Acceptance:** 72 h stable. Release note (`SkyLara_Readiness_Calendar_Reminder_Dispatch_Release_Note.md`) written and distributed.

---

## 11. Clear answers to the questions in your brief

| Question | Answer |
|---|---|
| **What runs on schedule vs event-driven?** | Scheduled (48h / 24h / 3h day-of / 72h payment / 96h open-slot) → §2.1 scheduler. Event-driven (booking.confirmation / rescheduled / cancelled / weather.change) → §2.2 inline dispatch from route handlers. |
| **Where does BullMQ enter and where not?** | BullMQ enters ONLY inside `notificationDispatcher.dispatch()` → existing email / push / sms queues. BullMQ does NOT power the scheduler tick; the scheduler is a plain in-process interval, same as `MeteoReEligibilityScheduler`. |
| **How are duplicates prevented?** | Three layers: stable `reminderKey` derived from `(bookingId, kind, minute)`; BullMQ `jobId`; DB unique index on `(bookingId, kind, scheduledForMinute)` in the new idempotency table. §3. |
| **How do camp-level vs booking-type defaults resolve?** | `booking.camp.reminderProfileId` wins if present and active; else `booking.bookingType.defaultReminderProfileId`; else no reminders. Helper extracted to `resolveReminderProfile` in Phase 2. Already matches the live preview endpoint's behaviour. |
| **What data model is reused as-is?** | `Notification` / `NotificationTemplate` / `NotificationDelivery` / `ReminderProfile` / `CampBooking*` / `OperationalRule` / the 5 existing BullMQ queues / `NotificationPreference` (if opt-out in scope). Only **one** new table proposed: `CampBookingReminderAttempt` as idempotency ledger. |
| **What tests must exist before real dispatch is allowed?** | §9 — unit (6), integration (6), contract (27 templates present), end-to-end dry run (1), load (1). All green in CI and the staging dry run before the env flag flips anywhere beyond dev. |

---

## 12. Known gaps / things to decide before Phase 1 starts

- **`NotificationTemplate.dropzoneId` column does not exist.** Templates are global by `(eventType, channel, locale)`. Per-DZ template override is therefore not possible without a schema change. Decide in Phase 0: is "same template wording for every dropzone" acceptable for the pilot, or does each DZ need branded copy? If the latter, add a `dropzoneId Int?` column + an `@@unique([dropzoneId, eventType, channel, locale])` constraint, with global (`dropzoneId=null`) acting as fallback. Additive; not blocking.
- **`readinessScore` field on `CampBookingParticipant` is still defined but unused.** Decide during template design whether the reminder body should include a score or stay status-only. If score is not used, removing the column stays a Phase 10 polish task.
- **WhatsApp is in scope for transport but NOT for seeding** in Phase 3. Reason: WhatsApp template approvals gate on Meta and take days. Enable the channel when H4 clears.
- **Weather-change trigger mechanics.** The meteo pipeline today sets `readinessStatus` on `CampBooking` — does it also fire an event? If not, Phase 6 needs a tiny event-bus adapter. Confirm with meteo owner before Phase 6.
- **Rate-limit ceilings.** Without H6 sign-off, Phase 5 ships with a conservative default (e.g. 10 reminders per user per day) that can be overridden per tenant later.
- **Per-user timezone for "day-of" offset.** Current `computeReminderSchedule` uses `bookingStartAt - 3h` in whatever timezone the booking's datetime is stored. Confirm this is the right offset for cross-timezone participants, or add a `DEFAULT_DAY_OF_OFFSET_MS` env that product owns.

---

## 13. Readability guarantees for the reviewer

- Every new file in this plan lists its exact path and its sibling patterns (`MeteoReEligibilityScheduler`, `notificationDispatcher`, etc.) — no invention.
- Every call-site into BullMQ is existing; no new queue is introduced.
- Every new table proposal comes with a trigger condition (§3.3) matching the bar set in [`SkyLara_Readiness_Calendar_Migration_0032_Decision.md`](SkyLara_Readiness_Calendar_Migration_0032_Decision.md) §3.
- Preview-first is asserted in §7 with three concrete safeguards and three matching tests.
- Every human dependency (H1–H10) is explicit, named, and tied to the phase it gates.

## 14. What is NOT in this plan — restated for emphasis

- No worker wiring.
- No new BullMQ queue.
- No duplicate of the existing notification delivery table.
- No rewrite of `notificationDispatcher`.
- No template-system overhaul.
- No opt-out UI (unless H8 says "in scope").
- No mobile-side code.
- No change to the preview endpoint's write-free contract.

---

**Next step after approval of this plan:** Phase 0 — collect product / counsel sign-offs. No code until the Phase 0 memo is dated and attached.

**If any of H1–H10 is deferred for the pilot DZ:** call that out in Phase 0, annotate the memo, and proceed to Phase 1. Don't silently skip.

**Last verified:** 2026-04-18.
