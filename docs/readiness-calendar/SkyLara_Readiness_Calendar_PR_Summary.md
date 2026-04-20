# PR Summary — SkyLara Readiness Calendar (Phase 1)

**Status:** Feature-complete for Phase 1. **Not a release signal** — blocked on D1–D9 human gates and the dedicated reminder-dispatch slice.
**Date:** 2026-04-18
**Scope:** Migrations 0030 + 0031 + hardening pass (documentation + tests + edge-case QA coverage).

---

## 1. What this PR ships

A configurable coaching / camp operations layer for dropzones, sitting alongside the existing tandem/AFF Booking model without touching it. Adds:

- Configurable booking formats, policies, reminder profiles, camps + per-day operating overrides.
- Coach/camp session bookings with per-participant rosters, readiness badges, team grouping, and status transitions.
- Admin UI across a new `/dashboard/calendar/` namespace: settings hub, booking types, policies, reminder profiles, camps (overview + schedule + roster tabs), bookings (list + new + detail + participant CRUD), teams, user-lookup typeahead, and a month/week/agenda Calendar Home.
- Tamper-evident readiness audit via the existing global `AuditLog`.
- Read-only reminder-preview endpoint (no dispatch).

## 2. Scope boundary — what this PR explicitly does NOT do

- **Does not touch** the existing `Booking`, `Boogie`, `BoogieRegistration`, `CoachingSession`, `NotificationTemplate`, `NotificationDelivery` models.
- **Does not add** `PaymentReadiness` / `TicketReadiness` / `PackerPreference` tables — decision recorded in [`SkyLara_Readiness_Calendar_Migration_0032_Decision.md`](SkyLara_Readiness_Calendar_Migration_0032_Decision.md).
- **Does not dispatch** any reminder. The preview endpoint returns the schedule; real dispatch through the existing `Notification` / BullMQ pipeline is a dedicated follow-up slice.
- **Does not touch mobile.** Dashboard-only surface for Phase 1.
- **Does not** change the active migration workflow (`prisma db push`). Flat SQL under `prisma/migrations/` remains documentation per D9-A.

## 3. Key architecture decisions

| Decision | Rationale |
|---|---|
| `CampBooking` as a new model, **not** extending the existing `Booking` | The existing `Booking` is already the tandem/AFF/fun-jump/boogie record. Extending it risked polluting live flows. Sibling model keeps scopes clean. |
| Enum prefix `Camp*` (`CampBookingStatus`, `CampPaymentStatus`, `CampTicketStatus`, `CampPackerMode`, `CampParticipantReadiness`, `CampBookingConfirmationStatus`) | `BookingStatus` collides with the existing enum. Prefixing the full set keeps naming consistent and avoids any reader confusion about which model each enum belongs to. |
| Int `@id @default(autoincrement())` ids throughout, Int FKs | Matches the repo convention. The draft's cuid-everywhere shape would have been inconsistent with every other model in this schema. |
| Readiness fields denormalised onto `CampBookingParticipant` | Renders the roster and badges with no extra tables. Separate readiness-layer tables become the right call only under specific trigger conditions documented in the 0032 decision memo. |
| Readiness audit = reuse global `AuditLog` (with SHA-256 chain) | Participant id is `Int`, so the existing entityId-is-Int constraint is satisfied. No new audit table needed — tamper-evidence is already there. |
| Reminder sending is **preview-only** in this PR | Dispatch is integration plumbing (scheduler + BullMQ + existing notification pipeline) that deserves its own PR. Preview-first lets operators validate the computation before infra is wired. |
| Calendar grid hand-rolled, no new dependency | Month / week / agenda views are simple enough to justify a pure TS implementation in ~450 LOC with the date helpers extracted to a testable module. |
| Repo-truth doc instead of speculative Migration 0032 | The 0032 decision memo explains what was NOT added and under what trigger conditions to revisit — capturing intent rather than building tables on spec. |

## 4. Diff summary

### Prisma schema — additive only
- **Migration 0030** (`0030_readiness_calendar_foundations.sql`): 5 models (`BookingType`, `BookingPolicy`, `ReminderProfile`, `Camp`, `CampDay`) + 4 enums + User/Dropzone back-relations.
- **Migration 0031** (`0031_readiness_calendar_bookings.sql`): 3 models (`CampBooking`, `CampBookingParticipant`, `Team`) + 6 enums + additional User/Dropzone/Camp/BookingType back-relations.
- Applied via `prisma db push`; flat SQL files serve as the documented DDL (convention per D9-A).

