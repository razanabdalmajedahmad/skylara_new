# SkyLara Per-Screen QA Matrix Template

## Purpose
Use this template to audit one screen at a time.

Each screen should be reviewed for:
- visual load state
- permissions / role gating
- all visible buttons and links
- hidden menu actions
- form validation
- success / error feedback
- persistence after refresh
- regression of nearby actions

---

## Screen Info
- Screen name:
- Route / path:
- Role tested:
- Environment:
- Date:
- Tester:

---

## 1. Screen load
| Check | Result | Notes |
|---|---|---|
| Screen loads without crash | Pass / Fail | |
| Loading state is correct | Pass / Fail | |
| Empty state is correct | Pass / Fail / N/A | |
| Error state is correct | Pass / Fail / N/A | |
| Permissions are correct | Pass / Fail | |

---

## 2. Action inventory
List every actionable thing on the screen.

| # | Action label | Type | Visible? | Enabled? | Expected behavior | Actual behavior | Result |
|---|---|---|---|---|---|---|---|
| 1 |  | Button / Link / Tab / Menu / Modal / Form | Yes / No | Yes / No |  |  | Pass / Fail |
| 2 |  |  |  |  |  |  |  |
| 3 |  |  |  |  |  |  |  |

---

## 3. Form checks (if applicable)
| Check | Result | Notes |
|---|---|---|
| Required validation works | Pass / Fail / N/A | |
| Invalid input handling works | Pass / Fail / N/A | |
| Submit button state is correct | Pass / Fail / N/A | |
| Success feedback appears | Pass / Fail / N/A | |
| Error feedback appears | Pass / Fail / N/A | |

---

## 4. Persistence check
| Check | Result | Notes |
|---|---|---|
| State persists after refresh | Pass / Fail / N/A | |
| Saved data reappears correctly | Pass / Fail / N/A | |
| Deleted / archived state remains correct | Pass / Fail / N/A | |

---

## 5. Role / permission check
| Check | Result | Notes |
|---|---|---|
| Correct actions visible for this role | Pass / Fail | |
| Forbidden actions hidden or explained | Pass / Fail | |
| No false affordances | Pass / Fail | |

---

## 6. Issues found
| Priority | Issue | Repro steps | Suspected cause | Owner |
|---|---|---|---|---|
| P0 / P1 / P2 |  |  |  |  |
| P0 / P1 / P2 |  |  |  |  |

---

## 7. Re-test items
- 
- 
- 

---

## 8. Final verdict for this screen
- Screen status: Pass / Fail / Pass with issues
- Summary:
