## SkyLara Safety Reporting / SMS Module

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use `docs/modules/SkyLara_Safety_SMS_Module_Final.md` as the source-of-truth specification for the Safety Reporting / SMS feature.

### Product boundary
SkyLara is a reporting and workflow platform for safety concerns.

SkyLara is not:
- the final safety authority
- the final investigating body
- the certifier of safety outcomes
- the resolver of operational safety issues

### Implementation rules
1. Keep the source of truth in SkyLara, not WhatsApp or email threads.
2. Anonymous means truly anonymous.
3. Do not store userId, IP, user-agent, or device fingerprint for anonymous reports.
4. WhatsApp is optional delivery only, never the primary system of record.
5. Use wording like:
   - routed to dropzone management
   - under operator review
   - closed by dropzone
6. Never use wording like:
   - SkyLara resolved this
   - SkyLara approved safety
   - SkyLara certified outcome
7. Keep review and closure with the dropzone or designated safety contacts.
8. Keep the system auditable.

### Required outputs when working on this module
- schema plan
- API route map
- dashboard UX
- mobile UX
- anonymous vs identified logic
- notification/escalation model
- audit/privacy/retention model
- phased implementation plan

### Guardrails
- do not overbuild
- do not turn this into a full incident management suite on v1
- do not blur liability boundaries
- do not promise anonymity unless it is truly anonymous in storage
