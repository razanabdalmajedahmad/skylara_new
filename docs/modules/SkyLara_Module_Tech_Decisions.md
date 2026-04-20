# SkyLara Module Tech Decisions

**Status:** **v1.0 LOCKED** (Phase 1 — 2026-04-12). Aligned with **`SkyLara_Final_Architecture_Decision_Document.md` v1.0**. Future module splits tracked in V2 column only.

**Legend:** **FE** = frontend; **BE** = backend; **SM** = state management.

**AI addendum (2026-04-12):** Implemented vs planned AI infrastructure is defined in **`SkyLara_AI_Infrastructure_V1_V2_Plan.md`** (V1 monolith; V2 selective extraction). **Do not** assume Redis-backed LLM cache or token budgets exist until shipped — see audit doc for code evidence.

---

## Cross-cutting defaults

| Topic | V1 decision |
|-------|-------------|
| API style | REST JSON, `{ success, data }` envelope (mobile unwraps in axios interceptor) |
| Auth | JWT + refresh; RBAC claims; `tenantScope` on tenant routes |
| FE web | Next.js 14 App Router, TanStack Query, RHF + Zod |
| FE mobile | Expo Router, TanStack Query, Zustand for selected domains |
| BE | Fastify route modules + service classes + Prisma |
| Realtime | WebSocket plugin + optional Redis for scale |
| Feature delivery | DB `featureFlag` per DZ / platform |

---

## Module table

| Module | Purpose / users | FE (web) | FE (mobile) | BE / service | SM (web) | SM (mobile) | Storage | Security notes | V1 scope | V2 scope |
|--------|------------------|----------|-------------|--------------|----------|-------------|---------|----------------|----------|----------|
| **Auth** | Login, session, MFA, WebAuthn | Auth pages | `(auth)/*` | `auth`, `authAdvanced` | Context/hooks | `stores/auth` + SecureStore | JWT refresh tokens secure | Rate limit, lockout policy | Full paths exist | SSO federation expansion |
| **Onboarding** | DZ/athlete/coach/instructor signup | `onboarding/*` | `onboarding/*` | `onboarding`, `partnerOnboarding`, centers | Local form state | `stores/onboarding` | Prisma applications | PII minimization | Flows present | Deeper verification |
| **Profile** | Athlete/staff profile | `dashboard/profile`, `app/profile`, `account/*` | `profile/*` | `identity` | Query cache | Zustand/hooks | Prisma | Tenant isolation | Core | Rich media |
| **Dropzone** | DZ directory, discovery | `(public)`, dashboard | `discover/*` | `identity`, `publicPortal` | Query | `useDiscoverDz` | Prisma | Public vs private fields | Core | Geo search tier |
| **Manifest / operations** | Loads, slots, FSM | `dashboard/manifest/*`, `operator` | `manifest/*`, `ops/*` | `manifest`, `manifestAgent`, `loadFsm` | Hooks | `stores/manifest` | Prisma + realtime | **Safety gates server-side** | Core | Sharded read models |
| **Events** | Boogies, calendars | `dashboard/boogies/*` | (align) | `boogies` | Query | TBD parity | Prisma | Ticketing linkage | Present | Scale ticketing |
| **Experts / coaching** | Coach matching, sessions | Dashboard coaching | `coach/*` | `coaching`, `instructors` | Query | `stores/coach` | Prisma | Qualification data | Present | Marketplace |
| **Jobs** | Careers | `dashboard/careers`, `(public)/jobs` | `careers/*` | `careers` | Query | Hooks | Prisma | Application PII | Present | ATS integrations |
| **Learning** | Courses, subs | `dashboard/courses`, `learning` | `learn/*` | `learning` | Query | Hooks | Prisma | Entitlements | Partial UI fallbacks | LMS depth |
| **Shop** | Commerce | Dashboard shop surfaces | TBD parity | `shop` | Query | — | Prisma | Payment linkage | Routes exist | Full POS |
| **Gear / rig maintenance** | Gear, inspections | `dashboard/gear/*` | `rig/*`, `profile/gear*` | `gear`, `rig-maintenance`, engines | Query | `useGear` | Prisma | **Grounding rules** | Present | IoT / telemetry |
| **Logbook** | Jump log | `dashboard/logbook`, `app/logbook` | `logbook/*` | `logbook` | Query | `useLogbook` | Prisma | Data integrity | **Mock fallbacks on web** — fix | Federation |
| **Weather** | DZ weather | `dashboard/weather`, `(public)/weather` | `weather/*`, tabs | `weather`, engines | Query | `useWeather` | Cache + APIs | API key protection | Present | More providers |
| **Notifications** | Email/SMS/push | Centers in dashboard | `notifications/*` | `notifications*`, services | Query | `stores/notifications` | Prisma + providers | Opt-in, rate limits | Present | Template versioning |
| **Payments** | Wallet, tickets, Stripe | `dashboard/payments`, `wallet` | `payments/*` | `payments*`, `paymentService` | Query | `useWallet` | Prisma + Stripe IDs | **PCI — see PCI doc** | Core | Connect scale |
| **Search / discovery** | Find DZs, jobs, stays | Public pages | `discover/*` | Various | — | — | **V1:** MySQL + Prisma + indexes; **V2:** search tier | Public data only; no PII in public indexes | **V1 locked:** DB-only queries | OpenSearch / managed search |
| **Accommodation** | Stays, rentals | `dashboard/rentals/*` | `stays/*` | `rentals` | Query | Hooks | Prisma | Partner sync | Present | Channel manager |
| **Reporting** | BI, exports | `dashboard/reports`, `analytics` | `manager/reports` | `reports`, `reportBuilder` | Query | — | Prisma aggregates | RBAC | Present | Warehouse |
| **AI assistants** | Ops AI | `dashboard/ai/*`, PortalAssistant (`useAssistant`) | **Parity not evidenced** in mobile assistant routes (audit 2026-04-12) | `assistantAdvanced`, `predictionEngine` | Local | — | Prisma assistant tables + query logs | **No gate bypass**; LLM **informational** for ops | **Implemented (web):** Claude + fallback + KB; **Planned:** provider wrapper, Redis cache, mobile parity | **V2:** optional extracted worker / sandboxed tools |
| **Public web portal** | SEO, marketing site | `dashboard/website/*`, `(public)` | N/A | `publicPortal` | Query | — | CMS-like | Publishing audit | Present | CDN |
| **Demo data** | Scenarios, import/export | `dashboard/admin/data-management/*` | — | `dataManagement`, `demoDataService` | — | — | Prisma | Admin-only | Present | Sandboxed prod |
| **Admin / ops** | Platform command | `dashboard/platform/*`, `admin` | `manager/*`, `ops/*` | `platform*`, `admin` | Query | — | Prisma | **Strong RBAC + audit** | Present | Split admin service |

---

## State management structure

| Client | Pattern |
|--------|---------|
| Web | TanStack Query server cache; component state; avoid global store unless needed |
| Mobile | TanStack Query + Zustand for auth, manifest, coach, onboarding, notifications, dropzone |

---

## Gaps flagged in Phase 0

- Web **logbook, courses, bookings, end-of-day, roles** — mock/fallback patterns need classification.
- **AI assistant** — explicit mock response path in dev.
- **Ideas** — “coming soon” for comments.

These are **not** delete candidates; they are **fix / complete / document** candidates.
