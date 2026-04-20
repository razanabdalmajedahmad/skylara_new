# Final Claude Prompt — Button & Action Audit

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use the attached skill file:
`docs/prompts/SkyLara_Button_Action_Verification_Skill.md`

Goal
Audit the product for broken buttons, dead links, missing actions, silent failures, and weak action feedback.

What I need
1. inspect the relevant screens first
2. inventory every meaningful button / CTA / link / action
3. test the actions, not just the visuals
4. identify what works and what does not
5. classify issues by severity
6. propose fixes in the smallest safe slices
7. re-test after each fix

Important rules
- do not say “all working” unless each action was actually tested
- do not stop at one broken button; continue and audit the whole surface
- check page refresh persistence after save/edit/delete flows
- check role-based actions and permission states
- look for silent failures, dead links, wrong redirects, stuck loading states, and missing feedback

Output format
1. Executive Summary
2. Screens tested
3. Action inventory
4. Working actions
5. Broken / flaky actions
6. Root causes found
7. Fix priority (P0 / P1 / P2)
8. Re-test checklist
9. What could not be verified

Working style
- inventory first
- test second
- fix in tight slices
- re-test every changed action and its neighbors
