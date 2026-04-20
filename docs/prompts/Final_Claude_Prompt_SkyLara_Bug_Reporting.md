# Final Claude Prompt — SkyLara Bug Reporting System

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Read and use these files as the source of truth:
1. `docs/misc/SkyLara_Bug_Reporting_System_Final.md`
2. `docs/prompts/CLAUDE_Bug_Reporting_Section.md`

Goal
Design and implement a lightweight SkyLara bug reporting and issue logging system.

The system must make it easy to:
1. automatically capture real runtime bugs
2. manually report bugs from web and mobile
3. log bugs in one internal registry
4. export bug reports in a format that is easy to give to Claude for diagnosis

Important rules
- do not build a giant Jira-like subsystem
- reuse existing Sentry / logging patterns where possible
- keep the model simple and operational
- support screenshot upload
- support route / screen / role / device auto-capture
- support request-id and build-version capture
- support a “Copy for Claude” or markdown/json export flow

What I need

### Phase 1
- BugReport data model
- Bug attachment support
- simple API routes
- Web “Report issue” button
- Mobile “Report issue” entry point
- dashboard bug list
- Sentry issue id link field
- markdown export for Claude

### Phase 2
- filters by status / severity / source
- duplicate grouping
- assignee / owner
- regression flag
- release/build tracking

### Required fields
- title
- description
- expected behavior
- actual behavior
- severity
- status
- source
- screen / route
- role
- user id optional
- request id optional
- sentry issue id optional
- build version
- device / browser info
- screenshot attachment

### Output
Return:
1. Executive Summary
2. Data model changes
3. API routes
4. Web UX
5. Mobile UX
6. Dashboard queue
7. Sentry integration notes
8. Claude export format
9. Risks / edge cases
10. Next implementation phase
