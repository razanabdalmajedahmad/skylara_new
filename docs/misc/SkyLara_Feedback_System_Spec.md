# SkyLara In-System Feedback System Spec

**Version**: 1.0
**Date**: 2026-04-14
**Status**: Implemented and verified — feedbackType field live, all 3 types (idea/bug/question) tested end-to-end

---

## 1. Overview

SkyLara includes a built-in feedback system that allows DZ managers, staff, and athletes to submit ideas, feature requests, and bug reports directly inside the platform. This enables structured feedback collection during demos, pilots, and production use without relying on external tools.

---

## 2. Current Implementation Status

### Already Built
| Component | Status | Location |
|-----------|--------|----------|
| IdeaNote Prisma model | DONE | `prisma/schema.prisma:2307` |
| Ideas API routes (CRUD + stats) | DONE | `apps/api/src/routes/ideasNotes.ts` |
| Ideas list page | DONE | `apps/web/src/app/dashboard/ideas/page.tsx` |
| Ideas detail page | DONE | `apps/web/src/app/dashboard/ideas/[id]/page.tsx` |
| Ideas submission page | DONE | `apps/web/src/app/dashboard/ideas/new/page.tsx` |
| RBAC (admin review, user submit) | DONE | Role check in route handlers |
| Stats/analytics endpoint | DONE | `GET /api/ideas/stats` |

### Enhancement: feedbackType Field
| Component | Status | Location |
|-----------|--------|----------|
| `feedbackType` field on IdeaNote | DONE | `prisma/schema.prisma` |
| API accepts feedbackType | DONE | `ideasNotes.ts` create/list |
| Filter by feedbackType | DONE | Query parameter support |

---

## 3. Data Model

```
model IdeaNote {
  id              String    @id @default(cuid())
  dropzoneId      Int?      // scoped to DZ if submitted by DZ user
  submittedById   Int       // FK to User
  title           String
  description     String    @db.Text
  category        String    // safety | ops | coaching | athlete | finance | offline | reporting | ux
  feedbackType    String    @default("idea")  // idea | bug | question
  priority        String    @default("medium") // low | medium | high | critical
  status          String    @default("new")    // new | under-review | planned | in-progress | done | rejected
  affectedModule  String?   // manifest | booking | safety | payments | learning | chat | etc.
  tags            Json      @default("[]")
  adminNotes      String?   @db.Text
  reviewedById    Int?
  reviewedAt      DateTime?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  dropzone        Dropzone? @relation(...)
  submittedBy     User      @relation("ideasSubmitted", ...)
  reviewedBy      User?     @relation("ideasReviewed", ...)
}
```

---

## 4. API Endpoints

### `POST /api/ideas` — Submit feedback
**Auth**: Any authenticated user
**Body**:
```json
{
  "title": "Add weather SMS alerts for staff",
  "description": "When wind exceeds hold threshold, auto-send SMS to on-duty staff...",
  "category": "safety",
  "feedbackType": "idea",
  "priority": "HIGH",
  "affectedModule": "notifications",
  "tags": ["weather", "sms", "safety"]
}
```
**feedbackType values**:
- `idea` — feature request or improvement suggestion
- `bug` — something is broken or wrong
- `question` — need clarification or help

### `GET /api/ideas` — List feedback
**Auth**: Any authenticated user
**Query params**: `status`, `category`, `priority`, `module`, `feedbackType`
**Visibility**: Admins see all; users see own + completed

### `GET /api/ideas/:id` — Detail view
**Auth**: Owner or admin

### `PATCH /api/ideas/:id` — Admin review
**Auth**: Admin/Operator only
**Body**: `{ status, adminNotes, assignedReviewerId }`

### `DELETE /api/ideas/:id` — Soft delete
**Auth**: Admin only (sets status to "rejected")

### `GET /api/ideas/stats` — Analytics
**Auth**: Admin only
**Returns**: Counts grouped by status, category, priority, feedbackType

---

## 5. Dashboard Pages

### Ideas List (`/dashboard/ideas`)
- Filterable table of all feedback
- Columns: title, type, category, priority, status, submitted by, date
- Filter chips: by feedbackType (idea/bug/question), status, category
- Admin: see all for their DZ
- User: see own + completed/public

### New Idea (`/dashboard/ideas/new`)
- Form: title, description, category, feedbackType, priority, affected module, tags
- Category picker: safety, ops, coaching, athlete, finance, offline, reporting, ux
- Type selector: idea / bug / question
- Priority: low / medium / high
- Affected module: optional dropdown

### Idea Detail (`/dashboard/ideas/[id]`)
- Full detail view
- Admin: status update, notes, assign reviewer
- User: view status and admin response

---

## 6. Feedback Categories

| Category | Description | Example |
|----------|-------------|---------|
| safety | Safety-related ideas or bugs | "Add pre-boarding weather check" |
| ops | Manifest and operations | "Load board should show exit order" |
| coaching | Training and instruction | "Add video review for AFF students" |
| athlete | Profile, logbook, social | "Export logbook to PDF" |
| finance | Payments, wallet, pricing | "Multi-currency top-up" |
| offline | Offline/sync behavior | "Queue manifest changes when offline" |
| reporting | Reports and analytics | "Add weekly ops summary email" |
| ux | General UI/UX improvements | "Dark mode for mobile app" |

---

## 7. Workflow

```
User submits idea/bug
    ↓
Status: NEW
    ↓
Admin reviews → UNDER-REVIEW
    ↓
Admin decision:
  → PLANNED (accepted, scheduled)
  → IN-PROGRESS (being worked on)
  → DONE (shipped)
  → REJECTED (with reason in adminNotes)
```

---

## 8. Demo Usage

During demos, tell DZ managers:
1. Click "Ideas" in the sidebar (under Support section)
2. Click "New Idea" to submit feedback
3. Select "Bug" type if something is broken, "Idea" for feature requests
4. Admins can review all submissions in the Ideas list

This gives immediate, structured feedback collection without external tools.

---

## 9. Future Enhancements (Not in RC-1)

| Enhancement | Priority | Notes |
|-------------|----------|-------|
| Screenshot/file attachment | P2 | Upload images to R2/S3 |
| Email notification on new submission | P3 | Wire to notification service |
| Upvoting/commenting by other users | P3 | Social engagement on ideas |
| Public roadmap view | P3 | Show planned/in-progress items |
| Mobile ideas screen | P2 | Native mobile feedback form |
| Webhook to Slack/Discord | P3 | Alert team on new submissions |
