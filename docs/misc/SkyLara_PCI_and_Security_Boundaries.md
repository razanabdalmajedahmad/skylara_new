# SkyLara PCI and Security Boundaries

**Status:** **v1.0** (Phase 1) — aligned to `paymentService.ts`, `utils/env.ts`, and **`SkyLara_Final_Architecture_Decision_Document.md` v1.0**. **Legal/compliance review** still required before production payment launch.  
**Disclaimer:** This is not legal advice; engage a QSA or compliance advisor for formal PCI DSS assessment.

**Related (AI):** **`SkyLara_AI_Infrastructure_V1_V2_Plan.md`** §15–16 — PCI boundaries around AI + payments; **implemented** vs **planned** LLM features.

---

## 1. PCI scope — what SkyLara aims to include

| In PCI scope (typically) | Notes |
|--------------------------|--------|
| Stripe **secret keys** and webhook signing secrets | Stored only in server environment (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) |
| Server-side payment orchestration | `PaymentService` uses Stripe SDK server-side |
| Systems that **store, process, or transmit** cardholder data | **Target: none** — card data should not touch SkyLara disks |

---

## 2. Out of scope — must remain true

| Requirement | Implementation intent |
|-------------|------------------------|
| **No storage of full PAN** | Do not persist card numbers in MySQL or logs |
| **No storage of sensitive authentication data** | No CVV/CAV2/CVC after auth |
| **No raw card data in logs** | Strip/redact payment payloads in logging middleware |
| **Tokenization** | Use Stripe.js / Payment Element / Checkout on client; tokens and PaymentIntents IDs on server only |
| **Admin access** | RBAC; impersonation and financial actions audit-logged |

---

## 3. Hosted payments / tokenization boundary

- **Client:** Collect payment method via **Stripe-hosted** or **Stripe Elements** (web/mobile SDKs) — not implemented in this doc; must be verified per client surface.
- **Server:** Only **Stripe object IDs** (customer, payment_intent, charge) and metadata in Prisma models.
- **Webhooks:** Verify signature with `STRIPE_WEBHOOK_SECRET` before trusting events.

---

## 4. Secrets handling

| Secret type | Location | Rules |
|-------------|----------|--------|
| Stripe secret | `STRIPE_SECRET_KEY` — server only | Never expose to Next public env |
| JWT | `JWT_SECRET` or RS256 keys | Min length enforced in `validateEnv` for production paths |
| DB | `DATABASE_URL` | Restrict network; rotate credentials |
| AWS | `AWS_*` | IAM roles preferred in cloud deploy |
| VAPID / Expo | Push keys | Separate from payment keys |

---

## 4a. Production requirements checklist (LOCKED engineering targets)

**Payments live:** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` **required** on API; `PaymentService` refuses weak production startup for Stripe (see code).  
**Core API:** `DATABASE_URL` **required**; `JWT_SECRET` must meet `validateEnv()` rules (no default dev strings in production).  
**TLS:** Terminate TLS at load balancer or ingress; no plain HTTP to clients.  
**Webhooks:** All Stripe webhook handlers must verify signature before side effects.  
**Client bundles:** No `NEXT_PUBLIC_*` or Expo public vars may contain Stripe secret, JWT secret, or DB URLs — audit before release.  
**Optional at launch (degraded mode):** Redis, SendGrid, Twilio, S3, Sentry — features depending on them must fail gracefully (already partially optional in env schema).

**Secret rotation:** Document runbook in ops; rotate Stripe keys and DB credentials on compromise — out of scope for this file’s detail.

---

## 5. Restricted logging

- Do not log full request bodies for `/payments` or webhook routes.
- Structured logs should use **redaction** for email/phone where policy requires (PII boundaries in module specs).

---

## 6. PII boundaries (high level)

- **Athlete/staff PII** — protect in transit (TLS), at rest (DB encryption TBD infra), and in RBAC (tenant scope).
- **Separate** payment customer metadata from unnecessary profile fields.

---

## 7. Audit trail requirements (financial + safety)

- Financial mutations: correlate with `EventOutbox` / transaction records / Stripe IDs.
- Safety-critical: server state wins; changes auditable per `auditService` usage (expand coverage in implementation).

---

## 8. Mobile-specific

- Use **Stripe** mobile SDKs or hosted flows; never paste PAN into custom text fields stored by the app.
- **SecureStore** for tokens only — not card data.

---

## 9. Rollback and incident

- Disable payments via **feature flag** or env (remove Stripe keys only with product awareness — prefer flag).
- Webhook replay from Stripe dashboard after fixing bugs.

---

## 10. Remaining compliance tasks (post–Phase 1)

These are **process / verification** items, not open architecture TBDs:

- [ ] Inventory all endpoints that accept payment-related input; confirm no PAN fields (security review).
- [ ] Confirm Next.js / Expo public env vars contain **no** secrets (`NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` audit).
- [ ] Formal SAQ / PCI level decision based on channels and volume (business + QSA).

---

## 11. AI / LLM boundary vs payment scope (addendum 2026-04-12)

**Implemented (policy + architecture):** SkyLara **does not** store PAN/CVC. **Anthropic** and **Stripe** are **separate** concerns: `ANTHROPIC_API_KEY` is server-only; payment flows use **Stripe** objects only — **evidence** in `paymentService.ts`, `utils/env.ts`, and assistant routes (see **`SkyLara_AI_Infrastructure_Audit.md`**).

| Rule | Detail |
| --- | --- |
| **CHD in LLM** | **Must not** send card numbers, CVV, or full track data in prompts, RAG documents, or logged conversation history. |
| **Payment authorization** | Stripe PaymentIntents, charges, transfers remain **deterministic** server paths; an LLM **cannot** authorize settlement. |
| **“AI suggested” checkout** | Any user-facing copy may be LLM-generated only **after** product review; **no** LLM with access to live Stripe secret keys beyond existing server SDK usage. |
| **Logging** | Same as §5 — **no** full payment bodies in logs; **no** card data in LLM trace logs. |
| **Scope creep** | If future “AI checkout assistant” is built, **PCI assessment** must be revisited — **planned**, not implemented as a separate product in V1 doc set. |

**Planned (not proven by code):** Token budgets, prompt versioning tables, and redaction middleware — see **`SkyLara_AI_Infrastructure_V1_V2_Plan.md`** (Phase 1–2).

---

## 12. Document control (addendum)

| Section | Date | Change |
| --- | --- | --- |
| §11 | 2026-04-12 | AI vs PCI boundary added |
