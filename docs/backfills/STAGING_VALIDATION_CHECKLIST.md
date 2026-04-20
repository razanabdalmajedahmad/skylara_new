# Staging Validation Checklist — Phase 11

Run this checklist AFTER:
1. Schema changes from 0023 / 0024 / 0025 are applied via
   `prisma db push` (see
   [MIGRATIONS_0023_0024_0025_ROLLOUT.md](./MIGRATIONS_0023_0024_0025_ROLLOUT.md)).
2. `prisma generate` has been run and servers restarted.
3. Backfill has been executed at least in `--dry-run` mode.

Each section has steps and expected outcomes. Do NOT proceed to
production rollout until every section passes in staging.

---

## A. Profile UI — sex + heightCm

| Step | Expected |
|---|---|
| 1. Log in as a test athlete with NULL `sex` and NULL `heightCm`. Visit `/dashboard/profile`. | Page loads. `Sex (Medical)` shows "Not specified", `Height (cm)` is blank. |
| 2. Select `Sex = Female`, enter `Height = 170`. Click save. | Save button returns success toast. No error in network panel. |
| 3. Hard-reload the page. | Both fields retain their values. |
| 4. `GET /users/me` via API. | Response contains `profile.sex = "FEMALE"`, `profile.heightCm = 170`. |
| 5. Enter height `300` (out of range). Click save. | Save succeeds but value is either clamped by the backend Zod `max(250)` (400 error) or silently rejected. Either is acceptable — the invalid value MUST NOT persist. |
| 6. Clear height field (empty string). Save. | `heightCm` becomes `null` in DB. Re-render shows blank. |

**Regression watchpoint**: confirm existing `gender`, `dateOfBirth`,
`nationality`, and emergency-contact fields still save unchanged.

---

## B. Medical BMI enforcement

Prerequisite: `medical.bmiLimit.tandem` rule seeded, `sex` + `heightCm`
populated on the test user.

| Step | Expected |
|---|---|
| 1. Test user: `sex=FEMALE`, `heightCm=170`. Seed `medical.bmiLimit.tandem=35`. Attempt a tandem slot-add with `weight=100` lbs. | Slot created — BMI ≈ 15.7, well under limit. |
| 2. Same user, attempt tandem with `weight=240` lbs. | BMI ≈ 37.6. Medical gate triggers — expect WARNING or FAIL in `compliance.gates[]`, gate = `"MEDICAL"`, message mentions BMI + limit. |
| 3. Null out `heightCm`. Retry same request. | BMI check silently skipped. Slot proceeds (sex-based weight limit still applies). |
| 4. Re-populate `heightCm=170`, flip rule severity to `HARD_BLOCK`, retry `weight=240`. | Slot-add returns 403 with failedGates containing `MEDICAL`. |

**Regression watchpoint**: non-tandem slots (`FUN`, `AFF_STUDENT`,
etc.) MUST NOT have BMI evaluated.

---

## C. Tandem sex-based weight limit

| Step | Expected |
|---|---|
| 1. User with `sex=FEMALE`, seed `medical.weightLimit.tandemFemale=220`. Tandem slot with `weight=225`. | Medical gate FAIL. |
| 2. Same user with `sex=MALE`, seed `medical.weightLimit.tandemMale=250`. Tandem slot with `weight=245`. | Medical gate PASS. |
| 3. User with `sex=NULL`, tandem with `weight=225`. | Should fall through to the **safer female limit** → FAIL. (Documented behavior in `validationGates.ts::resolveSex`.) |
| 4. Legacy user with `gender="Male"` only (`sex=NULL`). Tandem `weight=245`. | Runtime resolver maps `gender` → MALE at request time. PASS. |

**Regression watchpoint**: existing DZs with only `gender` populated
must continue to work without a backfill (legacy resolver fallback).

---

## D. Rule usage events — write path

| Step | Expected |
|---|---|
| 1. Force a capacity-block slot-add. Query `SELECT * FROM rule_usage_events WHERE ruleKey='manifest.capacityEnforcement' ORDER BY id DESC LIMIT 1;` | Row exists, `outcome='BLOCK'`, `loadId` set. |
| 2. Force a duplicate-manifest WARNING (flip rule to WARNING mode). | Row with `outcome='WARNING'` appears. |
| 3. `GET /rules/usage?window=today` | `aggregates[]` contains the rule keys just triggered, with counts matching step 1/2. |
| 4. Trigger an AFF `APPROVAL_REQUIRED` block. | `rule_usage_events` row `outcome='APPROVAL_REQUESTED'` appears after POST /aff-exceptions. |

**Regression watchpoint**: rule usage event writes are best-effort —
any write failure MUST NOT abort the manifest operation. Confirm by
temporarily renaming the table (on staging only!) and verifying that
manifest still succeeds.

---

## E. Rule usage daily rollup job

