# SkyLara Demo Readiness Checklist

**Version**: RC-1
**Date**: 2026-04-14
**Signoff required by**: Platform Lead, QA Lead, Product Lead

---

## Pre-Demo Environment Setup

- [x] MySQL database running and accessible
- [x] `.env` configured with `DATABASE_URL`, `JWT_SECRET`
- [x] `npx prisma db push` succeeds (this project uses db push, not migrations)
- [x] `npx prisma generate` succeeds
- [x] `npx prisma db seed` completes without errors
- [x] API server starts on port 3001 (`npm run dev` from apps/api)
- [x] Web dashboard starts on port 3000 (`npm run dev` from apps/web)
- [x] `curl http://localhost:3001/health` returns 200
- [ ] Mobile app builds and launches (Expo) — optional for RC-1

---

## Authentication Flows

- [ ] Register new account with email/password
- [x] Login with `admin@skylara.dev` / `skylara2026`
- [x] Login with each demo role (manifest, safety, rigger, pilot1, tandem1, athlete1, coach1, front)
- [ ] Password reset flow (forgot > email > reset)
- [ ] Session list shows active sessions
- [ ] Session revoke works
- [x] MFA setup returns TOTP secret and QR URI (verified — 200 OK)
- [ ] MFA verify accepts valid TOTP token (requires real TOTP app)
- [ ] Logout clears session
- [ ] Protected routes redirect to login when unauthenticated
- [ ] Invalid token returns 401

---

## Dashboard Core Flows

### Home / Overview
- [ ] Dashboard home loads with real data (loads, weather, staff, alerts)
- [ ] Weather widget shows current conditions
- [ ] Activity feed shows recent events
- [ ] Quick action buttons navigate correctly

### Manifest Operations
- [ ] Manifest board shows loads in all statuses
- [ ] Create new load (select aircraft, jump type)
- [ ] Add jumper to load slot
- [ ] Compliance gates fire on slot add (license, currency, waiver, gear check)
- [ ] Load transitions: OPEN > FILLING > LOCKED > BOARDING > IN_FLIGHT > LANDED
- [ ] Waitlist functions (add, remove, notify)
- [ ] Load history shows completed loads

### Safety Chain
- [ ] Block a flyer (risk assessment created with audit)
- [ ] Unblock a flyer (superseding assessment created)
- [ ] Incident report creation
- [ ] Safety dashboard shows alerts and compliance status

### Booking / Payments
- [ ] Create a booking (select type, date, jumpers)
- [ ] Confirm booking with wallet payment
- [ ] Cancel booking with refund
- [ ] Wallet top-up
- [ ] Transaction history shows all movements
- [ ] Gift card issue and redemption
- [ ] Jump ticket purchase and use

### Aircraft
- [ ] Aircraft list shows fleet
- [ ] Aircraft detail: airworthiness status, hobbs hours
- [ ] CG calculator works
- [ ] Pilot confirmation flow
- [ ] Maintenance scheduling

### Waivers
- [ ] Waiver template list
- [ ] Waiver builder (create/edit template)
- [ ] Waiver signing flow
- [ ] Signed waiver detail with signature and audit trail
- [ ] Kiosk mode for walk-in signing

### Gear / Rig Maintenance
- [ ] Gear registry shows equipment
- [ ] Gear check submission (PASS/FAIL/CONDITIONAL)
- [ ] Rig grounding rule enforcement
- [ ] Maintenance schedule view
- [ ] Reserve repack tracking

### Learning
- [ ] Course catalog loads
- [ ] Course enrollment
- [ ] Lesson progress tracking
- [ ] Quiz attempt and scoring
- [ ] Certificate issuance

### Chat
- [ ] Channel list loads
- [ ] Send and receive messages
- [ ] Real-time message delivery (WebSocket)

### Notifications
- [ ] Notification list loads
- [ ] Multi-channel delivery (email, push, SMS)
- [ ] Campaign creation and targeting
- [ ] Preference management

### Careers
- [ ] Job listing shows open positions
- [ ] Application submission
- [ ] Interview pipeline view
- [ ] Interview feedback submission

### Ideas / Feedback
- [ ] Submit new idea (any authenticated user)
- [ ] Submit bug report (any authenticated user)
- [ ] List ideas with filtering
- [ ] Admin review and status update
- [ ] Stats dashboard (admin only)

### Reports / Admin
- [ ] Revenue report loads
- [ ] Operations report loads
- [ ] Compliance report loads
- [ ] Settings page loads and saves
- [ ] Role management page works
- [ ] Audit log viewer shows entries

---

## Mobile App Flows

- [ ] Login screen loads
- [ ] Login with demo credentials
- [ ] Home tab: loads, wallet, weather, quick actions
- [ ] Weather tab: current conditions
- [ ] Bookings tab: list with filtering
- [ ] Profile tab: user data, settings
- [ ] Discover: search dropzones
- [ ] Logbook: jump history
- [ ] Payments: wallet balance, transactions
- [ ] Chat: channel list, send message
- [ ] Notifications: list view

---

## API Health Checks (Verified 2026-04-14)

- [x] `GET /health` returns 200 (note: `/health` not `/api/health`)
- [x] `POST /api/auth/login` with valid credentials returns tokens
- [x] `GET /api/loads` returns loads
- [x] `GET /api/aircraft` returns 3 aircraft (N182SH, N208SH, N750XL)
- [x] `GET /api/incidents` returns 5 incidents
- [x] `GET /api/bookings` returns 3 bookings
- [x] `GET /api/gear` returns 35 gear items
- [x] `GET /api/wallet` returns balance
- [x] `POST /api/ideas` creates idea with feedbackType
- [x] `GET /api/ideas` lists all ideas with feedbackType field
- [x] `GET /api/ideas/stats` returns counts by status, category, type, priority (admin)

---

## Cross-Cutting Concerns

- [ ] No 500 errors on any core flow
- [ ] No browser console errors on dashboard pages
- [ ] Responsive: dashboard works on 375px width (phone)
- [ ] Dark mode: all pages render correctly
- [ ] Role-based nav: admin sees full menu, jumper sees limited menu
- [ ] Audit trail: sensitive actions create audit log entries
- [ ] No raw UUIDs visible in user-facing screens
- [ ] No hardcoded test data visible to end users
- [ ] WebSocket connection established and stable

---

## Known Limitations (Acceptable for Demo)

| Item | Status | Notes |
|------|--------|-------|
| MFA challenge during login | 501 stub | MFA setup/verify works; login doesn't enforce MFA |
| Google OAuth | Partial | Use email/password for demo |
| Stripe real payments | Dev mode | Wallet-based payments work; no live Stripe |
| Chat unread count | Returns 0 | Messages work, count is cosmetic |
| Mobile stays/venues screens | Placeholder | Avoid in demo tour |
| Help center | Hardcoded content | Acceptable |

---

## Signoff

| Role | Name | Date | Status |
|------|------|------|--------|
| Platform Lead | | | [ ] APPROVED / [ ] BLOCKED |
| QA Lead | | | [ ] APPROVED / [ ] BLOCKED |
| Product Lead | | | [ ] APPROVED / [ ] BLOCKED |

**Blocking issues found during signoff:**
(list here)

**Release decision:**
[ ] GO — proceed with demo
[ ] NO-GO — fix blockers and re-run checklist
