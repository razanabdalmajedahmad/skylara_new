# SkyLara — Pending Human Decisions — 2026-04-17

**Purpose.** Everything below is gated on a human decision. No code action follows until the owner / DZ / counsel / ops party named next to each item decides. Listed in rough priority order.

**Rule.** Agent does not self-approve safety, legal, UX, or architecture calls. This memo exists so you can decide offline and dispatch with one message each.

---

## D1 · Exit-order direction conflict — **safety signoff required** (PR #3)

**Decider:** DZ safety authority (DZ_OWNER or whoever carries signing authority for safety semantics).
**Blocks:** PR #3 (exit-order reconciliation).
**File of record:** `apps/api/src/services/exitOrderAlgorithm.ts`.

**The question.**
When an aircraft's jump-run direction and a posted exit-order direction disagree, which wins — and what does the UI tell the manifest staff?

**Why it matters.**
Misordered exits are a near-miss-to-collision risk in freefall and canopy. Getting this wrong in code is a real-world safety event, not an ops inconvenience. This is exactly the class of decision that `app/CLAUDE.md` §11 says SkyLara cannot self-certify.

**Options (pre-analysed, not endorsed).**
- **A — Jump-run direction always wins; exit-order re-derives from it on save.** Simplest mental model. Requires staff to update jump-run first, not exit-order. Risk: staff change exit-order mid-day and it silently reverts.
- **B — Exit-order is authoritative once manually locked by a DZ_MANAGER+.** Respects staff intent. Risk: exit-order can drift from wind reality if jump-run changes and no one relocks.
- **C — Hard block when they disagree; force a two-click reconciliation by a qualified role.** Safest in theory. Risk: friction under busy operations; staff may develop workaround habits.

**Recommended next step (not a decision).** Schedule a 30-minute call with (a) a senior instructor, (b) a pilot, (c) a DZ manager who uses a manifest board daily. Write the decision + rationale into this memo under §D1.1 below.

**§D1.1 — Decision & rationale.** _awaiting signoff_.

---

## D2 · Freeze / snapshot / print — **A/B choice required** (PR #4)

**Decider:** You (owner-level).
**Blocks:** PR #4 and any downstream print-snapshot work.

**The question.**
When a load's print profile is applied and the load moves to `LOCKED` or `DEPARTED`, should the printable artefact be:

- **A — Frozen PDF snapshot at the moment of lock.** Any subsequent UI change is invisible on the printed record. The `FinalLoadPrintSnapshot` row is authoritative; regenerating is not allowed. Strongest audit posture. Schema already has `isFrozen`, `frozenAt`, `frozenByUserId`, `pdfS3Key`.
- **B — Live re-render from current state.** Print always reflects the latest UI. Cheaper, more consistent with screen. Weaker audit trail. The `FinalLoadPrintSnapshot` table becomes either unused or a history log.

**Why it matters.**
Option A ties SkyLara to a paper-record posture — the printed manifest is the legal record for that load. Option B treats paper as a helpful view of live state. Which one survives a regulator / insurer request after an incident?

**Recommended next step.** Pick A or B in one line of reply; I don't code either until you do.

**§D2.1 — Decision.** _awaiting A or B_.

---

## D3 · WatermelonDB — **go / no-go on the scaffold**

**Decider:** You (platform / mobile architecture call).
**Blocks:** Closing the mobile offline gap. Touches `ARCHITECTURE_CURRENT_STATE.md` §5 ("WatermelonDB on mobile — scaffold present; package NOT installed").

**Current state.**
- Scaffold lives at `apps/mobile/src/lib/watermelon/*`.
- `@nozbe/watermelondb` is **not** installed — the adapter falls through to AsyncStorage today.
- Active offline queue covers 5 action types (`CHECKIN`, `CHECKOUT`, `MANIFEST`, `REMOVE_FROM_LOAD`, `SEND_MESSAGE`). Everything else (query cache, uploads, auth refresh) is online-dependent.

**The question.**
Which path do we close the mobile-offline gap with?

- **Go — install WatermelonDB + wire the scaffold.** Strong schema-backed local DB with reactive queries. Best fit for a long offline dropzone day. Cost: nontrivial lift (migrations, models, reactive wrapper on TanStack Query) and a mobile rebuild (WatermelonDB requires native modules, so plain Expo managed-workflow may need the dev-client path).
- **No-go — remove the scaffold, commit to AsyncStorage + MMKV (already installed).** Lighter. Covers ~80 % of offline needs with less infra. Ceiling is lower.
- **Defer — leave the scaffold as documentation, do neither, ship nothing.** Status quo. The offline gap persists.

