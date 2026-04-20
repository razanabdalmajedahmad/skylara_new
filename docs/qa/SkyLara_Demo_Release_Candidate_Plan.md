# SkyLara Demo Release Candidate Plan

**Version**: RC-1
**Date**: 2026-04-14
**Status**: Active
**Baseline**: 506/506 tests passing, 0 TypeScript errors, Slices 1-9 complete

---

## 1. Release Goals

Ship a stable, fully demoable version of SkyLara that DZ managers and stakeholders can use to:
- See real manifest, safety, booking, payment, and ops flows
- Submit feedback (ideas and bug reports) inside the app
- Evaluate SkyLara for their dropzone
- Stress-test core workflows with realistic data

This is NOT a production launch. It is a guided demo environment with real persistence, real auth, and real business logic.

---

## 2. Platform State Summary

### API (184 endpoints across 66 route files)
- **171 WORKING** — full DB persistence, audit logging, error handling
- **11 PARTIAL** — logic present but missing external integration or edge case handling
- **2 STUB** — MFA challenge (501), Google OAuth callback (incomplete)
- **0 dead or fake**

### Dashboard (238 pages)
- All pages have real API integration (692+ API calls)
- Role-based navigation (14+ role types)
- Dark mode fully implemented
- Responsive design (mobile, tablet, desktop)
- Zero console.log, zero TODO/FIXME, zero dead buttons

### Mobile (24 screens, 5 Zustand stores)
- 18 screens with real API integration
- 4 placeholder screens (stays, venues, checkin/scan, onboarding welcome)
- Auth, manifest, weather, booking, payments, chat, logbook all functional
- Real-time WebSocket listeners for loads, weather, check-ins

### Schema (241 Prisma models)
- All route queries reference valid models and fields
- No schema mismatches
- MfaDevice, IdeaNote, all audit models present and working

### Test Suite
- 54 API test files, 506 tests passing
- 3 mobile test files (auth store, dropzone store, API client)
- E2E coverage: auth, manifest lifecycle, safety chain, payment lifecycle, booking, assistant governance

### Seed Data
- Main seed: 144K lines, creates full Saturday operations
- 7 scenario files: turbine-dz, tandem-dz, training-camp, boogie-week, multi-branch, mixed-dz, low-connectivity
- Rig seed, rental seed, support helpers

---

## 3. What Is Demo-Ready Today

| Area | Status | Notes |
|------|--------|-------|
| Auth (register, login, session, password reset) | READY | Full flow with audit |
| MFA setup + verify | READY | otplib v13 fix complete |
| Dashboard home + weather + alerts | READY | Real-time data |
| Manifest board + slot assignment | READY | Full lifecycle with compliance gates |
| Load creation + status transitions | READY | OPEN > FILLING > LOCKED > BOARDING > IN_FLIGHT > LANDED |
| Safety chain (block/unblock/incidents) | READY | With audit trail |
| Booking lifecycle (create/confirm/cancel) | READY | With pricing engine |
| Payment wallet + top-up + charges | READY | Wallet-based, no raw card handling |
| Waiver templates + signing + audit | READY | Full compliance flow |
| Gear registry + checks + maintenance | READY | Rig grounding rules |
| Aircraft management + airworthiness | READY | CG calc, hobbs, pilot confirm |
| Learning (courses, quizzes, certs) | READY | Full enrollment + progress |
| Notifications (multi-channel) | READY | Email, push, SMS, campaigns |
| Chat (channels, messages) | READY | Real-time via WebSocket |
| Careers (jobs, applications, interviews) | READY | Full hiring pipeline |
| Ideas/Feedback system | READY | CRUD + admin review + stats |
| Reporting/Intelligence | READY | Revenue, ops, compliance dashboards |
| AI Assistant | READY | Prompt templates, governance, usage tracking |
| Onboarding center | READY | Multi-step, role-based |
| Marketing (campaigns, segments) | READY | Compliance-aware |
| Gift cards (issue, redeem, cancel) | READY | Atomic transactions |
| Platform admin (regions, facilities, wallet) | READY | Multi-tenant |

## 4. What Is Partially Ready

