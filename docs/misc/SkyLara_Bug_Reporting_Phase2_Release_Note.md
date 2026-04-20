# SkyLara Bug Reporting — Phase 2 Release Note

**Status:** Shipped 2026-04-17. **Phase 2 code complete.** Product/release readiness: **pending D6.4 manual QA** only (schema workflow **D9 = A** decided — `db push`; see pending-decisions memo).
**Audience:** Ops, QA, triage, and anyone who touches the bug queue.
**Authoritative sources:**
- [app/docs/SkyLara_Bug_Reporting_System_Final.md](SkyLara_Bug_Reporting_System_Final.md) · product spec
- [app/docs/SkyLara_Manual_QA_Checklist_2026-04-17.md](SkyLara_Manual_QA_Checklist_2026-04-17.md) · QA walkthrough
- [app/docs/SkyLara_Pending_Human_Decisions_2026-04-17.md](SkyLara_Pending_Human_Decisions_2026-04-17.md) · human-gated items

---

## 1. What shipped

- **Comments thread** on every bug with visibility and kind controls. Soft-deletable.
- **Structured status-event log** as a queryable table (in addition to the existing adminNotes text log).
- **Assignment timestamp** (`assignedAt`) stamped when someone is assigned, cleared when assignment is cleared.
- **Legal transition DAG** — direct status jumps are blocked; the UI now surfaces only next-legal states.
- **Dashboard queue upgrades** — expanded filters, URL-backed state (shareable links), pagination, richer stat cards ("Assigned to me", "Unassigned").
- **Dashboard detail page upgrades** — status timeline, comment thread, assignee typeahead, attachment viewer with thumbnails and lightbox.
- **Claude-ready export now includes** comments (non-PRIVATE) and the last 10 status transitions.

Mobile is unchanged (intentional — scope was dashboard-only).

---

## 2. Behavior that changed — staff need to know this

### 2.1 Status transitions are now gated by a DAG

Direct jumps like `NEW → FIXED` no longer work. The server returns **HTTP 400** with the specific allowed next states. The dashboard status picker only shows legal options.

**Legal transitions:**

| From | Can move to |
|---|---|
| `NEW` | `TRIAGED`, `DUPLICATE`, `WONT_FIX` |
| `TRIAGED` | `IN_PROGRESS`, `BLOCKED`, `DUPLICATE`, `WONT_FIX` |
| `BLOCKED` | `IN_PROGRESS`, `WONT_FIX` |
| `IN_PROGRESS` | `FIXED`, `BLOCKED`, `WONT_FIX` |
| `FIXED` | `VERIFIED`, `IN_PROGRESS` (re-open) |
| `VERIFIED` | `CLOSED`, `IN_PROGRESS` (re-open) |
| `CLOSED` | `IN_PROGRESS` (re-open) |
| `DUPLICATE` | `IN_PROGRESS` (re-open) |
| `WONT_FIX` | `IN_PROGRESS` (re-open) |

**What this means in practice:** if you want to move a `NEW` bug to `FIXED`, walk it through `TRIAGED → IN_PROGRESS → FIXED`. If staff hit the 400, the server tells them exactly which states they can move to.

**What this does NOT change:** existing bugs already at any state stay where they are. The DAG only gates new transitions.

### 2.2 Comment visibility — three levels

| Visibility | Who can post | Who can read |
|---|---|---|
| `INTERNAL` | Triage roles only | Triage roles only |
| `CUSTOMER_VISIBLE` | Anyone who can comment on the bug | Everyone who can see the bug (including the reporter) |
| `PRIVATE` | Anyone | Only the author |

**Triage roles:** `ADMIN`, `OPERATOR`, `DZ_OWNER`, `DZ_MANAGER`, `PLATFORM_ADMIN`.

**Comment kinds** (pill shown next to each comment): `NOTE`, `TRIAGE`, `DIAGNOSIS`, `FIX`, `DECISION`, `CUSTOMER_REPLY`. `DECISION` and `CUSTOMER_REPLY` are triage-only.