### API routes — 33 new endpoints, 6 new route files
- `routes/bookingTypes.ts` · 4 endpoints
- `routes/bookingPolicies.ts` · 4 endpoints
- `routes/reminderProfiles.ts` · 4 endpoints
- `routes/camps.ts` · 7 endpoints (CRUD + publish/unpublish + day add/update)
- `routes/campBookings.ts` · 10 endpoints (CRUD + status + confirmation + participant CRUD + reminder preview + readiness-audit write on participant PATCH)
- `routes/teams.ts` · 5 endpoints (delete gated 409 if team has members)
- All tenant-scoped on `dropzoneId` from JWT; writes gated to `DZ_MANAGER`+.

### Services (pure logic, testable)
- `services/bugReportService.ts` — pre-existing.
- `services/campBookingReminderService.ts` — **new** pure `computeReminderSchedule`.
- `routes/campBookings.ts` · `computeParticipantReadiness` — exported pure function.

### Web — new `/dashboard/calendar/` namespace
- `calendar/page.tsx` · settings hub (6 tiles).
- `calendar/home/page.tsx` · month / week / agenda grid.
- `calendar/booking-types/` · list + new + `[id]` detail/edit.
- `calendar/policies/` · list + new + `[id]`.
- `calendar/reminder-profiles/` · list + new + `[id]`.
- `calendar/camps/` · list (tabbed) + new + `[id]` (Overview / Schedule / Roster tabs).
- `calendar/bookings/` · list (tabbed) + new + `[id]` (participants + readiness badges + status transitions).
- `calendar/teams/` · list + new + `[id]` (coach + captain typeahead).
- `components/calendar/ReadinessBadge.tsx` · shared Ready/Warning/Blocked pill.
- `components/calendar/UserLookupInput.tsx` · debounced `/users/search` typeahead.
- `lib/calendarDates.ts` · pure date helpers (extracted for testability).

### Documentation
- `SkyLara_Readiness_Calendar_Migration_0032_Decision.md` · repo-truth memo (what is NOT being added, and why).
- `SkyLara_Manual_QA_Checklist_2026-04-17.md` §5 · 80+ P0/P1 steps covering settings, camp flow, booking flow, readiness, RBAC, regression, plus §5.9 / §5.10 / §5.11 for the UserLookupInput / Calendar / Reminder preview edge cases.
- `SkyLara_Pending_Human_Decisions_2026-04-17.md` · new **D6.5** entry for the Readiness Calendar release-readiness gate.
- `ARCHITECTURE_CURRENT_STATE.md` §3 Database · previously corrected to reflect D9-A (`db push` is the active workflow, flat SQL is documentation).

## 5. Test coverage

All tests pass at the time of this PR summary:

| Suite | Tests | Source |
|---|---|---|
| API · bug report service Phase 1 | 10 | `apps/api/src/__tests__/bugReportService.test.ts` |
| API · bug report service Phase 2 | 19 | `bugReportService.phase2.test.ts` |
| API · participant readiness rules | **14** (new) | `campBookingReadiness.test.ts` |
| API · reminder preview scheduling | **13** (new) | `campBookingReminderService.test.ts` |
| Web · calendar date helpers | **22** (new) | `apps/web/src/__tests__/calendarDates.test.ts` |
| Web · pre-existing (toast, api-client, logger) | 42 | unchanged |

**Total net-new tests in this PR: 49.**

All three workspaces typecheck clean (`npm run typecheck --workspace=@skylara/api`, `type-check` on web + mobile — mobile untouched).

## 6. Verification evidence

- `npm run db:push` succeeds; 8 new tables confirmed via `SHOW TABLES` (`booking_types`, `booking_policies`, `reminder_profiles`, `camps`, `camp_days`, `camp_bookings`, `camp_booking_participants`, `teams`).
- All 33 new API endpoints registered (probes return 401 auth-gated; route-not-found would return 404).
- All 18+ new dashboard pages compile and serve 200 via dev preview.
- No server errors in API or web logs after the slice settled.
- Existing unit tests (29 pre-existing bug-report tests) still pass — no regression from the new models, routes, or service edits.

## 7. Reviewer focus — what to actually look at

