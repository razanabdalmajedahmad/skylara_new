# SkyLara Button & Action Verification Skill

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


## Purpose
Use this skill whenever the user says:
- some buttons are not working
- links are broken
- actions do nothing
- check everything is working
- verify all CTAs / buttons / navigation / forms
- do a full regression on interactions

This skill is for **interaction reliability**, not visual polish only.

---

## Core rule
Do not claim “everything works” unless every relevant action has been tested.
If something cannot be tested from the available environment, say that explicitly.

---

## Goal
Systematically verify that all visible and important actions actually work:
- buttons
- links
- tabs
- menu items
- form submits
- modal actions
- drawers
- upload triggers
- delete / archive / publish flows
- role-gated actions
- retry / refresh actions
- back / close / cancel actions

---

## What counts as “working”
A button or action is only considered working if all of the following are true:
1. it is visible when it should be visible
2. it is enabled when it should be enabled
3. clicking or tapping it produces the intended result
4. any API/network action returns the expected status
5. success / error feedback is shown correctly
6. the resulting state is correct after refresh / revisit
7. no console error or silent failure occurs

---

## Test order

### 1. Inventory the surface
For each screen under test, list:
- primary CTA buttons
- secondary buttons
- links
- dropdown actions
- row actions
- tabs
- modal buttons
- hidden actions behind menus

### 2. Classify actions
For every action, classify it as one of:
- navigation
- state change
- submit / save
- destructive
- upload / download
- role-gated
- async background action

### 3. Test all states
For each action, test:
- default state
- loading state
- disabled state
- success state
- failure state
- empty-data state
- permission-denied state if relevant

### 4. Refresh persistence check
After a successful action:
- refresh the page or reopen the screen
- confirm the new state persists

### 5. Cross-role check
Where roles exist, confirm:
- correct people can see and use the action
- unauthorized roles do not get false affordances
- hidden vs disabled behavior is intentional and consistent

---

## Required checks per action type

### Navigation buttons / links
Confirm:
- route exists
- route loads
- no dead link
- no redirect loop
- no missing permission error unless intended

### Save / submit actions
Confirm:
- validation works
- request fires
- success toast/message appears
- state persists after refresh

### Destructive actions
Confirm:
- confirmation step exists where needed
- cancel works
- success feedback is correct
- deleted / archived state is reflected after refresh

### Modal / drawer actions
Confirm:
- opens correctly
- close / cancel works
- keyboard escape / outside-click behavior is consistent if intended
- primary action works

### Upload actions
Confirm:
- picker opens
- validation works
- upload request fires
- preview/state updates
- failure handling is visible

### Async / background actions
Confirm:
- loading state is visible
- duplicate clicks are prevented or handled safely
- retry behavior is sane
- final state is visible

---

## Button failure patterns to look for
Always check for these failure modes:
- button renders but has no click handler
- click handler exists but early-returns silently
- route path is wrong
- permission check blocks but UI gives no explanation
- request fires but state never refreshes
- optimistic UI updates but backend failed
- loading spinner never clears
- modal submit button wired to wrong form state
- hidden dependency like missing selected row / missing ID
- stale build artifact causing old handler behavior
- action works only once, fails on second attempt
- action works in one role but not another
- disabled state incorrectly permanent

---

## Minimum output format for every audit
Return results in this exact format:

1. Executive Summary
2. Screens tested
3. Action inventory
4. Working actions
5. Broken / flaky actions
6. Root causes found
7. Fix priority (P0 / P1 / P2)
8. Re-test checklist
9. What could not be verified

---

## Severity rules

### P0
- primary flow broken
- submit does nothing
- dead link on core flow
- destructive action unsafe
- silent failure with data loss risk

### P1
- secondary CTA broken
- wrong redirect
- broken feedback / toast
- state does not persist after refresh

### P2
- edge-case action broken
- cosmetic inconsistency with working backend
- disabled / hidden mismatch without user harm

---

## Re-test rule
After fixes are made:
- re-test every broken action
- re-test adjacent actions on the same screen
- re-test success + failure states
- re-test after refresh
- do not close the issue until all pass

---

## Never do this
- never say “looks good” without testing the actual action
- never mark an action as passed only because the button is visible
- never skip refresh persistence checks on save/edit/delete flows
- never ignore role-based visibility
- never assume one screen means the sibling screen also works

---

## Best working style
- inspect first
- inventory actions second
- test core flows first
- capture failures in a structured matrix
- fix highest-risk items first
- re-test methodically