**Soft-delete rules:** author can delete own comment; triage roles can delete any. Deletes are logged to the global AuditLog.

### 2.3 The Markdown export now includes more

`Copy for Claude` and the `/export/markdown` endpoint now add:
- A **Status timeline** table with from → to, timestamp, actor, and reason (last 10 transitions).
- A **Comments** section containing INTERNAL and CUSTOMER_VISIBLE comments (never PRIVATE). Each comment is clearly labeled with its visibility (`_internal_` vs `_customer-visible_`) so engineers don't accidentally paste customer-tone language internally.

---

## 3. New and changed API surface

**New:**
- `POST /api/bug-reports/:id/comments`
- `GET /api/bug-reports/:id/comments`
- `DELETE /api/bug-reports/:id/comments/:commentId`
- `GET /api/bug-reports/:id/status-events` _(triage only)_

**Changed (backward-compatible — Phase 1 callers still work):**
- `GET /api/bug-reports` — now accepts `assignedToMe`, `dateFrom`, `dateTo`.
- `GET /api/bug-reports/:id` — response now includes `comments[]` and `statusEvents[]`. Phase 1 fields unchanged.
- `POST /api/bug-reports/:id/status` — returns 400 on illegal transition with `{ from, to, allowed }`.

---

## 4. Migration workflow — honest note

Phase 2 added a migration file at [prisma/migrations/0029_bug_reporting_phase2.sql](../prisma/migrations/0029_bug_reporting_phase2.sql), but the active schema-evolution mechanism in this repo is `prisma db push` (CI: `.github/workflows/ci.yml` jobs `test` and `schema-check` both call `npm run db:push`). There is no `_prisma_migrations` history table in the DB. Flat `.sql` files in `prisma/migrations/` are **documentation** of intended DDL, not executable migration history.

**D9 (closed 2026-04-18):** SkyLara stays on **`prisma db push`** as the active convention; flat SQL remains documentation. A future **infra PR** may adopt `prisma migrate` — not mixed with feature work. Full wording: [SkyLara_Pending_Human_Decisions_2026-04-17.md](SkyLara_Pending_Human_Decisions_2026-04-17.md) §D9.1.

---

## 5. What still needs a human

- **D6.4** — **Phase 2 triage manual QA** (the release-readiness gate): comments, visibility + soft delete, legal status transitions + inline illegal-transition messaging, assignee picker, timeline, Markdown export. Checklist: [SkyLara_Manual_QA_Checklist_2026-04-17.md](SkyLara_Manual_QA_Checklist_2026-04-17.md) §4.
- **D6.1 / D6.2 / D6.3** — unchanged: Phase 1 Bug Reporting, Mobile Documents Upload, Manifest Print Profile Settings.
- **D9** — ~~open~~ **closed as A** (see §4 above).
- All other pending-decisions items unchanged unless noted in that memo.

---

## 6. Fast reference for staff

If you open a bug and want to move it forward:
1. Start in `NEW`, transition to `TRIAGED` when someone reviews it.
2. `TRIAGED → IN_PROGRESS` when work begins.
3. `IN_PROGRESS → FIXED` when the fix ships.
4. `FIXED → VERIFIED` when QA confirms.
5. `VERIFIED → CLOSED` when the ticket is done.

If you're blocked, go `→ BLOCKED`. When unblocked, `→ IN_PROGRESS`.
If it's a duplicate, go `→ DUPLICATE`. If it won't be fixed, `→ WONT_FIX`.
Either way, re-opening goes through `→ IN_PROGRESS`.

**Reporter-facing notes** go in CUSTOMER_VISIBLE comments. **Internal diagnosis** goes in INTERNAL comments. The Markdown export labels each comment with its visibility so engineers can see what the customer has been told.

---

**Last verified:** 2026-04-18. Next review should reconfirm the DAG in §2.1 against `apps/api/src/services/bugReportService.ts` `LEGAL_TRANSITIONS` and re-check §3 against `apps/api/src/routes/bugReports.ts`.
