# SkyLara Manual QA Checklist — 2026-04-17

**Scope:** Four sign-off targets as of 2026-04-18. All require an authed human session; none can be self-signed by the agent.

1. Phase 1 — Bug Reporting System
2. Mobile Documents Upload (license / USPA / passport / medical / insurance / other)
3. Manifest Print Profile Settings (parked PR #2)
4. **Phase 2 — Bug Reporting triage** (D6.4 — release-readiness gate for Phase 2; see §4 below)
5. **Readiness Calendar — settings + bookings + roster + badges** (D6.5 — release-readiness gate for Migrations 0030+0031; see §5 below)

**Sign-off rule:** each flow passes only when every P0 step passes and no P0 regressions appear in the regression checks. P1 failures are tracked for Phase 2 backlog.

---

## 1. Phase 1 — Bug Reporting System

### 1.0 Preconditions
- Local DB has `bug_reports` + `bug_attachments` tables (applied via `npm run db:push` on 2026-04-17).
- API + web + mobile dev servers running (`preview_list` confirms).
- Test user with `DZ_MANAGER` or `ADMIN` role available for triage tests.
- Test user with a regular role (e.g. `ATHLETE`) available for reporter-visibility tests.
- A small screenshot file (< 1 MB PNG) and a mid-size file (~ 9 MB PNG) ready.

### 1.1 Web — Submit a bug from the modal (P0)
| # | Step | Expected |
|---|---|---|
| 1.1.1 | Log in as an `ATHLETE`. Navigate to any dashboard page. | Authenticated. |
| 1.1.2 | Navigate to `/dashboard/qa/bugs`. Click **Report issue** in the header. | Modal opens with title + severity + description + expected + actual + attachment + auto-captured footer. |
| 1.1.3 | Leave title empty. Click **Submit**. | Submit button disabled or field-level validation error. |
| 1.1.4 | Type title "a" (< 3 chars). | Submit disabled. |
| 1.1.5 | Type title "Load board freezes after 10 loads" and description with 10+ chars. | Submit enabled. |
| 1.1.6 | Select severity P1. Leave expected / actual blank. | Form accepts. |
| 1.1.7 | Verify auto-captured footer reads `Auto-captured: /dashboard/qa/bugs · role <your role> · build <version>`. | All three tokens non-empty. |
| 1.1.8 | Submit without attachment. | Success state shows bug ID, **Copy for Claude**, **Open in queue**. |
| 1.1.9 | Click **Copy for Claude**. | Clipboard contains a Markdown block starting with `# Bug Report: Load board freezes…`. |
| 1.1.10 | Paste into a text editor. Verify: severity, status, route, reporter, platform, description are present. | All five fields appear. |

### 1.2 Web — Submit with screenshot attached (P0)
| # | Step | Expected |
|---|---|---|
| 1.2.1 | Open modal again. Fill title + description. Click **Attach screenshot or PDF**. | File picker opens (accept image + pdf). |
| 1.2.2 | Select small PNG. File name appears in the attach button. | Attach button shows the file name. |
| 1.2.3 | Submit. | Success state appears. |
| 1.2.4 | Open bug in the queue (`/dashboard/qa/bugs/<id>`). | Detail page shows the attachment row under **Attachments** with content-type, size, and file key. |
| 1.2.5 | Try a PDF attachment in a new bug. | Same outcome. |
| 1.2.6 | Try an oversized file (~ 12 MB). | Presign endpoint rejects with "File type / size not allowed" (S3Service's `bug-attachment` category caps at 10 MB). Bug is still created; attachment is not. |

### 1.3 Web — Dashboard queue (P0)
| # | Step | Expected |
|---|---|---|
| 1.3.1 | As triage role, load `/dashboard/qa/bugs`. | List shows all bugs sorted by created desc. Columns: severity, status, title, route, reporter, created. |
| 1.3.2 | Stat cards at top: Total, Open, P0 critical. | Values match visible list. |
| 1.3.3 | Filter status → **NEW**. | Only NEW rows visible. |
| 1.3.4 | Filter severity → **P1**. | Only P1 + NEW rows visible. |
| 1.3.5 | Clear filters. Type a title fragment in search. | List narrows to matching title/description rows. |
| 1.3.6 | Click a row title. | Navigate to `/dashboard/qa/bugs/<id>`. |

### 1.4 Web — Triage transition (P0)
| # | Step | Expected |
|---|---|---|
| 1.4.1 | On detail page, type a note in the triage textarea. | Input accepts. |
| 1.4.2 | Click **TRIAGED**. | Page reloads. Status header updates to TRIAGED. |
| 1.4.3 | Scroll to Admin notes section. | First line reads `[ISO-timestamp] status NEW → TRIAGED (by user <id>) — <your note>`. |
| 1.4.4 | Click **FIXED**. | Status becomes FIXED. `resolvedAt` appears in context section. |
| 1.4.5 | Click **IN_PROGRESS** (moving back from terminal). | Status updates; `resolvedAt` is cleared. Admin notes append a new line. |
| 1.4.6 | Click **CLOSED**. | Another admin-notes append. `resolvedAt` stamped again. |

### 1.5 Web — Markdown export (P0)
| # | Step | Expected |
|---|---|---|
| 1.5.1 | On detail page, click **Copy for Claude**. | Badge flips to "Copied" for ~2.5 s. |
| 1.5.2 | Paste into a Markdown viewer / Claude. | Renders with sections: metadata table, Description, Expected, Actual, Attachments, Admin notes. |
| 1.5.3 | Hit the raw endpoint manually: `GET /api/bug-reports/<id>/export/markdown` with a bearer token. | `Content-Type: text/markdown; charset=utf-8` and `Content-Disposition: attachment; filename="bug-<id>.md"`. |

### 1.6 RBAC (P0)
| # | Step | Expected |
|---|---|---|
| 1.6.1 | As `ATHLETE` (non-triage), load `/dashboard/qa/bugs`. | Page renders, but list shows only bugs they submitted. |
| 1.6.2 | Try to POST `/bug-reports/<someone-else's-id>/status` as `ATHLETE`. | 403 Forbidden "Triage role required". |
| 1.6.3 | Try to POST `/bug-reports/<someone-else's-id>/assign` as `ATHLETE`. | 403 Forbidden. |
| 1.6.4 | Try `GET /bug-reports/<someone-else's-id>` as `ATHLETE`. | 403 Forbidden. |
| 1.6.5 | `GET /bug-reports/<own-id>` as `ATHLETE`. | 200 with the bug. |

### 1.7 Mobile — Submit from Settings (P0)
| # | Step | Expected |
|---|---|---|
| 1.7.1 | Launch mobile app. Sign in. | Home screen. |
| 1.7.2 | Profile tab → Settings → Support → **Report an issue**. | Report screen opens. |
| 1.7.3 | Submit without title / description. | Alert: title too short / description too short. |
| 1.7.4 | Fill valid title + description. Pick P2 severity. | Form accepts. |
| 1.7.5 | Tap **Attach screenshot**. Grant library permission. Pick an image. | File name shows on the button. |
| 1.7.6 | Tap **Submit report**. | Submitted screen shows bug ID. |
| 1.7.7 | Switch to web `/dashboard/qa/bugs` as triage. | New row visible. Source column: `MANUAL_MOBILE`. Platform column: `MOBILE`. Build version matches the app's `expo-constants` version. Device info contains OS name. |
| 1.7.8 | Deny library permission (step 1.7.5). | Alert: "Allow photo library access…". Submission still possible without screenshot. |

### 1.8 Regression — does anything on existing surfaces break? (P0)
| # | Check |
|---|---|
| 1.8.1 | `/dashboard/ideas` still loads, submits, lists — **ideas flow unaffected**. |
| 1.8.2 | Existing web `/uploads/presign` for other categories (avatar, waiver, gear, rental) still works. |
| 1.8.3 | Mobile Profile → Settings page still opens and all existing rows (notifications, theme, legal, danger zone) still work. The new Support section sits between Legal and Danger. |
| 1.8.4 | API `/health` returns 200 with DB + Redis + S3 + circuit breakers all `ok` or `not_configured`. |
| 1.8.5 | CI workflow runs (`sex-mapping-lockstep`, `test`, `schema-check`, `security-audit`, `build`) still green on a PR branch. |

**P0 pass criteria:** all 1.1 – 1.8 pass.

---

## 2. Mobile Documents Upload

This exercises the real S3 presign → upload → record flow wired on 2026-04-17.

### 2.0 Preconditions
- Mobile app signed in as an `ATHLETE`.
- API running with either S3 creds set or the local upload fallback active.
- Library has one image (< 5 MB) ready.

### 2.1 Happy path per document type (P0)
Repeat for each of the six types listed in `DOCUMENT_TYPES` at `apps/mobile/src/app/profile/documents.tsx`:
`LICENSE_CARD`, `USPA_CARD`, `PASSPORT`, `MEDICAL_CERT`, `INSURANCE`, `OTHER`.

| # | Step | Expected |
|---|---|---|
| 2.1.1 | Profile → My Documents. | Empty state or existing list. |
| 2.1.2 | Tap the add button → pick type (e.g. License Card Photo). | Library permission prompt on first run; photo picker opens. |
| 2.1.3 | Select an image. | Picker closes. Spinner / async work. |
| 2.1.4 | Alert "Uploaded" appears with the type label and "Status: pending verification." | Alert renders. |
| 2.1.5 | New document row appears at top of the list. | Row visible with label, `status: pending` badge, uploaded timestamp. |
| 2.1.6 | Pull to refresh / reopen screen. | Row persists from server. |
| 2.1.7 | Hit `GET /api/jumpers/me/documents` with a bearer token manually. | Response includes the new row with `status: "PENDING"`, `fileUrl: <fileKey>`, `mimeType`, and `fileSize`. |

### 2.2 Edge cases (P0)
| # | Step | Expected |
|---|---|---|
| 2.2.1 | Cancel the photo picker. | Nothing uploads. No alert. Returns cleanly to the list. |
| 2.2.2 | Deny library permission. | Alert: "Permission needed — Allow photo library access to upload a document." |
| 2.2.3 | Try an oversized image (> 25 MB). | Presign rejects with "File type … not allowed / size". Alert: "Upload failed — …". No document row created. |
| 2.2.4 | Airplane mode, try to upload. | Upload fails. Alert: "Upload failed — …". (Mobile offline queue does NOT cover this flow today — acknowledged gap; see human-gated memo.) |
| 2.2.5 | After uploading, tap the trash icon on a document row. Confirm delete. | Row disappears. `DELETE /jumpers/me/documents/:id` returns 200. |
| 2.2.6 | Try to delete another user's document by hitting the API directly. | 404 Not found (the handler scopes by `userId`). |

### 2.3 File actually landed
| # | Step | Expected |
|---|---|---|
| 2.3.1 | If S3 configured: list the `documents/<dropzoneId>/<userId>/…` prefix in the bucket. | File present with the timestamp filename. |
| 2.3.2 | If local fallback: inspect `apps/api/uploads/documents/<dropzoneId>/<userId>/…`. | File present on disk. |
| 2.3.3 | GET the file via `POST /api/uploads/download-url` with the `fileKey`. | Presigned download URL returns; fetching it delivers the original image bytes. |

### 2.4 Regression (P0)
| # | Check |
|---|---|
| 2.4.1 | `GET /jumpers/me/documents` still returns any existing docs created before this change. No shape drift. |
| 2.4.2 | Other mobile profile screens (Edit, License & Skills, Gear, Waivers, Stats, Policies, Settings) still load. |
| 2.4.3 | `POST /uploads/presign` for non-document categories (avatar, waiver, gear, rental, bug-attachment) still works. |
| 2.4.4 | Admin verification flow: whoever can mark a document `VERIFIED` (if that surface exists) can still do so — `status` field not repurposed. |

**P0 pass criteria:** 2.1 on all 6 types + 2.2 + 2.3 + 2.4 pass.

---

## 3. Manifest Print Profile Settings (parked PR #2)

### 3.0 Scope
The dashboard settings surface that lets `DZ_OWNER` / `DZ_MANAGER` configure manifest print profiles — paper size, orientation, fit mode, color mode, column settings, highlight rules — and preview the output before loads go to print. Models live at `prisma/schema.prisma:9052` (`ManifestPrintProfile`, `ManifestPrintColumnSetting`, `ManifestPrintHighlightRule`, `FinalLoadPrintSnapshot`).

### 3.1 Preconditions
- Authed `DZ_MANAGER` session (PR #2 requires this tier).
- One active load with 8+ slots and mixed discipline mix (tandem + AFF + fun) for a realistic print preview.
- Browser with print-preview capability (Chrome or Safari).
- Second browser / incognito session as `ATHLETE` for RBAC regression.

### 3.2 Settings page loads (P0)
| # | Step | Expected |
|---|---|---|
| 3.2.1 | `/dashboard/settings/manifest-print-profiles` (or the actual route). | Page renders, does not 404, does not infinite-redirect. |
| 3.2.2 | Loading a fresh tenant: page shows seeded defaults from `prisma/seed-manifest-print-profiles.ts` (or empty-state prompting to create one). | Expected per tenant-seed policy. |
| 3.2.3 | No console errors, no unhandled promise warnings. | Verify DevTools console. |

### 3.3 Create / edit profile (P0)
| # | Step | Expected |
|---|---|---|
| 3.3.1 | Create a new profile named "QA test — Letter portrait". | Form accepts. |
| 3.3.2 | Choose paper size LETTER. Orientation PORTRAIT. Fit mode FIT_TO_PAGE. Color mode COLOR. | Enum values match `ManifestPaperSize`, `ManifestOrientation`, `ManifestFitMode`, `ManifestColorMode` in schema. |
| 3.3.3 | Save. | Success toast. Profile appears in the list. `id` present. |
| 3.3.4 | Re-open the profile, change orientation to LANDSCAPE. Save. | Changes persist on reload. |
| 3.3.5 | Create a second profile "QA test — A4 landscape B/W". | Saves. |
| 3.3.6 | Delete one of them. | Soft-delete or hard-delete per spec. List updates. |

### 3.4 Column settings (P0)
| # | Step | Expected |
|---|---|---|
| 3.4.1 | Toggle columns on / off from the `ManifestColumnKey` enum (slot, name, discipline, rig, weight, altitude, exit order, notes, etc.). | UI reflects each toggle. |
| 3.4.2 | Reorder columns via drag / up-down controls. | Order persists. |
| 3.4.3 | Set column widths from the `ManifestColumnWidth` enum. | Saves. |
| 3.4.4 | Save and re-load the page. | All column settings persist. |

### 3.5 Highlight rules (P0)
| # | Step | Expected |
|---|---|---|
| 3.5.1 | Add a highlight rule using a `ManifestHighlightRuleKey` value. | Rule saves. |
| 3.5.2 | Add a conflicting rule (same target different color). | UI either blocks the conflict, warns, or documents precedence. |
| 3.5.3 | Delete a highlight rule. | Removed from list. |

### 3.6 Print readiness + snapshot (P0)
| # | Step | Expected |
|---|---|---|
| 3.6.1 | Attach the profile to a live load. | Load prints with the selected profile's columns and highlights. |
| 3.6.2 | Check load print-readiness state transitions through `LoadPrintReadinessState` (DRAFT → READY → … ). | Per spec. |
| 3.6.3 | Freeze a load print (creates a `FinalLoadPrintSnapshot`). | Snapshot row exists. `isFrozen: true`. `pdfS3Key` populated if S3 configured. |
| 3.6.4 | Re-print a frozen load. | Same snapshot is served — not regenerated. Version number stable. |

### 3.7 RBAC + permission regression (P0)
| # | Step | Expected |
|---|---|---|
| 3.7.1 | Load the page as `ATHLETE`. | 403 or redirect. No settings data leaks. |
| 3.7.2 | Load as `MANIFEST_STAFF`. | Per spec — read-only or forbidden. |
| 3.7.3 | Hit the PATCH endpoint as `ATHLETE` directly. | 403. |
| 3.7.4 | Hit the CREATE endpoint as `MANIFEST_STAFF`. | Either 403 or allowed per spec. |

### 3.8 Regression on existing manifest surfaces (P0)
| # | Check |
|---|---|
| 3.8.1 | `/dashboard/manifest` live board still renders. |
| 3.8.2 | Existing `/manifest/*` endpoints unaffected — create load, assign slot, check-in all still work. |
| 3.8.3 | The **parked** exit-order direction fix (PR #3) is **not** inadvertently merged. Verify no direction-related code changes in `apps/api/src/services/exitOrderAlgorithm.ts` since the freeze date. |
| 3.8.4 | CI green on a PR branch including this flow's changes. |

### 3.9 Edge cases (P1)
| # | Step | Expected |
|---|---|---|
| 3.9.1 | A profile with zero visible columns. | UI blocks save or warns. |
| 3.9.2 | A profile in a language other than English (unicode name). | Persists and renders correctly. |
| 3.9.3 | Concurrent edit: two DZ_MANAGERs edit the same profile. | Last-write-wins OR optimistic concurrency warning per spec. |

**P0 pass criteria:** 3.2 – 3.8 pass. P1 findings go to Phase 2 backlog.

---

## 4. Phase 2 — Bug Reporting triage (D6.4)

**Purpose:** Sign off Phase 2 dashboard triage after code ship. This is the **remaining gate** for calling Phase 2 release-ready from a product standpoint (see [SkyLara_Bug_Reporting_Phase2_Release_Note.md](SkyLara_Bug_Reporting_Phase2_Release_Note.md)).

**Preconditions:** Schema applied (`npm run db:push` per [D9 decision](SkyLara_Pending_Human_Decisions_2026-04-17.md) §D9); triage-capable role (`DZ_MANAGER`+ as defined in Phase 2 note).

### 4.1 Comments (P0)
| # | Step | Expected |
|---|---|---|
| 4.1.1 | Create a new comment on a bug (triage role). | Comment appears in thread with correct timestamp and author. |
| 4.1.2 | Post with each visibility level permitted (`INTERNAL`, `CUSTOMER_VISIBLE`, `PRIVATE` per role). | Visibility rules match [Phase2 release note](SkyLara_Bug_Reporting_Phase2_Release_Note.md) §2.2; reporter vs triage behavior correct. |
| 4.1.3 | Soft-delete own comment; triage soft-deletes another user’s comment. | Thread updates; audit expectations per spec. |

### 4.2 Status transitions — legal only (P0)
| # | Step | Expected |
|---|---|---|
| 4.2.1 | Use status picker: only **legal** next states appear for current status. | Matches DAG in release note §2.1. |
| 4.2.2 | Attempt an illegal transition (e.g. API or devtools `POST` status skipping steps). | **HTTP 400**; response includes allowed transitions; UI never relied on illegal path. |
| 4.2.3 | When a 400 would apply, dashboard shows an **inline** message (not silent failure). | User sees why and what is allowed. |

### 4.3 Assignee (P0)
| # | Step | Expected |
|---|---|---|
| 4.3.1 | Open assignee picker / typeahead. | List filters; selection persists. |
| 4.3.2 | Assign, clear assign, re-assign. | `assignedAt` behavior per Phase 2 ship note. |

### 4.4 Timeline + export (P0)
| # | Step | Expected |
|---|---|---|
| 4.4.1 | Open bug detail. | **Status timeline** shows transitions in order with actor/time. |
| 4.4.2 | **Copy for Claude** / `GET /export/markdown`. | Markdown quality: non-`PRIVATE` comments, last **10** status rows, visibility labels readable. |

### 4.5 Regression (P0)
| # | Check |
|---|---|
| 4.5.1 | Phase 1 queue + submit flows still work (§1 smoke). |
| 4.5.2 | URL-backed filters and pagination still behave (shareable link). |

**P0 pass criteria for D6.4:** 4.1 – 4.5 pass. Record failures as bugs; **D6.4 sign-off** = name + date in the log below when P0 clean.

---

## QA session log template

For each flow, record at minimum:

```
Flow: <1 | 2 | 3 | 4>
Tester: <name>
Env: <local / staging / prod>
Build: <git sha>
Started: <ISO>
Ended: <ISO>
P0 pass: <yes / no>
P1 findings: <count + IDs in the bug queue>
Blockers: <list>
Sign-off: <name, date>
```

Record a bug in the Phase 1 Bug Reporting system for every P1+ finding. That closes the loop.

---

## 5. Readiness Calendar — settings + bookings + roster + badges

Covers Migrations 0030 + 0031 shipped 2026-04-18.

### 5.0 Preconditions
- Local DB has `booking_types`, `booking_policies`, `reminder_profiles`, `camps`, `camp_days`, `camp_bookings`, `camp_booking_participants`, `teams` (applied via `db push`).
- DZ_MANAGER-or-above session.
- ATHLETE session for RBAC regression.

### 5.1 Settings hub (P0)
| # | Step | Expected |
|---|---|---|
| 5.1.1 | Navigate to `/dashboard/calendar`. | 5 tiles render: Booking types · Policies · Reminder profiles · Camps · Bookings. |
| 5.1.2 | Click each tile in turn. | Lands on the correct list page with back-link to hub. |

### 5.2 Booking types (P0)
| # | Step | Expected |
|---|---|---|
| 5.2.1 | `/dashboard/calendar/booking-types` → **New**. | Form opens. |
| 5.2.2 | Fill: name `1:1 Coaching`, code `1-1-coaching`, category `COACHING`, ratio `1:1`, session unit `SESSION`. Save. | Redirects to detail page; values persist on reload. |
| 5.2.3 | Create a second booking type with the same code. | 409 "code already exists". |
| 5.2.4 | On detail page toggle **Deactivate** then back to **Activate**. | Pill flips. |

### 5.3 Policies + Reminder profiles (P0)
| # | Step | Expected |
|---|---|---|
| 5.3.1 | `/dashboard/calendar/policies` → **New**. Create "Standard camp policy" with 48 h reschedule cutoff, 72 h refund cutoff, $100 no-show fee. Save. | Cents persist correctly ($100 → 10000 cents on the wire, displayed as $100.00). |
| 5.3.2 | `/dashboard/calendar/reminder-profiles` → **New**. Create "Camp 48/24" with 48 h + 24 h + payment toggles on. Save. | Toggles reflect on list. |

### 5.4 Camp end-to-end (P0)
| # | Step | Expected |
|---|---|---|
| 5.4.1 | `/dashboard/calendar/camps` → **New**. Pick a booking type, dates (2-day range), capacity 10, link the policy + reminder profile from §5.3. Save. | Lands on detail page; camp is in **draft**. |
| 5.4.2 | Overview tab → change subtitle, **Save**. | Pill flips to "Saved" briefly; value persists on reload. |
| 5.4.3 | Schedule tab → Add day inside range. Verify start hour/minute/arrival lead + first load saved. | Row appears. |
| 5.4.4 | Try to add a day **outside** the camp date range. | 400 "Day must fall between…". |
| 5.4.5 | Add a second day for the same date. | 409 "A camp day already exists for that date". |
| 5.4.6 | Click **Publish**. | Header pill turns `published`. Camps list includes the camp under `upcoming` tab. |

### 5.5 Camp bookings + participants + readiness (P0)
| # | Step | Expected |
|---|---|---|
| 5.5.1 | From camp detail **Roster** tab → **Add booking**. | Pre-fills `campId`. |
| 5.5.2 | Select booking type, start/end within camp range, save. | Lands on booking detail. Reference `CB-…` generated. |
| 5.5.3 | Add a participant "Ada Ops". | Row appears with **BLOCKED** badge (unpaid + insufficient tickets + packer undecided). |
| 5.5.4 | Click **Edit** on the row. Flip payment to `PAID`, tickets to `SUFFICIENT`, packer to `SELF_PACK`, arrival confirmed. Save. | Badge becomes **READY**. Stat cards at top update. |
| 5.5.5 | Add a second participant. Don't edit. | Shows **BLOCKED**. |
| 5.5.6 | Edit the second — set ticket `LOW_BALANCE` only. Save. | **WARNING** with reasons "Low jump-ticket balance" + "Arrival not confirmed" + payment + packer. Hover badge shows reasons tooltip. |
| 5.5.7 | Set manual `readinessBlockReason` = "Medical pending". | **BLOCKED** with the manual reason listed. |
| 5.5.8 | Remove a participant. | Row disappears; stats update. |
| 5.5.9 | Sidebar → Booking status → `RESERVED` with a note. | Header status updates. Note appended to notes section with timestamp. |
| 5.5.10 | Confirmation → `CONFIRMED_BY_USER`. | Updates. |
| 5.5.11 | Back to camp Roster tab. | Booking appears with pax count, status, readiness badge. |
| 5.5.12 | `/dashboard/calendar/bookings` tabbed list. | Filter by `upcoming` / `drafts` works. |

### 5.6 RBAC (P0)
| # | Step | Expected |
|---|---|---|
| 5.6.1 | As ATHLETE, POST `/api/camp-bookings` | 403 Forbidden (role check). |
| 5.6.2 | As ATHLETE, GET `/api/camp-bookings` | 400 "Missing dropzone context" OR 200 with own tenant — depending on JWT claims. The write path is the critical gate. |
| 5.6.3 | As DZ_MANAGER, attempt to reference a BookingType from a different DZ (by id) | 400 "BookingType not found for this dropzone". |
| 5.6.4 | As DZ_MANAGER, attempt to reference a Camp from a different DZ | 400 "Camp not found for this dropzone". |

### 5.7 Regression (P0)
| # | Check |
|---|---|
| 5.7.1 | Existing `/dashboard/bookings` (the tandem/AFF booking surface) still loads and is unaffected. |
| 5.7.2 | Existing `/dashboard/boogies` still loads. |
| 5.7.3 | `/api/bookings` (the legacy tandem/AFF endpoint) still responds. |
| 5.7.4 | `/api/boogies` still responds. |
| 5.7.5 | Bug reporting (Phase 1 + Phase 2) still works end-to-end. |
| 5.7.6 | `/dashboard/ideas` still works. |

### 5.8 Readiness computation unit test reference
Rule set at `apps/api/src/routes/campBookings.ts` `computeParticipantReadiness`:
- **Ready** requires all of: coachingFee != UNPAID, ticket != INSUFFICIENT, ticket != MANUAL_REVIEW, ticket != LOW_BALANCE, packer != UNDECIDED, arrival confirmed, no manual block reason.
- **Warning** on any of: coachingFee DEPOSIT_ONLY/PARTIALLY_PAID, ticket LOW_BALANCE/MANUAL_REVIEW, packer UNDECIDED, arrival unconfirmed.
- **Blocked** on any of: manual block reason set, coachingFee UNPAID, ticket INSUFFICIENT.
- Blocked dominates Warning.

**P0 pass criteria:** all 5.1 – 5.7 pass.

### 5.9 UserLookupInput edge cases (P1)
These live inside `/dashboard/calendar/teams/new`, `/teams/:id`, `/camps/new`, `/camps/:id`, `/bookings/new`. Same component; test once per page would be overkill — concentrate on the Teams new form.

| # | Step | Expected |
|---|---|---|
| 5.9.1 | Type 1 character in the lookup field. | No request fires (min 2 chars). |
| 5.9.2 | Type 2+ characters, wait 200 ms. | A single request to `/api/users/search?q=...` fires. Results render. |
| 5.9.3 | Type rapidly (more than 5 chars in under 200 ms). | Only the final query fires — earlier typing is debounced. |
| 5.9.4 | Query that returns zero results. | Dropdown closes / stays empty; no JS error. |
| 5.9.5 | Click a result. | Name pill replaces the input; clear-X button visible. |
| 5.9.6 | Click the clear-X. | Pill reverts to the search input; saved value is null. |
| 5.9.7 | Open the form again after save; edit a team that has a coach/captain. | Initial label renders the saved user's name (initialLabel path). |
| 5.9.8 | Keyboard: Tab into the field, type a query, Tab away. | Dropdown closes on blur. _Limitation: full arrow-key navigation of results is not implemented; log as P2 if QA requires it._ |
| 5.9.9 | Click outside the lookup. | Dropdown closes. |
| 5.9.10 | Submit form while the dropdown is open. | Dropdown closes; form submits normally. |
| 5.9.11 | Unmount the page while a request is in-flight (navigate away quickly). | No console warning about state updates on unmounted component. |

### 5.10 Calendar Home edge cases (P1)
At `/dashboard/calendar/home`. Month edge cases are already unit-tested in `apps/web/src/__tests__/calendarDates.test.ts` (22 tests). The UI-layer items below exercise rendering.

| # | Step | Expected |
|---|---|---|
| 5.10.1 | Open the month view. | 6 rows × 7 columns grid renders. Today's cell is highlighted. |
| 5.10.2 | Navigate to a month with DST transition (e.g. March or November in US timezones). | Consecutive cells remain 1 calendar day apart; no duplicate or skipped day rendered. |
| 5.10.3 | Navigate to a month whose 1st falls on Saturday (e.g. Aug 2026 or a 5-Sunday-April). | First row shows leading days from the previous month at reduced opacity. |
| 5.10.4 | Navigate to a month whose last day is on Sunday. | Final row shows trailing days from the next month at reduced opacity. |
| 5.10.5 | Land on a day with 6+ events (bookings + camps). | Cell shows at most 5 event pills + "+N more" overflow indicator. |
| 5.10.6 | Click a camp pill. | Navigates to `/dashboard/calendar/camps/:id`. |
| 5.10.7 | Click a booking pill. | Navigates to `/dashboard/calendar/bookings/:id`. |
| 5.10.8 | Week view: navigate to a week that spans two months. | Days from both months render correctly; weekday headers are correct. |
| 5.10.9 | Agenda view: range has zero events. | Empty-state message renders. |
| 5.10.10 | Agenda view: multiple events on the same day. | Grouped under a single date heading, sorted by start time. |
| 5.10.11 | Timezone: user's system is not UTC. | Day boundaries respect the user's local timezone; `dayKey` never produces a different day than the cell label. |
| 5.10.12 | **Dense-day performance**: seed a day with 30+ events. | Cell renders within 1 s; overflow text shows the correct count. |
| 5.10.13 | Prev / Next / Today navigation in each of the 3 views. | Anchor date changes as expected; data refetches. |
| 5.10.14 | Open view switcher on mobile width. | Buttons stack or truncate gracefully; views still switch. |

### 5.11 Reminder preview regression (P1)
API endpoint `GET /api/camp-bookings/:id/reminder-preview`. Covered by 13 unit tests at `apps/api/src/__tests__/campBookingReminderService.test.ts`; the checklist below exercises real data paths.

| # | Step | Expected |
|---|---|---|
| 5.11.1 | Booking with no reminder profile linked (via camp or booking type). | Endpoint returns `{ profileId: null, profileActive: false, schedule: [] }`. |
| 5.11.2 | Booking with an **inactive** reminder profile. | `profileActive: false`, `schedule: []`. |
| 5.11.3 | Booking with all-flags-on profile + outstanding balance + capacity available + start 200h away. | `schedule.length === 5`. Order: open-slot → payment → 48h → 24h → day-of. |
| 5.11.4 | Same profile, start 24h away. | 48h reminder omitted (past-due). Day-of reminder present. |
| 5.11.5 | Reminder profile set on the **camp**, camp linked to booking. | Precedence: camp profile wins. |
| 5.11.6 | Reminder profile set only on the **booking type default** (no camp profile). | Falls back to bookingType.defaultReminderProfileId. |
| 5.11.7 | Both camp and bookingType have profiles. | Camp wins. |
| 5.11.8 | **No writes** happen when calling this endpoint. | No new `NotificationDelivery` / `BullMQ` / `AuditLog` rows. Verify via DB spot check after calling. |

**Sign-off notes:** §5.9 – §5.11 are **P1**. They don't block initial release but should be cleared before the reminder-dispatch slice ships, because dispatch wire-up will lean on the exact behaviour specified here.
