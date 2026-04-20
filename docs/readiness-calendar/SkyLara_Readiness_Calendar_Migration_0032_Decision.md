# Readiness Calendar — Migration 0032 Decision (2026-04-18)

**Status:** LIVE · repo-truth document for the readiness-layer decision.
**Scope:** Explains what Migration 0032 is in SkyLara — and, explicitly, what it is **not**. No schema expansion.

---

## 1. The question

The source spec (`SkyLara_Readiness_Calendar_Prisma_Schema_Draft.md` + `SkyLara_Readiness_Calendar_Migration_Plan.md` §Migration C) called for four new tables to form a dedicated readiness layer:

- `PaymentReadiness`
- `TicketReadiness`
- `PackerPreference`
- `ReadinessAudit`

Each would have been a per-participant ledger tracking one aspect of readiness over time, with `lastCheckedAt`, `blockMode`, `turnaroundPriority`, and similar metadata fields.

The question on 2026-04-18: ship those four tables as Migration 0032, or not?

---

## 2. The decision

**Not yet.** Three reasons.

### 2.1 Phase 1 already resolves readiness without them

Migration 0031 denormalised the readiness signals onto `CampBookingParticipant`:

- `ticketStatus` (`CampTicketStatus` enum)
- `coachingFeeStatus` (`CampPaymentStatus`)
- `depositStatus` (`CampPaymentStatus`)
- `balanceDueCents` (Int)
- `packerMode` (`CampPackerMode`)
- `rentalRigRequired`, `backToBackPreference`, `preferredGapLoads`
- `arrivalConfirmed`, `arrivedOnSite`, `manifestReady`
- `readinessScore`, `readinessBlockReason`

The `computeParticipantReadiness()` function (`apps/api/src/routes/campBookings.ts`) reads those fields directly and returns `{ status, reasons[] }` for the UI — verified green against 14 unit tests at `apps/api/src/__tests__/campBookingReadiness.test.ts`.

So the rosters, the badge, the "Ready / Warning / Blocked" decision, and the "why" explanation all work off the denormalised participant record. No separate ledger required to render the current screen set.

### 2.2 Change history already exists

The bug-reporting Phase 1 work established the precedent: when an entity's id is `Int`, field-level change history lives in the **global `AuditLog`** via `auditService.log()`. That log has:

- SHA-256 chain across rows (tamper-evident)
- `entityType` + `entityId` for filtering
- `beforeState` + `afterState` JSON
- `ipAddress`, `userAgent`, `requestId` correlation
- `userId`, `dropzoneId` actor context

`CampBookingParticipant.id` is `Int`. The `PATCH /camp-bookings/:id/participants/:participantId` handler (same file, 2026-04-18) writes one AuditLog row per change with `entityType: "CAMP_BOOKING_PARTICIPANT"` scoped to the 9 readiness-relevant fields.

So the audit trail — the ONLY piece of Migration 0032 that felt genuinely load-bearing — is already live, on infrastructure that's already battle-tested.

### 2.3 The other three tables would duplicate data they don't own

- `PaymentReadiness` would hold `coachingFeeAmountMinor`, `paidAmountMinor`, `remainingAmountMinor`. **The canonical source of payment state is Stripe + the existing `Booking` / `PaymentIntent` / `Wallet` models**, not a bookkeeping sidecar on camp participants. Building another copy risks drift: which one wins when they disagree?
- `TicketReadiness` would hold `currentTicketBalance`, `walletBalanceMinor`, `packageBalance`. **The canonical source is the existing `JumpTicket` / `Wallet` tables** (see `identity.ts::/me/profile` `payment` block for how the rest of the app queries this). Another copy → same drift risk.
- `PackerPreference` would hold `mode`, `preferredPackerId`, `turnaroundPriority`, `notes`. All four are already on `CampBookingParticipant` (as `packerMode`, etc.) except `preferredPackerId` and `turnaroundPriority`. The `preferredPackerId` + `turnaroundPriority` pair is a genuine gap but it's two nullable columns, not a whole new table.

The honest shape of the expansion is:

> "Add two nullable columns to `CampBookingParticipant` (`preferredPackerId Int?`, `turnaroundPriority Int?`), and a denormalised `lastCheckedAt DateTime?` per-signal if we ever want cache-freshness semantics."

That is a 5-minute additive migration, not a 0032 containing four new tables.

---

## 3. The trigger conditions for revisiting

Migration 0032 (as new tables) becomes the right call when any of these start to matter:

| Trigger | Why tables are justified |
|---|---|
| Real-time payment reconciliation — i.e. we ingest Stripe webhooks, compute per-participant paid-vs-due, and need a **cached, lastCheckedAt-stamped** view for ops | Cached views need their own table so TTL / freshness can be tracked and refreshed independently of the participant row. |
| Ticket sufficiency is computed from multiple sources (JumpTicket + Wallet + packages + insurance) and the merge logic is non-trivial | Pre-computed `TicketReadiness` row holds the merged view with `blockMode` + `lastCheckedAt`. |
| Packer coordinator needs a cross-booking demand forecast (e.g. "who needs a packer between 10:00 and 14:00 on Saturday") and the query is hot | `PackerPreference` with its own indexes on `mode` + `turnaround_priority` is faster than scanning participant rows. |
| The global `AuditLog` hits its chain-length threshold and operators want a narrower, per-participant readiness timeline surface | A dedicated `ReadinessAudit` table can be selectively kept while AuditLog rotates. |

None of these conditions are hot today. When the first one becomes real, open a new `0033_readiness_cache` (or similar) slice with clear boundaries.

---

## 4. What lives where today

| Concern | Lives in |
|---|---|
| Current per-participant readiness state | `camp_booking_participants.{ticketStatus, coachingFeeStatus, depositStatus, packerMode, manifestReady, arrivalConfirmed, readinessBlockReason}` |
| Readiness computation | `apps/api/src/routes/campBookings.ts::computeParticipantReadiness()` — pure, 14 tests |
| Change history | `audit_logs` (global) with `entity_type = 'CAMP_BOOKING_PARTICIPANT'` |
| Payment amounts | `stripe_accounts` / `payment_intents` / `Booking.paidCents` / `wallets` — NOT `camp_booking_participants` |
| Ticket balances | `jump_tickets` / `wallets` |
| Packer assignment preference | `camp_booking_participants.packerMode` only (no preferred-packer column yet — **known gap**, see §5) |
| Arrival tracking | `camp_booking_participants.arrivalConfirmed` + `arrivedOnSite` |

---

## 5. Known gaps (acknowledged, not patched in this doc)

1. **No `preferredPackerId`.** If packer coordinators start to assign specific packers per participant, a single `Int?` column on `CampBookingParticipant` closes this. Additive; trivial.
2. **No per-signal `lastCheckedAt`.** Today `computeParticipantReadiness` runs on whatever value is stored. If we reconcile payment / ticket state against external systems (Stripe / JumpTicket) and need staleness detection, add `paymentCheckedAt` / `ticketCheckedAt` columns.
3. **`readinessScore` is defined but unused.** The schema field exists; neither the writer nor the reader populates it. Either remove (non-trivial because it requires a migration) or plan how to compute it. Currently inert.
4. **Weather-hold semantics.** `CampParticipantReadiness` has `WEATHER_HOLD` as a valid value; the computer doesn't emit it because weather integration isn't wired. When the meteo pipeline connects to camp bookings, this state becomes reachable.

---

## 6. Operational note — stale Prisma client

Flagging for future debuggers: during the 2026-04-18 delivery of this slice, a transient `typecheck` failure surfaced pointing at `prisma.dropzoneDayCheckIn` not existing on the Prisma client. The model existed in `schema.prisma`; the client was stale because the file and schema had been added moments earlier in a parallel edit. Running `npx prisma generate` cleared the failure.

**Operational rule:** if `typecheck` fails with `Property 'X' does not exist on type 'PrismaClient<…>'` and the model IS in `schema.prisma`, run `npm run db:generate` before investigating further. A useful habit is to re-run `db:generate` whenever someone pulls a branch that touches `schema.prisma`.

---

## 7. Decision record

| Field | Value |
|---|---|
| **Decision** | Do not create `PaymentReadiness`, `TicketReadiness`, `PackerPreference` tables in this slice. Do not create a dedicated `ReadinessAudit` table; reuse the global `AuditLog`. |
| **Decider** | Agent proposal on 2026-04-18, approved by owner same day. |
| **Revisit when** | Any trigger in §3 becomes real. |
| **Confirmed live** | `computeParticipantReadiness` + its 14 tests, AuditLog write on participant PATCH, reminder preview endpoint, Teams UI, Calendar home. |
| **Superseded** | `SkyLara_Readiness_Calendar_Migration_Plan.md` §Migration C is retained as a historical / target-state reference but is not the active plan for 0032. |

---

**Last verified:** 2026-04-18.