| Area | Why | Where to start |
|---|---|---|
| The two enum-prefixing and model-naming choices | These avoid collisions with live code. If the reviewer has a better naming suggestion, now is the time. | `prisma/schema.prisma` at the `// READINESS CALENDAR — Migration 0030` / `0031` banners |
| `computeParticipantReadiness` rule set | Product logic. Any threshold or ordering disagreement is easier to fix now than after QA. | `apps/api/src/routes/campBookings.ts` + 14 tests in `campBookingReadiness.test.ts` |
| `computeReminderSchedule` offsets (48h, 24h, 3h day-of, 72h payment, 96h open-slot) | Product logic. If product wants different offsets, change here before dispatch ships. | `apps/api/src/services/campBookingReminderService.ts` + 13 tests |
| Tenant-scope checks on every handler | Security-critical. Every `GET` / `POST` / `PATCH` must verify `dropzoneId` matches the JWT. | Search for `dzId(request)` in the 6 new route files |
| Audit writes on participant PATCH | Tamper-evident trail relies on `AuditLog`'s chain. If the field list needs to differ, edit `READINESS_FIELDS` in `campBookings.ts`. | `routes/campBookings.ts` at the "Readiness audit" block inside the participant PATCH handler |
| Migration 0032 decision memo | If a reviewer disagrees that the denormalised approach is sufficient, surface it before the dispatch slice is scoped. | [`SkyLara_Readiness_Calendar_Migration_0032_Decision.md`](SkyLara_Readiness_Calendar_Migration_0032_Decision.md) |

## 8. Human gates still blocking release

These are explicitly not cleared by this PR. See [`SkyLara_Pending_Human_Decisions_2026-04-17.md`](SkyLara_Pending_Human_Decisions_2026-04-17.md) for the full memo.

- **D6.5** — Manual QA walkthrough of the Readiness Calendar surface (the checklist for this is the primary release-readiness gate; see §5 of the QA checklist).
- D1 exit-order safety signoff · D2 freeze/snapshot A/B · D3 WatermelonDB decision · D4 policies+meteo counsel+operator review · D5 remaining 8 per-screen QA · D6.1–D6.4 earlier sign-offs · D7 PR #5 trigger · D8 Postgres/MySQL doc drift in the legacy QA audit report.

Agent does not self-approve any of the above.

## 9. Known limitations / tracked debt

- **`campBookings.ts` is now ~810 LOC / 10 endpoints.** Worth splitting before the next feature lands there — likely into `campBookingsCrud.ts`, `campBookingsParticipants.ts`, `campBookingsReminders.ts`. Not blocking.
- **`UserLookupInput` lacks keyboard navigation** (arrow keys / Enter to select from the results list). Blur and outside-click dismiss work; selection requires a click today. Tracked in QA §5.9.8 as a P2 UX debt item.
- **Timezone behavior is unit-tested** (`apps/web/src/__tests__/calendarDates.test.ts` covers DST transitions, year-roll, and local-timezone day keys) but will still deserve human QA against real operator timezones (§5.10.11 of the QA checklist).
- **Week view on mobile** stacks columns vertically (`grid-cols-1 sm:grid-cols-7`). Acceptable for Phase 1; consider a horizontal scrolling alternative in a later polish pass.
- **`readinessScore` field is defined but unused.** Decide during the dispatch slice whether to compute or drop (requires a migration).

## 10. Operational note

- During the 2026-04-18 delivery, a transient `typecheck` failure surfaced pointing at `prisma.dropzoneDayCheckIn` not existing on the Prisma client (the model existed in the schema). Root cause: stale `@prisma/client` in `node_modules`. Fix: `npm run db:generate`. Documented in the 0032 decision memo §6 and in the persisted memory `reference_prisma_stale_client.md` so future debugging isn't confused.
- A cached 404 on `/dashboard/calendar/bookings` surfaced after file-creation order (list page created after `[id]` and `new`). Resolved by a `touch` on the list file to force Next.js recompile. Harmless; called out here so reviewers don't mistake it for a code defect.

## 11. Rollout + rollback

- **Rollout.** `db push` applies the 8 new tables additively on deploy. No existing rows touched. Existing routes / pages unaffected. Safe to merge and deploy under the current `db push` convention (D9-A).
- **Rollback.** Revert the PR. The 8 new tables remain in the DB but are orphaned — no existing code references them. A follow-up `npm run db:push` after revert would issue `DROP TABLE` prompts; reject them (or let them drop if the revert is intentional). No data migration required in either direction.

## 12. Follow-up slices (suggested sequence)

1. **Manual QA walkthrough** of D6.5 on a live staging DZ, by a DZ_MANAGER-grade tester.
2. **Split `campBookings.ts`** before the next feature lands there.
3. **Reminder-dispatch slice** — wire the existing `Notification` / BullMQ pipeline. The preview endpoint + unit tests are the spec. Separate PR.
4. **Calendar `UserLookupInput` keyboard-nav polish.**
5. **`readinessScore` decision** — either compute inside `computeParticipantReadiness` or remove the column.

---

**Suggested approve-path for this PR:** read §3 (decisions) + §7 (reviewer focus) + §9 (limits); spot-check the five linked files in §7; approve when comfortable with the decisions. Everything else is documented in the repo for operator reference.