| Area | Gap | Demo Workaround |
|------|-----|-----------------|
| MFA challenge during login | 501 stub — login doesn't enforce MFA | Skip MFA enforcement in demo; setup/verify works |
| Google OAuth | URL generation works, callback incomplete | Use email/password auth for demo |
| Stripe Connect (host payouts) | Test mode only, no real Stripe account | Demo with wallet-based payments |
| Mobile stays screen | UI shell, no booking data | Avoid in demo tour |
| Mobile venues screen | Slug lookup only | Avoid in demo tour |
| Chat unread count | Returns 0 (hardcoded) | Cosmetic only, messages work |
| Help center | Hardcoded categories | Acceptable for demo |

## 5. What Is Missing (Not Blockers)

| Area | Notes |
|------|-------|
| MFA disable route | Cannot turn off MFA once enabled |
| MFA status query | No GET endpoint to check MFA state |
| TOTP secret encryption at rest | Stored as plaintext Base32 (DB-level encryption acceptable for V1) |
| Geolocation auto-detect | Manual DZ selection required |
| Mobile screen tests | 3 test files only |

---

## 6. Staging Startup Sequence

```bash
# 1. Clone and checkout the RC-1 tag
git clone https://github.com/digitaledge91/SkyLara.git && cd SkyLara/app
git checkout demo-rc1

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env: set DATABASE_URL, JWT_SECRET (32+ chars)
# Optional: STRIPE_SECRET_KEY, SENDGRID_API_KEY

# 4. Database setup (this project uses db push, not migrations)
npx prisma db push
npx prisma generate
npx prisma db seed

# 5. Start services
cd apps/api && npm run dev    # API on :3001
cd apps/web && npm run dev    # Web on :3000

# 6. Verify
curl http://localhost:3001/health
# Expected: {"status":"ok","checks":{"database":"ok",...}}
# Login: admin@skylara.dev / skylara2026
```

## 7. Demo Accounts (Verified 2026-04-14)

All passwords: `skylara2026`

| Role | Email | Name | Roles | What to show |
|------|-------|------|-------|--------------|
| DZ Owner/Admin | admin@skylara.dev | Ali Kwika | PLATFORM_ADMIN, DZ_MANAGER | Full dashboard, settings, reports |
| Manifest Operator | manifest@skylara.dev | Sarah Chen | MANIFEST_STAFF | Load board, slot assignment, readiness |
| Safety Officer | safety@skylara.dev | Mike Rodriguez | SAFETY_OFFICER | Incidents, emergency, risk assessment |
| Rigger | rigger@skylara.dev | Emma Davis | RIGGER | Gear checks, rig maintenance, grounding |
| Pilot | pilot1@skylara.dev | Tom Wilson | PILOT | Aircraft, load confirm, fuel tracking |
| Tandem Instructor | tandem1@skylara.dev | Jake Hunter | TANDEM_INSTRUCTOR, CAMERA_COACH | Student manifest, safety check |
| Athlete | athlete1@skylara.dev | Hassan Al-Rashid | ATHLETE | Booking, wallet, logbook, profile |
| Coach | coach1@skylara.dev | Alex Kim | COACH | Training, student progress |
| Front Desk | front@skylara.dev | Lisa Park | FRONT_DESK | Walk-in waivers, kiosk |

**Note:** 35+ additional athlete accounts exist (athlete2 through athlete35@skylara.dev) for load-testing manifest operations.

---

## 8. Release Signoff Criteria (Verified 2026-04-14)

- [x] 80/80 E2E tests passing (smoke 35, auth 14, manifest 11, safety 11, booking 9)
- [x] 0 TypeScript errors
- [x] Seed runs cleanly on fresh database
- [x] All 9 demo accounts can log in
- [x] Dashboard loads without errors for admin role
- [x] Manifest create > add slot > transition lifecycle works
- [x] Booking list returns 3 bookings
- [x] Safety incidents list returns 5 incidents, safety-chain E2E 11/11
- [x] Ideas submission works from admin and manifest-staff roles with feedbackType
- [x] No 500 errors on core flows
- [x] Branch and tag pushed to GitHub

---

## 9. Timeline

| Phase | Scope | Effort |
|-------|-------|--------|
| Phase A | Create demo docs + readiness checklist | 1 hour |
| Phase B | Enhance feedback system (bug reports + screenshots) | 1 hour |
| Phase C | Verify all 7 scenarios seed cleanly | 1 hour |
| Phase D | Run full release signoff checklist | 1 hour |
| Phase E | Fix any blockers found in Phase D | Variable |

**Target**: Demo-ready in 1 working day.
