# SkyLara Equipment & Manifest — Staging Validation Plan

**Purpose:** verify the equipment + manifest-eligibility stack against real operator behavior before broad rollout. Watch *where people hesitate,* not where the code passes.

**Scope:** catalog → registration → approval → manifest gate → operator admin, end-to-end.

**Who runs it:** one observer (product/eng) + one operator from each of the three role groups below. Real user accounts at the staging DZ, not seeded demo accounts.

---

## Pre-flight

- [ ] `.env.staging` has the real staging `DATABASE_URL` populated
- [ ] `prisma db push` + `prisma generate` have been run against staging
- [ ] `seed-equipment-catalog.ts` has been run against staging (14 brands / 30 models / 14 maintenance rules global defaults)
- [ ] At least one user at the DZ has `RIGGER` role assigned
- [ ] AAD recalc scheduler is running (check `/equipment/admin/aad-recalc/status`)
- [ ] S3 presign service is configured — verify by posting to `/uploads/presign`
- [ ] At least 5 existing jumpers have `GearItem` rows (legacy data); at least 2 have built primary `UserGearSetup` rows

**Kill switch:** if the eligibility gate fires in `/self-manifest` for a user who has NO gear records at all, stop and verify the legacy exemption still works (`no_primary_setup` = exempt).

---

## Flow 1 — Jumper registers gear and submits for approval

**Operator:** athlete / staff jumper with no gear registered yet.

**Steps:**
1. Log in, open **My gear**. Expect: empty state with "Add your first item" CTA.
2. Click **Setup readiness** (top of page). Expect: score 0, "No primary setup yet" sublabel, neutral gray chip.
3. Click **Add equipment**. Pick category = CONTAINER. Verify brand dropdown loads only container brands.
4. Pick UPT → Vector V3-06. Enter a serial number, DOM, purchase date. Save draft.
5. Repeat for MAIN (PD Sabre3), RESERVE (PD Reserve), AAD (CYPRES 3). All as drafts.
6. Open reserve item. Upload two proof files (rigger seal photo + purchase receipt). Click **Submit for approval**. Expect: status pill flips to PENDING, approval row appears in activity log.
7. Open AAD item. Verify the 6-row AAD maintenance panel calculates dates from DOM + installed dates. Upload proof + submit.
8. Create a gear setup with all four slots picked. Save and mark primary.
9. Return to **Setup readiness**. Expect: score climbs with each approval, slot breakdown shows 25/25 for approved slots.

**Watch for:**
- Does the cascade dropdown feel obvious (category → brand → model)? Where does the user scroll or hesitate?
- Does "save as draft" vs "submit for approval" read correctly? Is the distinction clear?
- Do the AAD-specific fields (activation mode, firmware, battery installed) look intimidating? Do they need helper text?
- On the readiness page, is the score useful or confusing? Do users instinctively click the Fix-it-now buttons?
- Does proof upload succeed end-to-end via S3 presign? Any silent failures?

**Fail signals:**
- Any cascade dropdown shows nothing when it should show brands/models
- Proof upload 4xx without a visible error toast
- AAD recalc silently fails (check `calculationSourceJson` on `UserAadDetails` row)
- Approval submit completes but `EquipmentApprovalRequest` row doesn't appear in the DB

**Success criteria:**
- User completes all four registrations in under 8 minutes without asking the observer for help
- All four items reach PENDING approval status
- Setup readiness score reflects state accurately after each submit

---

## Flow 2 — Manager / rigger reviews the queue

**Operator:** DZ_MANAGER plus RIGGER (can be same user if they hold both roles).

**Steps:**
1. Log in, open `/dashboard/ops/equipment/user-equipment`. Expect: **Needs Attention Today** widget at top shows pending approval count > 0.
2. Click the "Pending approvals" card. Expect: queue opens pre-filtered to status=PENDING.
3. Check **Needs rigger** filter. Verify only reserve + AAD approvals remain.
4. Click the oldest pending reserve. Expect: detail page loads with proof thumbnail grid + lightbox-ready.
5. Open one proof in the lightbox. Verify image/PDF renders inline, arrow keys navigate between files, Download works.
6. As the non-rigger manager, try to Approve. Expect: button disabled with "requires rigger authority" tooltip.
7. Log out, log in as rigger. Approve the reserve. Expect: transition to APPROVED, activity log entry appears, jumper's `/my-gear/readiness` score updates.
8. Back in queue, select 3 pending MAIN approvals via checkbox. Click **Approve** bulk button, add notes. Confirm.
9. Expect: all 3 transition to APPROVED, toast shows count, selection clears.
10. Click **Export CSV** with `status=APPROVED` filter. Verify new columns: `maintenance_status`, `gear_status`, `has_proof`, `proof_file_count`.

**Watch for:**
- Is the distinction between "pending" and "needs rigger" obvious in the widget?
- Do thumbnails load fast enough that reviewers actually scan them? (> 2s per file is a problem)
- Does the disabled approve button on reserve/AAD for non-rigger feel clear, or does it look like a bug?
- Does bulk approval feel safe? Any anxiety about approving multiple at once?
- Is the "clear selection on filter change" behavior expected or surprising?