| Step | Expected |
|---|---|
| 1. Seed a handful of events from yesterday (`INSERT ... createdAt = DATE_SUB(NOW(), INTERVAL 1 DAY)`). | Rows exist. |
| 2. Run `DRY_RUN=1 npx tsx prisma/scripts/rule_usage_daily_rollup.ts`. | Script prints `Rolled up N buckets`, no writes to `rule_usage_daily` yet. |
| 3. Run without DRY_RUN. | `rule_usage_daily` now has rows for the expected `(dropzoneId, ruleKey, day)` tuples with correct counts. |
| 4. Re-run the rollup. | Counts unchanged (idempotent upsert). No duplicates. |
| 5. `GET /rules/usage?window=30d` | `source: "daily"`, aggregates include yesterday's counts. |
| 6. Set `RETENTION_DAYS=0` and run. | `rule_usage_events` is emptied; `rule_usage_daily` untouched. |

**Regression watchpoint**: retention pruning must only delete
`rule_usage_events` rows — the rollup table is kept forever.

---

## F. AFF exception — request → approve → consume

| Step | Expected |
|---|---|
| 1. Configure `training.requiredInstructorCount.level1to3` with severity `APPROVAL_REQUIRED`. | Rule visible on rules page with correct severity. |
| 2. Attempt AFF_STUDENT slot-add for a level-1 student on a load with 1 instructor. | 403 with `needsApproval: true` and `exceptionHint`. |
| 3. `POST /aff-exceptions` with `{ruleKey, studentUserId, loadId, reason: "Two instructors not available, <10 min to call"}`. | 201, row created with `status='PENDING'`. |
| 4. Reviewer (DZ_MANAGER) receives IN_APP notification. Check `notifications` table. | Row exists with `title` containing exception id. |
| 5. `POST /aff-exceptions/:id/decide {approve: true, notes: "..."}` | 200, row status → APPROVED. AuditLog row with `action='POLICY_UPDATE'`, `entityType='AFFRuleException'`. |
| 6. Retry the slot-add. | Slot created. `aff_rule_exceptions` row → status CONSUMED, `consumedSlotId` = new slot id. |
| 7. Re-try same slot-add on a different load without another exception. | Blocks again (single-use). |
| 8. `POST /aff-exceptions` with same payload, then `POST /.../decide {approve: false}`. | Row → DENIED. `rule_usage_events` has `outcome='APPROVAL_DENIED'`. |

**Regression watchpoint**: expired PENDING exceptions must not be
silently auto-approved. Set `expiresAt` in the past and verify retry
still blocks.

---

## G. Notification delivery rows + channel fallback

See [PROVIDER_VERIFICATION.md](./PROVIDER_VERIFICATION.md) for detailed
provider setup; this is the baseline staging check.

| Step | Expected |
|---|---|
| 1. With no outbound provider env vars set, trigger a fatigue lockout. | `notifications` row exists. `notification_deliveries` rows for requested extra channels have `status='FAILED'` or are absent (SKIPPED). IN_APP always present. |
| 2. Set `notification.fatigue.channel = "push,dashboard"`. Re-trigger. | IN_APP + one PUSH delivery row. PUSH row `failureReason` populated if provider not configured. |
| 3. Disable `notification.fatigue.hardLockout` rule. Re-trigger. | No lockout notification (rule respected). |

**Regression watchpoint**: **IN_APP must never fail**. If the primary
`Notification` row fails to write, that's a critical bug (not a
provider issue).

---

## H. No regression in manifest / payment / ticket flows

These must continue to behave exactly as before:

| Flow | Expected |
|---|---|
| Standard FUN slot-add with ticket | Succeeds, ticket deducted, slot created. |
| Staff bulk manifest | Still works; `rule_usage_events` may contain new entries for each user's gates but that's additive. |
| Recurring manifest (N future loads) | Still works; `manifest.maxRecurringLoads` rule honored. |
| Ticket refund on slot cancel | Restores ticket count. `payment_source` and `ticketId` preserved on the slot row. |
| Wallet lifecycle on unpaid slot | Wallet balance behavior unchanged. |
| Drag/drop between loads | Slot moves, no duplicate manifest hit, no payment double-deduction. |
| Undo slot removal | Restores slot + payment. |

**Test order**: run these BEFORE touching any new rule — ensures a
clean regression baseline against the prior-phase snapshot.

---

## I. Final go/no-go gate for production

Production rollout requires ALL of:

- ✅ Every step in A–H passes in staging.
- ✅ Backfill dry-run reviewed, ambiguous/invalid lists accepted.
- ✅ Staging `--commit` backfill succeeded with zero errors.
- ✅ Spot-check: 10 random profiles in staging show correct `sex` /
  `heightCm` or intentional NULLs.
- ✅ Rollup cron scheduled OR documented as a day-1 post-deploy task.
- ✅ Rollback procedure (from the rollout doc) rehearsed once on
  staging — including a re-apply after rollback, to confirm idempotency.

Sign-off: the operator running production migration records their
name, date, and the `prisma db push` output (the "in sync" confirmation
line plus the `SHOW COLUMNS` / `SHOW TABLES LIKE` verification) in an
ops channel. Attach
the backfill report JSON to the same record.