**Recommended next step.** Pick one. If "Go", I need your blessing to spend ~3-4 days on the integration.

**§D3.1 — Decision.** _awaiting go / no-go / defer_.

---

## D4 · Policies + Meteo publishing — **legal + operator review**

**Deciders:** Counsel (for legal text) + DZ operator (for operational walkthrough).
**Blocks:** `publishedAt` on the policy + meteo templates currently seeded as DRAFT.
**Memory reference:** `project_policies_and_meteo_freeze` — "Both subsystems built + frozen pending counsel review and operator walkthrough; nothing publishes without sign-off."

**What is frozen.**
- `PlatformPolicyDocument` — 7 types (`PLATFORM_TERMS`, `PRIVACY_POLICY`, `PAYMENT_POLICY`, `COMMUNITY_POLICY`, `DATA_PROCESSING_NOTICE`, `COOKIE_NOTICE`, `DISCLAIMER_NOTICE`). All seeded with `publishedAt = null`.
- `DzPolicy` — 10 DZ-authored types (`TERMS`, `SAFETY`, `DOWNSIZING`, `EQUIPMENT`, `MEDICAL`, `MANIFEST`, `WAIVER`, `RENTAL`, `EVENT`, `LOCAL_OPERATING_RULES`). Templates under `docs/legal/templates/` remain DRAFT.
- Automated Meteorological Manifest — tier policies, operating config, special load policies. Deterministic evaluator live; no template is customer-facing until operator confirms the thresholds.

**What counsel needs to review.**
- Platform terms + privacy language. English canonical version first; i18n later.
- Data processing notice with respect to weather data sources (Open-Meteo) and PII in audit logs.
- Cookie notice scope.

**What operator(s) need to walk through.**
- Meteo thresholds for each tier — do the numbers match how the DZ actually operates?
- Manifest policy templates — what does the DZ want the acceptance-text to say?
- Special load policies (Beach / Demo) — wording + threshold.

**Recommended next step.**
1. Owner sends the 7 platform templates to counsel. Counsel returns redlines.
2. Owner sits with the pilot DZ manager for 45 min to walk through the meteo threshold screens; captures any value overrides.
3. Only after both sign off, call an agent turn with `publish` intent on specific template versions.

**§D4.1 — Counsel status.** _awaiting review_.
**§D4.2 — Operator status.** _awaiting walkthrough_.

---

## D5 · Per-screen QA audit — **remaining 8 screens**

**Decider:** You (scope-setter) + whoever performs the walkthroughs.
**Blocks:** Sign-off on the per-screen QA pass started as part of PR #2 audits.

**Current state.**
- 4 of 12 screens triaged per memory (`project_phase6_marketing_rentals`).
- Per-screen QA template at `docs/SkyLara_Per_Screen_QA_Matrix_Template.md`.
- Method doc at `docs/Final_Claude_Prompt_Per_Screen_QA_Run.md`.

**The question.**
Which 8 screens are left, in what order, and who walks through them?

**Recommended next step.**
Send the agent a list of the 8 screen paths. Agent can script an authed preview walkthrough for each — click through, record preview_snapshot + preview_screenshot + console_logs + network — and produce a triage table. Human still signs off; agent drives the mechanical capture.

**§D5.1 — Remaining screens list.** _awaiting list_.

---

## D6 · Manual QA sign-off — **three flows just shipped / parked**

**Decider:** You or a QA-capable person with an authed DZ_MANAGER session.
**Blocks:** Shipping Phase 2 of any of these.

Flows and the authoritative checklist: `docs/SkyLara_Manual_QA_Checklist_2026-04-17.md`.

