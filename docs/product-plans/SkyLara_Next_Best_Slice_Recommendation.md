# SkyLara — Next Best Slice Recommendation

**Date:** 2026-04-14
**Based on:** Architecture Deep Audit, Action Plan, DevOps Recommendations, AI Gap Review, Compiled Gap Spec
**Decision:** Audit-only — no implementation yet

---

## 1. Current Completed Baseline

All P0 and NOW items from the Architecture Action Plan are **DONE**:

| Action Plan Item | Status | Evidence |
|-----------------|--------|----------|
| NOW-1: Sentry + Structured Logging | DONE | `plugins/sentry.ts`, `mobile/src/lib/sentry.ts`, `web/src/lib/logger.ts`, 8 console.warn fixes |
| NOW-2: Redis Caching + Sessions | DONE | `plugins/redis.ts`, ioredis integration, health endpoint Redis ping |
| NOW-3: BullMQ Job Queue | DONE | `services/jobQueue.ts`, 5 workers, dual-mode dispatch, worker process |
| NOW-4: Critical-Path Testing | DONE | 54 test files, 456 tests (API: 384, Mobile: 30, Web: 42) |
| NOW-5: Audit Trail Completion | DONE | 179 audit.log() calls across 30 route files, SHA-256 chained checksums |
| P0 QA Remediation | DONE | 0 console.log in handlers, 0 MOCK_ data, 0 hardcoded dropzoneId |
| Notification Provider Hardening | DONE | E.164 validation, HTML escaping, token deactivation, failure tracking |

**Current platform stats:**
- 62 registered route modules, ~727 endpoints
- 33 service files, 9 plugins
- 240 Prisma models, 112 enums, 493 indexes
- 53 web dashboard page groups, 95 mobile screens
- All integrations real (Stripe, SendGrid, Twilio, Expo Push, Web Push, Claude API, S3, OAuth, WebAuthn)

---

## 2. Top Remaining Roadmap Gaps

### Tier 1 — P1 (Post-Launch, High Impact)

| Gap | Source Doc | Effort | Impact | Risk |
|-----|-----------|--------|--------|------|
| **OpenAPI/Swagger Documentation** | Architecture Recommendations R6 | 2-3 days | HIGH | LOW |
| **Security Hardening** (CSP, request ID, impersonation timeout) | Architecture Recommendations R8 | 3-5 days | HIGH | MEDIUM |
| **Soft Delete Coverage** (3 of 240 models) | Architecture Recommendations R7 | 2-3 days | MEDIUM | MEDIUM |

### Tier 2 — P2 (Sprint 2)

| Gap | Source Doc | Effort | Impact | Risk |
|-----|-----------|--------|--------|------|
| E2E Test Suite (Playwright/Detox) | Action Plan NEXT-4 | 5-7 days | MEDIUM | LOW |
| AI Cost Tracking | AI Gap Review Gap 2 | 2-3 days | MEDIUM | LOW |
| Web Design System Parity | Architecture Recommendations R9 | 5-7 days | MEDIUM | LOW |
| Conversation Memory Management | AI Gap Review Gap 7 | 2-3 days | MEDIUM | LOW |

### Tier 3 — Deferred (V2 / Scale Phase)

| Gap | Source Doc | Trigger |
|-----|-----------|---------|
| Database Read Replicas | DevOps D5 | p95 latency > 200ms |
| Search Service (Elasticsearch) | Architecture Recommendations R12 | LIKE queries become slow |
| Multi-Region Deployment | DevOps P2 | Significant non-primary user base |
| CDN Pipeline | DevOps D6 | Global media-heavy usage |
| Advanced AI Agents | AI Master Spec Phase 2-4 | AI cost tracking proves ROI |

---

## 3. Recommended Next Single Slice: OpenAPI/Swagger Documentation

### Why This Slice Wins

1. **Zero behavioral change, zero risk.** Purely additive. No schema changes, no route contract changes, no runtime behavior changes. The safest possible next step.

2. **Highest developer productivity multiplier.** 727 endpoints with zero API documentation is the single largest developer friction point. Every frontend bug trace, every mobile integration question, every future third-party integration starts with "what does this endpoint accept and return?" Today, the answer requires reading source code.

3. **Validates existing API contracts.** Generating OpenAPI from Zod schemas will expose any inconsistencies, missing validations, or undocumented response shapes. This is a free correctness audit.

4. **Enables client SDK generation.** OpenAPI spec enables `openapi-typescript` or `orval` to generate typed API clients for web and mobile, eliminating an entire class of integration bugs.

5. **Leverages existing Zod infrastructure.** The codebase already uses Zod for input validation on most routes. `@fastify/swagger` with `fastify-zod` can auto-generate much of the spec with minimal per-route changes.

6. **Supports the "stabilize first" priority.** The user's stated priority is stabilize UX, complete integrations, then expand. API documentation stabilizes the contract surface that web and mobile depend on.

7. **Low effort for high return.** Setup is ~1 day. Progressive coverage is incremental — each route file updated independently.

### Why Not Security Hardening First?

Security hardening (CSP, admin IP limits, impersonation timeouts) is important but:
- Helmet already provides base security headers
- Admin routes already require PLATFORM_ADMIN role + JWT
- Impersonation already has session tracking
- These are incremental improvements, not blocking gaps
- Some items (secrets rotation) are operational, not code

