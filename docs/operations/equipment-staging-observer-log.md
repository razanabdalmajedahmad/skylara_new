# Equipment & Manifest — Staging Observer Log

**One sheet per session.** Print or duplicate per operator. Pair with `equipment-staging-validation.md` for the detailed steps.

---

## Session header

- Date / time: _____________________
- Observer: _____________________
- Operator: _____________________
- Role: `ATHLETE` / `MANIFEST_STAFF` / `DZ_MANAGER` / `RIGGER` / `DZ_OWNER`
- Flow being tested: `1. Register` / `2. Review queue` / `3. Manifest board`
- Build / commit: _____________________

**Recruiting target: ~5 operators per role group. Short focused sessions (20–30 min each).**

---

## Three timing metrics (only these)

| Metric | Target | Actual | Notes |
|---|---|---|---|
| Flow 1 — time to submit first approval (start → PENDING) | ≤ 8 min | | |
| Flow 2 — time to approve 5 items (queue open → 5 APPROVED) | ≤ 4 min | | |
| Flow 3 — time for manifest staff to act on one warning (open load → ack or resolve) | ≤ 90 s | | |

Record the actual time even if above target. The gap is the data.

---

## Hesitation markers

Write a line each time the operator pauses for **≥ 3 seconds** or mis-clicks. Don't interrupt — just note it.

| Time into session | Screen / element | What they did | Your guess at why |
|---|---|---|---|
| | | | |
| | | | |
| | | | |
| | | | |
| | | | |

---

## Language paraphrase test

Ask the operator, without explaining, what each of these means in their own words. One line each.

- "Manifest eligible": _____________________
- "Primary setup": _____________________
- "Requires rigger": _____________________
- "Needs update" (on an approval): _____________________
- "End of life" (on an AAD): _____________________
- "Grounded" (on gear): _____________________
- "Override reason" (on the acknowledge popover): _____________________

Flag any answer that doesn't match the intended meaning. That's the list of strings to rewrite.

---

## Button / label clarity

Circle the ones the operator hesitated on or asked about.

- `Add equipment` · `Save draft` · `Submit for approval`
- `Setup readiness` · `Next actions` · `Fix it` arrow
- `Approve` · `Request update` · `Reject` · `Comment` · `Withdraw`
- `Run now` (AAD recalc) · `Export CSV` · `History`
- Preset chips: `Pending approvals` · `Reserve / AAD only` · `Needs rigger` · `Needs update` · `Recently decided`
- Slot chip / popover: `Acknowledge` · `Override reason`

---

## Silent failures to watch for

Mark with ✗ if any happened. Any ✗ is a P1 bug regardless of speed.

- [ ] API error (5xx) with no toast
- [ ] Form submission looked successful but record didn't change
- [ ] Proof file upload returned success but key not attached to the request
- [ ] Chip / banner kept showing after the issue was fixed
- [ ] AAD maintenance date looked wrong (doesn't match the rule the tooltip cites)
- [ ] Acknowledgement popover closed without the audit row being written
- [ ] Bulk approval skipped rows silently (succeeded count < selected count with no "failed" list)

---

## Operator one-liner

Ask at the end: *"If I dropped you here tomorrow, could you do your job faster?"*

- Answer (direct quote): _____________________________________________
- Would you pick this or the old way? *old* / *new* / *neutral*
- One thing you wish was different: _____________________

---

## Observer sign-off

- [ ] All three timing metrics captured
- [ ] At least 3 hesitation markers recorded (or ≤ 3 with a note why)
- [ ] Paraphrase test completed
- [ ] Silent-failure checklist reviewed
- [ ] Operator one-liner captured