1. Phase 1 — Bug Reporting System.
2. Mobile Documents Upload (license / USPA / passport / medical / insurance / other).
3. Manifest Print Profile Settings (PR #2).

**Recommended next step.** Run each flow end-to-end per the checklist. Sign off in the bottom of that file.

**§D6.1 — Bug Reporting Phase 1 sign-off.** _awaiting P0 walkthrough_.
**§D6.2 — Documents Upload sign-off.** _awaiting P0 walkthrough_.
**§D6.3 — Manifest Print Profile sign-off.** _awaiting P0 walkthrough_.
**§D6.4 — Bug Reporting Phase 2 triage sign-off.** _awaiting P0 walkthrough — **this is the Phase 2 release-readiness gate**_. Authoritative steps: [SkyLara_Manual_QA_Checklist_2026-04-17.md](SkyLara_Manual_QA_Checklist_2026-04-17.md) §4. Summary coverage:

| Area | What to verify |
|------|------------------|
| Comments | Create thread entries; visibility behavior (`INTERNAL` / `CUSTOMER_VISIBLE` / `PRIVATE`) matches [Phase2 release note](SkyLara_Bug_Reporting_Phase2_Release_Note.md) §2.2; soft-delete behavior |
| Status | **Legal transitions only** via picker; direct illegal jumps blocked server-side (HTTP 400); inline message shows allowed next states |
| Assignee | Typeahead / picker flow; `assignedAt` semantics |
| Timeline | Status timeline displays correctly on detail |
| Export | Markdown export quality (comments + last 10 transitions, labels) |

DAG reference: [SkyLara_Bug_Reporting_Phase2_Release_Note.md](SkyLara_Bug_Reporting_Phase2_Release_Note.md) §2.1.

**§D6.5 — Readiness Calendar sign-off.** _awaiting P0 walkthrough — **this is the Migrations 0030 + 0031 release-readiness gate**_. Shipped 2026-04-18. Authoritative steps: [SkyLara_Manual_QA_Checklist_2026-04-17.md](SkyLara_Manual_QA_Checklist_2026-04-17.md) §5. Summary coverage:

| Area | What to verify |
|------|------------------|
| Settings hub | `/dashboard/calendar` renders 6 tiles: Calendar home · Booking types · Policies · Reminder profiles · Camps · Bookings · Teams |
| Booking types | CRUD, unique-per-dropzone code, active/inactive |
| Policies + Reminder profiles | CRUD, cents ↔ dollars conversion, toggles |
| Camps + days | CRUD, publish/unpublish, day creation within range, 400 on out-of-range, 409 on duplicate date |
| Camp bookings + participants | CRUD, reference generation, status + confirmation transitions, participant add/edit/remove, team assignment via UI |
| Readiness badges | Ready / Warning / Blocked logic per RC-14; manual block reason overrides; tooltip reasons |
| Teams | CRUD, coach + captain typeahead, 409 on delete when members present |
| Calendar home | Month / week / agenda views render; nav + today button; events click through |
| Audit trail | Global AuditLog receives `entityType=CAMP_BOOKING_PARTICIPANT` on any readiness-field change |
| Reminder preview | `GET /camp-bookings/:id/reminder-preview` returns the scheduled list without writing anything |

---

## D7 · PR #5 live-board refactor — **trigger point**

**Decider:** You.
**Blocks:** Nothing today; explicitly parked "later".

**The question.** When does the refactor start?
Today's conditions to unlock:
- PR #2 manifest print-profile QA sign-off (D6.3).
- PR #3 exit-order signoff (D1).
- Phase 1 Bug Reporting QA sign-off (D6.1).

Once all three clear, refactor is unblocked. Until then, parked.

**§D7.1 — Trigger.** _not yet_.

---

## D8 · Doc drift — `QA_AUDIT_REPORT_2026-04-17.md` says Postgres; schema is MySQL

**Decider:** You (or anyone with edit rights on that doc).
**Blocks:** Nothing. Advisory.
**File:** `app/docs/QA_AUDIT_REPORT_2026-04-17.md` §2 ("Stack (confirmed from package.json + code probes)").

**Evidence of drift.**
- Doc says: "**API** … Fastify 4.25, Prisma 5.7, **Postgres**".
- Reality: `prisma/schema.prisma` line 1 region: `datasource db { provider = "mysql" … }`.
- Reality: `docker-compose.yml` → `mysql:8.0`.
- Reality: CI job `schema-check` uses MySQL 8 service container.
- Reality: migration `0027_assistant_llm_provider_settings.sql` uses MySQL-specific DDL (`VARCHAR(191)`, `DATETIME(3)`).
- Canonical source `ARCHITECTURE_CURRENT_STATE.md` §3 Database: "Single **MySQL 8** instance".

**Recommended next step.** One-line edit to the QA audit report: change "Postgres" to "MySQL 8" in §2. No other impact.

**§D8.1 — Fix status.** _awaiting one-line edit_.

---

## D9 · Migration workflow — **`db push` as-is vs real `prisma migrate`** (added 2026-04-18)

**Decider:** You (platform call).
**Blocks:** Nothing today — CI is green. This is a release-readiness and long-term-safety call, not a runtime blocker.

**The question.**
Should SkyLara keep the current `prisma db push`-only convention, or convert to proper Prisma migration history?

**Evidence of current state.**
- 29 flat `.sql` files under `prisma/migrations/` (not the `<name>/migration.sql` folder format `prisma migrate` expects).
- CI at `.github/workflows/ci.yml` lines 118 and 172 uses `npm run db:push` — never `migrate dev` or `migrate deploy`.
- `package.json` defines `db:migrate` and `db:migrate:deploy` scripts; neither is invoked anywhere in CI.
- `_prisma_migrations` history table does **not** exist in the DB (verified 2026-04-18 by `SHOW TABLES LIKE '_prisma_migrations'` returning empty).
- Prior `ARCHITECTURE_CURRENT_STATE.md` §3 claim that "deployment uses `prisma migrate deploy`" contradicted CI evidence; corrected 2026-04-18.

**Options.**

- **A — Document `db push` as the convention.** Accept reality. Fix remaining docs that imply otherwise. Flat SQL files stay as intended-DDL documentation (reviewable in PRs, grep-able for historical context). No runtime risk today; fast to iterate. Weakness: no versioned history in the DB, no automatic forward/backward migration, no per-migration rollback path. Fine for a single-instance deployment; risky for multi-instance or strict audit regimes.
- **B — Convert to real `prisma migrate` workflow.** Dedicated platform slice (~3-5 days). Steps: convert each of the 29 flat files into `prisma/migrations/<timestamp_name>/migration.sql` folders, run `prisma migrate resolve --applied <name>` for each to populate `_prisma_migrations` without re-running DDL, switch CI from `db:push` to `migrate deploy` in deploy jobs, switch dev workflow from `db push` to `migrate dev`. Grants versioned history, per-migration rollback, automatic drift detection. Only worth doing before the first multi-instance production deployment or the first external audit. Not worth doing mid-feature.
- **C — Hybrid for this one slice only.** Generate a proper folder-structured migration for Phase 2 via `prisma migrate dev --name bug_reporting_phase2`, resolve the 28 prior ones as "applied". Smaller than B but creates inconsistency in the history. Not recommended.

**Recommended next step.** ~~Pick **A** for now~~ **Done — see §D9.1.** Schedule **B** as a standalone platform slice before the first multi-instance production or external audit — whichever comes first. Do not combine migration conversion with feature delivery.

### §D9.1 — Decision (approved 2026-04-18): **D9-A**

**Decision:** SkyLara remains on **`prisma db push` as the active schema-application convention** for now. Flat SQL files under `prisma/migrations/` are treated as **documentation / intended DDL reference**, not executable Prisma migration history.

**Why this decision is being made now:** Ground truth shows that `_prisma_migrations` does not exist in the database, CI uses `db:push`, and the repository has not been operating on real Prisma migration history. Prisma’s documentation is explicit that `db push` does not create or update `_prisma_migrations` and does not generate migration files; it fits teams prioritizing end-state schema sync over tracked migration history ([Prototyping your schema](https://www.prisma.io/docs/orm/prisma-migrate/workflows/prototyping-your-schema)).

**What this means operationally:**

- `npm run db:push` remains the live mechanism for schema sync in current development and CI (see `.github/workflows/ci.yml`).
- Flat SQL migration files remain useful as human-readable schema documentation only.
- No hybrid “single-feature” migration workflow will be introduced mid-stream.
- Architecture and release documents describe this workflow honestly.

**What this does not mean:** This is **not** a permanent rejection of Prisma Migrate. When the team needs tracked, replayable schema history across environments, a **separate infra/schema PR** may convert the project to `prisma migrate` — intentionally deferred and not mixed into feature work. Prisma contrasts prototyping (`db push`) with migrations for reproducible change history and rollbacks ([same doc](https://www.prisma.io/docs/orm/prisma-migrate/workflows/prototyping-your-schema)).

**Future path (option B):** Before multi-instance production maturity, formal audit pressure, or stronger need for migration traceability — schedule dedicated conversion work; expect drift/reset caution if prototyping with `db push` first, per Prisma’s warnings when later switching to `migrate dev`.

**Recommended next action after this decision:** Proceed with **D6.4 manual QA** as the remaining Phase 2 product/release gate under the existing `db push` convention.

---

## How to respond to this memo

Shortest possible acknowledgment that unblocks each item:

```
D1 = <your decision + one-line rationale>
D2 = <A | B>
D3 = <go | no-go | defer>
D4 counsel = <done | pending>
D4 operator = <done | pending>
D5 = <list of 8 screen paths>
D6.1 / D6.2 / D6.3 / D6.4 / D6.5 = <pass | fail + bug IDs>
D7 = <start | still later>
D8 = <fixed | deferred>
D9 = A _(closed 2026-04-18 — see §D9.1; B = future infra project)_
```

Agent does not re-prompt. Agent waits.