**Fail signals:**
- Proof lightbox renders a broken image/PDF
- Bulk approval transitions one row but not others silently
- Role gate on reserve approve is bypassable
- CSV export returns empty or mis-aligned columns

**Success criteria:**
- Manager can move through 10 approvals in under 5 minutes using bulk + keyboard
- Rigger can review a reserve in under 90 seconds (queue → detail → thumbnail scan → approve)
- No silent failures; every error produces a visible toast

---

## Flow 3 — Manifest staff sees readiness and acts on warnings

**Operator:** MANIFEST_STAFF or DZ_MANAGER.

**Pre-condition:** at least 6 jumpers on an OPEN/FILLING load. Seed state so the mix includes:
- 2 fully eligible (approved primary setup, nothing grounded)
- 1 legacy (no primary setup — exempt)
- 1 with setup but pending approval on reserve
- 1 with GROUNDED AAD
- 1 with END_OF_LIFE reserve

**Steps:**
1. Open the live load detail page.
2. Verify **Manifest Readiness score** renders near the header with sublabel like "3 at risk · 2 clear · 1 legacy".
3. Verify **ManifestEligibilityBanner** expands to show at-risk + legacy sections.
4. Scroll to slot grid. Confirm per-slot `EligibilityChip` overlays on the 3 at-risk slots only. Hover to see reason tooltip.
5. Click the chip on the grounded-AAD jumper. Expect: acknowledgement popover opens with reasons + optional override input.
6. Enter an override reason ("rigger verified AAD swap in progress"). Click Acknowledge. Expect: toast confirms audit write.
7. Check exit-order view. Confirm chip renders next to the same jumpers' names.
8. As a separate action, try `/self-manifest` as the jumper with a GROUNDED AAD. Expect: HTTP 403 with structured `equipmentGate.reasons`. Verify the reason text matches what the chip shows.
9. As MANIFEST_STAFF, add the GROUNDED-AAD jumper to the load via staff slot-add (`POST /loads/:loadId/slots`). Expect: 201 with `equipmentWarnings` in the response body + `SAFETY_OVERRIDE` audit row written.

**Watch for:**
- Does the score on the header read at a glance? Does the color match the severity the operator feels?
- Do staff instinctively click the chip, or do they ignore it?
- Does the acknowledgement popover feel like extra work or like useful documentation?
- Is the legacy-exempt coloring distinct enough that staff don't confuse it with "eligible"?
- When the hard-block 403 comes back from `/self-manifest`, does the existing UI show it sensibly? (Note: this is the self-manifest path UI, not the staff path.)

**Fail signals:**
- Any at-risk slot shows green or no chip
- Acknowledge popover opens but write fails silently
- Manifest score shows 100 while at-risk jumpers exist
- Staff slot-add response missing `equipmentWarnings`

**Success criteria:**
- Staff reports the score + chips "help them see problems they would have missed"
- Zero cases where a reserve/AAD ineligibility reaches the airplane without either a fix or an acknowledged override
- Acknowledgement audit rows appear in `AuditLog` with the operator's user ID + load ID + reasons

---

## Instrumentation to collect during the walkthrough

**Quantitative (what to capture):**
- Time from "start" to "first approval submitted" (Flow 1)
- Number of clicks to approve 5 reserves (Flow 2 — should be ≤ 8 with bulk)
- Time to first manifest-board acknowledgement from load open (Flow 3)
- Count of HTTP 5xx errors surfaced as toasts across all three flows
- Count of silent failures (error in dev console, no toast)

**Qualitative (what to write down):**
- Where did the user hesitate for > 3 seconds?
- Did they click the "wrong" button and then correct?
- Which reason messages were unclear (ask them to paraphrase)?
- What did they try to click that wasn't clickable?
- What did they assume would happen that didn't?

**Post-walkthrough audit (queryable):**
- `SELECT COUNT(*), status FROM equipment_approval_requests WHERE dropzoneId = X GROUP BY status`
- `SELECT COUNT(*), action FROM equipment_approval_logs WHERE createdAt > NOW() - INTERVAL 1 DAY GROUP BY action`
- `SELECT COUNT(*) FROM audit_logs WHERE action = 'SAFETY_OVERRIDE' AND entityType = 'EquipmentEligibility' AND createdAt > NOW() - INTERVAL 1 DAY`
- `SELECT * FROM aad_recalc_runs ORDER BY startedAt DESC LIMIT 5`

---

## Rollback plan

If any fail signal fires during validation:
1. **Do not** disable the scheduler — it's idempotent and will only catch up state
2. **Do** set env `AAD_RECALC_ENABLED=false` if a recalc bug is writing bad data (scheduler will exit on boot)
3. **Do** revert the two feature flags that touch manifest behavior:
   - Staff slot-add eligibility check: remove lines around `ManifestEligibilityService` in `POST /loads/:loadId/slots` (will restore prior warning-free behavior)
   - Self-manifest hard block: same for `/self-manifest`
4. Schema is purely additive — no data migration needed to roll back; old clients will simply ignore new fields

---

## Sign-off checklist

- [ ] All three flows completed without an observer intervening
- [ ] No P1 fail signals
- [ ] Post-walkthrough queries show expected data shape
- [ ] Three real operators each sign off on "I could do my job faster with this"