Security hardening is the recommended **second** slice after OpenAPI.

### Why Not Soft Deletes First?

Soft deletes require schema migration (adding `deletedAt` columns) and Prisma middleware. This:
- Requires a database migration in production
- Requires updating delete operations across multiple route files
- Has higher risk of behavioral regressions
- Is less urgent when audit trail is comprehensive (undo is possible via audit records)

---

## 4. Exact Scope of the OpenAPI Slice

### In Scope

1. **Setup** `@fastify/swagger` + `@fastify/swagger-ui` in API
2. **Configure** OpenAPI 3.1 metadata (title, version, description, servers, auth schemes)
3. **Generate** Swagger UI at `/docs` (dev mode only, auth-gated in production)
4. **Export** OpenAPI JSON at `/docs/json` for client codegen
5. **Add Zod-to-OpenAPI bridge** using `fastify-type-provider-zod` or manual schema attachment
6. **Wire 10 highest-traffic route files first** with full request/response schemas:
   - `auth.ts` (login, register, token refresh)
   - `manifest.ts` (loads, slots, board)
   - `payments.ts` + `paymentsAdvanced.ts` (intents, refunds, connect)
   - `notifications.ts` (preferences, history, mark-read)
   - `identity.ts` (profile, settings)
   - `booking.ts` (create, list, cancel)
   - `weather.ts` (current, forecast)
   - `safety.ts` (incidents, bulletins)
   - `gear.ts` (rigs, maintenance)
7. **Document auth schemes** (Bearer JWT, API key for webhooks)
8. **Add OpenAPI export to CI** — generate and archive spec on each build

### Explicitly Out of Scope

- Full coverage of all 62 route files (incremental, future sprints)
- Client SDK generation (enabled by this slice, done separately)
- API versioning (design decision, not implementation)
- Breaking changes to existing routes
- Schema or database changes
- New endpoints or route contracts
- Changes to response formats

---

## 5. Dependencies

| Dependency | Status | Notes |
|-----------|--------|-------|
| `@fastify/swagger` npm package | Available | Well-maintained, Fastify official |
| `@fastify/swagger-ui` npm package | Available | Serves Swagger UI |
| Existing Zod schemas on routes | Partial | Many routes have Zod, some use raw `request.body as` |
| Fastify type provider | Not installed | `fastify-type-provider-zod` bridges Zod to OpenAPI |

No database changes. No infrastructure changes. No new services.

---

## 6. Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Swagger UI exposed in production | LOW | Gate behind auth or disable in production config |
| Performance impact of schema generation | LOW | Generated once at startup, cached |
| Incomplete coverage disappoints expectations | LOW | Document this is Phase 1 (10 routes), not full coverage |
| Zod schemas don't fully describe responses | MEDIUM | Add response schemas incrementally; start with request validation only |
| Plugin conflict with existing Fastify setup | LOW | @fastify/swagger is battle-tested with all common plugins |

---

## 7. Estimated Effort

| Task | Effort |
|------|--------|
| Install packages + plugin setup | 0.5 day |
| Configure OpenAPI metadata + auth schemes | 0.5 day |
| Wire 10 priority route files | 1-1.5 days |
| Test Swagger UI + export | 0.5 day |
| CI integration | 0.5 day |
| **Total** | **2-3 days** |

---

## 8. Verification Steps

1. `GET /docs` renders Swagger UI with all documented endpoints
2. `GET /docs/json` returns valid OpenAPI 3.1 JSON
3. Auth scheme (Bearer JWT) is documented and testable from Swagger UI
4. All 10 priority route files show request/response schemas
5. OpenAPI JSON validates with `swagger-cli validate`
6. CI exports and archives the OpenAPI spec artifact
7. Existing tests still pass (456 tests, zero regressions)
8. No runtime behavior changes (all endpoints return same responses)

---

## 9. Recommended Implementation Order

1. Install `@fastify/swagger`, `@fastify/swagger-ui`, `fastify-type-provider-zod`
2. Create `apps/api/src/plugins/swagger.ts` — plugin with OpenAPI metadata
3. Register swagger plugin in `apps/api/src/index.ts` (after auth, before routes)
4. Wire `auth.ts` — highest usage, sets the pattern
5. Wire `manifest.ts` — core operational surface
6. Wire `payments.ts` + `paymentsAdvanced.ts` — financial contracts
7. Wire `notifications.ts` — high-traffic
8. Wire `identity.ts`, `booking.ts`, `weather.ts`, `safety.ts`, `gear.ts`
9. Add CI step to export and validate OpenAPI spec
10. Verify Swagger UI works in dev, is gated in production

---

## 10. After This Slice

| Order | Next Slice | Effort | Why |
|-------|-----------|--------|-----|
| 2nd | Security Hardening (CSP, request IDs, admin rate limits) | 3-5 days | Production safety |
| 3rd | Soft Delete Coverage (financial + safety models) | 2-3 days | Compliance |
| 4th | AI Cost Tracking | 2-3 days | Cost management at scale |
| 5th | E2E Test Suite | 5-7 days | Deployment safety |
