## SkyLara Bug Reporting System

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use `docs/misc/SkyLara_Bug_Reporting_System_Final.md` as the source-of-truth spec for the bug reporting and issue logging system.

### Product boundary
This system is for:
- automatic runtime issue capture
- manual issue reporting
- internal triage
- Claude-ready export

It is not for:
- full project management
- feature request planning
- release orchestration
- a heavy Jira clone

### Implementation rules
1. Keep it lightweight
2. Reuse Sentry and existing logging patterns where possible
3. Support manual reports from web and mobile
4. Capture route/screen, role, build version, and request id automatically where possible
5. Support screenshot attachments
6. Support Markdown / JSON / Claude export
7. Keep the dashboard queue simple and operational
8. Do not overbuild

### Required outputs when working on this module
- data model
- API routes
- web UX
- mobile UX
- dashboard queue
- Sentry integration notes
- Claude export format
- phased rollout
- risks / edge cases

### Guardrails
- do not turn this into Jira
- do not require Sentry for every bug report
- do not block manual reporting just because automatic data is missing
- do not expand into feature voting or roadmap systems
