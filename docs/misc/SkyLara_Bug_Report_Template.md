# SkyLara Bug Report Template

## Purpose
Use this template for broken buttons, dead links, wrong redirects, silent failures, bad validation, or state-persistence issues.

---

## Bug Summary
- Title:
- Priority: P0 / P1 / P2
- Area: Web / Mobile / API / Dashboard / Shared
- Screen / route:
- Role:
- Environment:
- Date found:
- Reported by:

---

## Expected behavior
Describe what should happen.

## Actual behavior
Describe what actually happens.

## Reproduction steps
1. 
2. 
3. 
4. 

## Result
- Reproducible every time: Yes / No
- Intermittent: Yes / No

## Evidence
- Screenshot:
- Screen recording:
- Console error:
- Network request:
- API response:

## Suspected root cause
- Missing click handler
- Wrong route
- Permission issue
- Backend failure
- Stale state
- Validation issue
- Loading-state bug
- Other:

## User impact
- Blocks primary flow
- Blocks secondary flow
- Wrong data saved
- Silent failure
- Confusing UX
- Minor issue

## Severity guide
### P0
- primary workflow blocked
- submit/save does nothing
- destructive action unsafe
- dead link in core flow
- silent data-loss risk

### P1
- secondary workflow broken
- wrong redirect
- bad persistence after refresh
- feedback missing or misleading

### P2
- edge-case bug
- cosmetic but functional issue
- permission-state inconsistency without data risk

## Suggested fix
Short, smallest-safe-slice fix suggestion.

## Re-test checklist
- Fix applied
- Action retested
- Adjacent actions retested
- Refresh persistence checked
- Role/permission checked
- Final status confirmed
